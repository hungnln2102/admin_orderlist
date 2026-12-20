const { TABLES: T, COLS: C } = require("../tables");
const hasTable = (knex, table) => {
  const parts = table.split(".");
  return parts.length === 2 ? knex.schema.withSchema(parts[0]).hasTable(parts[1]) : knex.schema.hasTable(table);
};
exports.up = async (knex) => {
  if (await hasTable(knex, T.WAREHOUSE_TAGS)) {
    for (const table of [T.WAREHOUSE_SOURCE_TAGS, T.WAREHOUSE_PACKAGE_RULES, T.WAREHOUSE_ALLOCATIONS]) {
      if (!await hasTable(knex, table)) throw new Error("Incomplete warehouse resource migration");
    }
    return;
  }
  const A = C.WAREHOUSE_TAGS, L = C.WAREHOUSE_SOURCE_TAGS, R = C.WAREHOUSE_PACKAGE_RULES, P = C.WAREHOUSE_ALLOCATIONS;
  await knex.schema.createTable(T.WAREHOUSE_TAGS, (t) => {
    t.bigIncrements(A.ID);
    t.bigInteger(A.PRODUCT_ID).nullable().references(C.PRODUCT.ID).inTable(T.PRODUCT).onDelete("RESTRICT");
    t.text(A.NAME).notNullable(); t.text(A.KIND).notNullable();
    t.text(A.RESOURCE_KEY); t.text(A.UNIT); t.decimal(A.VALUE, 16, 3);
    t.timestamp(A.CREATED_AT).defaultTo(knex.fn.now());
    t.check("kind IN ('service', 'resource')");
    t.check("(kind = 'service' AND value IS NULL AND unit IS NULL AND resource_key IS NULL) OR (kind = 'resource' AND value > 0 AND unit IS NOT NULL AND resource_key IS NOT NULL)");
  });
  await knex.raw("CREATE UNIQUE INDEX warehouse_tag_identity ON ?? (COALESCE(product_id, 0), LOWER(name))", [T.WAREHOUSE_TAGS]);
  await knex.schema.createTable(T.WAREHOUSE_SOURCE_TAGS, (t) => {
    t.bigInteger(L.SLOT_ID).notNullable().references(C.ACCOUNT_SLOTS.ID).inTable(T.ACCOUNT_SLOTS).onDelete("CASCADE");
    t.bigInteger(L.TAG_ID).notNullable().references(A.ID).inTable(T.WAREHOUSE_TAGS).onDelete("RESTRICT");
    t.primary([L.SLOT_ID, L.TAG_ID], { constraintName: "warehouse_source_tags_pk" });
  });
  await knex.schema.createTable(T.WAREHOUSE_PACKAGE_RULES, (t) => {
    t.bigInteger(R.PACKAGE_ID).notNullable().references(C.PRODUCT_PACKAGE.ID).inTable(T.PRODUCT_PACKAGE).onDelete("CASCADE");
    t.primary([R.PACKAGE_ID], { constraintName: "warehouse_package_rules_pk" });
    t.bigInteger(R.TAG_ID).references(A.ID).inTable(T.WAREHOUSE_TAGS).onDelete("RESTRICT");
    t.boolean(R.ENABLED).notNullable().defaultTo(false); t.integer(R.SLOTS).notNullable().defaultTo(1);
    t.text(R.RESOURCE_KEY); t.text(R.UNIT); t.decimal(R.AMOUNT, 16, 3);
    t.timestamp(R.UPDATED_AT).defaultTo(knex.fn.now());
    t.check("slots > 0 AND (NOT enabled OR tag_id IS NOT NULL)");
    t.check("(amount IS NULL AND unit IS NULL AND resource_key IS NULL) OR (amount >= 0 AND unit IS NOT NULL AND resource_key IS NOT NULL)");
  });
  await knex.schema.createTable(T.WAREHOUSE_ALLOCATIONS, (t) => {
    t.bigIncrements(P.ID); t.text(P.ORDER_CODE);
    t.bigInteger(P.KEY_ID).references(C.ACTIVATION_KEYS.ID).inTable(T.ACTIVATION_KEYS).onDelete("SET NULL");
    t.unique([P.ORDER_CODE], { indexName: "warehouse_allocation_order_unique" });
    t.unique([P.KEY_ID], { indexName: "warehouse_allocation_key_unique" });
    t.bigInteger(P.PACKAGE_PRODUCT_ID).references(C.PACKAGE_PRODUCT.ID).inTable(T.PACKAGE_PRODUCT).onDelete("SET NULL");
    t.bigInteger(P.SOURCE_ID).notNullable().references(C.ACCOUNT_SLOTS.ID).inTable(T.ACCOUNT_SLOTS).onDelete("RESTRICT");
    t.integer(P.SLOTS).notNullable(); t.text(P.RESOURCE_KEY); t.text(P.UNIT); t.decimal(P.AMOUNT, 16, 3);
    t.date(P.EXPIRES_AT); t.timestamp(P.RELEASED_AT); t.timestamp(P.CREATED_AT).defaultTo(knex.fn.now());
    t.check("slots > 0 AND (order_code IS NOT NULL OR key_id IS NOT NULL)");
    t.index([P.SOURCE_ID, P.RELEASED_AT], "warehouse_allocation_source_idx");
  });
  await require("../../../scripts/convertWarehouseResources").convert({ apply: true, connection: knex, schemaReady: true });
};
exports.hasTable = hasTable;
exports.down = async (knex) => {
  for (const table of [T.WAREHOUSE_ALLOCATIONS, T.WAREHOUSE_PACKAGE_RULES, T.WAREHOUSE_SOURCE_TAGS, T.WAREHOUSE_TAGS]) await knex.schema.dropTable(table);
};
