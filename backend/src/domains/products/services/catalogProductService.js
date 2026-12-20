const { db, TABLES, COLS, withTransaction } = require("@/db");
const { publishEventInTrx, EVENTS } = require("@/events");
const { positiveId } = require("./catalogPackageService");
const { fail } = require("../utils/packageTerm");
const P = COLS.PRODUCT;

async function saveCatalogProduct(id, data) {
  const name = String(data.name || "").trim();
  if (!name) throw fail("Tên sản phẩm không được trống.");
  if (data.is_active !== undefined && typeof data.is_active !== "boolean") throw fail("Trạng thái không hợp lệ.");
  return withTransaction(async (trx) => {
    await trx.raw("SELECT pg_advisory_xact_lock(?)", [720019]);
    const before = id ? await trx(TABLES.PRODUCT).where(P.ID, positiveId(id)).forUpdate().first() : null;
    if (id && !before) throw fail("Sản phẩm không tồn tại.", 404);
    const values = { [P.PACKAGE_NAME]: name, [P.CATEGORY]: String(data.category || "Khác").trim(),
      [P.IS_ACTIVE]: data.is_active ?? before?.[P.IS_ACTIVE] ?? true, [P.UPDATED_AT]: trx.fn.now() };
    const [row] = id ? await trx(TABLES.PRODUCT).where(P.ID, id).update(values).returning("*")
      : await trx(TABLES.PRODUCT).insert(values).returning("*");
    await publishEventInTrx(trx, { eventName: EVENTS.PRODUCT_CATALOG_CHANGED, aggregateType: "PRODUCT_CATALOG",
      aggregateId: row[P.ID], beforeState: before, afterState: row });
    return row;
  });
}

async function deleteCatalogProduct(id) {
  const productId = positiveId(id);
  return withTransaction(async (trx) => {
    await trx.raw("SELECT pg_advisory_xact_lock(?)", [720019]);
    const before = await trx(TABLES.PRODUCT).where(P.ID, productId).forUpdate().first();
    if (!before) throw fail("Sản phẩm không tồn tại.", 404);
    // Never allow a cascading catalog deletion to remove dependent business data.
    for (const [table, column] of [[TABLES.PRODUCT_PACKAGE, COLS.PRODUCT_PACKAGE.PRODUCT_ID],
      [TABLES.PRODUCT_API_CONFIGS, COLS.PRODUCT_API_CONFIGS.PRODUCT_ID],
      [TABLES.PRODUCT_NAMES, COLS.PRODUCT_NAMES.PRODUCT_ID], [TABLES.ACTIVATION_KEYS, COLS.ACTIVATION_KEYS.PRODUCT_ID]]) {
      if (await trx(table).where(column, productId).first()) throw fail("Sản phẩm còn dữ liệu liên kết. Hãy chuyển sang trạng thái ẩn.", 409);
    }
    await trx(TABLES.PRODUCT).where(P.ID, productId).del();
    await publishEventInTrx(trx, { eventName: EVENTS.PRODUCT_CATALOG_CHANGED, aggregateType: "PRODUCT_CATALOG",
      aggregateId: productId, beforeState: before, payload: { deleted: true } });
    return { id: productId };
  });
}

const listCatalogProducts = async () => (await db(TABLES.PRODUCT).select({ id: P.ID, name: P.PACKAGE_NAME, category: P.CATEGORY, is_active: P.IS_ACTIVE }).orderBy(P.ID)).map((row) => ({ ...row, id: Number(row.id) }));
module.exports = { saveCatalogProduct, deleteCatalogProduct, listCatalogProducts };
