const { termLabelSql } = require("@/domains/products/services/catalogTermQuery");
const { excludeLegacyPurchases } = require("@/domains/orders/services/orderStorage");
const crypto = require("crypto");
const { db, withTransaction } = require("@/db");
const { TABLES, COLS } = require("@/db/tables");
const { getPackageProducts } = require("./packageProductService");
const { EVENTS, publishEventInTrx } = require("@/events");
const { ORDER_STATUS } = require("@/constants/orderStatus");
const { orderTable } = require("@/domains/orders/services/orderStorage");
const { findAdobeStatusProvider, findDirectAdobeSource } = require("@/domains/system/services/adobeOrderSourceService");
const { isAdobeManualProfileAvailable } = require("@/domains/warehouse/services/slotProviderSettings");
const { hasVariantTag } = require("@/domains/warehouse/utils/variantTags");
const { decryptIfEncrypted } = require("@/utils/secretCipher");

function matchesPackageTag(pack, targetTag) {
  return pack.variantTags?.includes(targetTag);
}

const generateOrderActivationKey = () =>
  `MAVKEY${crypto.randomInt(36 ** 6).toString(36).toUpperCase().padStart(6, "0")}`;
const orderActivationKeyPattern = "^MAVKEY[A-Z0-9]{6}$";

/**
 * Lấy danh sách mã kích hoạt có phân trang, bộ lọc và tìm kiếm
 */
const listActivationKeys = async ({
  page = 1,
  limit = 20,
  search = "",
  status = "all",
  productNameId = null,
} = {}) => {
  const p = Math.max(1, Number(page) || 1);
  const l = Math.max(1, Math.min(100, Number(limit) || 20));
  const offset = (p - 1) * l;

  const K = COLS.ACTIVATION_KEYS;
  const O = COLS.ORDER_LIST;
  const keyScope = () => db({ ak: TABLES.ACTIVATION_KEYS })
    .leftJoin({ o: TABLES.ORDER_LIST }, `o.${O.ID_ORDER}`, `ak.${K.ID_ORDER}`)
    .where((scope) => scope.whereNull(`ak.${K.ID_ORDER}`)
      .orWhere((orders) => orders.modify(excludeLegacyPurchases, `ak.${K.ID_ORDER}`)));
  const effectiveStatus = db.raw("CASE WHEN ?? = ? AND ?? <> ? THEN ? ELSE ?? END", [
    `o.${O.STATUS}`, ORDER_STATUS.EXPIRED, `ak.${K.STATUS}`, "REVOKED", "EXPIRED", `ak.${K.STATUS}`,
  ]);
  const effectiveCustomer = db.raw("CASE WHEN ?? IS NULL THEN ?? ELSE NULLIF(CONCAT_WS(' ', NULLIF(??, ''), CASE WHEN NULLIF(??, '') IS NOT NULL THEN CONCAT('(', ??, ')') END), '') END", [
    `o.${O.ID}`, `ak.${K.CUSTOMER_INFO}`, `o.${O.CUSTOMER}`, `o.${O.CONTACT}`, `o.${O.CONTACT}`,
  ]);
  let query = keyScope()
    .leftJoin(`${TABLES.PRODUCT_NAMES} as pn`, "pn.id", "ak.product_name_id")
    .leftJoin(`${TABLES.ACCOUNT_SLOTS} as ss`, "ss.id", "ak.account_slot_id")
    .select(
      "ak.id",
      "ak.key_code",
      "ak.product_name_id",
      `ak.${COLS.ACTIVATION_KEYS.TARGET_VARIANT_TAG}`,
      "pn.name as product_name",
      "ak.id_order",
      { status: effectiveStatus },
      "ak.account_slot_id",
      "ak.assigned_account",
      { customer_info: effectiveCustomer },
      "ak.activated_at",
      db.raw("CASE WHEN ?? IS NULL THEN ?? ELSE ?? END AS ??", [
        `ak.${K.ID_ORDER}`, `ak.${K.EXPIRED_AT}`, `o.${O.EXPIRED_AT}`, K.EXPIRED_AT,
      ]),
      "ak.note",
      "ak.created_by",
      "ak.created_at",
      "ak.updated_at",
      "ss.slot_index",
      "ss.password as slot_password"
    );

  let countQuery = keyScope();

  if (status && status !== "all") {
    const requestedStatus = status.toUpperCase();
    const keyStatuses = requestedStatus === "AVAILABLE" ? ["AVAILABLE", "INACTIVE"] : [requestedStatus];
    query = query.whereIn(effectiveStatus, keyStatuses);
    countQuery = countQuery.whereIn(effectiveStatus, keyStatuses);
  }

  if (productNameId) {
    query = query.where("ak.product_name_id", Number(productNameId));
    countQuery = countQuery.where("ak.product_name_id", Number(productNameId));
  }

  if (search && String(search).trim()) {
    const s = `%${String(search).trim().toLowerCase()}%`;
    const searchFilter = function () {
      this.whereRaw("LOWER(ak.key_code) LIKE ?", [s])
        .orWhereRaw("LOWER(COALESCE(ak.id_order, '')) LIKE ?", [s])
        .orWhereRaw("LOWER(COALESCE(ak.assigned_account, '')) LIKE ?", [s])
        .orWhereRaw("LOWER(COALESCE(?, '')) LIKE ?", [effectiveCustomer, s]);
    };
    query = query.where(searchFilter);
    countQuery = countQuery.where(searchFilter);
  }

  const [totalRes, items] = await Promise.all([
    countQuery.count("ak.id as total").first(),
    query.orderBy("ak.id", "desc").limit(l).offset(offset),
  ]);

  const total = Number(totalRes?.total) || 0;
  const totalPages = Math.ceil(total / l) || 1;

  // Thống kê nhanh counts
  const countsRaw = await keyScope()
    .select({ status: effectiveStatus })
    .count(`ak.${K.ID} as count`)
    .groupByRaw("1");

  const counts = {
    total: 0,
    available: 0,
    inactive: 0,
    activated: 0,
    revoked: 0,
    expired: 0,
  };

  countsRaw.forEach((row) => {
    const st = String(row.status || "").toLowerCase();
    const c = Number(row.count) || 0;
    counts.total += c;
    if (st === "inactive") {
      counts.inactive = c;
      counts.available += c;
    }
    if (st === "available") counts.available += c;
    else if (st === "activated") counts.activated = c;
    else if (st === "revoked") counts.revoked = c;
    else if (st === "expired") counts.expired = c;
  });

  return {
    data: items.map((item) => ({
      ...item,
      slot_password: decryptIfEncrypted(item.slot_password),
    })),
    pagination: {
      page: p,
      limit: l,
      total,
      totalPages,
    },
    counts,
  };
};

