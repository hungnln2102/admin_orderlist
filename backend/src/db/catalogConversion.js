const { TABLES, COLS } = require("./tables");
const { buildConversionPlan } = require("./catalogConversionPlan");
const { createHash } = require("node:crypto");

const LOCK_ID = 720019;
const legacy = {
  term: TABLES.VARIANT, price: TABLES.VARIANT_PRICE, revision: TABLES.VARIANT_DESCRIPTION_REVISION,
};
const renames = () => [
  [legacy.price, TABLES.TERM_PRICE], [legacy.revision, TABLES.TERM_DESCRIPTION_REVISION],
  [TABLES.SUPPLIER_COST, TABLES.SUPPLIER_COST], [TABLES.PRODUCT_STOCKS, TABLES.PRODUCT_STOCKS],
  [TABLES.PORTAL_SLOT_ROUTING_RULES, TABLES.PORTAL_SLOT_ROUTING_RULES],
  [TABLES.ACTIVATION_KEY_RULES, TABLES.ACTIVATION_KEY_RULES],
  [TABLES.PACKAGE_VARIANT_CONFIGS, TABLES.PACKAGE_VARIANT_CONFIGS],
];
const exists = async (trx, table) => Boolean((await trx.raw("SELECT to_regclass(?) AS name", [table])).rows[0].name);
const hashRows = (rows) => createHash("sha256").update(JSON.stringify(rows.map((row) => Object.fromEntries(
  Object.entries(row).sort(([a], [b]) => a.localeCompare(b))
)).map(JSON.stringify).sort())).digest("hex");
async function snapshotRows(trx, table) {
  // Migration CLI and application use different pg DATE parsers. Hash the same
  // calendar date as text in both processes instead of JS Date vs string.
  const dates = (await trx.raw("SELECT attname FROM pg_attribute WHERE attrelid=to_regclass(?) AND atttypid=1082 AND attnum>0 AND NOT attisdropped", [table])).rows;
  return trx(table).select('*', ...dates.map(({ attname }) => trx.raw('??::text AS ??', [attname, attname])));
}

async function snapshots(trx, converted) {
  const result = {};
  for (const [oldTable, newTable] of [[TABLES.PRODUCT, TABLES.PRODUCT], ...renames(),
    [TABLES.ORDER_LIST, TABLES.ORDER_LIST], [TABLES.PURCHASE_ORDERS, TABLES.PURCHASE_ORDERS],
    [TABLES.ACTIVATION_KEYS, TABLES.ACTIVATION_KEYS], [TABLES.PRODUCT_NAMES, TABLES.PRODUCT_NAMES],
    [TABLES.PRODUCT_API_CONFIGS, TABLES.PRODUCT_API_CONFIGS], [TABLES.ACCOUNTS, TABLES.ACCOUNTS],
    [TABLES.ACCOUNT_SLOTS, TABLES.ACCOUNT_SLOTS], [TABLES.PACKAGE_PRODUCT, TABLES.PACKAGE_PRODUCT]]) {
    const table = converted ? newTable : oldTable;
    if (!await exists(trx, table)) continue;
    const rows = await snapshotRows(trx, table);
    const normalized = rows.map((row) => {
      if (!Object.hasOwn(row, "package_term_id")) return row;
      const { package_term_id, ...rest } = row;
      return { ...rest, variant_id: package_term_id };
    });
    result[oldTable] = { count: rows.length, digest: hashRows(normalized) };
  }
  let rows = converted
    ? await trx({ t: TABLES.PACKAGE_TERM }).join({ g: TABLES.PRODUCT_PACKAGE }, "g.id", "t.package_id")
      .select("t.*", "g.product_id")
    : await trx(legacy.term).select("*");
  if (converted && rows.some((row) => !Object.hasOwn(row, "display_name"))) {
    const record = await trx(TABLES.CATALOG_CONVERSION).where("id", 1).first();
    const names = new Map((record?.legacy_names || []).map((row) => [String(row.id), row]));
    rows = rows.map((row) => ({ ...row, variant_name: names.get(String(row.id))?.variant_name ?? null,
      display_name: names.get(String(row.id))?.display_name ?? null }));
  }
  result[legacy.term] = { count: rows.length, digest: hashRows(rows.map(({ package_id, duration_value, duration_unit, ...rest }) => rest)) };
  return result;
}

