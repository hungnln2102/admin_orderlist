const { test } = require("node:test");
const assert = require("node:assert/strict");
const { buildConversionPlan } = require("../../src/db/catalogConversionPlan");
const { validateDuration, formatTermDuration, formatTermName } = require("../../src/domains/products/utils/packageTerm");
const { addTermToDate } = require("../../src/domains/products/utils/termDates");

test("conversion groups by prefix inside each Product and preserves old IDs", () => {
  const plan = buildConversionPlan([
    { id: "2", product_id: "1", display_name: "Adobe_1PC--3m", variant_name: "Same label" },
    { id: "3", product_id: "1", display_name: "Adobe_1PC--6m", variant_name: "Different label" },
    { id: "4", product_id: "1", display_name: "Adobe80_1PC--12m", variant_name: "Same label" },
    { id: "5", product_id: "2", display_name: "Adobe_1PC--30d", variant_name: "Same label" },
  ], "prefix");
  assert.deepEqual(plan.errors, []);
  assert.equal(plan.packages.length, 3);
  assert.deepEqual(plan.mappings.map((r) => [r.id, r.package_id, r.duration_value, r.duration_unit]),
    [["2", "2", 3, "month"], ["3", "2", 6, "month"], ["4", "4", 12, "month"], ["5", "5", 30, "day"]]);
});

test("conversion rejects invalid, contradictory and duplicate terms", () => {
  const row = { id: "1", product_id: "1", display_name: "G--1m", variant_name: "G" };
  for (const rows of [[{ ...row, display_name: "G" }], [{ ...row, display_name: "G--0m" }],
    [{ ...row, variant_name: "G--30d" }], [row, { ...row, id: "2" }]]) {
    assert.ok(buildConversionPlan(rows, "prefix").errors.length > 0);
  }
});

test("days and months stay distinct and dates clamp at month end", () => {
  assert.deepEqual(validateDuration("30", "day"), { duration_value: 30, duration_unit: "day" });
  assert.equal(formatTermDuration(30, "day").durationMonths, null);
  assert.equal(addTermToDate("2027-01-31", 1, "month"), "2027-02-28");
  assert.equal(addTermToDate("2028-01-31", 1, "month"), "2028-02-29");
  assert.equal(addTermToDate("2027-01-31", 30, "day"), "2027-03-02");
  for (const bad of [0, -1, 1.5, true, "1x", Infinity]) assert.throws(() => validateDuration(bad, "day"));
  assert.throws(() => validateDuration(1, "year"));
});

test("term names are always package plus duration", () => {
  assert.equal(formatTermName("Adobe Renew", 3, "month"), "Adobe Renew · 3 tháng");
  assert.equal(formatTermName("Adobe Renew", 30, "day"), "Adobe Renew · 30 ngày");
});
