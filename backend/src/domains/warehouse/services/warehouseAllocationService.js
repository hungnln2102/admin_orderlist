const { TABLES: T, COLS: C } = require("@/db");
const { lockAssignmentProductsInTrx } = require("./warehouseAssignmentSyncService");
const resources = require("./warehouseResourceService");
const Q = C.WAREHOUSE_ALLOCATIONS, P = C.PACKAGE_PRODUCT, S = C.ACCOUNT_SLOTS, O = C.ORDER_LIST, R = C.WAREHOUSE_PACKAGE_RULES;
const error = (message) => { throw new Error(message); };
const normalizeAccount = (value) => String(value || "").trim().toLowerCase();
async function resolveOrderSourceInTrx(trx, order, rule) {
  const target = normalizeAccount(order[O.SLOT]);
  if (!target) return null;
  const term = await trx(T.PACKAGE_TERM).where(C.PACKAGE_TERM.ID, order[O.ID_PRODUCT]).first();
  const group = term && await trx(T.PRODUCT_PACKAGE).where(C.PRODUCT_PACKAGE.ID, term[C.PACKAGE_TERM.PACKAGE_ID]).first();
  if (!group) error("Không tìm thấy gói bán của đơn.");
  const matches = await trx({ p: T.PACKAGE_PRODUCT }).join({ a: T.ACCOUNTS }, `a.${C.ACCOUNTS.ID}`, `p.${P.ACCOUNT_ID}`)
    .join({ n: T.PRODUCT_NAMES }, `n.${C.PRODUCT_NAMES.ID}`, `p.${P.PRODUCT_NAME_ID}`)
    .where(`n.${C.PRODUCT_NAMES.PRODUCT_ID}`, group[C.PRODUCT_PACKAGE.PRODUCT_ID])
    .whereRaw('LOWER(BTRIM(??)) = ?', [`a.${C.ACCOUNTS.ACCOUNT_USERNAME}`, target]).select('p.*');
  if (!matches.length) error("Tài khoản trong slot chưa có gói kho tương ứng với sản phẩm này.");
  if (matches.length !== 1) error("Tài khoản trong slot khớp nhiều gói kho; cần xác định nguồn duy nhất.");
  if (!matches[0][P.ACCOUNT_SLOT_ID]) error("Gói kho chưa liên kết dịch vụ nguồn.");
  const tags = await resources.sourceTags(trx, matches[0][P.ACCOUNT_SLOT_ID]);
  if (rule[R.TAG_ID] != null && !tags.some((t) => t[C.WAREHOUSE_TAGS.KIND] === 'service' && String(t[C.WAREHOUSE_TAGS.ID]) === String(rule[R.TAG_ID])))
    error("Nguồn không đáp ứng dịch vụ yêu cầu của gói bán.");
  return matches[0];
}
async function selectAvailablePackageInTrx(trx, { order, key = null, rule = null, excludeSlotIds = [] }) {
  const K = C.ACTIVATION_KEYS;
  let candidatesQuery = trx({ p: T.PACKAGE_PRODUCT })
    .join({ s: T.ACCOUNT_SLOTS }, `s.${S.ID}`, `p.${P.ACCOUNT_SLOT_ID}`)
    .join({ n: T.PRODUCT_NAMES }, `n.${C.PRODUCT_NAMES.ID}`, `p.${P.PRODUCT_NAME_ID}`)
    .whereNotNull(`p.${P.ACCOUNT_SLOT_ID}`)
    .orderByRaw(`s.${S.EXPIRED_AT} ASC NULLS LAST, p.${P.ID} ASC`)
    .select("p.*");
  if (order?.[O.ID_PRODUCT]) {
    const term = await trx(T.PACKAGE_TERM).where(C.PACKAGE_TERM.ID, order[O.ID_PRODUCT]).first();
    const group = term && await trx(T.PRODUCT_PACKAGE).where(C.PRODUCT_PACKAGE.ID, term[C.PACKAGE_TERM.PACKAGE_ID]).first();
    if (!group) error("Không tìm thấy gói bán của đơn.");
    candidatesQuery = candidatesQuery.where(`n.${C.PRODUCT_NAMES.PRODUCT_ID}`, group[C.PRODUCT_PACKAGE.PRODUCT_ID]);
  } else if (key?.[K.PRODUCT_NAME_ID]) {
    candidatesQuery = candidatesQuery.where(`p.${P.PRODUCT_NAME_ID}`, key[K.PRODUCT_NAME_ID]);
  } else {
    return null;
  }
  const candidates = await candidatesQuery;
  const productNameIds = [...new Set(candidates.map((c) => c[P.PRODUCT_NAME_ID]).filter(Boolean))];
  if (!productNameIds.length) return null;
  await lockAssignmentProductsInTrx(trx, productNameIds);
  const { getVietnamDateString } = require("@/utils/time");
  const { isAdobeManualProfileAvailable } = require("./slotProviderSettings");
  const { hasVariantTag } = require("../utils/variantTags");
  const today = getVietnamDateString();
  const excluded = new Set(excludeSlotIds.map((id) => String(id)));
  const requiredTagId = rule?.[R.TAG_ID] ?? null;
  const requiredTagName = !rule?.[R.ENABLED] ? key?.[K.TARGET_VARIANT_TAG] : null;
  for (const candidate of candidates) {
    if (excluded.has(String(candidate[P.ACCOUNT_SLOT_ID]))) continue;
    const slot = await trx(T.ACCOUNT_SLOTS).where(S.ID, candidate[P.ACCOUNT_SLOT_ID]).forUpdate().first();
    const productName = slot ? await trx(T.PRODUCT_NAMES).where(C.PRODUCT_NAMES.ID, slot[S.NAME_ID]).first() : null;
    const manual = slot && isAdobeManualProfileAvailable(slot, productName?.[C.PRODUCT_NAMES.NAME]);
    if (!slot || (String(slot[S.STATUS]).toUpperCase() === "UNAVAILABLE" && !manual)
      || (slot[S.EXPIRED_AT] && getVietnamDateString(slot[S.EXPIRED_AT]) < today)) continue;
    if (requiredTagName && !hasVariantTag(slot[S.VARIANT_TAG], requiredTagName)) continue;
    const tags = await resources.sourceTags(trx, slot[S.ID]);
    if (requiredTagId != null && !tags.some((t) => t[C.WAREHOUSE_TAGS.KIND] === "service" && String(t[C.WAREHOUSE_TAGS.ID]) === String(requiredTagId))) continue;
    const activeAllocs = await trx(T.WAREHOUSE_ALLOCATIONS).where(Q.SOURCE_ID, slot[S.ID]).modify(resources.active, trx);
    const usedSlots = activeAllocs.reduce((sum, a) => sum + Number(a[Q.SLOTS]), 0);
    const siblings = await trx(T.PACKAGE_PRODUCT).where(P.ACCOUNT_SLOT_ID, slot[S.ID]);
    const limit = Math.max(...siblings.map((p) => Number(p[P.SLOT] || 0)));
    const packageUsed = activeAllocs.filter((a) => String(a[Q.PACKAGE_PRODUCT_ID]) === String(candidate[P.ID])).reduce((sum, a) => sum + Number(a[Q.SLOTS]), 0);
    const neededSlots = Number(rule?.[R.SLOTS] || 1);
    if (packageUsed + neededSlots > Number(candidate[P.SLOT] || 0)) continue;
    if (usedSlots + neededSlots > limit) continue;
    const additional = rule?.[R.AMOUNT] != null
      ? { [Q.RESOURCE_KEY]: rule[R.RESOURCE_KEY], [Q.UNIT]: rule[R.UNIT], [Q.AMOUNT]: rule[R.AMOUNT] }
      : null;
    try {
      await resources.assertSourceCapacity(trx, slot[S.ID], tags, additional);
    } catch {
      continue;
    }
    return candidate;
  }
  return null;
}
const restoringExpired = (before, after) => {
  const { getVietnamDateString } = require("@/utils/time");
  const today = getVietnamDateString();
  return before && getVietnamDateString(before) < today && (!after || getVietnamDateString(after) >= today);
};
async function releaseOrderInTrx(trx, code) {
  if (!code) return;
  await trx(T.WAREHOUSE_ALLOCATIONS).where(Q.ORDER_CODE, String(code).trim().toUpperCase())
    .whereNull(Q.RELEASED_AT).update({ [Q.RELEASED_AT]: trx.fn.now() });
}
async function allocateInTrx(trx, { rule, packageId, orderCode = null, keyId = null, expiresAt = null, nonBlocking = false }) {
  const pack = await trx(T.PACKAGE_PRODUCT).where(P.ID, packageId).first(); if (!pack) error("Gói kho không tồn tại.");
  await lockAssignmentProductsInTrx(trx, [pack[P.PRODUCT_NAME_ID]], { nonBlocking });
  await trx(T.ACCOUNT_SLOTS).where(S.ID, pack[P.ACCOUNT_SLOT_ID]).forUpdate().first();
  const lockedPack = await trx(T.PACKAGE_PRODUCT).where(P.ID, packageId).forUpdate().first();
  if (String(lockedPack[P.ACCOUNT_SLOT_ID]) !== String(pack[P.ACCOUNT_SLOT_ID])) error("Nguồn gói đã thay đổi; vui lòng thử lại.");
  const source = await trx(T.ACCOUNT_SLOTS).where(S.ID, pack[P.ACCOUNT_SLOT_ID]).first();
  const productName = source ? await trx(T.PRODUCT_NAMES).where(C.PRODUCT_NAMES.ID, source[S.NAME_ID]).first() : null;
  const manual = source && require("./slotProviderSettings").isAdobeManualProfileAvailable(source, productName?.[C.PRODUCT_NAMES.NAME]);
  if (!source || (String(source[S.STATUS]).toUpperCase() === "UNAVAILABLE" && !manual)
    || (source[S.EXPIRED_AT] && require("@/utils/time").getVietnamDateString(source[S.EXPIRED_AT]) < require("@/utils/time").getVietnamDateString())) error("Nguồn kho đã hết hạn hoặc ngừng cấp.");
  const tags = await resources.sourceTags(trx, source[S.ID]);
  const code = orderCode ? String(orderCode).trim().toUpperCase() : null;
  const previous = await trx(T.WAREHOUSE_ALLOCATIONS).modify((q) => code ? q.where(Q.ORDER_CODE, code) : q.where(Q.KEY_ID, keyId)).first();
  if (previous && previous[Q.RELEASED_AT] == null) {
    if (String(previous[Q.PACKAGE_PRODUCT_ID]) !== String(packageId)) error("Đơn đã phân bổ ở gói khác.");
    await trx(T.WAREHOUSE_ALLOCATIONS).where(Q.ID, previous[Q.ID]).update({ [Q.EXPIRES_AT]: expiresAt,
      ...(keyId ? { [Q.KEY_ID]: keyId } : {}) });
    if (restoringExpired(previous[Q.EXPIRES_AT], expiresAt)) await resources.assertSourceCapacity(trx, source[S.ID], tags);
    const resumed = await trx(T.WAREHOUSE_ALLOCATIONS).where(Q.SOURCE_ID, source[S.ID]).modify(resources.active, trx);
    const siblings = await trx(T.PACKAGE_PRODUCT).where(P.ACCOUNT_SLOT_ID, source[S.ID]);
    if (resumed.reduce((sum, a) => sum + Number(a[Q.SLOTS]), 0) > Math.max(...siblings.map((p) => Number(p[P.SLOT])))) error("Nguồn không đủ slot để gia hạn phân bổ.");
    return previous;
  }
  if (rule[R.TAG_ID] != null && !tags.some((t) => t[C.WAREHOUSE_TAGS.KIND] === "service" && String(t[C.WAREHOUSE_TAGS.ID]) === String(rule[R.TAG_ID]))) error("Nguồn không đáp ứng dịch vụ yêu cầu của gói bán.");
  const allocations = await trx(T.WAREHOUSE_ALLOCATIONS).where(Q.SOURCE_ID, source[S.ID]).modify(resources.active, trx);
  const usedSlots = allocations.reduce((sum, a) => sum + Number(a[Q.SLOTS]), 0);
  // Shared source capacity is the largest declared slot limit, never the sum of duplicate packages.
  const siblings = await trx(T.PACKAGE_PRODUCT).where(P.ACCOUNT_SLOT_ID, source[S.ID]);
  const limit = Math.max(...siblings.map((p) => Number(p[P.SLOT] || 0)));
  const packageUsed = allocations.filter((a) => String(a[Q.PACKAGE_PRODUCT_ID]) === String(packageId)).reduce((sum, a) => sum + Number(a[Q.SLOTS]), 0);
  if (packageUsed + Number(rule[R.SLOTS]) > Number(pack[P.SLOT])) error("Gói không còn đủ slot.");
  if (usedSlots + Number(rule[R.SLOTS]) > limit) error("Nguồn không còn đủ slot.");
  const values = { [Q.ORDER_CODE]: code, [Q.KEY_ID]: keyId ?? previous?.[Q.KEY_ID] ?? null, [Q.PACKAGE_PRODUCT_ID]: packageId, [Q.SOURCE_ID]: source[S.ID],
    [Q.SLOTS]: rule[R.SLOTS], [Q.RESOURCE_KEY]: rule[R.RESOURCE_KEY], [Q.UNIT]: rule[R.UNIT], [Q.AMOUNT]: rule[R.AMOUNT],
    [Q.EXPIRES_AT]: expiresAt, [Q.RELEASED_AT]: null };
  await resources.assertSourceCapacity(trx, source[S.ID], tags, values);
  if (previous) await trx(T.WAREHOUSE_ALLOCATIONS).where(Q.ID, previous[Q.ID]).update(values);
  else await trx(T.WAREHOUSE_ALLOCATIONS).insert(values);
  await resources.audit(trx, { slotId: source[S.ID], packageId, orderCode: code }); return values;
}
async function syncOrderInTrx(trx, order, before = null) {
  if (!order?.[O.ID_ORDER]) return;
  const code = order[O.ID_ORDER];
  const { ORDER_STATUS } = require("@/constants/orderStatus");
  if (![ORDER_STATUS.PAID, ORDER_STATUS.RENEW_REQUIRED].includes(order[O.STATUS])) return releaseOrderInTrx(trx, code);
  const existing = await trx(T.WAREHOUSE_ALLOCATIONS).where(Q.ORDER_CODE, String(code).trim().toUpperCase()).first();
  const changed = before && (normalizeAccount(before[O.SLOT]) !== normalizeAccount(order[O.SLOT])
    || String(before[O.ID_PRODUCT]) !== String(order[O.ID_PRODUCT]));
  if (existing && existing[Q.RELEASED_AT] == null && !changed) {
    const identity = await trx(T.ACCOUNT_SLOTS).where(S.ID, existing[Q.SOURCE_ID]).first();
    if (identity) await lockAssignmentProductsInTrx(trx, [identity[S.NAME_ID]], { nonBlocking: true });
    const source = await trx(T.ACCOUNT_SLOTS).where(S.ID, existing[Q.SOURCE_ID]).forUpdate().first();
    if (!source) error("Nguồn phân bổ không còn tồn tại.");
    await trx(T.WAREHOUSE_ALLOCATIONS).where(Q.ID, existing[Q.ID]).update({ [Q.EXPIRES_AT]: order[O.EXPIRED_AT] });
    const tags = await resources.sourceTags(trx, source[S.ID]);
    if (restoringExpired(existing[Q.EXPIRES_AT], order[O.EXPIRED_AT])) await resources.assertSourceCapacity(trx, source[S.ID], tags);
    return;
  }
  const rule = await resources.getRuleForTerm(trx, order[O.ID_PRODUCT]);
  if (changed && existing && normalizeAccount(order[O.SLOT]) && !rule?.[R.ENABLED]) error("Cần bật theo dõi kho của gói bán trước khi đổi nguồn phân bổ.");
  if (changed && existing) await releaseOrderInTrx(trx, code);
  if (changed && !normalizeAccount(order[O.SLOT])) {
    const K = C.ACTIVATION_KEYS;
    await trx(T.ACTIVATION_KEYS).whereRaw('UPPER(BTRIM(??)) = ?', [K.ID_ORDER, String(code).trim().toUpperCase()])
      .where(K.STATUS, 'ACTIVATED').update({ [K.ACCOUNT_SLOT_ID]: null, [K.PACKAGE_PRODUCT_ID]: null, [K.ASSIGNED_ACCOUNT]: null, [K.UPDATED_AT]: trx.fn.now() });
  }
  if (!rule?.[R.ENABLED] || !normalizeAccount(order[O.SLOT])) return;
  const source = await resolveOrderSourceInTrx(trx, order, rule);
  await allocateInTrx(trx, { rule, packageId: source[P.ID], orderCode: code, expiresAt: order[O.EXPIRED_AT], nonBlocking: true });
  if (changed) {
    const K = C.ACTIVATION_KEYS;
    const account = await trx(T.ACCOUNTS).where(C.ACCOUNTS.ID, source[P.ACCOUNT_ID]).first();
    await trx(T.ACTIVATION_KEYS).whereRaw('UPPER(BTRIM(??)) = ?', [K.ID_ORDER, String(code).trim().toUpperCase()])
      .where(K.STATUS, 'ACTIVATED').whereNotNull(K.ACCOUNT_SLOT_ID).update({
        [K.PACKAGE_PRODUCT_ID]: source[P.ID], [K.ACCOUNT_SLOT_ID]: source[P.ACCOUNT_SLOT_ID],
        [K.PRODUCT_NAME_ID]: source[P.PRODUCT_NAME_ID], [K.ASSIGNED_ACCOUNT]: account[C.ACCOUNTS.ACCOUNT_USERNAME],
        [K.UPDATED_AT]: trx.fn.now(),
      });
  }
}
async function movePackageSourceInTrx(trx, packageId, targetSlotId) {
  const rows = await trx(T.WAREHOUSE_ALLOCATIONS).where(Q.PACKAGE_PRODUCT_ID, packageId).modify(resources.active, trx);
  const tags = await resources.sourceTags(trx, targetSlotId);
  const existing = await trx(T.WAREHOUSE_ALLOCATIONS).where(Q.SOURCE_ID, targetSlotId).modify(resources.active, trx);
  for (const row of rows) {
    const additional = [...existing, row];
    // Validate combined migration, not one row at a time against an empty target.
    const totals = new Map();
    for (const a of additional) if (a[Q.AMOUNT] != null) {
      const key = `${a[Q.RESOURCE_KEY]}:${a[Q.UNIT]}`;
      totals.set(key, { ...a, [Q.AMOUNT]: Number(a[Q.AMOUNT]) + Number(totals.get(key)?.[Q.AMOUNT] || 0) });
    }
    for (const total of totals.values()) {
      const resource = tags.find((t) => t.kind === "resource" && t.resource_key === total[Q.RESOURCE_KEY] && t.unit === total[Q.UNIT]);
      if (!resource || Number(resource.value) < total[Q.AMOUNT]) error("Nguồn mới không đủ tài nguyên cho các đơn hiện tại.");
    }
    existing.push(row);
  }
  const siblings = await trx(T.PACKAGE_PRODUCT).where(P.ACCOUNT_SLOT_ID, targetSlotId);
  const pack = await trx(T.PACKAGE_PRODUCT).where(P.ID, packageId).first();
  const limit = Math.max(Number(pack[P.SLOT]), ...siblings.map((p) => Number(p[P.SLOT])));
  if (existing.reduce((sum, a) => sum + Number(a[Q.SLOTS]), 0) > limit) error("Nguồn mới không đủ slot.");
  if (rows.length) await trx(T.WAREHOUSE_ALLOCATIONS).whereIn(Q.ID, rows.map((r) => r[Q.ID])).update({ [Q.SOURCE_ID]: targetSlotId });
}
module.exports = { allocateInTrx, syncOrderInTrx, releaseOrderInTrx, movePackageSourceInTrx, resolveOrderSourceInTrx, selectAvailablePackageInTrx, normalizeAccount };
