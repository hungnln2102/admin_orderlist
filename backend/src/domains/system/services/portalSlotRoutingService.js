const { termLabelSql } = require("@/domains/products/services/catalogTermQuery");
const { excludeLegacyPurchases } = require("@/domains/orders/services/orderStorage");
const { db, TABLES, COLS, withTransaction } = require("@/db");
const { ORDER_STATUS } = require("@/constants/orderStatus");
const { getProviderConfig } = require("../providers/registry");

const PN = COLS.PRODUCT_NAMES;
const PRD = COLS.PRODUCT;
const V = COLS.PACKAGE_TERM;
const SS = COLS.ACCOUNT_SLOTS;
const ACC = COLS.ACCOUNTS;
const RR = COLS.PORTAL_SLOT_ROUTING_RULES;
const SUP = COLS.SUPPLIER;
const SC = COLS.SUPPLIER_COST;
const ORD = COLS.ORDER_LIST;
const AK = COLS.ACTIVATION_KEYS;

const { providerDetails } = require("./productApiProviderDetails");

async function listRoutingRules() {
  const [rules, suppliers, supplierVariants] = await Promise.all([
    db(TABLES.PORTAL_SLOT_ROUTING_RULES + " as r")
      .leftJoin(TABLES.PRODUCT_NAMES + " as pn", "pn." + PN.ID, "r." + RR.PRODUCT_NAME_ID)
      .leftJoin(TABLES.SUPPLIER + " as s", "s." + SUP.ID, "r." + RR.SUPPLIER_ID)
      .leftJoin(TABLES.PACKAGE_TERM + " as v", "v." + V.ID, "r." + RR.PACKAGE_TERM_ID)
      .leftJoin(TABLES.PRODUCT_PACKAGE + " as pkg", `pkg.${COLS.PRODUCT_PACKAGE.ID}`, `v.${V.PACKAGE_ID}`)
      .select(
        "r." + RR.ID + " as id",
        "r." + RR.SLOT_KEY + " as slot_key",
        "r." + RR.PRODUCT_NAME_ID + " as product_name_id",
        "r." + RR.SUPPLIER_ID + " as supplier_id",
        "r." + RR.PACKAGE_TERM_ID + " as variant_id",
        "r." + RR.PROVIDER_KEY + " as provider_key",
        "r." + RR.IS_ACTIVE + " as is_active",
        "r." + RR.CREATED_AT + " as created_at",
        "r." + RR.UPDATED_AT + " as updated_at",
        "pn." + PN.NAME + " as product_name",
        "s." + SUP.SUPPLIER_NAME + " as supplier_name",
        `pkg.${COLS.PRODUCT_PACKAGE.NAME} as variant_name`,
        db.raw(`${termLabelSql()} as variant_display_name`)
      )
      .whereNotNull("r." + RR.PACKAGE_TERM_ID)
      .orderBy("r." + RR.ID, "asc")
      .catch((err) => {
        console.warn("[ProductApi Service] Lỗi query portal_slot_routing_rules:", err.message);
        return [];
      }),
    db(TABLES.SUPPLIER)
      .select(SUP.ID + " as id", SUP.SUPPLIER_NAME + " as supplier_name")
      .where(SUP.ACTIVE_SUPPLY, true)
      .orderBy(SUP.SUPPLIER_NAME, "asc")
      .catch((err) => {
        console.warn("[ProductApi Service] Lỗi query supplier:", err.message);
        return [];
      }),
    db(TABLES.SUPPLIER_COST + " as sc")
      .join(TABLES.PACKAGE_TERM + " as v", "v." + V.ID, "sc." + SC.PACKAGE_TERM_ID)
      .join(TABLES.SUPPLIER + " as s", "s." + SUP.ID, "sc." + SC.SUPPLIER_ID)
      .join(TABLES.PRODUCT_PACKAGE + " as pkg", `pkg.${COLS.PRODUCT_PACKAGE.ID}`, "v." + V.PACKAGE_ID)
      .leftJoin(TABLES.PRODUCT + " as p", "p." + PRD.ID, `pkg.${COLS.PRODUCT_PACKAGE.PRODUCT_ID}`)
      .where("s." + SUP.ACTIVE_SUPPLY, true)
      .select(
        "sc." + SC.ID + " as supplier_cost_id",
        "sc." + SC.SUPPLIER_ID + " as supplier_id",
        "v." + V.ID + " as variant_id",
        `pkg.${COLS.PRODUCT_PACKAGE.PRODUCT_ID} as product_id`,
        "p." + PRD.PACKAGE_NAME + " as product_name",
        `pkg.${COLS.PRODUCT_PACKAGE.NAME} as variant_name`,
        db.raw(`${termLabelSql()} as variant_display_name`),
        "v." + V.IS_ACTIVE + " as is_active"
      )
      .orderByRaw(termLabelSql())
      .catch((err) => {
        console.warn("[ProductApi Service] Lỗi query supplierVariants:", err.message);
        return [];
      }),
  ]);

  return {
    rules: rules.map((rule) => {
      const provider = providerDetails(rule.provider_key) || {
        service_key: rule.provider_key,
        service_name: rule.provider_key,
        category: "OTP",
      };
      return {
        id: Number(rule.id),
        slot_key: rule.slot_key,
        supplier_id: Number(rule.supplier_id),
        supplier_name: rule.supplier_name || `NCC #${rule.supplier_id}`,
        variant_id: Number(rule.variant_id),
        variant_name: rule.variant_name || "",
        variant_display_name: rule.variant_display_name || rule.variant_name || `Variant #${rule.variant_id}`,
        provider_key: rule.provider_key,
        provider_name: provider.service_name,
        provider_category: provider.category,
        is_active: Boolean(rule.is_active),
        created_at: rule.created_at,
        updated_at: rule.updated_at,
      };
    }),
    suppliers: suppliers.map((supplier) => ({
      id: Number(supplier.id),
      supplier_name: supplier.supplier_name || `NCC #${supplier.id}`,
    })),
    supplierVariants: supplierVariants.map((variant) => ({
      supplier_cost_id: Number(variant.supplier_cost_id),
      supplier_id: Number(variant.supplier_id),
      variant_id: Number(variant.variant_id),
      product_id: Number(variant.product_id),
      product_name: variant.product_name || "",
      variant_name: variant.variant_name || "",
      variant_display_name: variant.variant_display_name || variant.variant_name || `Variant #${variant.variant_id}`,
      is_active: variant.is_active !== false,
    })),
  };
}

