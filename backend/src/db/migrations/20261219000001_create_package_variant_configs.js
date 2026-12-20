const { TABLES, COLS } = require("../tables");

exports.up = async function (knex) {
  const C = COLS.PACKAGE_VARIANT_CONFIGS;
  await knex.schema.createTable(TABLES.PACKAGE_VARIANT_CONFIGS, (table) => {
    table.bigIncrements(C.ID).primary();
    table.bigInteger(C.PRODUCT_NAME_ID).notNullable().references(COLS.PRODUCT_NAMES.ID).inTable(TABLES.PRODUCT_NAMES).onDelete("CASCADE");
    table.bigInteger(C.VARIANT_ID).notNullable().references(COLS.VARIANT.ID).inTable(TABLES.VARIANT).onDelete("CASCADE");
    table.decimal(C.CAPACITY_GB, 14, 3).nullable();
    table.timestamps(true, true);
    table.unique([C.PRODUCT_NAME_ID, C.VARIANT_ID], { indexName: "package_variant_configs_product_variant_unique" });
    table.index(C.VARIANT_ID, "package_variant_configs_variant_idx");
    table.check("capacity_gb >= 0 AND capacity_gb < 100000000000");
  });

  // One-time conversion of the old product/name matcher. Runtime never infers names.
  const names = await knex(TABLES.PRODUCT_NAMES).select("*");
  const variants = await knex({ v: TABLES.VARIANT }).join({ p: TABLES.PRODUCT }, "p.id", "v.product_id")
    .select("v.id", "v.product_id", "v.variant_name", "v.display_name", "p.package_name");
  const normalize = (text) => String(text || "").toLowerCase().replace(/[\s\-_]+/g, "");
  const rows = [];
  for (const name of names) {
    const label = normalize(name.name);
    for (const variant of variants) {
      const matches = name.product_id ? String(name.product_id) === String(variant.product_id) : label && (
        [normalize(variant.package_name)].some((value) => value && (value === label || value.includes(label) || label.includes(value))) ||
        normalize(variant.display_name).includes(label) || normalize(variant.variant_name).includes(label));
      if (!matches) continue;
      const text = `${variant.variant_name || ""} ${variant.display_name || ""}`.toLowerCase();
      const tb = text.match(/(\d+(?:\.\d+)?)\s*tb/);
      const gb = text.match(/(\d+)\s*gb/);
      const capacity = tb ? Math.round(Number(tb[1]) * 1000) : gb ? Number(gb[1]) : null;
      rows.push({ [C.PRODUCT_NAME_ID]: name.id, [C.VARIANT_ID]: variant.id, [C.CAPACITY_GB]: capacity });
    }
  }
  for (let offset = 0; offset < rows.length; offset += 500) {
    await knex(TABLES.PACKAGE_VARIANT_CONFIGS).insert(rows.slice(offset, offset + 500));
  }
};

exports.down = async function (knex) {
  await knex.schema.dropTable(TABLES.PACKAGE_VARIANT_CONFIGS);
};