const parseRuleId = (value) => {
  const ruleId = Number(value);
  if (!["string", "number"].includes(typeof value) || !Number.isSafeInteger(ruleId) || ruleId < 1) {
    throw new Error("Vui lòng chọn quy tắc cấp key.");
  }
  return ruleId;
};

const eligibleOrderQuery = (connection) => {
  const O = COLS.ORDER_LIST;
  const K = COLS.ACTIVATION_KEYS;
  return connection({ o: TABLES.ORDER_LIST })
    .whereNotIn(`o.${O.STATUS}`, [ORDER_STATUS.CANCELED, ORDER_STATUS.EXPIRED])
    .modify(excludeLegacyPurchases, `o.${O.ID_ORDER}`)
    .whereRaw("COALESCE(BTRIM(??), '') !~* ?", [`o.${O.INFORMATION_ORDER}`, orderActivationKeyPattern])
    .whereNotExists(connection({ ak: TABLES.ACTIVATION_KEYS })
      .select(`ak.${K.ID}`)
      .whereRaw("UPPER(BTRIM(??)) = UPPER(BTRIM(??))", [`ak.${K.ID_ORDER}`, `o.${O.ID_ORDER}`])
      .orWhereRaw("UPPER(BTRIM(??)) = UPPER(BTRIM(??))", [`ak.${K.KEY_CODE}`, `o.${O.INFORMATION_ORDER}`]));
};

const listEligibleOrders = async ({ rule_id, search } = {}) => {
  const ruleId = parseRuleId(rule_id);
  const R = COLS.ACTIVATION_KEY_RULES;
  const O = COLS.ORDER_LIST;
  const selection = await db(TABLES.ACTIVATION_KEY_RULES).where(R.ID, ruleId)
    .first(R.PACKAGE_TERM_ID, R.SUPPLIER_ID);
  if (!selection) return [];

  const { rule } = await resolveOrderActivationRule({
    variantId: selection[R.PACKAGE_TERM_ID], supplierId: selection[R.SUPPLIER_ID],
  });
  if (Number(rule?.[R.ID]) !== ruleId) return [];

  const term = typeof search === "string" ? search.trim().toLowerCase() : "";
  return eligibleOrderQuery(db)
    .where({ [`o.${O.ID_PRODUCT}`]: rule[R.PACKAGE_TERM_ID], [`o.${O.SUPPLY_ID}`]: rule[R.SUPPLIER_ID] })
    .modify((query) => {
      if (term) query.where((filter) => filter
        .whereRaw("STRPOS(LOWER(??), ?) > 0", [`o.${O.ID_ORDER}`, term])
        .orWhereRaw("STRPOS(LOWER(??), ?) > 0", [`o.${O.CUSTOMER}`, term]));
    })
    .orderBy(`o.${O.ID}`, "desc")
    .limit(50)
    .select(`o.${O.ID_ORDER}`, `o.${O.CUSTOMER}`);
};