async function saveRoutingRuleVariants({ slotKey, supplierId, providerKey, variantIds, isActive = true }) {
  const cleanSlotKey = String(slotKey || "").trim();
  const suppId = Number(supplierId);
  const provKey = String(providerKey || "").trim();
  const uniqueVariantIds = [...new Set((Array.isArray(variantIds) ? variantIds : []).map(Number))]
    .filter((id) => Number.isInteger(id) && id > 0);

  if (!cleanSlotKey) throw new Error("Vui lòng chọn Ô Input trên Web.");
  if (!Number.isInteger(suppId) || suppId <= 0) throw new Error("Vui lòng chọn Nhà Cung Cấp.");
  if (!provKey) throw new Error("Vui lòng chọn Cổng Provider cần gán.");
  if (uniqueVariantIds.length === 0) throw new Error("Vui lòng chọn ít nhất một variant cho NCC.");
  if (!getProviderConfig(provKey)) throw new Error("Provider đã chọn không tồn tại hoặc đã bị vô hiệu hóa.");

  return withTransaction(async (trx) => {
    const validVariants = await trx(TABLES.SUPPLIER_COST + " as sc")
      .join(TABLES.PACKAGE_TERM + " as v", "v." + V.ID, "sc." + SC.PACKAGE_TERM_ID)
      .where("sc." + SC.SUPPLIER_ID, suppId)
      .whereIn("sc." + SC.PACKAGE_TERM_ID, uniqueVariantIds)
      .select("sc." + SC.PACKAGE_TERM_ID + " as variant_id");
    const validIds = new Set(validVariants.map((variant) => Number(variant.variant_id)));
    if (validIds.size !== uniqueVariantIds.length) {
      throw new Error("Có variant không thuộc NCC đã chọn hoặc đã ngừng hoạt động.");
    }

    const existing = await trx(TABLES.PORTAL_SLOT_ROUTING_RULES)
      .where({
        [RR.SLOT_KEY]: cleanSlotKey,
        [RR.SUPPLIER_ID]: suppId,
        [RR.PROVIDER_KEY]: provKey,
      })
      .whereNotNull(RR.PACKAGE_TERM_ID)
      .forUpdate();
    const existingByVariantId = new Map(existing.map((rule) => [Number(rule[RR.PACKAGE_TERM_ID]), rule]));

    const idsToDelete = existing
      .filter((rule) => !validIds.has(Number(rule[RR.PACKAGE_TERM_ID])))
      .map((rule) => Number(rule[RR.ID]));
    if (idsToDelete.length > 0) {
      await trx(TABLES.PORTAL_SLOT_ROUTING_RULES).whereIn(RR.ID, idsToDelete).delete();
    }

    for (const variantId of uniqueVariantIds) {
      const existingRule = existingByVariantId.get(variantId);
      if (existingRule) {
        await trx(TABLES.PORTAL_SLOT_ROUTING_RULES)
          .where(RR.ID, existingRule[RR.ID])
          .update({ [RR.IS_ACTIVE]: isActive !== false, [RR.UPDATED_AT]: trx.fn.now() });
        continue;
      }
      await trx(TABLES.PORTAL_SLOT_ROUTING_RULES).insert({
        [RR.SLOT_KEY]: cleanSlotKey,
        [RR.SUPPLIER_ID]: suppId,
        [RR.PACKAGE_TERM_ID]: variantId,
        [RR.PROVIDER_KEY]: provKey,
        [RR.IS_ACTIVE]: isActive !== false,
        [RR.CREATED_AT]: trx.fn.now(),
        [RR.UPDATED_AT]: trx.fn.now(),
      });
    }

    return { success: true, message: "Đã lưu liên kết Provider, NCC và variant." };
  });
}

