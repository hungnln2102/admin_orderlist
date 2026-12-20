const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("../../../frontend/node_modules/typescript");
const modules = new Map();

function loadTypeScript(filename) {
  if (modules.has(filename)) return modules.get(filename).exports;
  const loaded = { exports: {} };
  modules.set(filename, loaded);
  const source = fs.readFileSync(filename, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    fileName: filename,
  }).outputText;
  const evaluate = vm.runInThisContext("(function(require, module, exports) {" + compiled + "\n})", { filename });
  evaluate((specifier) => {
    if (!specifier.startsWith(".")) throw new Error("Unexpected dependency: " + specifier);
    return loadTypeScript(path.resolve(path.dirname(filename), specifier + ".ts"));
  }, loaded, loaded.exports);
  return loaded.exports;
}

const { getDisplayProductName } = loadTypeScript(path.resolve(__dirname, "../../../frontend/src/features/orders/types.ts"));

const cases = [
  ["month from catalog", 1, [{ id: 1, package_product: "Adobe", san_pham: "Old--12m", duration_value: 1, duration_unit: "month" }], "Adobe", "Misleading--12m", "Adobe · 1 tháng"],
  ["day from catalog", 2, [{ id: 2, package_product: "Adobe", san_pham: "Old--1m", duration_value: 30, duration_unit: "day" }], "Adobe", "Old--1m", "Adobe · 30 ngày"],
  ["no catalog does not infer names", 14, [], "Autodesk", "Autodesk--12m", "Autodesk--12m"],
];
for (const [name, id, catalog, variant, display, expected] of cases) {
  test("order product label: " + name, () => assert.equal(getDisplayProductName(id, catalog, variant, display), expected));
}
test("order product label uses explicit order metadata without loading catalog", () => {
  assert.equal(getDisplayProductName(1, [], "Adobe", "Misleading--1m", { duration_value: 12, duration_unit: "month" }), "Adobe · 12 tháng");
});
