const { excludeLegacyPurchases } = require("@/domains/orders/services/orderStorage");
const { db, TABLES, COLS, withTransaction } = require("@/db");
const { decryptIfEncrypted } = require("@/utils/secretCipher");
const { EVENTS, publishEventInTrx } = require("@/events");
const { ORDER_STATUS } = require("@/constants/orderStatus");
const { getVietnamDateString } = require("@/utils/time");
const { matchesPackageOrderRule } = require("../utils/packageMatchRule");
const { loadProductTermMatchMap } = require("./packageVariantConfigService");

function validateProviderBySlot(value, productName) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Cấu hình nhà cung cấp theo tính năng phải là một đối tượng.");
  }
  const entries = Object.entries(value);
  if (!entries.length) return {};
  const { getActiveSlots } = require("@/domains/system/services/otpPortalDispatcher");
  const normalizedName = String(productName || "").trim().toLowerCase();
  const category = normalizedName.split(/[\s_-]+/, 1)[0];
  const slots = getActiveSlots().filter((slot) =>
    slot.enabled !== false && slot.slot_key !== "adobe_account" && slot.category === category);
  for (const [slotKey, providerKey] of entries) {
    const slot = slots.find((entry) => entry.slot_key === slotKey);
    const providers = Array.isArray(slot?.assigned_services)
      ? slot.assigned_services
      : [slot?.primary_service_key, slot?.fallback_service_key];
    if (!slot || typeof providerKey !== "string" || !providerKey || providerKey === "none" || !providers.includes(providerKey)) {
      throw new Error(`Nhà cung cấp hoặc tính năng OTP không hợp lệ cho gói này (${slotKey}).`);
    }
  }
  return Object.fromEntries(entries);
}

async function requirePackageSlot(trx, accountId, nameId, slotId, lock = true, storageAccountId = null) {
  const product = await trx(TABLES.PRODUCT_NAMES).where(COLS.PRODUCT_NAMES.ID, nameId).first();
  const serviceAccountId = product?.requires_storage ? storageAccountId : accountId;
  if (!serviceAccountId) throw new Error("Gói cần tài khoản liên kết có dịch vụ tương ứng trong Kho Hàng.");
  const S = COLS.ACCOUNT_SLOTS;
  const rows = await trx(TABLES.ACCOUNT_SLOTS)
    .where({ [S.ACCOUNT_ID]: serviceAccountId, [S.NAME_ID]: nameId })
    .modify((query) => { if (slotId) query.where(S.ID, slotId); })
    .modify((query) => { if (lock) query.forUpdate(); }).limit(2);
  if (rows.length !== 1) throw new Error("Gói phải liên kết với đúng một dịch vụ trong Kho Hàng.");
  return rows[0];
}

/**
 * Service lấy danh sách Kho Gói Sản Phẩm từ bảng warehouse.package_products
 * Kết hợp với warehouse.product_names và warehouse.accounts (Tài khoản gốc & Tài khoản liên kết)
 */