async function createRoutingRule(data) {
  return saveRoutingRuleVariants(data);
}

async function updateRoutingRule(ruleId, { isActive } = {}) {
  const id = Number(ruleId);
  if (!Number.isInteger(id) || id <= 0) throw new Error("ID quy tắc không hợp lệ.");
  if (typeof isActive !== "boolean") throw new Error("Chỉ có thể thay đổi trạng thái On/Off của quy tắc.");

  return withTransaction(async (trx) => {
    const existing = await trx(TABLES.PORTAL_SLOT_ROUTING_RULES).where(RR.ID, id).first();
    if (!existing || !existing[RR.PACKAGE_TERM_ID]) throw new Error("Không tìm thấy quy tắc variant #" + id + ".");
    await trx(TABLES.PORTAL_SLOT_ROUTING_RULES)
      .where(RR.ID, id)
      .update({ [RR.IS_ACTIVE]: isActive, [RR.UPDATED_AT]: trx.fn.now() });
    return { success: true, message: "Đã cập nhật trạng thái quy tắc." };
  });
}

async function deleteRoutingRule(ruleId) {
  const id = Number(ruleId);
  if (!Number.isInteger(id) || id <= 0) throw new Error("ID quy tắc không hợp lệ.");

  return withTransaction(async (trx) => {
    const existing = await trx(TABLES.PORTAL_SLOT_ROUTING_RULES).where(RR.ID, id).first();
    if (!existing || !existing[RR.PACKAGE_TERM_ID]) throw new Error("Không tìm thấy quy tắc variant #" + id + ".");
    await trx(TABLES.PORTAL_SLOT_ROUTING_RULES).where(RR.ID, id).delete();
    return { success: true, message: "Đã xóa liên kết variant." };
  });
}