const createActivationKeys = async (payload, user = null) => {
  const { rule_id, id_order } = payload || {};
  const ruleId = parseRuleId(rule_id);
  const orderCode = typeof id_order === "string" ? id_order.trim() : "";
  if (!orderCode) throw new Error("Vui lòng chọn đơn hàng.");
  if (Object.keys(payload).some((field) => !["rule_id", "id_order"].includes(field))) {
    throw new Error("Chỉ nhận quy tắc cấp key và mã đơn hàng.");
  }

  return withTransaction(async (trx) => {
    const K = COLS.ACTIVATION_KEYS;
    const R = COLS.ACTIVATION_KEY_RULES;
    const O = COLS.ORDER_LIST;
    const order = await eligibleOrderQuery(trx)
      .whereRaw("UPPER(BTRIM(??)) = ?", [`o.${O.ID_ORDER}`, orderCode.toUpperCase()])
      .forUpdate("o")
      .first();
    if (!order) throw new Error("Đơn hàng không đủ điều kiện cấp key.");

    const { rule } = await resolveOrderActivationRule({
      variantId: order[O.ID_PRODUCT], supplierId: order[O.SUPPLY_ID],
    }, trx);
    if (Number(rule?.[R.ID]) !== ruleId) {
      throw new Error("Quy tắc cấp key không còn phù hợp với đơn hàng.");
    }

    let key;
    for (let attempt = 0; attempt < 5 && !key; attempt++) {
      [key] = await trx(TABLES.ACTIVATION_KEYS)
        .insert({
          [K.KEY_CODE]: generateOrderActivationKey(),
          [K.ID_ORDER]: order[O.ID_ORDER],
          [K.PRODUCT_NAME_ID]: rule[R.PRODUCT_NAME_ID],
          [K.TARGET_VARIANT_TAG]: rule[R.TARGET_VARIANT_TAG],
          [K.PRODUCT_ID]: rule.parent_product_id || null,
          [K.CREATED_BY]: user?.username || user?.email || "Admin",
        })
        .onConflict(K.KEY_CODE).ignore().returning("*");
    }
    if (!key) throw new Error("Không thể tạo mã kích hoạt.");

    await orderTable(trx).where(O.ID, order[O.ID]).update({
      [O.INFORMATION_ORDER]: key[K.KEY_CODE],
      [O.UPDATED_AT]: trx.fn.now(),
    });
    await publishEventInTrx(trx, {
      eventName: EVENTS.ORDER_UPDATED,
      aggregateType: "ORDER",
      aggregateId: order[O.ID],
      action: "UPDATE",
      source: "ACTIVATION_KEY",
      changedFields: [O.INFORMATION_ORDER],
      payload: { orderId: order[O.ID], id_order: order[O.ID_ORDER], changed_fields: [O.INFORMATION_ORDER] },
    });
    return [key];
  });
};

const issueKeyForOrder = async (orderId, user = null) => {
  const numericOrderId = Number(orderId);
  if (!Number.isSafeInteger(numericOrderId) || numericOrderId < 1) {
    throw new Error("Mã đơn hàng không hợp lệ.");
  }

  return withTransaction(async (trx) => {
    const K = COLS.ACTIVATION_KEYS;
    const R = COLS.ACTIVATION_KEY_RULES;
    const O = COLS.ORDER_LIST;
    const order = await eligibleOrderQuery(trx)
      .where(`o.${O.ID}`, numericOrderId)
      .forUpdate("o")
      .first();
    if (!order) {
      throw new Error("Đơn hàng không đủ điều kiện cấp key hoặc đã được cấp key.");
    }

    const { rule } = await resolveOrderActivationRule(
      { variantId: order[O.ID_PRODUCT], supplierId: order[O.SUPPLY_ID] },
      trx
    );
    if (!rule) {
      throw new Error("Sản phẩm hoặc nguồn hàng của đơn chưa bật quy tắc cấp key tự động.");
    }

    let key;
    for (let attempt = 0; attempt < 5 && !key; attempt++) {
      [key] = await trx(TABLES.ACTIVATION_KEYS)
        .insert({
          [K.KEY_CODE]: generateOrderActivationKey(),
          [K.ID_ORDER]: order[O.ID_ORDER],
          [K.PRODUCT_NAME_ID]: rule[R.PRODUCT_NAME_ID],
          [K.TARGET_VARIANT_TAG]: rule[R.TARGET_VARIANT_TAG],
          [K.PRODUCT_ID]: rule.parent_product_id || null,
          [K.CREATED_BY]: user?.username || user?.email || "Admin",
        })
        .onConflict(K.KEY_CODE)
        .ignore()
        .returning("*");
    }
    if (!key) throw new Error("Không thể tạo mã kích hoạt.");

    await orderTable(trx).where(O.ID, order[O.ID]).update({
      [O.INFORMATION_ORDER]: key[K.KEY_CODE],
      [O.UPDATED_AT]: trx.fn.now(),
    });
    await publishEventInTrx(trx, {
      eventName: EVENTS.ORDER_UPDATED,
      aggregateType: "ORDER",
      aggregateId: order[O.ID],
      action: "UPDATE",
      source: "ACTIVATION_KEY",
      changedFields: [O.INFORMATION_ORDER],
      payload: {
        orderId: order[O.ID],
        id_order: order[O.ID_ORDER],
        changed_fields: [O.INFORMATION_ORDER],
      },
    });
    return key;
  });
};

const getEligibleKeyOrderIds = async (orders, connection = db) => {
  if (!Array.isArray(orders) || orders.length === 0) return new Set();
  const K = COLS.ACTIVATION_KEYS;
  const keyPattern = /^MAVKEY[A-Z0-9]{6}$/i;
  const candidates = orders.filter((order) => {
    if (!order || order.order_kind === "purchase") return false;
    const code = String(order.id_order || "").trim().toUpperCase();
    if (!code || code.startsWith("MAVN") || code.startsWith("MAVNH")) return false;
    const status = String(order.status || "").trim();
    if ([ORDER_STATUS.CANCELED, ORDER_STATUS.EXPIRED, "ĐÃ HỦY", "HẾT HẠN"].includes(status)) {
      return false;
    }
    const info = String(order.information_order || "").trim();
    if (keyPattern.test(info)) return false;
    return Boolean(order.id_product);
  });
  if (candidates.length === 0) return new Set();

  const orderCodes = candidates.map((o) => String(o.id_order).trim().toUpperCase());
  const existingKeys = await connection(TABLES.ACTIVATION_KEYS)
    .whereRaw(`UPPER(BTRIM(??)) = ANY(?)`, [K.ID_ORDER, orderCodes])
    .select(K.ID_ORDER);
  const existingOrderCodeSet = new Set(
    existingKeys.map((row) => String(row[K.ID_ORDER] || "").trim().toUpperCase())
  );

  const pairRuleCache = new Map();
  const eligibleIds = new Set();
  for (const order of candidates) {
    const code = String(order.id_order).trim().toUpperCase();
    if (existingOrderCodeSet.has(code)) continue;
    const variantId = Number(order.id_product);
    const supplierId = Number(order.supply_id || 0);
    const pairKey = `${variantId}:${supplierId}`;
    if (!pairRuleCache.has(pairKey)) {
      try {
        const { rule } = await resolveOrderActivationRule(
          { variantId, supplierId: supplierId || null },
          connection
        );
        pairRuleCache.set(pairKey, Boolean(rule));
      } catch {
        pairRuleCache.set(pairKey, false);
      }
    }
    if (pairRuleCache.get(pairKey)) {
      eligibleIds.add(order.id);
    }
  }
  return eligibleIds;
};