const getPackageProducts = async ({ connection = db, productNameId = null, usageOnly = false, includeUnlinked = false, legacyUsage = false } = {}) => {
  const slot = COLS.ACCOUNT_SLOTS;
  const pack = COLS.PACKAGE_PRODUCT;
  const slotJoin = includeUnlinked && !usageOnly ? "LEFT JOIN" : "JOIN";
  const query = `
    SELECT
      pp.id,
      pp.account_id,
      pp.storage_account_id,
      acc_slot.${slot.ID} AS warehouse_slot_id,
      acc_slot.${slot.SESSION_IS_AUTHENTICATED} AS session_is_authenticated,
      acc_slot.${slot.SESSION_AUTH_STATE} AS session_auth_state,
      EXISTS (
        SELECT 1 FROM ${TABLES.ACCOUNT_SLOTS} s_fam
        LEFT JOIN ${TABLES.PRODUCT_NAMES} pn_fam ON pn_fam.${COLS.PRODUCT_NAMES.ID} = s_fam.${slot.NAME_ID}
        WHERE s_fam.${slot.ACCOUNT_ID} = pp.account_id
          AND (COALESCE(s_fam.${slot.SESSION_IS_AUTHENTICATED}, false) OR UPPER(COALESCE(s_fam.${slot.SESSION_AUTH_STATE}, '')) = 'AUTHENTICATED')
          AND (
            s_fam.${slot.ID} = acc_slot.${slot.ID}
            OR s_fam.${slot.NAME_ID} = pp.product_name_id
            OR (
              NULLIF(BTRIM(pn.${COLS.PRODUCT_NAMES.LOGIN_URL}), '') IS NOT NULL
              AND LOWER(BTRIM(pn_fam.${COLS.PRODUCT_NAMES.LOGIN_URL})) = LOWER(BTRIM(pn.${COLS.PRODUCT_NAMES.LOGIN_URL}))
            )
          )
      ) AS fam_authenticated,
      EXISTS (
        SELECT 1 FROM ${TABLES.ACCOUNT_SLOTS} s_sto
        LEFT JOIN ${TABLES.PRODUCT_NAMES} pn_sto ON pn_sto.${COLS.PRODUCT_NAMES.ID} = s_sto.${slot.NAME_ID}
        WHERE s_sto.${slot.ACCOUNT_ID} = pp.storage_account_id
          AND (COALESCE(s_sto.${slot.SESSION_IS_AUTHENTICATED}, false) OR UPPER(COALESCE(s_sto.${slot.SESSION_AUTH_STATE}, '')) = 'AUTHENTICATED')
          AND (
            s_sto.${slot.NAME_ID} = pp.product_name_id
            OR (
              NULLIF(BTRIM(pn.${COLS.PRODUCT_NAMES.LOGIN_URL}), '') IS NOT NULL
              AND LOWER(BTRIM(pn_sto.${COLS.PRODUCT_NAMES.LOGIN_URL})) = LOWER(BTRIM(pn.${COLS.PRODUCT_NAMES.LOGIN_URL}))
            )
          )
      ) AS storage_authenticated,
      pp.product_name_id,
      pn.name AS product_name,
      COALESCE(pn.name, 'Khác') AS category,
      pn.requires_storage AS category_requires_storage,
      COALESCE(acc.account_username, 'Tài khoản kho #' || pp.id) AS account_info,
      COALESCE(CASE WHEN pn.requires_storage THEN main_slot.password ELSE acc_slot.password END, acc.password) AS password,
      CASE WHEN pn.requires_storage THEN main_slot.two_fa ELSE acc_slot.two_fa END AS two_fa,
      CASE WHEN pn.requires_storage THEN main_slot.backup_email ELSE acc_slot.backup_email END AS backup_email,
      COALESCE(CASE WHEN pp.storage_account_id IS NOT NULL THEN storage_slot.expired_at END, acc_slot.${slot.EXPIRED_AT}) AS warehouse_expired_at,
      acc_slot.${slot.PROVIDER_KEY} AS provider_key,
      pp.${pack.PROVIDER_BY_SLOT} AS provider_by_slot,
      acc_slot.${slot.OTP_ENABLED} AS otp_enabled,
      ARRAY(SELECT NULLIF(BTRIM(t), '') FROM unnest(string_to_array(COALESCE(acc_slot.${slot.VARIANT_TAG}, ''), ',')) AS t WHERE BTRIM(t) <> '') AS variant_tags,
      storage_acc.account_username AS storage_account_info,
      storage_slot.storage_slot_id,
      COALESCE(storage_slot.password, storage_acc.password) AS storage_password,
      storage_slot.two_fa AS storage_two_fa,
      storage_slot.backup_email AS storage_backup_email,
      storage_slot.session_is_authenticated AS storage_session_is_authenticated,
      storage_slot.session_auth_state AS storage_session_auth_state,
      COALESCE(pp.supplier, 'Mavryk') AS supplier,
      COALESCE(pp.cost, 0) AS cost_price,
      COALESCE(pp.slot, 2) AS total_slots,
      pp.storage_total,
      pp.match_rule,
      pp.package_note
    FROM ${TABLES.PACKAGE_PRODUCT} pp
    LEFT JOIN ${TABLES.PRODUCT_NAMES} pn ON pn.id = pp.product_name_id
    LEFT JOIN ${TABLES.PRODUCT_KEYS} acc ON acc.id = pp.account_id
    ${slotJoin} ${TABLES.ACCOUNT_SLOTS} acc_slot ON acc_slot.${slot.ID} = pp.${pack.ACCOUNT_SLOT_ID}
    LEFT JOIN ${TABLES.PRODUCT_KEYS} storage_acc ON storage_acc.id = pp.storage_account_id
    LEFT JOIN LATERAL (
      SELECT password, two_fa, backup_email
      FROM ${TABLES.ACCOUNT_SLOTS}
      WHERE account_id = pp.account_id AND pn.requires_storage
      ORDER BY id ASC
      LIMIT 1
    ) main_slot ON true
    LEFT JOIN LATERAL (
      SELECT id AS storage_slot_id, password, two_fa, backup_email, expired_at, session_is_authenticated, session_auth_state
      FROM ${TABLES.STOCK_SERVICES}
      WHERE account_id = pp.storage_account_id
      ORDER BY id ASC
      LIMIT 1
    ) storage_slot ON true
    ${productNameId === null ? "" : `WHERE pp.${pack.PRODUCT_NAME_ID} = ?`}
    ORDER BY pp.id DESC;
  `;

  const result = await connection.raw(query, productNameId === null ? [] : [productNameId]);
  const rows = result.rows || [];
  if (rows.length === 0) return [];
  const linkedRows = rows.filter((row) => row.warehouse_slot_id != null);
  const resourceState = legacyUsage ? null : await require("@/domains/warehouse/services/warehouseResourceService").sourceState(connection);
  const resourceAllocations = resourceState?.allocations || [];
  const variantConfigs = await loadProductTermMatchMap(connection, [...new Set(linkedRows.map((row) => row.product_name_id))]);
  const allocatedOrderCodes = new Set(resourceAllocations.map((a) => String(a.order_code || "").trim().toUpperCase()).filter(Boolean));

  const key = COLS.ACTIVATION_KEYS;
  const allocations = linkedRows.length === 0 ? [] : await connection(TABLES.ACTIVATION_KEYS)
    .where((query) => {
      query.whereIn(key.PACKAGE_PRODUCT_ID, linkedRows.map((row) => row.id));
      for (const row of linkedRows) query.orWhere((legacy) => legacy.whereNull(key.PACKAGE_PRODUCT_ID)
        .where(key.ACCOUNT_SLOT_ID, row.warehouse_slot_id).where(key.PRODUCT_NAME_ID, row.product_name_id));
    })
    .where(key.STATUS, "ACTIVATED")
    .where((query) => {
      query.where((standalone) => {
        standalone.whereNull(key.ID_ORDER).where(key.STATUS, "ACTIVATED")
          .where((expiry) => expiry.whereNull(key.EXPIRED_AT).orWhere(key.EXPIRED_AT, ">=", connection.fn.now()));
      }).orWhereExists(
        connection(TABLES.ORDER_LIST)
          .whereRaw("UPPER(BTRIM(??)) = UPPER(BTRIM(??))", [
            `${TABLES.ORDER_LIST}.${COLS.ORDER_LIST.ID_ORDER}`,
            `${TABLES.ACTIVATION_KEYS}.${key.ID_ORDER}`,
          ])
          .modify(excludeLegacyPurchases)
          .whereIn(COLS.ORDER_LIST.STATUS, [ORDER_STATUS.PAID, ORDER_STATUS.RENEW_REQUIRED, "Đã Thanh Toán", "Cần Gia Hạn"])
          .whereRaw("(?? IS NULL OR ??::date >= (NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date)", [
            COLS.ORDER_LIST.EXPIRED_AT, COLS.ORDER_LIST.EXPIRED_AT,
          ])
      );
    })
    .modify((query) => {
      if (resourceState) query.whereNotExists(connection(TABLES.WAREHOUSE_ALLOCATIONS)
        .where((ledger) => ledger.whereRaw('?? = ??', [`${TABLES.WAREHOUSE_ALLOCATIONS}.${COLS.WAREHOUSE_ALLOCATIONS.KEY_ID}`, `${TABLES.ACTIVATION_KEYS}.${key.ID}`])
          .orWhereRaw('UPPER(BTRIM(??)) = UPPER(BTRIM(??))', [`${TABLES.WAREHOUSE_ALLOCATIONS}.${COLS.WAREHOUSE_ALLOCATIONS.ORDER_CODE}`, `${TABLES.ACTIVATION_KEYS}.${key.ID_ORDER}`])));
    })
    .select(key.PACKAGE_PRODUCT_ID, key.ID_ORDER, key.ACCOUNT_SLOT_ID, key.PRODUCT_NAME_ID);

  const allocationsByPackage = new Map();
  const keyedOrderCodes = linkedRows.length ? new Set((await connection(TABLES.ACTIVATION_KEYS)
    .whereIn(key.PRODUCT_NAME_ID, [...new Set(linkedRows.map((row) => row.product_name_id))])
    .whereNotNull(key.ID_ORDER).pluck(key.ID_ORDER))
    .map((code) => String(code).trim().toUpperCase())) : new Set();
  for (const allocation of allocations) {
    const linkedPackage = linkedRows.find((row) =>
      (allocation[key.PACKAGE_PRODUCT_ID] == null || String(allocation[key.PACKAGE_PRODUCT_ID]) === String(row.id)) &&
      (String(allocation[key.ACCOUNT_SLOT_ID]) === String(row.warehouse_slot_id) ||
        (allocation[key.ACCOUNT_SLOT_ID] == null && String(allocation[key.PACKAGE_PRODUCT_ID]) === String(row.id))) &&
      String(allocation[key.PRODUCT_NAME_ID]) === String(row.product_name_id));
    if (!linkedPackage) continue;
    const id = String(linkedPackage.id);
    const list = allocationsByPackage.get(id) || [];
    list.push(allocation[key.ID_ORDER]);
    allocationsByPackage.set(id, list);
  }

  // Lọc chỉ các từ khóa tài khoản thực sự tồn tại trong danh sách gói để truy vấn có mục tiêu
  const targetAccounts = Array.from(
    new Set(
      linkedRows
        .map((r) => r.account_info && String(r.account_info).trim().toLowerCase())
        .filter((acc) => Boolean(acc) && !acc.startsWith("tài khoản kho #"))
    )
  );

  let ordersList = [];
  const linkedOrderCodes = [...new Set([...allocations.map((allocation) => allocation[key.ID_ORDER]),
    ...resourceAllocations.map((a) => a.order_code)].filter(Boolean).map((code) => String(code).trim().toUpperCase()))];
  if (targetAccounts.length > 0 || linkedOrderCodes.length > 0) {
    ordersList = await connection(TABLES.ORDER_LIST)
      .select("id", "id_order", "id_product", "customer", "contact", "information_order", "slot", "status", "expired_at", "cost", "supply_id")
      .whereIn("status", [
        ORDER_STATUS.PAID,
        ORDER_STATUS.RENEW_REQUIRED,
        "Đã Thanh Toán",
        "Cần Gia Hạn",
      ])
      .whereRaw("(expired_at IS NULL OR expired_at::date >= (NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date)")
      .modify(excludeLegacyPurchases)
      .whereRaw("LOWER(COALESCE(customer, '')) != 'mavryk'")
      .whereRaw("LOWER(COALESCE(status, '')) NOT LIKE '%nhập hàng%'")
      .where((builder) => {
        if (linkedOrderCodes.length) builder.orWhereIn(connection.raw("UPPER(BTRIM(??))", [COLS.ORDER_LIST.ID_ORDER]), linkedOrderCodes);
        targetAccounts.forEach((acc) => {
          builder.orWhereILike("information_order", `%${acc}%`);
          builder.orWhereRaw("CAST(slot AS TEXT) ILIKE ?", [`%${acc}%`]);
        });
      });

  }

  const todayStr = getVietnamDateString();
  const pkgIds = linkedRows.map((r) => Number(r.id)).filter(Boolean);

  let accumulatedMap = new Map();
  let todayLogMap = new Map();

  if (!usageOnly && pkgIds.length > 0) {
    try {
      const statsRows = await db(TABLES.PACKAGE_SLOT_DAILY_LOGS)
        .whereIn("package_product_id", pkgIds)
        .groupBy("package_product_id")
        .select(
          "package_product_id",
          db.raw("COALESCE(SUM(vacant_cost), 0)::numeric as total_vacant_cost")
        );
      accumulatedMap = new Map(
        statsRows.map((s) => [Number(s.package_product_id), Number(s.total_vacant_cost || 0)])
      );

      const todayRows = await db(TABLES.PACKAGE_SLOT_DAILY_LOGS)
        .where("log_date", todayStr)
        .whereIn("package_product_id", pkgIds)
        .select("package_product_id", "import_order_code", "cost_per_slot_day", "vacant_slots", "vacant_cost");
      todayLogMap = new Map(
        todayRows.map((t) => [Number(t.package_product_id), t])
      );
    } catch (logErr) {
      console.warn("[ProductService] Không thể tải thống kê package_slot_daily_logs:", logErr.message);
    }
  }

  // Lấy các đơn nhập hàng MAVN khớp theo tài khoản (cả đơn active hôm nay và đơn mới nhất)
  let mavnOrderByAccount = new Map();
  let latestMavnByAccount = new Map();
  if (!usageOnly && targetAccounts.length > 0) {
    try {
      const purchase = COLS.PURCHASE_ORDERS;
      const allMavnOrders = await connection(TABLES.PURCHASE_ORDERS)
        .whereIn(connection.raw("LOWER(BTRIM(??))", [purchase.ORDER_INFO]), targetAccounts)
        .andWhere(purchase.PURCHASE_COST, ">", 0)
        .andWhereRaw("LOWER(COALESCE(??, '')) NOT IN ('cancel', 'canceled', '\u0111\u00e3 h\u1ee7y')", [purchase.STATUS])
        .select({
          id_order: purchase.ORDER_CODE,
          cost: purchase.PURCHASE_COST,
          days: purchase.DAYS,
          information_order: purchase.ORDER_INFO,
          order_date: purchase.ORDER_DATE,
          expired_at: purchase.EXPIRED_AT,
        })
        .orderBy(purchase.ID, "desc");

      for (const ord of allMavnOrders) {
        const accKey = String(ord.information_order || "").trim().toLowerCase();
        if (accKey) {
          // 1. Lưu đơn MAVN mới nhất của tài khoản (để lấy hạn thực tế, giá vốn, mã đơn nhập)
          if (!latestMavnByAccount.has(accKey)) {
            latestMavnByAccount.set(accKey, ord);
          }

          // 2. Lưu đơn MAVN đang còn hiệu lực tại ngày hôm nay (để tính chi phí slot phát sinh hôm nay)
          const orderDateStr = ord.order_date ? getVietnamDateString(ord.order_date) : null;
          const expiredAtStr = ord.expired_at ? getVietnamDateString(ord.expired_at) : null;
          const isStarted = !orderDateStr || orderDateStr <= todayStr;
          const isNotExpired = !expiredAtStr || expiredAtStr >= todayStr;
          if (isStarted && isNotExpired && !mavnOrderByAccount.has(accKey)) {
            mavnOrderByAccount.set(accKey, ord);
          }
        }
      }
    } catch (mavnErr) {
      console.warn("[ProductService] Không thể tải danh sách đơn nhập MAVN:", mavnErr.message);
    }
  }

  const claimedImplicitOrders = new Set();
  return rows.map((r) => {
    if (r.warehouse_slot_id == null) {
      return {
        id: r.id,
        productName: r.product_name || "",
        productNameId: Number(r.product_name_id),
        category: r.category,
        requiresStorage: Boolean(r.category_requires_storage),
        name: r.product_name || `${r.category} #${r.id}`,
        accountInfo: r.account_info,
        storageAccountInfo: r.storage_account_info || null,
        storageTotal: r.storage_total || null,
        warehouseSlotId: null,
        usedSlots: null,
        totalSlots: Number(r.total_slots),
        supplier: r.supplier,
        costPrice: Number(r.cost_price),
        expiredAt: null,
        note: r.package_note || "",
        status: "unlinked",
      };
    }

      const ledger = resourceAllocations.filter((a) => String(a.package_product_id) === String(r.id));
      const ledgerOrderCodes = new Set(ledger.map((a) => String(a.order_code || "").trim().toUpperCase()).filter(Boolean));
      const packageOrderCodes = new Set([...ledger.map((a) => a.order_code), ...(allocationsByPackage.get(String(r.id)) || [])].filter(Boolean).map((code) => String(code).trim().toUpperCase()));
      const sourceTags = resourceState?.links.filter((t) => String(t.slot_id) === String(r.warehouse_slot_id)) || [];
    const matchingOrders = ordersList.filter((o) => {
      const orderCode = String(o.id_order || "").trim().toUpperCase();
      if (packageOrderCodes.has(orderCode)) return true;
      if (allocatedOrderCodes.has(orderCode)) return false;
      if (keyedOrderCodes.has(orderCode)) return false;
      if (!r.account_info) return false;

      // 1. Chỉ chấp nhận các đơn Đã Thanh Toán hoặc Cần Gia Hạn
      const statusUpper = String(o.status || "").trim().toUpperCase();
      const validStatuses = [
        ORDER_STATUS.PAID,
        ORDER_STATUS.RENEW_REQUIRED,
        "ĐÃ THANH TOÁN",
        "CẦN GIA HẠN",
      ];
      if (!validStatuses.includes(statusUpper)) return false;

      // 2. Tuyệt đối không khớp đơn nhập hàng MAVN, khách Mavryk hoặc đơn có trạng thái nhập hàng
      if (String(o.customer || "").trim().toLowerCase() === "mavryk") return false;
      if (String(o.status || "").toLowerCase().includes("nhập hàng")) return false;

      // 3. Tuyệt đối không khớp đơn đã hết hạn theo mốc ngày thực tế (YYYY-MM-DD, UTC+7)
      if (o.expired_at) {
        const expStr = getVietnamDateString(o.expired_at);
        if (expStr && expStr < todayStr) {
          return false;
        }
      }

      const termConfig = variantConfigs.get(`${r.product_name_id}:${o.id_product}`);
      if (!termConfig) return false;
      if (termConfig.tagId != null && sourceTags.length > 0 && !sourceTags.some((t) => String(t.id) === String(termConfig.tagId))) {
        return false;
      }

      const targetUser = r.account_info.toLowerCase();
      const claim = `${r.warehouse_slot_id}:${String(o.id_order).trim().toUpperCase()}`;
      if (claimedImplicitOrders.has(claim)) return false;
      const matches = matchesPackageOrderRule(r.match_rule, {
        matchesInfo: Boolean(o.information_order && o.information_order.toLowerCase().includes(targetUser)),
        matchesSlot: Boolean(o.slot && String(o.slot).toLowerCase().includes(targetUser)),
      });
      if (matches) claimedImplicitOrders.add(claim);
      return matches;
    });

    const totalSlots = parseInt(r.total_slots || 2, 10);
    const matchedCodes = new Set(matchingOrders.map((order) => String(order.id_order).trim().toUpperCase()));
    const assignedCodes = new Set();
    let standaloneKeys = 0;
    for (const orderCode of allocationsByPackage.get(String(r.id)) || []) {
      if (orderCode) assignedCodes.add(String(orderCode).trim().toUpperCase());
      else standaloneKeys += 1;
    }
    const implicitMatchedSlots = matchingOrders.reduce((sum, ord) => {
      const code = String(ord.id_order || "").trim().toUpperCase();
      if (ledgerOrderCodes.has(code) || assignedCodes.has(code)) return sum;
      const cfg = variantConfigs.get(`${r.product_name_id}:${ord.id_product}`);
      return sum + Number(cfg?.slots || 1);
    }, 0);
    const usedSlots = resourceState
      ? ledger.reduce((sum, a) => sum + Number(a.slots), 0) + implicitMatchedSlots + assignedCodes.size + standaloneKeys
      : new Set([...matchedCodes, ...assignedCodes]).size + standaloneKeys;
    if (usageOnly) return { packageProductId: Number(r.id), warehouseSlotId: Number(r.warehouse_slot_id), usedSlots, totalSlots };

    const slotAssignments = matchingOrders.map((ord, idx) => {
      const config = variantConfigs.get(`${r.product_name_id}:${ord.id_product}`);
      const snapshot = ledger.find((a) => String(a.order_code).toUpperCase() === String(ord.id_order).toUpperCase());
      const nonResourceConfigured = Boolean(config?.hasRule && !config?.managesResource);
      const capacity = snapshot
        ? (snapshot.unit === "GB" ? Number(snapshot.amount || 0) : 0)
        : (config?.capacityGb ?? (nonResourceConfigured ? 0 : null));
      const capacityMissing = Boolean(r.storage_total) && capacity == null && !nonResourceConfigured;

      const targetUser = r.account_info ? String(r.account_info).trim().toLowerCase() : "";
      const isMatchedBySlot = Boolean(ord.slot && String(ord.slot).toLowerCase().includes(targetUser));

      // Chỉ đạo tối cao của Master:
      // Nếu match đơn hàng với cột slot thì lấy ở đây là information, và ngược lại
      let resolvedSlotLabel = `Slot ${idx + 1}`;
      if (isMatchedBySlot) {
        resolvedSlotLabel = ord.information_order || ord.slot || `Slot ${idx + 1}`;
      } else {
        resolvedSlotLabel = ord.slot || ord.information_order || `Slot ${idx + 1}`;
      }

      return {
        slotNumber: idx + 1,
        orderCode: ord.id_order || `ĐƠN #${ord.id}`,
        variantId: ord.id_product,
        customerName: ord.customer || "",
        customerContact: ord.contact || "",
        informationOrder: ord.information_order || "",
        orderSlot: ord.slot || "",
        matchedBy: isMatchedBySlot ? "slot" : "information",
        slotLabel: resolvedSlotLabel,
        capacity,
        capacityMissing,
      };
    });

    const sourceResources = sourceTags.filter((t) => t.kind === "resource").map((t) => {
      const used = resourceAllocations.filter((a) => String(a.source_id) === String(r.warehouse_slot_id)
        && a.resource_key === t.resource_key && a.unit === t.unit).reduce((sum, a) => sum + Number(a.amount || 0), 0);
      return { key: t.resource_key, unit: t.unit, total: Number(t.value), used, remaining: Number(t.value) - used };
    });
    const gbResource = sourceResources.find((t) => t.unit === "GB");
    const capacityLimit = resourceState ? gbResource?.total ?? null : r.storage_total ? parseInt(r.storage_total, 10) : null;
    let capacityUsed = 0;
    if (capacityLimit && capacityLimit > 0) {
      capacityUsed = slotAssignments.reduce((acc, s) => acc + (s.capacity || 0), 0);
    }
    if (resourceState && gbResource) {
      const implicitCapacity = slotAssignments.reduce((acc, s) => {
        const code = String(s.orderCode || "").trim().toUpperCase();
        return ledgerOrderCodes.has(code) ? acc : acc + (s.capacity || 0);
      }, 0);
      capacityUsed = gbResource.used + implicitCapacity;
    }
    const remainingCapacity = capacityLimit && capacityLimit > 0 ? Math.max(0, capacityLimit - capacityUsed) : null;

        const targetUser = r.account_info ? String(r.account_info).trim().toLowerCase() : "";
        const activeMavn = mavnOrderByAccount.get(targetUser) || null;
        const latestMavn = latestMavnByAccount.get(targetUser) || null;
        const effectiveMavn = activeMavn || latestMavn;
        const todayLog = todayLogMap.get(Number(r.id)) || null;

        // Gói có đơn nhập MAVN: lấy mã đơn từ log hôm nay hoặc đơn active hoặc đơn MAVN gần nhất
        const importOrderCode = todayLog?.import_order_code || activeMavn?.id_order || latestMavn?.id_order || null;
        const hasMavnOrder = Boolean(importOrderCode);

        const costPrice = hasMavnOrder
          ? Number(effectiveMavn?.cost || r.cost_price || 0)
          : parseFloat(r.cost_price || 0);

        const importDays = hasMavnOrder ? Math.max(1, Number(effectiveMavn?.days || 30)) : 30;

        let costPerSlotDay = 0;
        let todayVacantCost = 0;

        // Chỉ tính chi phí slot phát sinh hôm nay nếu đơn MAVN đang còn active
        if (activeMavn && totalSlots > 0 && costPrice > 0) {
          costPerSlotDay = todayLog?.cost_per_slot_day !== undefined
            ? Number(todayLog.cost_per_slot_day)
            : Math.round((costPrice / (totalSlots * importDays)) * 100) / 100;

          const vacantSlots = Math.max(0, totalSlots - usedSlots);
          todayVacantCost = todayLog?.vacant_cost !== undefined
            ? Number(todayLog.vacant_cost)
            : Math.round(vacantSlots * costPerSlotDay * 100) / 100;
        }

        const famAuthenticated = Boolean(r.session_is_authenticated) || String(r.session_auth_state || "").toUpperCase() === "AUTHENTICATED" || Boolean(r.fam_authenticated);
        const storageSlotAuthenticated = Boolean(r.storage_session_is_authenticated) || String(r.storage_session_auth_state || "").toUpperCase() === "AUTHENTICATED";
        const storageAuthenticated = Boolean(r.storage_account_id) && (storageSlotAuthenticated || Boolean(r.storage_authenticated));
        const checkAccountId = famAuthenticated
          ? (r.account_id ? Number(r.account_id) : null)
          : (storageAuthenticated ? Number(r.storage_account_id) : (r.account_id ? Number(r.account_id) : (r.storage_account_id ? Number(r.storage_account_id) : null)));
        const checkAccountEmail = famAuthenticated
          ? (r.account_info || null)
          : (storageAuthenticated ? (r.storage_account_info || null) : (r.account_info || r.storage_account_info || null));
        const checkAccountSource = famAuthenticated ? "family" : (storageAuthenticated ? "storage" : null);

        return {
          id: r.id,
          accountId: r.account_id ? Number(r.account_id) : null,
          storageAccountId: r.storage_account_id ? Number(r.storage_account_id) : null,
          storageSlotId: r.storage_slot_id ? Number(r.storage_slot_id) : null,
          checkAccountId,
          checkAccountEmail,
          checkAccountSource,
          famAuthenticated,
          storageAuthenticated,
          isAuthenticated: famAuthenticated || storageAuthenticated,
          productName: r.product_name || "",
          productNameId: Number(r.product_name_id),
          category: r.category || r.product_name || "Khác",
          requiresStorage: Boolean(r.category_requires_storage),
          name: r.product_name || (r.category ? `${r.category} #${r.id}` : `Gói #${r.id}`),
          accountInfo: r.account_info,
          variantTags: r.variant_tags,
          tagIds: sourceTags.map((t) => t.id),
          resources: sourceResources,
          password: decryptIfEncrypted(r.password) || null,
          twoFa: decryptIfEncrypted(r.two_fa) || null,
          backupEmail: r.backup_email || null,
          storageAccountInfo: r.storage_account_info || null,
          storagePassword: decryptIfEncrypted(r.storage_password) || null,
          storageTwoFa: decryptIfEncrypted(r.storage_two_fa) || null,
          storageBackupEmail: r.storage_backup_email || null,
          storageTotal: resourceState ? (capacityLimit == null ? null : String(capacityLimit)) : r.storage_total || null,
          capacityLimit: capacityLimit || null,
          capacityUsed: capacityLimit ? capacityUsed : null,
          capacityIncomplete: Boolean(capacityLimit) && slotAssignments.some((assignment) => assignment.capacityMissing),
          remainingCapacity: capacityLimit ? remainingCapacity : null,
          usedSlots,
          warehouseSlotId: Number(r.warehouse_slot_id),
          providerKey: r.provider_key || null,
          providerBySlot: r.provider_by_slot,
          otpEnabled: Boolean(r.otp_enabled),
          totalSlots,
          supplier: r.supplier,
          costPrice,
          expiredAt: r.warehouse_expired_at ? getVietnamDateString(r.warehouse_expired_at) : null,
          note: r.package_note || "",
          matchRule: r.match_rule || "information",
          status: usedSlots >= totalSlots ? "expired" : usedSlots > 0 ? "warning" : "active",
          slotAssignments,
          costPerSlotDay,
          vacantSlots: Math.max(0, totalSlots - usedSlots),
          todayVacantCost,
          totalAccumulatedVacantCost: Number(accumulatedMap.get(Number(r.id)) || 0),
          importOrderCode,
        };
  });
};