async function deleteSupplierVariant({ supplierCostId, supplierId, variantId }) {
  const { deleteSupplierCost } = require("@/domains/products/services/productService");

  return withTransaction(async (trx) => {
    let targetScId = Number(supplierCostId);
    let targetSupplierId = Number(supplierId);
    let targetVariantId = Number(variantId);

    if (!targetScId && targetSupplierId && targetVariantId) {
      const found = await trx(TABLES.SUPPLIER_COST)
        .where({
          [SC.SUPPLIER_ID]: targetSupplierId,
          [SC.PACKAGE_TERM_ID]: targetVariantId,
        })
        .first();
      if (found) {
        targetScId = Number(found[SC.ID]);
      }
    }

    if (!targetScId) {
      throw new Error("Không tìm thấy liên kết variant của NCC cần xóa.");
    }

    const scRow = await trx(TABLES.SUPPLIER_COST).where({ [SC.ID]: targetScId }).first();
    if (!scRow) {
      throw new Error("Bản ghi giá NCC không tồn tại hoặc đã bị xóa.");
    }

    targetSupplierId = Number(scRow[SC.SUPPLIER_ID]);
    targetVariantId = Number(scRow[SC.PACKAGE_TERM_ID]);

    // Xóa trong supplier_cost qua productService để phát Domain Events đầy đủ
    await deleteSupplierCost(targetScId);

    // Dọn dẹp luôn các quy tắc điều phối cổng OTP liên quan tới NCC và variant này nếu có
    await trx(TABLES.PORTAL_SLOT_ROUTING_RULES)
      .where({
        [RR.SUPPLIER_ID]: targetSupplierId,
        [RR.PACKAGE_TERM_ID]: targetVariantId,
      })
      .delete();

    return {
      success: true,
      message: "Đã xóa variant khỏi nhà cung cấp.",
      supplier_cost_id: targetScId,
      supplier_id: targetSupplierId,
      variant_id: targetVariantId,
    };
  });
}
function selectUniqueProviderRule(rules, providerColumn) {
  const providers = new Set(rules.map((rule) => rule[providerColumn]));
  if (providers.size > 1) throw new Error("Xung đột cấu hình provider cho cùng một liên kết OTP.");
  return rules[0];
}

function requireUniqueMatch(rows) {
  if (rows.length > 1) throw new Error("Có nhiều đơn hàng hoặc tài khoản khớp thông tin đã nhập.");
  return rows[0];
}

