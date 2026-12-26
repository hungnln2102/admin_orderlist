const { db, TABLES: T, COLS: C, withTransaction } = require("@/db");
const { publishEventInTrx, EVENTS } = require("@/events");
const { lockAssignmentProductsInTrx } = require("./warehouseAssignmentSyncService");
const { ORDER_STATUS } = require("@/constants/orderStatus");
const A = C.WAREHOUSE_TAGS, L = C.WAREHOUSE_SOURCE_TAGS, R = C.WAREHOUSE_PACKAGE_RULES, Q = C.WAREHOUSE_ALLOCATIONS;
const S = C.ACCOUNT_SLOTS, P = C.PACKAGE_PRODUCT, N = C.PRODUCT_NAMES, O = C.ORDER_LIST;
const fail = (message) => { throw Object.assign(new Error(message), { status: 400 }); };
function positive(value, label, allowZero = false) {
  if (!/^\d+(?:\.\d{1,3})?$/.test(String(value)) || !Number.isFinite(Number(value))
    || Number(value) < (allowZero ? 0 : 0.001) || Number(value) >= 1e13) fail(`${label} không hợp lệ.`);
  return Number(value);
}
function text(value, label) {
  const result = String(value || "").trim();
  if (!result || result.length > 120 || result.includes(",")) fail(`${label} không hợp lệ.`);
  return result;
}
const active = (query, trx) => query.whereNull(Q.RELEASED_AT)
  .where((q) => q.whereNull(Q.EXPIRES_AT).orWhere(Q.EXPIRES_AT, ">=", trx.raw("(NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date")))
  .where((q) => q.whereNull(Q.ORDER_CODE).orWhereExists(trx(T.ORDER_LIST).select(trx.raw("1"))
    .whereRaw("UPPER(BTRIM(??)) = ??", [`${T.ORDER_LIST}.${C.ORDER_LIST.ID_ORDER}`, `${T.WAREHOUSE_ALLOCATIONS}.${Q.ORDER_CODE}`])
    .whereIn(C.ORDER_LIST.STATUS, [ORDER_STATUS.PAID, ORDER_STATUS.RENEW_REQUIRED, "Đã Thanh Toán", "Cần Gia Hạn"])))
  .where((q) => q.whereNull(Q.KEY_ID).orWhereExists(trx(T.ACTIVATION_KEYS).select(trx.raw("1"))
    .whereRaw("?? = ??", [`${T.ACTIVATION_KEYS}.${C.ACTIVATION_KEYS.ID}`, `${T.WAREHOUSE_ALLOCATIONS}.${Q.KEY_ID}`])
    .where(C.ACTIVATION_KEYS.STATUS, "ACTIVATED")));
const audit = (trx, payload) => publishEventInTrx(trx, {
  eventName: EVENTS.WAREHOUSE_STOCK_UPDATED, aggregateType: "WAREHOUSE", aggregateId: payload.slotId || payload.packageId || payload.tagId,
  source: "WAREHOUSE_RESOURCES", payload,
});

