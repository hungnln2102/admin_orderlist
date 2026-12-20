const { TABLES } = require("../tables");
const { snapshots } = require("../catalogConversion");

exports.up = async (trx) => {
  await trx.raw("SELECT pg_advisory_xact_lock(?)", [720019]);
  await trx.raw("LOCK TABLE ?? IN ACCESS EXCLUSIVE MODE", [TABLES.PACKAGE_TERM]);
  const before = await snapshots(trx, true);
  // Archived aliases support old public description URLs only, never new names.
  const rows = await trx(TABLES.PACKAGE_TERM).select("id", "variant_name", "display_name").orderBy("id");
  const record = await trx(TABLES.CATALOG_CONVERSION).where("id", 1).first();
  if (!record) throw new Error("Thiếu hồ sơ chuyển đổi để lưu tên cũ.");
  await trx.raw("ALTER TABLE ?? ADD COLUMN legacy_names jsonb NOT NULL DEFAULT '[]'::jsonb", [TABLES.CATALOG_CONVERSION]);
  await trx(TABLES.CATALOG_CONVERSION).where("id", 1).update({ legacy_names: JSON.stringify(rows) });
  await trx.schema.alterTable(TABLES.PACKAGE_TERM, (table) => { table.dropColumn("variant_name"); table.dropColumn("display_name"); });
  const after = await snapshots(trx, true);
  if (JSON.stringify(before) !== JSON.stringify(after)) throw new Error("Dữ liệu thay đổi ngoài phạm vi bỏ tên riêng. Rollback.");
  await trx(TABLES.DOMAIN_EVENT_STORE).insert({ event_name: "PRODUCT_TERM_LABELS_DERIVED", aggregate_type: "PRODUCT_CATALOG",
    aggregate_id: "1", source: "CATALOG_MIGRATION", status: "PENDING", payload: JSON.stringify({ terms: rows.length }), schema_version: 1, attempts: 0 });
};

exports.down = async () => { throw new Error("Khôi phục đồng bộ mã nguồn và database từ bản sao lưu trước khi bỏ tên riêng."); };