async function resolveGptOtpSlot(code) {
  const P = COLS.PACKAGE_PRODUCT;
  const { isGptWarehouse } = require("../../products/services/activationKeyService");
  const slot = requireUniqueMatch(await db({ k: TABLES.ACTIVATION_KEYS })
    .join({ o: TABLES.ORDER_LIST }, `o.${ORD.ID_ORDER}`, `k.${AK.ID_ORDER}`)
    .join({ s: TABLES.ACCOUNT_SLOTS }, `s.${SS.ID}`, `k.${AK.ACCOUNT_SLOT_ID}`)
    .join({ a: TABLES.ACCOUNTS }, `a.${ACC.ID}`, `s.${SS.ACCOUNT_ID}`)
    .join({ n: TABLES.PRODUCT_NAMES }, `n.${PN.ID}`, `k.${AK.PRODUCT_NAME_ID}`)
    .leftJoin({ p: TABLES.PACKAGE_PRODUCT }, `p.${P.ID}`, `k.${AK.PACKAGE_PRODUCT_ID}`)
    .whereColumn(`s.${SS.NAME_ID}`, `k.${AK.PRODUCT_NAME_ID}`)
    .whereRaw("LOWER(BTRIM(??)) = ?", [`k.${AK.KEY_CODE}`, code])
    .where(`k.${AK.STATUS}`, "ACTIVATED")
    .whereIn(`o.${ORD.STATUS}`, [ORDER_STATUS.PAID, ORDER_STATUS.RENEW_REQUIRED])
    .whereRaw("(?? IS NULL OR ?? > NOW())", [`o.${ORD.EXPIRED_AT}`, `o.${ORD.EXPIRED_AT}`])
    .whereRaw("(?? IS NULL OR ?? > NOW())", [`s.${SS.EXPIRED_AT}`, `s.${SS.EXPIRED_AT}`])
    .whereRaw("UPPER(??) IS DISTINCT FROM 'UNAVAILABLE'", [`s.${SS.STATUS}`])
    .select({
      productName: `n.${PN.NAME}`,
      email: `a.${ACC.ACCOUNT_USERNAME}`,
      assignedAccount: `k.${AK.ASSIGNED_ACCOUNT}`,
      slotId: `s.${SS.ID}`,
      packageId: `k.${AK.PACKAGE_PRODUCT_ID}`,
      packageSlotId: `p.${P.ACCOUNT_SLOT_ID}`,
      providers: `p.${P.PROVIDER_BY_SLOT}`,
      otpEnabled: `s.${SS.OTP_ENABLED}`,
      provider: `s.${SS.PROVIDER_KEY}`,
    })
    .limit(2));
  if (!slot || !isGptWarehouse(slot.productName) || !slot.email ||
      slot.email.trim().toLowerCase() !== String(slot.assignedAccount || "").trim().toLowerCase() ||
      (slot.packageId && String(slot.packageSlotId) !== String(slot.slotId))) return null;
  if (slot.otpEnabled === false) return { disabled: true };
  const provider = slot.providers?.gpt_otp ?? (slot.otpEnabled === true ? slot.provider : null);
  return provider ? { provider_key: provider, resolved_email: slot.email, slotId: slot.slotId } : null;
}