/**
 * Lấy danh mục các Loại Gói từ warehouse.product_names (lọc is_package = true)
 * Bao gồm cờ requires_storage và liên kết product_id với business.product
 */
const getPackageCategories = async () => {
  // 1. Tìm các loại gói đang có trong kho gói warehouse.package_products
  const usedPnRows = await db(TABLES.PACKAGE_PRODUCT).distinct("product_name_id");
  const usedPnIds = usedPnRows
    .map((r) => Number(r.product_name_id))
    .filter((id) => Number.isInteger(id) && id > 0);

  // 2. Chỉ lấy các bản ghi có is_package = true hoặc đang có gói trong kho
  let query = db(TABLES.PRODUCT_NAMES).where("is_package", true);
  if (usedPnIds.length > 0) {
    query = query.orWhereIn("id", usedPnIds);
  }

  const categories = await query.orderBy("name", "asc");

  // 3. Tự động đồng bộ cờ is_package = true và liên kết product_id từ business.product
  const sysProducts = await db(TABLES.PRODUCT).select("id", "package_name");
  const normalize = (str) => String(str || "").toLowerCase().replace(/[\s\-_]+/g, "");

  for (const cat of categories) {
    let shouldUpdate = false;
    const updateData = {};

    if (!cat.is_package) {
      updateData.is_package = true;
      cat.is_package = true;
      shouldUpdate = true;
    }

    if (!cat.product_id) {
      const normCatName = normalize(cat.name);
      const matchedProd = sysProducts.find((p) => {
        const normP = normalize(p.package_name);
        return normP === normCatName || normP.includes(normCatName) || normCatName.includes(normP);
      });
      if (matchedProd) {
        updateData.product_id = matchedProd.id;
        cat.product_id = matchedProd.id;
        shouldUpdate = true;
      }
    }

    if (shouldUpdate) {
      await db(TABLES.PRODUCT_NAMES).where("id", cat.id).update(updateData);
    }
  }

  return categories.map((c) => ({
    id: c.id,
    productId: c.product_id ? Number(c.product_id) : null,
    name: c.name,
    isPackage: true,
    requiresStorage: Boolean(c.requires_storage),
  }));
};