async function inspectConversion(trx, grouping) {
  if (await exists(trx, TABLES.PACKAGE_TERM)) return verifyConversion(trx);
  if (!await exists(trx, legacy.term)) throw new Error("Không tìm thấy bảng variant nguồn.");
  const rows = await trx(legacy.term).orderBy("id").select("*");
  const plan = buildConversionPlan(rows, grouping);
  for (const [table] of renames()) {
    if (!await exists(trx, table)) plan.errors.push({ table, reason: "Thiếu bảng nguồn bắt buộc. Kiểm tra migration hiện có trước khi chuyển đổi." });
  }
  const orphans = await trx({ v: legacy.term }).leftJoin({ p: TABLES.PRODUCT }, "p.id", "v.product_id")
    .whereNull("p.id").select("v.id");
  plan.errors.push(...orphans.map(({ id }) => ({ id, reason: "Product nguồn không tồn tại." })));
  const refs = (await trx.raw("SELECT n.nspname || '.' || c.relname AS source FROM pg_constraint k JOIN pg_class c ON c.oid=k.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE k.contype = 'f' AND k.confrelid = to_regclass(?)", [legacy.term])).rows;
  const known = new Set(renames().map(([oldTable]) => oldTable));
  for (const { source } of refs) if (!known.has(source)) plan.errors.push({ reason: `Tham chiếu chưa được hỗ trợ: ${source}` });
  for (const [table, column] of [[TABLES.ORDER_LIST, COLS.ORDER_LIST.ID_PRODUCT], [TABLES.PURCHASE_ORDERS, COLS.PURCHASE_ORDERS.PRODUCT_ID]]) {
    if (!await exists(trx, table)) continue;
    const missing = await trx({ o: table }).leftJoin({ v: legacy.term }, function () {
      this.on(trx.raw("CAST(?? AS text) = CAST(?? AS text)", [`o.${column}`, "v.id"]));
    }).whereNotNull(`o.${column}`).whereNull("v.id").select("o.id");
    plan.errors.push(...missing.map(({ id }) => ({ table, id, reason: "Đơn hàng chưa liên kết đúng ID thời hạn nguồn." })));
  }
  return { ...plan, status: "legacy", snapshots: await snapshots(trx, false) };
}

async function verifyConversion(trx) {
  if (!await exists(trx, TABLES.PACKAGE_TERM)) throw new Error("Database chưa chuyển đổi.");
  if (!await exists(trx, TABLES.CATALOG_CONVERSION)) throw new Error("Thiếu hồ sơ đối chiếu chuyển đổi.");
  const record = await trx(TABLES.CATALOG_CONVERSION).where("id", 1).first();
  if (!record) throw new Error("Thiếu hồ sơ chuyển đổi #1.");
  const orphanTerms = await trx({ t: TABLES.PACKAGE_TERM }).leftJoin({ g: TABLES.PRODUCT_PACKAGE }, "g.id", "t.package_id")
    .leftJoin({ p: TABLES.PRODUCT }, "p.id", "g.product_id").whereNull("p.id").select("t.id");
  const errors = orphanTerms.map(({ id }) => ({ id, reason: "Thời hạn không có gói/Product hợp lệ." }));
  const mapping = await trx({ t: TABLES.PACKAGE_TERM }).join({ g: TABLES.PRODUCT_PACKAGE }, "g.id", "t.package_id")
    .select("t.id", "t.package_id", "t.duration_value", "t.duration_unit", "g.product_id", "g.name as package_name");
  const normalizeMapping = (rows) => rows.map((row) => ({ ...row, id: String(row.id), package_id: String(row.package_id), product_id: String(row.product_id) }));
  if (hashRows(normalizeMapping(mapping)) !== hashRows(normalizeMapping(record.mapping))) {
    errors.push({ reason: "Ánh xạ gói hoặc thời hạn khác thời điểm chuyển đổi." });
  }
  const actual = await snapshots(trx, true);
  for (const [table, expected] of Object.entries(record.snapshots)) {
    if (JSON.stringify(actual[table]) !== JSON.stringify(expected)) errors.push({ table, reason: "Dữ liệu khác thời điểm chuyển đổi." });
  }
  return { status: "converted", grouping: record.grouping, sourceCount: record.mapping.length,
    packageCount: Number((await trx(TABLES.PRODUCT_PACKAGE).count("* as n").first()).n), errors };
}

