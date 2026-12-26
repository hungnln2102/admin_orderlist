const { termLabelSql } = require("@/domains/products/services/catalogTermQuery");
const { db, TABLES, COLS, withTransaction } = require("@/db");
const { EVENTS, publishEventInTrx } = require("@/events");

const C = COLS.PACKAGE_VARIANT_CONFIGS;
const N = COLS.PRODUCT_NAMES;
const V = COLS.PACKAGE_TERM;
const P = COLS.PRODUCT;

function positiveId(value) {
  if (!/^[1-9]\d*$/.test(String(value)) || !Number.isSafeInteger(Number(value))) throw Object.assign(new Error("ID không hợp lệ."), { status: 400 });
  return Number(value);
}

function parseCapacity(value, required = false) {
  if (value === null || value === undefined || (typeof value === "string" && value.trim() === "")) {
    if (required) throw Object.assign(new Error("Loại gói này yêu cầu nhập dung lượng GB (có thể là 0)."), { status: 400 });
    return null;
  }
  if (!/^\d+(?:\.\d{1,3})?$/.test(String(value)) || Number(value) >= 1e11) {
    throw Object.assign(new Error("Dung lượng phải là số không âm, tối đa 3 chữ số thập phân."), { status: 400 });
  }
  return Number(value);
}

async function loadConfigMap(connection = db, nameIds) {
  const query = connection(TABLES.PACKAGE_VARIANT_CONFIGS).select(C.PRODUCT_NAME_ID, C.PACKAGE_TERM_ID, C.CAPACITY_GB);
  if (nameIds) query.whereIn(C.PRODUCT_NAME_ID, nameIds);
  return new Map((await query).map((row) => [`${row[C.PRODUCT_NAME_ID]}:${row[C.PACKAGE_TERM_ID]}`, {
    capacityGb: row[C.CAPACITY_GB] == null ? null : Number(row[C.CAPACITY_GB]),
  }]));
}

async function listConfigs(connection = db) {
  const rows = await connection({ c: TABLES.PACKAGE_VARIANT_CONFIGS })
    .join({ n: TABLES.PRODUCT_NAMES }, `n.${N.ID}`, `c.${C.PRODUCT_NAME_ID}`)
    .join({ v: TABLES.PACKAGE_TERM }, `v.${V.ID}`, `c.${C.PACKAGE_TERM_ID}`)
    .join({ pkg: TABLES.PRODUCT_PACKAGE }, `pkg.${COLS.PRODUCT_PACKAGE.ID}`, `v.${V.PACKAGE_ID}`).join({ p: TABLES.PRODUCT }, `p.${P.ID}`, `pkg.${COLS.PRODUCT_PACKAGE.PRODUCT_ID}`)
    .where(`n.${N.IS_PACKAGE}`, true)
    .select({ id: `c.${C.ID}`, productNameId: `c.${C.PRODUCT_NAME_ID}`, variantId: `c.${C.PACKAGE_TERM_ID}`,
      capacityGb: `c.${C.CAPACITY_GB}`, productName: `n.${N.NAME}`, displayName: db.raw(termLabelSql()),
      variantName: `pkg.${COLS.PRODUCT_PACKAGE.NAME}`, product: `p.${P.PACKAGE_NAME}`, requiresStorage: `n.${N.REQUIRES_STORAGE}` })
    .orderBy(`n.${N.NAME}`).orderByRaw(termLabelSql());
  const packages = await require("./packageProductService").getPackageProducts({ connection });
  const affected = new Map();
  for (const pkg of packages) for (const assignment of pkg.slotAssignments || []) {
    const key = `${pkg.productNameId}:${assignment.variantId}`;
    if (!affected.has(key)) affected.set(key, new Set());
    affected.get(key).add(assignment.orderCode);
  }
  return rows.map((row) => ({ ...row, affectedOrders: affected.get(`${row.productNameId}:${row.variantId}`)?.size || 0 }));
}

async function listVariantOptions() {
  return db({ v: TABLES.PACKAGE_TERM }).join({ pkg: TABLES.PRODUCT_PACKAGE }, `pkg.${COLS.PRODUCT_PACKAGE.ID}`, `v.${V.PACKAGE_ID}`).join({ p: TABLES.PRODUCT }, `p.${P.ID}`, `pkg.${COLS.PRODUCT_PACKAGE.PRODUCT_ID}`)
    .select({ id: `v.${V.ID}`, displayName: db.raw(termLabelSql()), variantName: `pkg.${COLS.PRODUCT_PACKAGE.NAME}`, product: `p.${P.PACKAGE_NAME}` })
    .orderByRaw(termLabelSql());
}