async function syncDisabledStorageForCategoryInTrx(trx, categoryRow) {
  if (!categoryRow?.id) return;
  const N = COLS.PRODUCT_NAMES;
  const C = COLS.PACKAGE_VARIANT_CONFIGS;

  let affectedIds = [categoryRow[N.ID]];
  if (categoryRow[N.PRODUCT_ID]) {
    const siblingRows = await trx(TABLES.PRODUCT_NAMES)
      .where(N.PRODUCT_ID, categoryRow[N.PRODUCT_ID])
      .select(N.ID);
    const siblingIds = siblingRows.map((row) => row[N.ID]);
    if (siblingIds.length > 0) {
      affectedIds = [...new Set([...affectedIds, ...siblingIds])];
      await trx(TABLES.PRODUCT_NAMES)
        .whereIn(N.ID, siblingIds)
        .where(N.REQUIRES_STORAGE, true)
        .update({
          [N.REQUIRES_STORAGE]: false,
          [N.UPDATED_AT]: trx.fn.now(),
        });
    }
  }

  await trx(TABLES.PACKAGE_VARIANT_CONFIGS)
    .whereIn(C.PRODUCT_NAME_ID, affectedIds)
    .whereNotNull(C.CAPACITY_GB)
    .update({
      [C.CAPACITY_GB]: null,
      [C.UPDATED_AT]: trx.fn.now(),
    });
}