async function applyConversion(trx, grouping) {
  await trx.raw("SELECT pg_advisory_xact_lock(?)", [LOCK_ID]);
  if (await exists(trx, TABLES.PACKAGE_TERM)) {
    const result = await verifyConversion(trx);
    if (result.errors.length) throw new Error(JSON.stringify(result.errors));
    return { ...result, alreadyConverted: true };
  }
  const lockTables = [legacy.term, TABLES.PRODUCT, ...renames().map(([table]) => table), TABLES.ORDER_LIST,
    TABLES.PURCHASE_ORDERS, TABLES.ACTIVATION_KEYS, TABLES.PRODUCT_NAMES, TABLES.PRODUCT_API_CONFIGS,
    TABLES.ACCOUNTS, TABLES.ACCOUNT_SLOTS, TABLES.PACKAGE_PRODUCT];
  for (const table of [...new Set(lockTables)]) if (await exists(trx, table)) await trx.raw("LOCK TABLE ?? IN ACCESS EXCLUSIVE MODE", [table]);
  const plan = await inspectConversion(trx, grouping);
  if (plan.errors.length) throw new Error(`Không chuyển đổi: ${JSON.stringify(plan.errors)}`);
  const G = COLS.PRODUCT_PACKAGE;
  await trx.schema.createTable(TABLES.PRODUCT_PACKAGE, (t) => {
    t.bigIncrements(G.ID).primary();
    t.bigInteger(G.PRODUCT_ID).notNullable().references(COLS.PRODUCT.ID).inTable(TABLES.PRODUCT).onDelete("RESTRICT");
    t.text(G.NAME).notNullable(); t.boolean(G.IS_ACTIVE).notNullable().defaultTo(true); t.timestamps(true, true);
    t.index(G.PRODUCT_ID);
  });
  // Names are labels. Group identity is always its ID.
  if (plan.packages.length) await trx(TABLES.PRODUCT_PACKAGE).insert(plan.packages);
  await trx.raw("SELECT setval(pg_get_serial_sequence(?, 'id'), GREATEST(COALESCE((SELECT MAX(id) FROM ??), 1), 1), EXISTS(SELECT 1 FROM ??))",
    [TABLES.PRODUCT_PACKAGE, TABLES.PRODUCT_PACKAGE, TABLES.PRODUCT_PACKAGE]);
  await trx.raw("ALTER TABLE ?? RENAME TO ??", [legacy.term, TABLES.PACKAGE_TERM.split(".").pop()]);
  await trx.schema.alterTable(TABLES.PACKAGE_TERM, (t) => {
    t.bigInteger("package_id").references(G.ID).inTable(TABLES.PRODUCT_PACKAGE).onDelete("RESTRICT");
    t.integer("duration_value"); t.text("duration_unit");
  });
  for (const row of plan.mappings) await trx(TABLES.PACKAGE_TERM).where("id", row.id)
    .update({ package_id: row.package_id, duration_value: row.duration_value, duration_unit: row.duration_unit });
  await trx.raw("ALTER TABLE ?? ALTER COLUMN package_id SET NOT NULL, ALTER COLUMN duration_value SET NOT NULL, ALTER COLUMN duration_unit SET NOT NULL", [TABLES.PACKAGE_TERM]);
  await trx.raw("ALTER TABLE ?? ADD CONSTRAINT package_term_duration_check CHECK(duration_value > 0 AND duration_unit IN ('day','month')), ADD CONSTRAINT package_term_unique UNIQUE(package_id,duration_value,duration_unit)", [TABLES.PACKAGE_TERM]);
  await trx.schema.alterTable(TABLES.PACKAGE_TERM, (t) => t.dropColumn("product_id"));
  for (const [oldTable, newTable] of renames()) {
    if (!await exists(trx, oldTable)) continue;
    if (oldTable !== newTable) await trx.raw("ALTER TABLE ?? RENAME TO ??", [oldTable, newTable.split(".").pop()]);
    await trx.raw("ALTER TABLE ?? RENAME COLUMN variant_id TO package_term_id", [newTable]);
  }
  await trx.schema.createTable(TABLES.CATALOG_CONVERSION, (t) => {
    t.integer("id").primary({ constraintName: "catalog_conversion_pkey" }); t.text("grouping").notNullable(); t.jsonb("mapping").notNullable();
    t.jsonb("snapshots").notNullable(); t.timestamp("created_at", { useTz: true }).defaultTo(trx.fn.now());
  });
  await trx(TABLES.CATALOG_CONVERSION).insert({ id: 1, grouping, mapping: JSON.stringify(plan.mappings), snapshots: JSON.stringify(plan.snapshots) });
  const result = await verifyConversion(trx);
  if (result.errors.length) throw new Error(`Đối chiếu thất bại: ${JSON.stringify(result.errors)}`);
  // Dedicated outbox event; no order/payment/key subscriber is triggered by this event.
  const E = COLS.DOMAIN_EVENT_STORE;
  await trx(TABLES.DOMAIN_EVENT_STORE).insert({ [E.EVENT_NAME]: "PRODUCT_CATALOG_CONVERTED", [E.AGGREGATE_TYPE]: "PRODUCT_CATALOG",
    [E.AGGREGATE_ID]: "1", [E.PAYLOAD]: JSON.stringify({ sourceCount: plan.sourceCount, packageCount: plan.packages.length, grouping }),
    [E.SOURCE]: "CATALOG_MIGRATION", [E.STATUS]: "PENDING", [E.SCHEMA_VERSION]: 1, [E.ATTEMPTS]: 0 });
  return result;
}

module.exports = { inspectConversion, applyConversion, verifyConversion, snapshots };