/**
 * Thu hồi mã key
 */
const revokeActivationKey = async (id, reason = "") => {
  const keyId = Number(id);
  if (!keyId) throw new Error("ID mã key không hợp lệ!");

  return withTransaction(async (trx) => {
  const key = await trx(TABLES.ACTIVATION_KEYS).where(COLS.ACTIVATION_KEYS.ID, keyId).forUpdate().first();
  if (!key) throw new Error(`Không tìm thấy mã key #${keyId}`);
  await trx(TABLES.WAREHOUSE_ALLOCATIONS).where(COLS.WAREHOUSE_ALLOCATIONS.KEY_ID, keyId)
    .whereNull(COLS.WAREHOUSE_ALLOCATIONS.RELEASED_AT).update({ [COLS.WAREHOUSE_ALLOCATIONS.RELEASED_AT]: trx.fn.now() });
  const updated = await trx(TABLES.ACTIVATION_KEYS)
    .where("id", keyId)
    .update({
      status: "REVOKED",
      note: db.raw("CONCAT(COALESCE(note, ''), ' | Thu hồi: ' || ?)", [String(reason || "Admin thu hồi")]),
      updated_at: db.fn.now(),
    })
    .returning("*");

  if (!updated || updated.length === 0) {
    throw new Error(`Không tìm thấy mã key #${keyId}`);
  }
  await publishEventInTrx(trx, { eventName: EVENTS.WAREHOUSE_STOCK_UPDATED, aggregateType: "WAREHOUSE", aggregateId: key.account_slot_id || keyId,
    source: "ACTIVATION_KEY_REVOKED", payload: { keyId } });
  return updated[0];
  });
};

/**
 * Xóa mã key chưa kích hoạt
 */
const deleteActivationKey = async (id) => {
  const keyId = Number(id);
  if (!keyId) throw new Error("ID mã key không hợp lệ!");

  return db.transaction(async (trx) => {
    const K = COLS.ACTIVATION_KEYS;
    const key = await trx(TABLES.ACTIVATION_KEYS).where(K.ID, keyId).forUpdate().first();
    if (!key) throw new Error(`Không tìm thấy mã key #${keyId}`);
    if (key[K.ID_ORDER]) {
      throw new Error("Không thể xóa mã key đã gắn đơn hàng. Vui lòng chọn Thu hồi thay vì Xóa!");
    }
    if (key[K.STATUS] === "ACTIVATED") {
      throw new Error("Không thể xóa mã key đã kích hoạt. Vui lòng chọn Thu hồi thay vì Xóa!");
    }

    await trx(TABLES.ACTIVATION_KEYS).where(K.ID, keyId).del();
    return { success: true, message: "Đã xóa mã key thành công!" };
  });
};

/**
 * Nhận tài khoản nguồn đã được chỉ định trên đơn (Transaction ACID).
 * Giữ nguyên phân bổ hiện có; đơn chưa có nguồn phải chờ chỉ định slot.
 * Không tự chọn hoặc tự thay thế nguồn khi khách nhập mã key.
 */
const isGptWarehouse = (name) => /^(?:chat\s*)?gpt\b/i.test(String(name || "").trim());