/**
 * Tạo mới hoặc cập nhật Loại Gói (đánh dấu is_package = true, requires_storage, và liên kết product_id)
 */
const createPackageCategory = async ({ name, requiresStorage = false }) => withTransaction(async (trx) => {
  const trimmedName = (name || "").trim();
  if (!trimmedName) {
    throw new Error("Tên loại gói không được để trống!");
  }

  // Tự động tìm product_id từ business.product
  const normalize = (str) => String(str || "").toLowerCase().replace(/[\s\-_]+/g, "");
  const normName = normalize(trimmedName);
  const sysProducts = await trx(TABLES.PRODUCT).select("id", "package_name");
  const matchedProd = sysProducts.find((p) => {
    const normP = normalize(p.package_name);
    return normP === normName || normP.includes(normName) || normName.includes(normP);
  });
  const linkedProductId = matchedProd ? matchedProd.id : null;

  const existing = await trx(TABLES.PRODUCT_NAMES)
    .whereRaw("LOWER(name) = ?", [trimmedName.toLowerCase()])
    .first();

  if (existing) {
    const updateData = {
      is_package: true,
      requires_storage: Boolean(requiresStorage),
      updated_at: trx.fn.now(),
    };
    if (linkedProductId && !existing.product_id) {
      updateData.product_id = linkedProductId;
    }

    const [updated] = await trx(TABLES.PRODUCT_NAMES)
      .where("id", existing.id)
      .update(updateData)
      .returning("*");

    if (!Boolean(updated.requires_storage)) {
      await syncDisabledStorageForCategoryInTrx(trx, updated);
    }

    const result = {
      id: updated.id,
      productId: updated.product_id ? Number(updated.product_id) : null,
      name: updated.name,
      isPackage: Boolean(updated.is_package),
      requiresStorage: Boolean(updated.requires_storage),
    };
    await publishEventInTrx(trx, { eventName: EVENTS.PACKAGE_CATEGORY_CREATED, aggregateType: "PRODUCT", aggregateId: result.id, source: "PRODUCT", payload: result });
    return result;
  }

  const [inserted] = await trx(TABLES.PRODUCT_NAMES)
    .insert({
      name: trimmedName,
      is_package: true,
      requires_storage: Boolean(requiresStorage),
      product_id: linkedProductId,
    })
    .returning("*");

  const result = {
    id: inserted.id,
    productId: inserted.product_id ? Number(inserted.product_id) : null,
    name: inserted.name,
    isPackage: Boolean(inserted.is_package),
    requiresStorage: Boolean(inserted.requires_storage),
  };
  await publishEventInTrx(trx, { eventName: EVENTS.PACKAGE_CATEGORY_CREATED, aggregateType: "PRODUCT", aggregateId: result.id, source: "PRODUCT", payload: result });
  return result;
});