async function saveConfig(id, payload, actorId) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw Object.assign(new Error("Dữ liệu cấu hình không hợp lệ."), { status: 400 });
  const productNameId = positiveId(payload.productNameId);
  const variantId = positiveId(payload.variantId);
  const configId = id == null ? null : positiveId(id);
  return withTransaction(async (trx) => {
    // Serialize edits for a product, including concurrent create requests.
    const name = await trx(TABLES.PRODUCT_NAMES).where(N.ID, productNameId).forUpdate().first();
    if (!name) throw Object.assign(new Error("Không tìm thấy loại gói."), { status: 404 });
    const variant = await trx(TABLES.PACKAGE_TERM).where(V.ID, variantId).first();
    if (!variant) throw Object.assign(new Error("Không tìm thấy biến thể."), { status: 404 });
    const capacity = parseCapacity(payload.capacityGb, Boolean(name[N.REQUIRES_STORAGE]));
    const before = configId ? await trx(TABLES.PACKAGE_VARIANT_CONFIGS).where(C.ID, configId).forUpdate().first() : null;
    if (configId && !before) throw Object.assign(new Error("Cấu hình không còn tồn tại."), { status: 404 });
    if (before && (String(before[C.PRODUCT_NAME_ID]) !== String(productNameId) || String(before[C.PACKAGE_TERM_ID]) !== String(variantId))) {
      throw Object.assign(new Error("Chỉ sửa dung lượng; muốn đổi liên kết hãy xóa rồi thêm lại."), { status: 400 });
    }
    const duplicate = await trx(TABLES.PACKAGE_VARIANT_CONFIGS).where({ [C.PRODUCT_NAME_ID]: productNameId, [C.PACKAGE_TERM_ID]: variantId }).first();
    if (duplicate && String(duplicate[C.ID]) !== String(configId)) throw Object.assign(new Error("Biến thể đã có trong loại gói này."), { status: 409 });
    const values = { [C.PRODUCT_NAME_ID]: productNameId, [C.PACKAGE_TERM_ID]: variantId, [C.CAPACITY_GB]: capacity, [C.UPDATED_AT]: trx.fn.now() };
    const [after] = configId ? await trx(TABLES.PACKAGE_VARIANT_CONFIGS).where(C.ID, configId).update(values).returning("*") :
      await trx(TABLES.PACKAGE_VARIANT_CONFIGS).insert(values).returning("*");
    await publishEventInTrx(trx, { eventName: EVENTS.PACKAGE_VARIANT_CONFIG_CHANGED, aggregateType: "PACKAGE_VARIANT_CONFIG",
      aggregateId: after[C.ID], action: configId ? "UPDATE" : "CREATE", beforeState: before, afterState: after,
      actorType: "USER", actorId, source: "PRODUCT", payload: { productNameId, variantId } });
    return after;
  });
}

async function bulkUpdateCapacity(payload, actorId) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw Object.assign(new Error("Dữ liệu cấu hình hàng loạt không hợp lệ."), { status: 400 });
  }
  const rawIds = Array.isArray(payload.ids) ? payload.ids : [];
  const ids = [...new Set(rawIds.map((id) => positiveId(id)))];
  if (ids.length === 0) {
    throw Object.assign(new Error("Vui lòng chọn ít nhất một cấu hình biến thể."), { status: 400 });
  }
  if (ids.length > 500) {
    throw Object.assign(new Error("Chỉ cho phép cập nhật tối đa 500 liên kết mỗi lần."), { status: 400 });
  }

  return withTransaction(async (trx) => {
    const existingRows = await trx(TABLES.PACKAGE_VARIANT_CONFIGS)
      .whereIn(C.ID, ids)
      .forUpdate()
      .select("*");
    if (existingRows.length !== ids.length) {
      throw Object.assign(new Error("Một hoặc nhiều cấu hình không còn tồn tại."), { status: 404 });
    }

    const nameIds = [...new Set(existingRows.map((row) => row[C.PRODUCT_NAME_ID]))];
    const nameRows = await trx(TABLES.PRODUCT_NAMES)
      .whereIn(N.ID, nameIds)
      .select(N.ID, N.REQUIRES_STORAGE);
    const anyRequiresStorage = nameRows.some((row) => Boolean(row[N.REQUIRES_STORAGE]));
    const capacity = parseCapacity(payload.capacityGb, anyRequiresStorage);

    const updatedRows = await trx(TABLES.PACKAGE_VARIANT_CONFIGS)
      .whereIn(C.ID, ids)
      .update({
        [C.CAPACITY_GB]: capacity,
        [C.UPDATED_AT]: trx.fn.now(),
      })
      .returning("*");

    const beforeById = new Map(existingRows.map((row) => [String(row[C.ID]), row]));
    for (const after of updatedRows) {
      const before = beforeById.get(String(after[C.ID])) || null;
      await publishEventInTrx(trx, {
        eventName: EVENTS.PACKAGE_VARIANT_CONFIG_CHANGED,
        aggregateType: "PACKAGE_VARIANT_CONFIG",
        aggregateId: after[C.ID],
        action: "BULK_UPDATE",
        beforeState: before,
        afterState: after,
        actorType: "USER",
        actorId,
        source: "PRODUCT",
        payload: {
          productNameId: after[C.PRODUCT_NAME_ID],
          variantId: after[C.PACKAGE_TERM_ID],
          bulk: true,
        },
      });
    }

    return updatedRows;
  });
}