const activateKeyWithTransaction = async ({ keyCode, customerInfo = "", recovery, orderContact, rejectedSlot, gptPortal = false }) => {
  const code = String(keyCode || "").trim().toUpperCase();
  if (!code) {
    throw new Error("Vui lòng nhập mã key kích hoạt!");
  }

  const runAllocation = async (trx) => {
    const keyCols = COLS.ACTIVATION_KEYS;
    const O = COLS.ORDER_LIST;
    const S = COLS.ACCOUNT_SLOTS;
    const A = COLS.ACCOUNTS;
    const findKey = (column) => trx(TABLES.ACTIVATION_KEYS)
      .whereRaw("UPPER(TRIM(??)) = ?", [column, code])
      .orderBy(keyCols.ID, "desc")
      .first(keyCols.ID, keyCols.ID_ORDER, keyCols.PRODUCT_NAME_ID);
    const candidate = await findKey(keyCols.KEY_CODE) || (!gptPortal && await findKey(keyCols.ID_ORDER));
    if (!candidate) {
      throw new Error(`Mã kích hoạt hoặc Mã đơn hàng "${code}" không tồn tại trên hệ thống!`);
    }

    // Luồng cập nhật thanh toán cũng khóa đơn hàng trước mã key.
    const orderCode = candidate[keyCols.ID_ORDER];
    // Package removal can update keys from other orders of the same product.
    await trx.raw("SELECT pg_advisory_xact_lock(hashtext(?), hashtext(?))", [
      "activation_key_package_allocation", String(candidate[keyCols.PRODUCT_NAME_ID]),
    ]);
    const order = orderCode
      ? await orderTable(trx).where(O.ID_ORDER, orderCode).forUpdate().first()
      : null;
    const key = await trx(TABLES.ACTIVATION_KEYS)
      .where(keyCols.ID, candidate[keyCols.ID]).forUpdate().first();
    if (!key || key[keyCols.ID_ORDER] !== orderCode || String(key[keyCols.PRODUCT_NAME_ID]) !== String(candidate[keyCols.PRODUCT_NAME_ID])) {
      throw new Error("Mã kích hoạt đã thay đổi. Vui lòng thử lại.");
    }

    const wasAssigned = Boolean(key[keyCols.ACCOUNT_SLOT_ID] || key[keyCols.ASSIGNED_ACCOUNT]);
    if (order?.[O.STATUS] === ORDER_STATUS.EXPIRED) {
      throw new Error("Đơn hàng đã hết hạn sử dụng!");
    }
    const paidOrder = order && [ORDER_STATUS.PAID, ORDER_STATUS.RENEW_REQUIRED].includes(order[O.STATUS]);
    const checkKey = String(key[keyCols.KEY_CODE] || "").trim().toUpperCase() === code;
    const warehouseProduct = await trx(TABLES.PRODUCT_NAMES)
      .where(COLS.PRODUCT_NAMES.ID, key[keyCols.PRODUCT_NAME_ID]).first(COLS.PRODUCT_NAMES.NAME);
    const warehouseName = String(warehouseProduct?.[COLS.PRODUCT_NAMES.NAME] || "").trim();
    if (gptPortal) {
      const P = COLS.PRODUCT_NAMES;
      const product = await trx(TABLES.PRODUCT_NAMES).where(P.ID, key[keyCols.PRODUCT_NAME_ID]).first(P.NAME);
      if (!checkKey || !isGptWarehouse(product?.[P.NAME]) || !paidOrder ||
          (order[O.EXPIRED_AT] && new Date(order[O.EXPIRED_AT]) <= new Date())) {
        throw new Error("Không xác minh được quyền sử dụng tài khoản GPT.");
      }
    }
    if (recovery) {
      const contact = String(orderContact || "").trim().toLowerCase();
      if (!checkKey && !contact) return { contactRequired: true };
      const P = COLS.PRODUCT_NAMES;
      const product = await trx(TABLES.PRODUCT_NAMES).where(P.ID, key[keyCols.PRODUCT_NAME_ID]).first(P.NAME);
      if (key[keyCols.STATUS] !== "ACTIVATED" || !paidOrder ||
          !(new Date(order[O.EXPIRED_AT]) > new Date()) ||
          !/^adobe\b/i.test(product?.[P.NAME] || "") ||
          (!checkKey && contact !== String(order[O.CONTACT] || "").trim().toLowerCase())) {
        throw new Error("Không xác minh được quyền sử dụng tài khoản.");
      }
    } else if (orderCode && !paidOrder) {
      throw new Error("Mã kích hoạt này chưa được thanh toán.");
    }

    if (!recovery && !checkKey && orderCode) {
      const P = COLS.PRODUCT_NAMES;
      const product = await trx(TABLES.PRODUCT_NAMES).where(P.ID, key[keyCols.PRODUCT_NAME_ID]).first(P.NAME);
      const contact = String(customerInfo || "").trim().toLowerCase();
      if (/^adobe\b/i.test(product?.[P.NAME] || "") &&
          (!contact || contact !== String(order[O.CONTACT] || "").trim().toLowerCase())) {
        throw new Error("Không xác minh được quyền sử dụng tài khoản.");
      }
    }

    if (!orderCode && (key.status === "EXPIRED" || (key.expired_at && new Date(key.expired_at) <= new Date()))) {
      throw new Error("Mã kích hoạt này đã hết hạn sử dụng!");
    }

    const resourceService = require("@/domains/warehouse/services/warehouseResourceService");
    const dynamicRule = order?.[O.ID_PRODUCT] ? await resourceService.getRuleForTerm(trx, order[O.ID_PRODUCT]) : null;
    const resolveStatusProvider = (slot, providerBySlot) => {
      if (slot[S.STATUS_CHECK_ENABLED] === false) return null;
      const configured = providerBySlot?.adobe_check;
      if (configured) {
        const { getActiveSlots } = require("@/domains/system/services/otpPortalDispatcher");
        const input = getActiveSlots().find((item) => item.slot_key === "adobe_check" && item.enabled !== false);
        if (input?.assigned_services?.includes(configured)) return configured;
      }
      if (slot[S.STATUS_PROVIDER_KEY]) {
        return slot[S.STATUS_CHECK_ENABLED] ? slot[S.STATUS_PROVIDER_KEY] : null;
      }
      return findAdobeStatusProvider({ variantId: order[O.ID_PRODUCT], supplierId: order[O.SUPPLY_ID] }, trx);
    };
    if (order) return require("@/domains/warehouse/services/manualSourceKeyService").activateAssignedSourceInTrx(trx, {
      key, order, rule: dynamicRule, recovery, rejectedSlot, resolveStatusProvider, checkKey,
    });
    if (!recovery && key.status === "ACTIVATED" && wasAssigned) {
      // Key đã dùng vẫn phải trả đủ thông tin để khách tra cứu lại tài khoản đã cấp.
      const assignedSlot = key.account_slot_id
        ? await trx(TABLES.ACCOUNT_SLOTS)
          .select(COLS.ACCOUNT_SLOTS.PASSWORD, COLS.ACCOUNT_SLOTS.BACKUP_EMAIL, COLS.ACCOUNT_SLOTS.TWO_FA, COLS.ACCOUNT_SLOTS.EXPIRED_AT,
            S.STATUS, S.PROFILE_NAME, S.STATUS_CHECK_ENABLED)
          .where(COLS.ACCOUNT_SLOTS.ID, key.account_slot_id)
          .first()
        : null;
      if ((String(assignedSlot?.[S.STATUS] || "").toUpperCase() === "UNAVAILABLE" &&
          !isAdobeManualProfileAvailable(assignedSlot, warehouseName)) ||
          (gptPortal && (!assignedSlot || (assignedSlot[S.EXPIRED_AT] && new Date(assignedSlot[S.EXPIRED_AT]) <= new Date())))) {
        throw new Error("Tài khoản đã ngừng cấp. Vui lòng sử dụng luồng khôi phục tài khoản.");
      }
      return {
        success: true,
        already_activated: true,
        account: key.assigned_account,
        password: decryptIfEncrypted(assignedSlot?.[COLS.ACCOUNT_SLOTS.PASSWORD]) || "",
        profile_name: assignedSlot?.[S.PROFILE_NAME] || null,
        status_check_enabled: assignedSlot?.[S.STATUS_CHECK_ENABLED],
        backup_email: assignedSlot?.[COLS.ACCOUNT_SLOTS.BACKUP_EMAIL] || "",
        two_fa: decryptIfEncrypted(assignedSlot?.[COLS.ACCOUNT_SLOTS.TWO_FA]) || "",
        expired_at: assignedSlot?.[COLS.ACCOUNT_SLOTS.EXPIRED_AT] || null,
        activated_at: key.activated_at,
        id_order: key.id_order || null,
        message: `Mã key này đã được kích hoạt trước đó cho tài khoản ${key.assigned_account}.`,
      };
    }
    throw new Error("Key chưa có tài khoản nguồn; cần gắn đơn và chỉ định slot trước.");
  };
  return withTransaction(runAllocation);
};