/**
 * Cập nhật tên Loại Gói và cờ requires_storage trong warehouse.product_names
 */
const updatePackageCategory = async ({ oldName, newName, requiresStorage }) => withTransaction(async (trx) => {
  const trimmedNew = (newName || oldName || "").trim();
  const trimmedOld = (oldName || "").trim();
  if (!trimmedNew) throw new Error("Tên loại gói mới không được để trống!");
  if (!trimmedOld) throw new Error("Tên loại gói cũ không hợp lệ!");

  const existing = await trx(TABLES.PRODUCT_NAMES)
    .whereRaw("LOWER(name) = ?", [trimmedOld.toLowerCase()])
    .first();

  if (!existing) {
    throw new Error(`Không tìm thấy loại gói '${trimmedOld}'`);
  }

  const updateFields = {
    name: trimmedNew,
    is_package: true,
    updated_at: trx.fn.now(),
  };
  if (requiresStorage !== undefined) {
    updateFields.requires_storage = Boolean(requiresStorage);
  }

  // Tự động cập nhật product_id nếu đổi tên sang sản phẩm khác
  if (trimmedNew.toLowerCase() !== trimmedOld.toLowerCase()) {
    const normalize = (str) => String(str || "").toLowerCase().replace(/[\s\-_]+/g, "");
    const normNew = normalize(trimmedNew);
    const sysProducts = await trx(TABLES.PRODUCT).select("id", "package_name");
    const matchedProd = sysProducts.find((p) => {
      const normP = normalize(p.package_name);
      return normP === normNew || normP.includes(normNew) || normNew.includes(normP);
    });
    if (matchedProd) {
      updateFields.product_id = matchedProd.id;
    }
  }

  const [updated] = await trx(TABLES.PRODUCT_NAMES)
    .where("id", existing.id)
    .update(updateFields)
    .returning("*");

  if (requiresStorage !== undefined && !Boolean(updated.requires_storage)) {
    await syncDisabledStorageForCategoryInTrx(trx, updated);
  }

  const result = {
    id: updated.id,
    productId: updated.product_id ? Number(updated.product_id) : null,
    name: updated.name,
    isPackage: Boolean(updated.is_package),
    requiresStorage: Boolean(updated.requires_storage),
  };

  await publishEventInTrx(trx, { eventName: EVENTS.PACKAGE_CATEGORY_UPDATED, aggregateType: "PRODUCT", aggregateId: result.id, source: "PRODUCT", payload: result });

  return result;
});

/**
 * Xóa mềm Loại Gói (đặt is_package = false)
 */
const deletePackageCategory = async (nameOrId) => withTransaction(async (trx) => {
  if (!nameOrId) throw new Error("ID hoặc Tên loại gói không được để trống!");

  let query = trx(TABLES.PRODUCT_NAMES);
  if (!isNaN(Number(nameOrId))) {
    query = query.where("id", Number(nameOrId));
  } else {
    query = query.whereRaw("LOWER(name) = ?", [String(nameOrId).trim().toLowerCase()]);
  }

  const existing = await query.first();
  if (!existing) {
    throw new Error(`Không tìm thấy loại gói '${nameOrId}'!`);
  }

  const [updated] = await trx(TABLES.PRODUCT_NAMES)
    .where("id", existing.id)
    .update({
      is_package: false,
      updated_at: trx.fn.now(),
    })
    .returning("*");

  const result = {
    success: true,
    id: updated.id,
    name: updated.name,
    isPackage: false,
  };

  await publishEventInTrx(trx, { eventName: EVENTS.PACKAGE_CATEGORY_DELETED, aggregateType: "PRODUCT", aggregateId: result.id, source: "PRODUCT", payload: result });

  return result;
});

/**
 * Helper tìm hoặc tạo tài khoản kho trong warehouse.accounts
 */
const findOrCreateAccount = async (query, accountUsername) => {
  const trimmed = (accountUsername || "").trim();
  if (!trimmed) return null;

  const existing = await query(TABLES.PRODUCT_KEYS)
    .whereRaw("LOWER(account_username) = ?", [trimmed.toLowerCase()])
    .first();

  if (existing) return existing;

  const [created] = await query(TABLES.PRODUCT_KEYS)
    .insert({
      account_username: trimmed,
      created_at: query.fn.now(),
      updated_at: query.fn.now(),
    })
    .returning("*");

  return created;
};

/**
 * Thêm mới Gói Sản Phẩm (Kho Gói Sản Phẩm)
 * Hỗ trợ tài khoản gốc (account_id) và tài khoản liên kết (storage_account_id / storage_total)
 */