async function resolveAdobeKeyOtp(input) {
  if (input.includes("@")) return null;
  const P = COLS.PACKAGE_PRODUCT;
  // A paid key may not have a warehouse slot yet. Resolve it to the package
  // warehouse provider so the first customer lookup can allocate a slot
  // atomically through activateKeyWithTransaction().
  const pendingKey = await db({ k: TABLES.ACTIVATION_KEYS })
    .join({ o: TABLES.ORDER_LIST }, `o.${ORD.ID_ORDER}`, `k.${AK.ID_ORDER}`)
    .join({ n: TABLES.PRODUCT_NAMES }, `n.${PN.ID}`, `k.${AK.PRODUCT_NAME_ID}`)
    .whereRaw("LOWER(BTRIM(??)) = ?", [`k.${AK.KEY_CODE}`, input.toLowerCase()])
    .where(`k.${AK.STATUS}`, "ACTIVATED")
    .whereIn(`o.${ORD.STATUS}`, [ORDER_STATUS.PAID, ORDER_STATUS.RENEW_REQUIRED])
    .whereRaw("?? > NOW()", [`o.${ORD.EXPIRED_AT}`])
    .whereNull(`k.${AK.ACCOUNT_SLOT_ID}`)
    .whereNull(`k.${AK.ASSIGNED_ACCOUNT}`)
    .whereRaw("LOWER(??) LIKE 'adobe%'", [`n.${PN.NAME}`])
    .select(`k.${AK.ID}`)
    .first();
  if (pendingKey) return { provider_key: "package_warehouse" };
  const slot = requireUniqueMatch(await db({ k: TABLES.ACTIVATION_KEYS })
    .join({ o: TABLES.ORDER_LIST }, `o.${ORD.ID_ORDER}`, `k.${AK.ID_ORDER}`)
    .join({ s: TABLES.ACCOUNT_SLOTS }, `s.${SS.ID}`, `k.${AK.ACCOUNT_SLOT_ID}`)
    .join({ a: TABLES.ACCOUNTS }, `a.${ACC.ID}`, `s.${SS.ACCOUNT_ID}`)
    .join({ n: TABLES.PRODUCT_NAMES }, `n.${PN.ID}`, `k.${AK.PRODUCT_NAME_ID}`)
    .leftJoin({ p: TABLES.PACKAGE_PRODUCT }, `p.${P.ID}`, `k.${AK.PACKAGE_PRODUCT_ID}`)
    .modify(excludeLegacyPurchases, `o.${ORD.ID_ORDER}`)
    .whereRaw("LOWER(BTRIM(??)) = ?", [`k.${AK.KEY_CODE}`, input.toLowerCase()])
    .where(`k.${AK.STATUS}`, "ACTIVATED")
    .whereIn(`o.${ORD.STATUS}`, [ORDER_STATUS.PAID, ORDER_STATUS.RENEW_REQUIRED])
    .whereRaw("?? > NOW()", [`o.${ORD.EXPIRED_AT}`])
    .whereRaw("(?? IS NULL OR ?? > NOW())", [`s.${SS.EXPIRED_AT}`, `s.${SS.EXPIRED_AT}`])
    .whereRaw("UPPER(??) IS DISTINCT FROM 'UNAVAILABLE'", [`s.${SS.STATUS}`])
    .whereColumn(`s.${SS.NAME_ID}`, `k.${AK.PRODUCT_NAME_ID}`)
    .whereRaw("LOWER(BTRIM(??)) = LOWER(BTRIM(??))", [`a.${ACC.ACCOUNT_USERNAME}`, `k.${AK.ASSIGNED_ACCOUNT}`])
    .select({
      productName: `n.${PN.NAME}`,
      productId: `k.${AK.PRODUCT_NAME_ID}`,
      email: `a.${ACC.ACCOUNT_USERNAME}`,
      slotId: `s.${SS.ID}`,
      slotProvider: `s.${SS.PROVIDER_KEY}`,
      otpEnabled: `s.${SS.OTP_ENABLED}`,
      packageId: `k.${AK.PACKAGE_PRODUCT_ID}`,
      packageSlotId: `p.${P.ACCOUNT_SLOT_ID}`,
      packageProductId: `p.${P.PRODUCT_NAME_ID}`,
      providers: `p.${P.PROVIDER_BY_SLOT}`,
    })
    .limit(2));

  if (!slot) {
    const lazyKey = await db({ k: TABLES.ACTIVATION_KEYS })
      .join({ o: TABLES.ORDER_LIST }, `o.${ORD.ID_ORDER}`, `k.${AK.ID_ORDER}`)
      .join({ n: TABLES.PRODUCT_NAMES }, `n.${PN.ID}`, `k.${AK.PRODUCT_NAME_ID}`)
      .modify(excludeLegacyPurchases, `o.${ORD.ID_ORDER}`)
      .whereRaw("LOWER(BTRIM(??)) = ?", [`k.${AK.KEY_CODE}`, input.toLowerCase()])
      .where(`k.${AK.STATUS}`, "ACTIVATED")
      .whereNull(`k.${AK.ACCOUNT_SLOT_ID}`)
      .whereIn(`o.${ORD.STATUS}`, [ORDER_STATUS.PAID, ORDER_STATUS.RENEW_REQUIRED])
      .whereRaw("?? > NOW()", [`o.${ORD.EXPIRED_AT}`])
      .whereRaw("?? ILIKE 'Adobe %' OR ?? ILIKE 'Adobe'", [`n.${PN.NAME}`, `n.${PN.NAME}`])
      .select(`n.${PN.NAME} as productName`).first();
    if (lazyKey && /^adobe\b/i.test(lazyKey.productName || "")) {
      return { provider_key: "package_warehouse" };
    }
    const { resolveAdobeRecoveryOrder } = require("./adobeOrderSourceService");
    const direct = await resolveAdobeRecoveryOrder({ code: input });
    return direct?.source === "yuna" && direct.providerInput === input
      ? { provider_key: "yuna_otp", yunaOrderCode: direct.providerInput }
      : null;
  }
  if (!/^adobe\b/i.test(slot.productName) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(slot.email || "") ||
      slot.otpEnabled === false) return null;
  if (slot.packageId && (String(slot.packageSlotId) !== String(slot.slotId) ||
      String(slot.packageProductId) !== String(slot.productId))) return null;
  const provider = slot.providers?.adobe_otp || (slot.otpEnabled === true ? slot.slotProvider : null);
  if (!provider) return null;
  return { provider_key: provider, resolved_email: slot.email, slotId: slot.slotId };
}