/**
 * Lấy danh sách quy tắc tự động cấp Activation Key theo Variant + NCC
 */
const listActivationKeyRules = async () => {
  const rules = await db(`${TABLES.ACTIVATION_KEY_RULES} as akr`)
    .join(`${TABLES.PACKAGE_TERM} as v`, "v.id", `akr.${COLS.ACTIVATION_KEY_RULES.PACKAGE_TERM_ID}`)
    .join(`${TABLES.PRODUCT_PACKAGE} as pkg`, `pkg.${COLS.PRODUCT_PACKAGE.ID}`, `v.${COLS.PACKAGE_TERM.PACKAGE_ID}`)
    .leftJoin(`${TABLES.PRODUCT} as p`, "p.id", `pkg.${COLS.PRODUCT_PACKAGE.PRODUCT_ID}`)
    .join(`${TABLES.SUPPLIER} as s`, "s.id", "akr.supplier_id")
    .join(`${TABLES.PRODUCT_NAMES} as pn`, "pn.id", "akr.product_name_id")
    .select(
      "akr.id",
      `akr.${COLS.ACTIVATION_KEY_RULES.PACKAGE_TERM_ID} as variant_id`,
      `pkg.${COLS.PRODUCT_PACKAGE.NAME} as variant_name`,
      db.raw(`${termLabelSql()} as variant_display_name`),
      "p.package_name as product_name",
      "akr.supplier_id",
      "s.supplier_name",
      "akr.product_name_id",
      "pn.name as target_warehouse_name",
      `akr.${COLS.ACTIVATION_KEY_RULES.TARGET_VARIANT_TAG}`,
      db.raw(`(
        akr.${COLS.ACTIVATION_KEY_RULES.IS_ACTIVE}
        AND akr.${COLS.ACTIVATION_KEY_RULES.TARGET_VARIANT_TAG} IS NOT NULL
      ) as is_active`),
      "akr.note",
      "akr.created_at",
      "akr.updated_at"
    )
    .orderBy("akr.id", "desc");

  if (!rules.length) return rules;
  const S = COLS.ACCOUNT_SLOTS;
  const [packages, unavailableSlots] = await Promise.all([
    getPackageProducts(),
    db({ slot: TABLES.ACCOUNT_SLOTS })
      .join({ product: TABLES.PRODUCT_NAMES }, `product.${COLS.PRODUCT_NAMES.ID}`, `slot.${S.NAME_ID}`)
      .whereIn(`slot.${S.NAME_ID}`, rules.map((rule) => rule.product_name_id))
      .whereRaw("UPPER(??) = ?", [`slot.${S.STATUS}`, "UNAVAILABLE"])
      .select(`slot.${S.ID}`, `slot.${S.STATUS_CHECK_ENABLED}`, `slot.${S.PROFILE_NAME}`,
        `product.${COLS.PRODUCT_NAMES.NAME} as warehouse_name`),
  ]);
  const unavailableSlotIds = new Set(unavailableSlots
    .filter((slot) => !isAdobeManualProfileAvailable(slot, slot.warehouse_name))
    .map((slot) => Number(slot[S.ID])));
  return rules.map((rule) => ({
    ...rule,
    available_slots_count: packages.reduce((count, item) =>
      item.productNameId === Number(rule.product_name_id) && matchesPackageTag(item, rule.target_variant_tag) &&
        !unavailableSlotIds.has(item.warehouseSlotId)
        ? count + Math.max(0, item.totalSlots - item.usedSlots)
        : count, 0),
  }));
};

