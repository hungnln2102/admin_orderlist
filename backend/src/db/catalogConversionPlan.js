// Only the conversion reads legacy suffixes. Runtime uses explicit term fields.
const { validateDuration } = require("../domains/products/utils/packageTerm");
const SUFFIX = /--([1-9]\d*)\s*([md])$/i;

function buildConversionPlan(rows, grouping = "prefix") {
  if (grouping !== "prefix") throw new Error("Phương án đã chốt: gom gói theo tiền tố trước --xm/--xd.");
  const groups = new Map();
  const errors = [];
  const mappings = [];
  for (const row of rows) {
    const display = String(row.display_name || "").trim();
    const variant = String(row.variant_name || "").trim();
    const dm = display.match(SUFFIX);
    const vm = variant.match(SUFFIX);
    const match = dm || vm;
    if (!match || !row.product_id) { errors.push({ id: row.id, reason: "Thiếu Product hoặc hậu tố --xm/--xd." }); continue; }
    if (dm && vm && (Number(dm[1]) !== Number(vm[1]) || dm[2].toLowerCase() !== vm[2].toLowerCase())) {
      errors.push({ id: row.id, reason: "Hai tên chứa thời hạn khác nhau." }); continue;
    }
    let term;
    try { term = validateDuration(match[1], match[2].toLowerCase() === "m" ? "month" : "day"); }
    catch (error) { errors.push({ id: row.id, reason: error.message }); continue; }
    const prefix = (dm ? display.slice(0, dm.index) : variant.slice(0, vm.index)).trim();
    const packageName = prefix;
    if (!packageName) { errors.push({ id: row.id, reason: "Tên gói trống." }); continue; }
    const key = `${row.product_id}::${packageName.toLocaleLowerCase("vi")}`;
    if (!groups.has(key)) groups.set(key, { id: row.id, product_id: row.product_id, name: packageName, terms: new Set() });
    const group = groups.get(key);
    const termKey = `${term.duration_value}:${term.duration_unit}`;
    if (group.terms.has(termKey)) { errors.push({ id: row.id, reason: `Trùng thời hạn trong gói ${packageName}.` }); continue; }
    group.terms.add(termKey);
    mappings.push({ id: row.id, product_id: row.product_id, package_id: group.id, package_name: group.name, ...term });
  }
  return { grouping, sourceCount: rows.length, packages: [...groups.values()].map(({ terms, ...group }) => group), mappings, errors };
}

module.exports = { buildConversionPlan };