async function listTags(connection = db) { return connection(T.WAREHOUSE_TAGS).orderBy(A.NAME); }
async function saveTag(input, id) {
  return withTransaction(async (trx) => {
    const name = text(input.name, "Tên tag");
    const kind = input.kind;
    if (!["service", "resource"].includes(kind)) fail("Loại tag không hợp lệ.");
    const productId = input.productId == null || input.productId === "" ? null : positive(input.productId, "Sản phẩm");
    if (productId != null && !Number.isSafeInteger(productId)) fail("ID sản phẩm phải là số nguyên.");
    const values = { [A.NAME]: name, [A.KIND]: kind, [A.PRODUCT_ID]: productId,
      [A.RESOURCE_KEY]: kind === "resource" ? text(input.resourceKey, "Loại tài nguyên") : null,
      [A.UNIT]: kind === "resource" ? text(input.unit, "Đơn vị") : null,
      [A.VALUE]: kind === "resource" ? positive(input.value, "Giá trị") : null };
    if (id) {
      const before = await trx(T.WAREHOUSE_TAGS).where(A.ID, id).forUpdate().first();
      if (!before) fail("Tag không tồn tại.");
      await trx(T.WAREHOUSE_TAGS).where(A.ID, id).update(values);
      // Existing integrations still display variant_tag; match logic uses IDs.
      const links = await trx(T.WAREHOUSE_SOURCE_TAGS).where(L.TAG_ID, id);
      for (const link of links) {
        await refreshTagLabel(trx, link[L.SLOT_ID]);
        if (values[A.KIND] === "resource") {
          await assertSourceCapacity(trx, link[L.SLOT_ID], await sourceTags(trx, link[L.SLOT_ID]));
        }
      }
      if (values[A.KIND] === "resource") {
        await trx(T.WAREHOUSE_PACKAGE_RULES).where(R.TAG_ID, id).update({
          [R.RESOURCE_KEY]: values[A.RESOURCE_KEY],
          [R.UNIT]: values[A.UNIT],
          [R.AMOUNT]: values[A.VALUE],
          [R.UPDATED_AT]: trx.fn.now(),
        });
      } else if (before[A.KIND] === "resource") {
        await trx(T.WAREHOUSE_PACKAGE_RULES).where(R.TAG_ID, id).update({
          [R.RESOURCE_KEY]: null,
          [R.UNIT]: null,
          [R.AMOUNT]: null,
          [R.UPDATED_AT]: trx.fn.now(),
        });
      }
    } else {
      const [created] = await trx(T.WAREHOUSE_TAGS).insert(values).returning(A.ID); id = created[A.ID];
    }
    await audit(trx, { tagId: id });
    return trx(T.WAREHOUSE_TAGS).where(A.ID, id).first();
  });
}
async function deleteTag(id) {
  return withTransaction(async (trx) => {
    await trx(T.WAREHOUSE_TAGS).where(A.ID, id).forUpdate().first();
    if (await trx(T.WAREHOUSE_SOURCE_TAGS).where(L.TAG_ID, id).first()
      || await trx(T.WAREHOUSE_PACKAGE_RULES).where(R.TAG_ID, id).first()) fail("Tag đang được sử dụng.");
    await trx(T.WAREHOUSE_TAGS).where(A.ID, id).del(); await audit(trx, { tagId: id }); return { id };
  });
}
async function sourceTags(trx, slotId) {
  return trx({ link: T.WAREHOUSE_SOURCE_TAGS }).join({ tag: T.WAREHOUSE_TAGS }, `tag.${A.ID}`, `link.${L.TAG_ID}`)
    .where(`link.${L.SLOT_ID}`, slotId).select("tag.*");
}
async function refreshTagLabel(trx, slotId) {
  const tags = await sourceTags(trx, slotId);
  await trx(T.ACCOUNT_SLOTS).where(S.ID, slotId).update({ [S.VARIANT_TAG]: tags.map((t) => t[A.NAME]).join(", ") || null });
}
async function assertSourceCapacity(trx, slotId, tags, additional = null) {
  const used = await trx(T.WAREHOUSE_ALLOCATIONS).where(Q.SOURCE_ID, slotId).modify(active, trx);
  const resources = new Map();
  for (const tag of tags.filter((t) => t[A.KIND] === "resource")) {
    if (resources.has(tag[A.RESOURCE_KEY])) fail("Mỗi loại tài nguyên chỉ được có một mức tổng.");
    resources.set(tag[A.RESOURCE_KEY], tag);
  }
  const sums = new Map();
  for (const row of [...used, ...(additional ? [additional] : [])]) {
    if (row[Q.AMOUNT] == null) continue;
    const tag = resources.get(row[Q.RESOURCE_KEY]);
    if (!tag || tag[A.UNIT] !== row[Q.UNIT]) fail("Nguồn thiếu loại tài nguyên hoặc sai đơn vị đang được phân bổ.");
    const key = row[Q.RESOURCE_KEY]; sums.set(key, (sums.get(key) || 0) + Number(row[Q.AMOUNT]));
    if (Math.round(sums.get(key) * 1000) > Math.round(Number(tag[A.VALUE]) * 1000)) fail(`Nguồn không đủ tài nguyên ${key} (${tag[A.UNIT]}).`);
  }
}
async function setSourceTagsInTrx(trx, slotId, inputIds) {
  if (!Array.isArray(inputIds)) fail("Danh sách tag không hợp lệ.");
  const ids = [...new Set(inputIds.map((id) => positive(id, "ID tag")))];
  if (ids.some((id) => !Number.isSafeInteger(id))) fail("ID tag phải là số nguyên.");
  const slot = await trx(T.ACCOUNT_SLOTS).where(S.ID, slotId).first(); if (!slot) fail("Dịch vụ không tồn tại.");
  await lockAssignmentProductsInTrx(trx, [slot[S.NAME_ID]]);
  await trx(T.ACCOUNT_SLOTS).where(S.ID, slotId).forUpdate().first();
  const product = await trx(T.PRODUCT_NAMES).where(N.ID, slot[S.NAME_ID]).first();
  const tags = ids.length ? await trx(T.WAREHOUSE_TAGS).whereIn(A.ID, ids).orderBy(A.ID).forShare() : [];
  if (tags.length !== ids.length || tags.some((tag) => tag[A.PRODUCT_ID] != null
    && String(tag[A.PRODUCT_ID]) !== String(product?.[N.PRODUCT_ID]))) fail("Tag không thuộc sản phẩm của nguồn.");
  await assertSourceCapacity(trx, slotId, tags);
  await trx(T.WAREHOUSE_SOURCE_TAGS).where(L.SLOT_ID, slotId).del();
  if (ids.length) await trx(T.WAREHOUSE_SOURCE_TAGS).insert(ids.map((id) => ({ [L.SLOT_ID]: slotId, [L.TAG_ID]: id })));
  await refreshTagLabel(trx, slotId); await audit(trx, { slotId }); return tags;
}
async function syncLegacyTagsInTrx(trx, slotId, raw) {
  const { parseVariantTags } = require("../utils/variantTags");
  const slot = await trx(T.ACCOUNT_SLOTS).where(S.ID, slotId).first();
  const name = await trx(T.PRODUCT_NAMES).where(N.ID, slot[S.NAME_ID]).first();
  const ids = [];
  for (const label of parseVariantTags(raw)) {
    let tag = await trx(T.WAREHOUSE_TAGS).whereRaw("LOWER(??) = LOWER(?)", [A.NAME, label])
      .modify((q) => name[N.PRODUCT_ID] == null ? q.whereNull(A.PRODUCT_ID) : q.where(A.PRODUCT_ID, name[N.PRODUCT_ID])).first();
    if (!tag) [tag] = await trx(T.WAREHOUSE_TAGS).insert({ [A.NAME]: label, [A.KIND]: "service", [A.PRODUCT_ID]: name[N.PRODUCT_ID] }).returning("*");
    ids.push(tag[A.ID]);
  }
  // Text-only import integrations cannot silently remove structured resource levels.
  for (const tag of await sourceTags(trx, slotId)) if (tag[A.KIND] === "resource") ids.push(tag[A.ID]);
  return setSourceTagsInTrx(trx, slotId, [...new Set(ids.map(String))]);
}
async function getRuleForTerm(trx, termId) {
  const term = await trx(T.PACKAGE_TERM).where(C.PACKAGE_TERM.ID, termId).first();
  return term ? trx(T.WAREHOUSE_PACKAGE_RULES).where(R.PACKAGE_ID, term[C.PACKAGE_TERM.PACKAGE_ID]).first() : null;
}
async function listPackageRules(connection = db) {
  const rows = await connection({ pkg: T.PRODUCT_PACKAGE }).join({ product: T.PRODUCT }, `product.${C.PRODUCT.ID}`, `pkg.${C.PRODUCT_PACKAGE.PRODUCT_ID}`)
    .leftJoin({ rule: T.WAREHOUSE_PACKAGE_RULES }, `rule.${R.PACKAGE_ID}`, `pkg.${C.PRODUCT_PACKAGE.ID}`)
    .select("rule.*", `pkg.${C.PRODUCT_PACKAGE.ID} as package_id`, `pkg.${C.PRODUCT_PACKAGE.NAME} as package_name`,
      `product.${C.PRODUCT.ID} as product_id`, `product.${C.PRODUCT.PACKAGE_NAME} as product_name`)
    .orderBy(`product.${C.PRODUCT.PACKAGE_NAME}`).orderBy(`pkg.${C.PRODUCT_PACKAGE.NAME}`);
  const terms = await connection(T.PACKAGE_TERM).select(C.PACKAGE_TERM.ID, C.PACKAGE_TERM.PACKAGE_ID, C.PACKAGE_TERM.DURATION_VALUE, C.PACKAGE_TERM.DURATION_UNIT);
  return rows.map((row) => ({ ...row, terms: terms.filter((t) => String(t[C.PACKAGE_TERM.PACKAGE_ID]) === String(row.package_id)) }));
}
async function savePackageRule(packageId, input) {
  return withTransaction(async (trx) => {
    const pack = await trx(T.PRODUCT_PACKAGE).where(C.PRODUCT_PACKAGE.ID, packageId).forUpdate().first(); if (!pack) fail("Gói không tồn tại.");
    const before = await trx(T.WAREHOUSE_PACKAGE_RULES).where(R.PACKAGE_ID, packageId).first();
    if (input.autoCreateKey !== undefined && typeof input.autoCreateKey !== "boolean") fail("Tùy chọn tự tạo key phải là bật hoặc tắt.");
    const enabled = input.enabled !== false;
    const autoCreateKey = input.autoCreateKey ?? (enabled && Boolean(before?.[R.AUTO_CREATE_KEY]));
    if (autoCreateKey && !enabled) fail("Cần bật cấp hàng từ kho trước khi bật tự tạo key.");
    const tag = input.tagId ? await trx(T.WAREHOUSE_TAGS).where(A.ID, input.tagId).first() : null;
    if (input.tagId && !tag) fail("Dịch vụ yêu cầu không tồn tại.");
    if (tag?.[A.PRODUCT_ID] != null && String(tag[A.PRODUCT_ID]) !== String(pack[C.PRODUCT_PACKAGE.PRODUCT_ID])) fail("Tag không thuộc sản phẩm.");
    const slots = positive(input.slots, "Slot"); if (!Number.isInteger(slots)) fail("Slot phải là số nguyên.");
    const inheritTagResource = tag?.[A.KIND] === "resource" && input.manageResource === undefined;
    const resourceKey = inheritTagResource ? tag[A.RESOURCE_KEY] : (input.manageResource ? text(input.resourceKey, "Loại tài nguyên") : null);
    const unit = inheritTagResource ? tag[A.UNIT] : (input.manageResource ? text(input.unit, "Đơn vị") : null);
    const amount = inheritTagResource ? Number(tag[A.VALUE]) : (input.manageResource ? positive(input.amount, "Tài nguyên mỗi đơn", true) : null);
    if (resourceKey && !await trx(T.WAREHOUSE_TAGS).where({ [A.KIND]: "resource", [A.RESOURCE_KEY]: resourceKey, [A.UNIT]: unit })
      .where((q) => q.whereNull(A.PRODUCT_ID).orWhere(A.PRODUCT_ID, pack[C.PRODUCT_PACKAGE.PRODUCT_ID])).first()) fail("Chọn loại tài nguyên và đơn vị đã khai báo.");
    const values = { [R.PACKAGE_ID]: packageId, [R.TAG_ID]: tag?.[A.ID] || null, [R.ENABLED]: enabled, [R.AUTO_CREATE_KEY]: autoCreateKey,
      [R.SLOTS]: slots, [R.RESOURCE_KEY]: resourceKey, [R.UNIT]: unit, [R.AMOUNT]: amount, [R.UPDATED_AT]: trx.fn.now() };
    const [saved] = await trx(T.WAREHOUSE_PACKAGE_RULES).insert(values).onConflict(R.PACKAGE_ID).merge().returning("*");
    await audit(trx, { packageId }); return saved;
  });
}
async function sourceState(connection = db) {
  const links = await connection({ link: T.WAREHOUSE_SOURCE_TAGS }).join({ tag: T.WAREHOUSE_TAGS }, `tag.${A.ID}`, `link.${L.TAG_ID}`)
    .select("tag.*", `link.${L.SLOT_ID} as slot_id`);
  const allocations = await connection(T.WAREHOUSE_ALLOCATIONS).modify(active, connection);
  return { links, allocations };
}
async function listSources(connection = db) {
  const slots = await connection({ s: T.ACCOUNT_SLOTS }).join({ a: T.ACCOUNTS }, `a.${C.ACCOUNTS.ID}`, `s.${S.ACCOUNT_ID}`)
    .join({ n: T.PRODUCT_NAMES }, `n.${N.ID}`, `s.${S.NAME_ID}`)
    .select(`s.${S.ID} as id`, `a.${C.ACCOUNTS.ACCOUNT_USERNAME} as account`, `n.${N.NAME} as productName`);
  const state = await sourceState(connection);
  return slots.map((s) => ({ ...s, tags: state.links.filter((t) => String(t.slot_id) === String(s.id)) }));
}
module.exports = { listTags, saveTag, deleteTag, sourceTags, setSourceTagsInTrx, assertSourceCapacity,
  listPackageRules, savePackageRule, getRuleForTerm, sourceState, listSources, syncLegacyTagsInTrx, active, audit };
