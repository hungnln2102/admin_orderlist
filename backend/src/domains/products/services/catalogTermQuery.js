const { TABLES, COLS } = require("@/db/tables");
const T = COLS.PACKAGE_TERM;
const G = COLS.PRODUCT_PACKAGE;

// Only aliases defined in source code are accepted. Values never enter SQL here.
function termLabelSql(term = "v", group = "pkg") {
  if (![term, group].every((alias) => /^[a-z_]+$/.test(alias))) throw new Error("Invalid catalog alias");
  return `concat(${group}.${G.NAME}, ' · ', ${term}.${T.DURATION_VALUE}::text, ' ', CASE ${term}.${T.DURATION_UNIT} WHEN 'month' THEN 'tháng' ELSE 'ngày' END)`;
}

function catalogTermSource(connection) {
  return connection({ t: TABLES.PACKAGE_TERM })
    .join({ g: TABLES.PRODUCT_PACKAGE }, `g.${G.ID}`, `t.${T.PACKAGE_ID}`)
    .select("t.*", `g.${G.NAME} as package_name`, `g.${G.NAME} as variant_name`, `g.${G.PRODUCT_ID}`,
      connection.raw(`${termLabelSql("t", "g")} as display_name`));
}

function catalogTerms(connection) {
  return connection(catalogTermSource(connection).as("catalog_term"));
}

module.exports = { termLabelSql, catalogTermSource, catalogTerms };