async function findRoutingProviderForInput({ slotKey, input }) {
  if (!slotKey || !input) return null;
  if (slotKey === "adobe_otp") return typeof input === "string" && input.trim()
    ? resolveAdobeKeyOtp(input.trim())
    : null;
  const cleanInput = String(input).trim().toLowerCase();
  if (!cleanInput) return null;
  if (slotKey === "gpt_otp") return resolveGptOtpSlot(cleanInput);

  const activationKey = requireUniqueMatch(await db(TABLES.ACTIVATION_KEYS)
    .select(AK.ACCOUNT_SLOT_ID, AK.ID_ORDER, AK.PACKAGE_PRODUCT_ID)
    .whereRaw("LOWER(TRIM(??)) = ?", [AK.KEY_CODE, cleanInput])
    .limit(2));

  const orderSelect = () => db(TABLES.ORDER_LIST)
    .modify(excludeLegacyPurchases)
    .select(ORD.ID_ORDER, ORD.ID_PRODUCT, ORD.SUPPLY_ID, ORD.INFORMATION_ORDER, ORD.STATUS);
  const boundOrderCode = activationKey?.[AK.ID_ORDER];
  const orderCodeInput = boundOrderCode ? String(boundOrderCode).trim().toLowerCase() : cleanInput;
  let order = requireUniqueMatch(await orderSelect()
    .whereRaw("LOWER(TRIM(??)) = ?", [ORD.ID_ORDER, orderCodeInput])
    .limit(2));

  if (boundOrderCode && !order) return null;
  const canceledStatuses = [ORDER_STATUS.CANCELED, "REFUNDED"];
  if (order && canceledStatuses.includes(order[ORD.STATUS])) return null;
  if (!order && !activationKey) {
    order = requireUniqueMatch(await orderSelect()
      .whereRaw("LOWER(TRIM(??)) = ?", [ORD.INFORMATION_ORDER, cleanInput])
      .whereNotIn(ORD.STATUS, canceledStatuses)
      .limit(2));
  }
  if (order?.[ORD.STATUS] === ORDER_STATUS.EXPIRED) return null;

  const orderCode = order?.[ORD.ID_ORDER] || null;
  const packageId = activationKey?.[AK.PACKAGE_PRODUCT_ID] ?? (orderCode
    ? requireUniqueMatch(await db(TABLES.ACTIVATION_KEYS)
      .select(AK.PACKAGE_PRODUCT_ID)
      .where(AK.ID_ORDER, orderCode)
      .whereNotNull(AK.PACKAGE_PRODUCT_ID)
      .limit(2))?.[AK.PACKAGE_PRODUCT_ID]
    : null);
  if (packageId) {
    const P = COLS.PACKAGE_PRODUCT;
    const packageSlot = await db({ p: TABLES.PACKAGE_PRODUCT })
      .join({ ss: TABLES.ACCOUNT_SLOTS }, `ss.${SS.ID}`, `p.${P.ACCOUNT_SLOT_ID}`)
      .join({ a: TABLES.ACCOUNTS }, `a.${ACC.ID}`, `ss.${SS.ACCOUNT_ID}`)
      .where(`p.${P.ID}`, packageId)
      .first(`p.${P.PROVIDER_BY_SLOT}`, `ss.${SS.STATUS_CHECK_ENABLED}`, `a.${ACC.ACCOUNT_USERNAME}`);
    if (slotKey === "adobe_check" && packageSlot?.[SS.STATUS_CHECK_ENABLED] === false) return { disabled: true };
    const providerKey = packageSlot?.[P.PROVIDER_BY_SLOT]?.[slotKey];
    const { getActiveSlots } = require("./otpPortalDispatcher");
    const configuredSlot = getActiveSlots().find((item) => item.slot_key === slotKey && item.enabled !== false);
    if (providerKey && configuredSlot?.assigned_services?.includes(providerKey)) {
      return {
        provider_key: providerKey,
        resolved_email: packageSlot[ACC.ACCOUNT_USERNAME],
        order_code: orderCode,
        match_type: "EXACT_PACKAGE_SLOT",
      };
    }
  }
  const capability = slotKey === "adobe_check" ? "status" : /(^|_)otp$|^netflix_/.test(slotKey) ? "otp" : null;
  if (capability) {
    const enabledColumn = capability === "status" ? SS.STATUS_CHECK_ENABLED : SS.OTP_ENABLED;
    const providerColumn = capability === "status" ? SS.STATUS_PROVIDER_KEY : SS.PROVIDER_KEY;
    const slotQuery = db(TABLES.STOCK_SERVICES + " as ss")
      .leftJoin(TABLES.ACCOUNTS + " as a", "a." + ACC.ID, "ss." + SS.ACCOUNT_ID)
      .select("ss." + enabledColumn, "ss." + providerColumn, "a." + ACC.ACCOUNT_USERNAME + " as slot_email");

    if (activationKey?.[AK.ACCOUNT_SLOT_ID]) {
      slotQuery.where("ss." + SS.ID, activationKey[AK.ACCOUNT_SLOT_ID]);
    } else if (orderCode) {
      slotQuery.where("ss." + SS.ID_ORDER, orderCode);
    } else {
      slotQuery.where(function () {
        this.whereRaw("LOWER(TRIM(??)) = ?", ["ss." + SS.CUSTOMER, cleanInput])
          .orWhereRaw("LOWER(TRIM(??)) = ?", ["ss." + SS.CONTACT, cleanInput])
          .orWhereRaw("LOWER(TRIM(??)) = ?", ["a." + ACC.ACCOUNT_USERNAME, cleanInput]);
      });
    }

    const slot = requireUniqueMatch(await slotQuery.limit(2));
    if (slot?.[enabledColumn] === false) return { disabled: true };
    if (slot?.[enabledColumn] === true && slot[providerColumn]) {
      return {
        provider_key: slot[providerColumn],
        resolved_email: slot.slot_email,
        order_code: orderCode,
        match_type: "EXACT_WAREHOUSE_CAPABILITY",
      };
    }
  }

  const supplierId = order?.[ORD.SUPPLY_ID];
  const variantId = order?.[ORD.ID_PRODUCT];
  if (!supplierId || !variantId) return null;

  const rules = await db(TABLES.PORTAL_SLOT_ROUTING_RULES)
    .select(RR.ID, RR.PROVIDER_KEY)
    .where({
      [RR.SLOT_KEY]: slotKey,
      [RR.SUPPLIER_ID]: supplierId,
      [RR.PACKAGE_TERM_ID]: variantId,
      [RR.IS_ACTIVE]: true,
    })
    .orderBy(RR.ID, "asc");
  const rule = selectUniqueProviderRule(rules, RR.PROVIDER_KEY);
  if (!rule) return null;

  return {
    provider_key: rule[RR.PROVIDER_KEY],
    rule_id: Number(rule[RR.ID]),
    match_type: "EXACT_ORDER_VARIANT",
    supplier_id: Number(supplierId),
    variant_id: Number(variantId),
    resolved_email: order[ORD.INFORMATION_ORDER],
    order_code: orderCode,
  };
}
module.exports = {
  listRoutingRules,
  createRoutingRule,
  updateRoutingRule,
  deleteRoutingRule,
  deleteSupplierVariant,
  findRoutingProviderForInput,
};
