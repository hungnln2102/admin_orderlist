const { db, TABLES, COLS, withTransaction } = require("@/db");
const { publishEventInTrx, EVENTS } = require("@/events");
const { fail } = require("../utils/packageTerm");
const G = COLS.PRODUCT_PACKAGE;
const T = COLS.PACKAGE_TERM;

function positiveId(value, label = "ID") {
  if (!/^[1-9]\d*$/.test(String(value ?? "")) || !Number.isSafeInteger(Number(value))) throw fail(`${label} không hợp lệ.`);
  return Number(value);
}

async function resolvePackage(trx, { packageId, productId, packageName }) {
  if (packageId != null && packageId !== "") {
    const row = await trx(TABLES.PRODUCT_PACKAGE).where(G.ID, positiveId(packageId, "Gói")).forUpdate().first();
    if (!row) throw fail("Gói sản phẩm không tồn tại.", 404);
    if (productId != null && String(row[G.PRODUCT_ID]) !== String(productId)) throw fail("Gói không thuộc sản phẩm đã chọn.");
    if (packageName !== undefined && String(packageName).trim() !== row[G.NAME]) {
      const name = String(packageName).trim();
      if (!name) throw fail("Tên gói không được trống.");
      await trx(TABLES.PRODUCT_PACKAGE).where(G.ID, row[G.ID]).update({ [G.NAME]: name, [G.UPDATED_AT]: trx.fn.now() });
      return { ...row, [G.NAME]: name };
    }
    return row;
  }
  const name = String(packageName || "").trim();
  if (!name) throw fail("Vui lòng nhập tên gói sản phẩm.");
  positiveId(productId, "Sản phẩm");
  // Serialize creation with catalog merge/split and conversion.
  await trx.raw("SELECT pg_advisory_xact_lock(?)", [720019]);
  const rows = await trx(TABLES.PRODUCT_PACKAGE).where(G.PRODUCT_ID, productId).where(G.NAME, name).limit(2);
  if (rows.length > 1) throw fail("Có nhiều gói cùng tên. Vui lòng chọn gói bằng ID.", 409);
  if (rows[0]) return rows[0];
  const [row] = await trx(TABLES.PRODUCT_PACKAGE).insert({ [G.PRODUCT_ID]: productId, [G.NAME]: name }).returning("*");
  return row;
}

async function assertUniqueTerm(trx, packageId, duration, exceptId) {
  const query = trx(TABLES.PACKAGE_TERM).where({ [T.PACKAGE_ID]: packageId,
    [T.DURATION_VALUE]: duration.duration_value, [T.DURATION_UNIT]: duration.duration_unit });
  if (exceptId) query.whereNot(T.ID, exceptId);
  if (await query.first()) throw fail("Gói đã có thời hạn này. Hãy cập nhật thời hạn hiện có.", 409);
}

async function listPackages(productId) {
  const query = db(TABLES.PRODUCT_PACKAGE).orderBy(G.ID);
  if (productId != null) query.where(G.PRODUCT_ID, positiveId(productId, "Sản phẩm"));
  return (await query).map((row) => ({ ...row, id: Number(row[G.ID]), product_id: Number(row[G.PRODUCT_ID]) }));
}

async function savePackage(id, data) {
  return withTransaction(async (trx) => {
    await trx.raw("SELECT pg_advisory_xact_lock(?)", [720019]);
    const productId = positiveId(data.product_id, "Sản phẩm");
    if (!await trx(TABLES.PRODUCT).where(COLS.PRODUCT.ID, productId).first()) throw fail("Sản phẩm không tồn tại.", 404);
    const before = id ? await trx(TABLES.PRODUCT_PACKAGE).where(G.ID, positiveId(id)).forUpdate().first() : null;
    if (id && !before) throw fail("Gói không tồn tại.", 404);
    if (before && String(before[G.PRODUCT_ID]) !== String(productId)) throw fail("Dùng chức năng gộp/tách để chuyển gói sang sản phẩm khác.");
    const row = await resolvePackage(trx, { packageId: id, productId, packageName: data.name });
    if (data.is_active !== undefined) {
      if (typeof data.is_active !== "boolean") throw fail("Trạng thái gói không hợp lệ.");
      row[G.IS_ACTIVE] = data.is_active;
      await trx(TABLES.PRODUCT_PACKAGE).where(G.ID, row[G.ID]).update({ [G.IS_ACTIVE]: data.is_active, [G.UPDATED_AT]: trx.fn.now() });
    }
    await publishEventInTrx(trx, { eventName: EVENTS.PRODUCT_PACKAGE_CHANGED, aggregateType: "PRODUCT_PACKAGE", aggregateId: row[G.ID], beforeState: before, afterState: row });
    return row;
  });
}

async function deletePackage(id) {
  return withTransaction(async (trx) => {
    await trx.raw("SELECT pg_advisory_xact_lock(?)", [720019]);
    const row = await trx(TABLES.PRODUCT_PACKAGE).where(G.ID, positiveId(id)).forUpdate().first();
    if (!row) throw fail("Gói không tồn tại.", 404);
    if (await trx(TABLES.PACKAGE_TERM).where(T.PACKAGE_ID, row[G.ID]).first()) throw fail("Gói còn thời hạn. Hãy ẩn gói hoặc xử lý các thời hạn trước.", 409);
    await trx(TABLES.PRODUCT_PACKAGE).where(G.ID, row[G.ID]).del();
    await publishEventInTrx(trx, { eventName: EVENTS.PRODUCT_PACKAGE_DELETED, aggregateType: "PRODUCT_PACKAGE", aggregateId: row[G.ID], beforeState: row });
    return { id: row[G.ID] };
  });
}

module.exports = { positiveId, resolvePackage, assertUniqueTerm, listPackages, savePackage, deletePackage };