const createPackageProduct = async (payload) => withTransaction(async (trx) => {
  const {
    name,
    category,
    accountInfo,
    accountUsername,
    storageAccountInfo,
    storageAccountUsername,
    storageTotal,
    supplier = "Mavryk",
    costPrice = 0,
    totalSlots = 2,
    note = "",
  } = payload;

  const mainAccUser = accountUsername || accountInfo;
  if (!mainAccUser || !mainAccUser.trim()) {
    throw new Error("Thông tin tài khoản gốc không được để trống!");
  }

  const catName = (category || name || "").trim();
  if (!catName) {
    throw new Error("Loại gói sản phẩm không được để trống!");
  }

  // 1. Tìm hoặc tạo product_name_id trong warehouse.product_names
  let pnRecord = await trx(TABLES.PRODUCT_NAMES)
    .whereRaw("LOWER(name) = ?", [catName.toLowerCase()])
    .first();

  if (!pnRecord) {
    const [createdPn] = await trx(TABLES.PRODUCT_NAMES)
      .insert({
        name: catName,
        is_package: true,
        requires_storage: Boolean(storageAccountUsername || storageAccountInfo),
      })
      .returning("*");
    pnRecord = createdPn;
  }

  // 2. Tìm hoặc tạo Tài khoản gốc trong warehouse.accounts
  const mainAccount = await findOrCreateAccount(trx, mainAccUser);
  const storageAccUser = storageAccountUsername || storageAccountInfo;
  const storageAccount = storageAccUser && storageAccUser.trim()
    ? await findOrCreateAccount(trx, storageAccUser) : null;
  const warehouseSlot = await requirePackageSlot(trx, mainAccount.id, pnRecord.id, payload.accountSlotId, true, storageAccount?.id);
  const providerBySlot = payload.providerBySlot === undefined ? null : validateProviderBySlot(payload.providerBySlot, pnRecord.name);

  if (payload.providerKey !== undefined) {
    const pKey = payload.providerKey ? String(payload.providerKey).trim() : null;
    await trx(TABLES.ACCOUNT_SLOTS).where(COLS.ACCOUNT_SLOTS.ID, warehouseSlot.id).update({
      [COLS.ACCOUNT_SLOTS.PROVIDER_KEY]: pKey,
      [COLS.ACCOUNT_SLOTS.OTP_ENABLED]: Boolean(pKey),
      [COLS.ACCOUNT_SLOTS.UPDATED_AT]: trx.fn.now(),
    });
  }

  // 4. Insert vào warehouse.package_products
  const [inserted] = await trx(TABLES.PACKAGE_PRODUCT)
    .insert({
      product_name_id: pnRecord.id,
      account_id: mainAccount.id,
      [COLS.PACKAGE_PRODUCT.ACCOUNT_SLOT_ID]: warehouseSlot.id,
      [COLS.PACKAGE_PRODUCT.PROVIDER_BY_SLOT]: providerBySlot,
      supplier: supplier || "Mavryk",
      cost: parseFloat(costPrice || 0),
      slot: parseInt(totalSlots || 2, 10),
      package_note: note || null,
      storage_account_id: storageAccount ? storageAccount.id : null,
      storage_total: null,
      match_rule: payload.matchRule || "information",
      created_at: trx.fn.now(),
      updated_at: trx.fn.now(),
    })
    .returning("*");

  const resultItem = {
    id: inserted.id,
    productName: pnRecord.name,
    category: pnRecord.name,
    requiresStorage: Boolean(pnRecord.requires_storage),
    name: name || pnRecord.name,
    accountInfo: mainAccount.account_username,
    storageAccountInfo: storageAccount ? storageAccount.account_username : null,
    storageTotal: inserted.storage_total || null,
    providerKey: payload.providerKey !== undefined ? (payload.providerKey ? String(payload.providerKey).trim() : null) : (warehouseSlot.provider_key || null),
    providerBySlot,
    usedSlots: 0,
    totalSlots: inserted.slot,
    supplier: inserted.supplier,
    costPrice: parseFloat(inserted.cost || 0),
    expiredAt: payload.expiredAt || null,
    note: inserted.package_note || "",
    matchRule: inserted.match_rule || "information",
    status: "active",
    slotAssignments: [],
  };

  await publishEventInTrx(trx, { eventName: EVENTS.PACKAGE_PRODUCT_CREATED, aggregateType: "PRODUCT", aggregateId: resultItem.id, source: "PRODUCT", payload: resultItem });
  return resultItem;
});

/**
 * Cập nhật Gói Sản Phẩm trong warehouse.package_products
 */
const updatePackageProduct = async (id, payload) => withTransaction(async (trx) => {
  const pkgId = parseInt(id, 10);
  if (!pkgId) throw new Error("ID gói không hợp lệ!");

  const existing = await trx(TABLES.PACKAGE_PRODUCT).where("id", pkgId).first();
  if (!existing) throw new Error(`Không tìm thấy gói sản phẩm #${pkgId}`);

  const {
    name,
    category,
    accountInfo,
    accountUsername,
    storageAccountInfo,
    storageAccountUsername,
    storageTotal,
    matchRule,
    supplier,
    costPrice,
    totalSlots,
    note,
  } = payload;

  const updateFields = {
    updated_at: trx.fn.now(),
  };

  let targetPnRecord = null;
  if (category) {
    targetPnRecord = await trx(TABLES.PRODUCT_NAMES)
      .whereRaw("LOWER(name) = ?", [category.trim().toLowerCase()])
      .first();
    if (!targetPnRecord) {
      const [created] = await trx(TABLES.PRODUCT_NAMES)
        .insert({ name: category.trim(), is_package: true })
        .returning("*");
      targetPnRecord = created;
    }
    updateFields.product_name_id = targetPnRecord.id;
  }

  const { lockAssignmentProductsInTrx, syncWarehouseAssignmentsInTrx } = require("@/domains/warehouse/services/warehouseAssignmentSyncService");
  await lockAssignmentProductsInTrx(trx, [existing.product_name_id, targetPnRecord?.id]);
  const currentIdentity = await trx(TABLES.PACKAGE_PRODUCT).where(COLS.PACKAGE_PRODUCT.ID, pkgId).first();
  if (!currentIdentity || Number(currentIdentity.product_name_id) !== Number(existing.product_name_id) ||
      Number(currentIdentity.account_id) !== Number(existing.account_id) ||
      Number(currentIdentity.storage_account_id) !== Number(existing.storage_account_id) ||
      Number(currentIdentity[COLS.PACKAGE_PRODUCT.ACCOUNT_SLOT_ID]) !== Number(existing[COLS.PACKAGE_PRODUCT.ACCOUNT_SLOT_ID])) {
    throw new Error("Liên kết gói đã thay đổi. Vui lòng thử lại.");
  }
  const mainAccUser = accountUsername || accountInfo;
  if (mainAccUser && mainAccUser.trim()) {
    const mainAcc = await findOrCreateAccount(trx, mainAccUser);
    updateFields.account_id = mainAcc.id;
  }

  const storageAccUser = storageAccountUsername !== undefined ? storageAccountUsername : storageAccountInfo;
  if (storageAccUser !== undefined) {
    if (storageAccUser && storageAccUser.trim()) {
      const storageAcc = await findOrCreateAccount(trx, storageAccUser);
      updateFields.storage_account_id = storageAcc.id;
    } else {
      updateFields.storage_account_id = null;
    }
  }

  if (matchRule !== undefined) updateFields.match_rule = matchRule || "information";
  if (supplier !== undefined) updateFields.supplier = supplier;
  if (costPrice !== undefined) updateFields.cost = parseFloat(costPrice || 0);
  if (totalSlots !== undefined) updateFields.slot = parseInt(totalSlots, 10);
  if (note !== undefined) updateFields.package_note = note;

  const nextAccountId = updateFields.account_id ?? existing.account_id;
  const nextNameId = updateFields.product_name_id ?? existing.product_name_id;
  const providerColumn = COLS.PACKAGE_PRODUCT.PROVIDER_BY_SLOT;
  if (payload.providerBySlot !== undefined || Number(nextNameId) !== Number(existing.product_name_id)) {
    const productName = targetPnRecord || await trx(TABLES.PRODUCT_NAMES)
      .where(COLS.PRODUCT_NAMES.ID, nextNameId).first(COLS.PRODUCT_NAMES.NAME);
    updateFields[providerColumn] = validateProviderBySlot(
      payload.providerBySlot === undefined ? (existing[providerColumn] || {}) : payload.providerBySlot,
      productName?.[COLS.PRODUCT_NAMES.NAME]
    );
  }
  const nextStorageAccountId = Object.hasOwn(updateFields, "storage_account_id")
    ? updateFields.storage_account_id : existing.storage_account_id;
  const sameIdentity = Number(nextStorageAccountId) === Number(existing.storage_account_id)
    && Number(nextAccountId) === Number(existing.account_id)
    && Number(nextNameId) === Number(existing.product_name_id);
  const warehouseSlot = await requirePackageSlot(trx, nextAccountId, nextNameId,
    payload.accountSlotId || (sameIdentity ? existing[COLS.PACKAGE_PRODUCT.ACCOUNT_SLOT_ID] : null), false, nextStorageAccountId);
  updateFields[COLS.PACKAGE_PRODUCT.ACCOUNT_SLOT_ID] = warehouseSlot.id;
  const usage = (await getPackageProducts({ connection: trx, productNameId: existing.product_name_id, usageOnly: true }))
    .find((item) => Number(item.packageProductId) === pkgId);
  const usedSlots = usage?.usedSlots || 0;
  const nextCapacity = updateFields.slot ?? existing.slot;
  if (!Number.isInteger(Number(nextCapacity)) || Number(nextCapacity) < 1 || Number(nextCapacity) < usedSlots) {
    throw new Error("Sức chứa gói không được nhỏ hơn số khách đang sử dụng.");
  }
  if (usedSlots && Number(nextNameId) !== Number(existing.product_name_id)) {
    throw new Error("Không thể đổi sản phẩm của gói đang có khách sử dụng.");
  }
  if (usedSlots && Number(warehouseSlot.id) !== Number(existing[COLS.PACKAGE_PRODUCT.ACCOUNT_SLOT_ID])) {
    const { sourceTags } = require("@/domains/warehouse/services/warehouseResourceService");
    const oldTags = await sourceTags(trx, existing[COLS.PACKAGE_PRODUCT.ACCOUNT_SLOT_ID]);
    const nextTags = await sourceTags(trx, warehouseSlot.id);
    if (oldTags.filter((tag) => tag.kind === "service").some((tag) => !nextTags.some((next) => String(next.id) === String(tag.id))))
      throw new Error("Dịch vụ đích phải giữ các tag dịch vụ của khách đang sử dụng.");
  }
  if (Number(warehouseSlot.id) !== Number(existing[COLS.PACKAGE_PRODUCT.ACCOUNT_SLOT_ID])) {
    const sibling = await trx(TABLES.PACKAGE_PRODUCT)
      .where(COLS.PACKAGE_PRODUCT.ACCOUNT_SLOT_ID, warehouseSlot.id)
      .whereNot(COLS.PACKAGE_PRODUCT.ID, pkgId).first(COLS.PACKAGE_PRODUCT.ID);
    if (sibling) throw new Error("Dịch vụ đích đã được liên kết với gói khác.");
    await require("@/domains/warehouse/services/warehouseAllocationService").movePackageSourceInTrx(trx, pkgId, warehouseSlot.id);
  }
  const targetAccount = await trx(TABLES.PRODUCT_KEYS).where(COLS.ACCOUNTS.ID, nextAccountId).first();
  await syncWarehouseAssignmentsInTrx(trx, {
    slotIds: [existing[COLS.PACKAGE_PRODUCT.ACCOUNT_SLOT_ID]], packageId: pkgId,
    productNameId: existing.product_name_id, targetSlotId: warehouseSlot.id,
    targetAccountUsername: targetAccount[COLS.ACCOUNTS.ACCOUNT_USERNAME],
  });
  await trx(TABLES.PACKAGE_PRODUCT).where(COLS.PACKAGE_PRODUCT.ID, pkgId).forUpdate().first();
  await trx(TABLES.ACCOUNT_SLOTS).where(COLS.ACCOUNT_SLOTS.ID, warehouseSlot.id).forUpdate().first();


  if (payload.providerKey !== undefined) {
    const pKey = payload.providerKey ? String(payload.providerKey).trim() : null;
    await trx(TABLES.ACCOUNT_SLOTS).where(COLS.ACCOUNT_SLOTS.ID, warehouseSlot.id).update({
      [COLS.ACCOUNT_SLOTS.PROVIDER_KEY]: pKey,
      [COLS.ACCOUNT_SLOTS.OTP_ENABLED]: Boolean(pKey),
      [COLS.ACCOUNT_SLOTS.UPDATED_AT]: trx.fn.now(),
    });
  }

  const [updated] = await trx(TABLES.PACKAGE_PRODUCT)
    .where("id", pkgId)
    .update(updateFields)
    .returning("*");

  const mainAcc = await trx(TABLES.PRODUCT_KEYS).where("id", updated.account_id).first();
  const storageAcc = updated.storage_account_id
    ? await trx(TABLES.PRODUCT_KEYS).where("id", updated.storage_account_id).first()
    : null;
  const pn = await trx(TABLES.PRODUCT_NAMES).where("id", updated.product_name_id).first();

  const resultItem = {
    id: updated.id,
    productName: pn ? pn.name : "",
    category: pn ? pn.name : category || "Khác",
    requiresStorage: Boolean(pn?.requires_storage),
    name: name || (pn ? pn.name : `Gói #${updated.id}`),
    accountInfo: mainAcc ? mainAcc.account_username : "",
    storageAccountInfo: storageAcc ? storageAcc.account_username : null,
    storageTotal: updated.storage_total || null,
    providerKey: payload.providerKey !== undefined ? (payload.providerKey ? String(payload.providerKey).trim() : null) : (warehouseSlot.provider_key || null),
    providerBySlot: updated[providerColumn],
    usedSlots,
    totalSlots: updated.slot,
    supplier: updated.supplier,
    costPrice: parseFloat(updated.cost || 0),
    expiredAt: payload.expiredAt || null,
    note: updated.package_note || "",
    matchRule: updated.match_rule || "information",
    status: usedSlots >= updated.slot ? "expired" : "active",
  };

  await publishEventInTrx(trx, { eventName: EVENTS.PACKAGE_PRODUCT_UPDATED, aggregateType: "PRODUCT", aggregateId: resultItem.id, source: "PRODUCT", payload: resultItem });
  return resultItem;
});