async function deleteConfig(id, actorId) {
  const configId = positiveId(id);
  return withTransaction(async (trx) => {
    const before = await trx(TABLES.PACKAGE_VARIANT_CONFIGS).where(C.ID, configId).forUpdate().first();
    if (!before) throw Object.assign(new Error("Cấu hình không còn tồn tại."), { status: 404 });
    await trx(TABLES.PACKAGE_VARIANT_CONFIGS).where(C.ID, configId).del();
    await publishEventInTrx(trx, { eventName: EVENTS.PACKAGE_VARIANT_CONFIG_CHANGED, aggregateType: "PACKAGE_VARIANT_CONFIG",
      aggregateId: configId, action: "DELETE", beforeState: before, actorType: "USER", actorId, source: "PRODUCT",
      payload: { productNameId: before[C.PRODUCT_NAME_ID], variantId: before[C.PACKAGE_TERM_ID] } });
    return { id: configId };
  });
}

async function loadProductTermMatchMap(connection = db, nameIds) {
  const configMap = await loadConfigMap(connection, nameIds);
  const result = new Map();
  for (const [key, value] of configMap.entries()) {
    result.set(key, { capacityGb: value.capacityGb, tagId: null, slots: 1, hasRule: false, managesResource: value.capacityGb != null });
  }
  const ids = Array.isArray(nameIds) ? nameIds.map(Number).filter((id) => Number.isInteger(id) && id > 0) : null;
  if (ids && ids.length === 0) return result;

  const R = COLS.WAREHOUSE_PACKAGE_RULES;
  const rows = await connection({ n: TABLES.PRODUCT_NAMES })
    .join({ pkg: TABLES.PRODUCT_PACKAGE }, `pkg.${COLS.PRODUCT_PACKAGE.PRODUCT_ID}`, `n.${N.PRODUCT_ID}`)
    .join({ term: TABLES.PACKAGE_TERM }, `term.${V.PACKAGE_ID}`, `pkg.${COLS.PRODUCT_PACKAGE.ID}`)
    .leftJoin({ rule: TABLES.WAREHOUSE_PACKAGE_RULES }, `rule.${R.PACKAGE_ID}`, `pkg.${COLS.PRODUCT_PACKAGE.ID}`)
    .whereNotNull(`n.${N.PRODUCT_ID}`)
    .modify((q) => {
      if (ids) q.whereIn(`n.${N.ID}`, ids);
    })
    .select(
      `n.${N.ID} as product_name_id`,
      `term.${V.ID} as package_term_id`,
      `rule.${R.PACKAGE_ID} as rule_package_id`,
      `rule.${R.TAG_ID} as tag_id`,
      `rule.${R.SLOTS} as slots`,
      `rule.${R.UNIT} as unit`,
      `rule.${R.AMOUNT} as amount`
    );

  for (const row of rows) {
    const key = `${row.product_name_id}:${row.package_term_id}`;
    const existing = result.get(key);
    const hasRule = row.rule_package_id != null;
    const ruleCapacity = row.unit === "GB" && row.amount != null ? Number(row.amount) : null;
    const capacityGb = existing?.capacityGb ?? ruleCapacity;
    result.set(key, {
      capacityGb,
      tagId: row.tag_id != null ? Number(row.tag_id) : null,
      slots: row.slots != null ? Number(row.slots) : 1,
      hasRule,
      managesResource: capacityGb != null || row.unit != null || row.amount != null,
    });
  }
  return result;
}

module.exports = { positiveId, parseCapacity, loadConfigMap, loadProductTermMatchMap, listConfigs, listVariantOptions, saveConfig, bulkUpdateCapacity, deleteConfig };