/**
 * Tạo mới hoặc cập nhật quy tắc cấp key theo Variant + NCC
 */
const saveActivationKeyRule = async ({ variant_id, supplier_id, product_name_id, target_variant_tag, is_active = true, note = "" }, id) => {
  const vId = Number(variant_id);
  const sId = Number(supplier_id);
  const pnId = Number(product_name_id);
  const targetVariantTag = String(target_variant_tag || "").trim();

  if (!vId || !sId || !pnId || !targetVariantTag) {
    throw new Error("Vui lòng chọn đầy đủ Variant, Nhà cung cấp, Sản phẩm kho và Tag đích!");
  }

  const [variant, supplier, pName] = await Promise.all([
    db(TABLES.PACKAGE_TERM).where("id", vId).first(),
    db(TABLES.SUPPLIER).where("id", sId).first(),
    db(TABLES.PRODUCT_NAMES).where("id", pnId).first(),
  ]);

  if (!variant) throw new Error(`Không tìm thấy Variant #${vId}`);
  if (!supplier) throw new Error(`Không tìm thấy Nhà cung cấp #${sId}`);
  if (!pName) throw new Error(`Không tìm thấy Kho slot #${pnId}`);

  const slotTagRows = await db(TABLES.ACCOUNT_SLOTS)
    .where(COLS.ACCOUNT_SLOTS.NAME_ID, pnId)
    .whereNotNull(COLS.ACCOUNT_SLOTS.VARIANT_TAG)
    .select(COLS.ACCOUNT_SLOTS.ID, COLS.ACCOUNT_SLOTS.VARIANT_TAG);
  const targetTagExists = slotTagRows.find((s) =>
    hasVariantTag(s[COLS.ACCOUNT_SLOTS.VARIANT_TAG], targetVariantTag)
  );
  if (!targetTagExists) {
    throw new Error(`Tag "${targetVariantTag}" không thuộc sản phẩm kho đã chọn.`);
  }

  if (id !== undefined) {
    const ruleId = Number(id);
    if (!Number.isSafeInteger(ruleId) || ruleId <= 0) throw new Error("ID quy tắc không hợp lệ.");
    const cols = COLS.ACTIVATION_KEY_RULES;
    try {
      const [updated] = await db(TABLES.ACTIVATION_KEY_RULES).where(cols.ID, ruleId).update({
        [cols.PACKAGE_TERM_ID]: vId,
        [cols.SUPPLIER_ID]: sId,
        [cols.PRODUCT_NAME_ID]: pnId,
        [cols.TARGET_VARIANT_TAG]: targetVariantTag,
        [cols.IS_ACTIVE]: is_active !== false,
        [cols.NOTE]: note ? String(note).trim() : null,
        [cols.UPDATED_AT]: db.fn.now(),
      }).returning("*");
      if (!updated) throw new Error("Quy tắc cấp key không còn tồn tại.");
      return updated;
    } catch (error) {
      if (error.code === "23505") throw new Error("Sản phẩm và NCC này đã có quy tắc cấp key.");
      throw error;
    }
  }

  const [saved] = await db(TABLES.ACTIVATION_KEY_RULES)
    .insert({
      [COLS.ACTIVATION_KEY_RULES.PACKAGE_TERM_ID]: vId,
      supplier_id: sId,
      product_name_id: pnId,
      [COLS.ACTIVATION_KEY_RULES.TARGET_VARIANT_TAG]: targetVariantTag,
      is_active: is_active !== false,
      note: note ? String(note).trim() : null,
      created_at: db.fn.now(),
      updated_at: db.fn.now(),
    })
    .onConflict([COLS.ACTIVATION_KEY_RULES.PACKAGE_TERM_ID, COLS.ACTIVATION_KEY_RULES.SUPPLIER_ID])
    .merge({
      product_name_id: pnId,
      [COLS.ACTIVATION_KEY_RULES.TARGET_VARIANT_TAG]: targetVariantTag,
      is_active: is_active !== false,
      note: note ? String(note).trim() : null,
      updated_at: db.fn.now(),
    })
    .returning("*");

  return saved;
};

/**
 * Bật/Tắt nhanh trạng thái của quy tắc
 */
const toggleActivationKeyRule = async (id) => {
  const ruleId = Number(id);
  if (!ruleId) throw new Error("ID quy tắc không hợp lệ!");

  const existing = await db(TABLES.ACTIVATION_KEY_RULES).where("id", ruleId).first();
  if (!existing) throw new Error(`Không tìm thấy quy tắc #${ruleId}`);
  const nextActive = !Boolean(existing[COLS.ACTIVATION_KEY_RULES.IS_ACTIVE]);
  if (!existing[COLS.ACTIVATION_KEY_RULES.TARGET_VARIANT_TAG] && nextActive) {
    throw new Error("Vui lòng sửa quy tắc và chọn tag trước khi kích hoạt.");
  }

  const [updated] = await db(TABLES.ACTIVATION_KEY_RULES)
    .where("id", ruleId)
    .update({
      [COLS.ACTIVATION_KEY_RULES.IS_ACTIVE]: nextActive,
      updated_at: db.fn.now(),
    })
    .returning("*");

  return updated;
};