/**
 * Xóa Gói Sản Phẩm khỏi warehouse.package_products
 */
const deletePackageProduct = async (id, connection) => {
  const pkgId = parseInt(id, 10);
  if (!pkgId) throw new Error("ID gói không hợp lệ!");

  const remove = async (trx) => {
    const { lockAssignmentProductsInTrx } = require("@/domains/warehouse/services/warehouseAssignmentSyncService");
    const identity = await trx(TABLES.PACKAGE_PRODUCT).where(COLS.PACKAGE_PRODUCT.ID, pkgId).first();
    if (!identity) throw new Error(`Không tìm thấy gói sản phẩm #${pkgId}`);
    await lockAssignmentProductsInTrx(trx, [identity[COLS.PACKAGE_PRODUCT.PRODUCT_NAME_ID]]);
    const current = await trx(TABLES.PACKAGE_PRODUCT).where(COLS.PACKAGE_PRODUCT.ID, pkgId).first();
    if (!current || String(current[COLS.PACKAGE_PRODUCT.PRODUCT_NAME_ID]) !== String(identity[COLS.PACKAGE_PRODUCT.PRODUCT_NAME_ID])) {
      throw new Error("Liên kết gói đã thay đổi. Vui lòng thử lại.");
    }
    const deleted = await trx(TABLES.PACKAGE_PRODUCT).where(COLS.PACKAGE_PRODUCT.ID, pkgId).del();
    if (!deleted) throw new Error(`Không tìm thấy gói sản phẩm #${pkgId}`);

    const result = {
      success: true,
      id: pkgId,
    };

    await publishEventInTrx(trx, { eventName: EVENTS.PACKAGE_PRODUCT_DELETED, aggregateType: "PRODUCT", aggregateId: result.id, source: "PRODUCT", payload: result });
    return result;
  };

  return connection ? remove(connection) : withTransaction(remove);
};

/**
 * Lấy toàn bộ danh sách tên sản phẩm trong bảng Master Catalog (warehouse.product_names)
 */
const getAllCatalogProductNames = async () => {
  const P = COLS.PRODUCT;
  const list = await db(TABLES.PRODUCT)
    .select(P.ID, `${P.PACKAGE_NAME} as name`, P.CATEGORY, P.IS_ACTIVE)
    .where(P.IS_ACTIVE, true)
    .orderBy(P.PACKAGE_NAME, "asc");

  return list.map((item) => ({
    id: item[P.ID],
    name: item.name,
    category: item[P.CATEGORY] || "Khác",
    isPackage: true,
    loginUrl: null,
  }));
};


module.exports = {
  getPackageProducts,
  getPackageCategories,
  getAllCatalogProductNames,
  createPackageCategory,
  updatePackageCategory,
  deletePackageCategory,
  createPackageProduct,
  updatePackageProduct,
  deletePackageProduct,
};