/**
 * Xóa một quy tắc cấp key
 */
const deleteActivationKeyRule = async (id) => {
  const ruleId = Number(id);
  if (!ruleId) throw new Error("ID quy tắc không hợp lệ!");

  const deletedCount = await db(TABLES.ACTIVATION_KEY_RULES).where("id", ruleId).del();
  if (!deletedCount) throw new Error(`Không tìm thấy quy tắc #${ruleId}`);

  return { success: true, message: "Đã xóa quy tắc cấu hình thành công!" };
};

/**
 * Tìm quy tắc đang active khớp với cặp Variant + Supplier khi tạo đơn
 */
const findMatchingKeyRule = async ({ variantId, supplierId }, connection = db) => {
  if (!variantId || !supplierId) return null;
  const R = COLS.ACTIVATION_KEY_RULES;
  const V = COLS.PACKAGE_TERM;
  const P = COLS.PRODUCT;

  const query = connection(`${TABLES.ACTIVATION_KEY_RULES} as akr`)
    .join(`${TABLES.PACKAGE_TERM} as v`, `v.${V.ID}`, `akr.${R.PACKAGE_TERM_ID}`)
    .join(`${TABLES.PRODUCT_PACKAGE} as pkg`, `pkg.${COLS.PRODUCT_PACKAGE.ID}`, `v.${V.PACKAGE_ID}`)
    .leftJoin(`${TABLES.PRODUCT} as p`, `p.${P.ID}`, `pkg.${COLS.PRODUCT_PACKAGE.PRODUCT_ID}`)
    .select(
      "akr.*",
      `pkg.${COLS.PRODUCT_PACKAGE.NAME} as variant_name`,
      db.raw(`${termLabelSql()} as variant_display_name`),
      `p.${P.ID} as parent_product_id`,
      `p.${P.PACKAGE_NAME} as product_name`
    )
    .where(`akr.${R.PACKAGE_TERM_ID}`, Number(variantId))
    .where(`akr.${R.SUPPLIER_ID}`, Number(supplierId))
    .where(`akr.${R.IS_ACTIVE}`, true)
    .whereNotNull(`akr.${R.TARGET_VARIANT_TAG}`);
  if (connection.isTransaction) query.forShare("akr");
  return query.first();
};

const resolveOrderActivationRule = async (selection, connection = db) => {
  const adobeSource = await findDirectAdobeSource(selection, connection);
  if (!adobeSource && selection.variantId) {
    const resources = require("@/domains/warehouse/services/warehouseResourceService");
    const dynamic = await resources.getRuleForTerm(connection, selection.variantId);
    if (dynamic) {
      const config = COLS.WAREHOUSE_PACKAGE_RULES;
      if (!dynamic[config.ENABLED] || !dynamic[config.AUTO_CREATE_KEY]) return { adobeSource: null, rule: null };
      const group = await connection(TABLES.PRODUCT_PACKAGE).where(COLS.PRODUCT_PACKAGE.ID, dynamic.package_id).first();
      const tag = dynamic.tag_id == null ? null : await connection(TABLES.WAREHOUSE_TAGS).where(COLS.WAREHOUSE_TAGS.ID, dynamic.tag_id).first();
      const names = await connection(TABLES.PRODUCT_NAMES).where(COLS.PRODUCT_NAMES.PRODUCT_ID, group[COLS.PRODUCT_PACKAGE.PRODUCT_ID])
        .where(COLS.PRODUCT_NAMES.IS_PACKAGE, true).orderBy(COLS.PRODUCT_NAMES.ID);
      if (names.length !== 1) throw new Error("Sản phẩm cần liên kết đúng một loại gói kho đang bật.");
      const R = COLS.ACTIVATION_KEY_RULES;
      return { adobeSource: null, rule: { [R.ID]: null, dynamicPackageId: dynamic.package_id,
        [R.PACKAGE_TERM_ID]: Number(selection.variantId), [R.SUPPLIER_ID]: Number(selection.supplierId) || null,
        [R.PRODUCT_NAME_ID]: names[0][COLS.PRODUCT_NAMES.ID], [R.TARGET_VARIANT_TAG]: tag?.[COLS.WAREHOUSE_TAGS.NAME] || null,
        parent_product_id: group[COLS.PRODUCT_PACKAGE.PRODUCT_ID], is_active: true } };
    }
  }
  const rule = adobeSource ? null : await findMatchingKeyRule(selection, connection);
  return { adobeSource, rule };
};

module.exports = {
  generateOrderActivationKey,
  listActivationKeys,
  listEligibleOrders,
  createActivationKeys,
  issueKeyForOrder,
  getEligibleKeyOrderIds,
  revokeActivationKey,
  deleteActivationKey,
  activateKeyWithTransaction,
  isGptWarehouse,
  listActivationKeyRules,
  saveActivationKeyRule,
  toggleActivationKeyRule,
  deleteActivationKeyRule,
  findMatchingKeyRule,
  resolveOrderActivationRule,
};
