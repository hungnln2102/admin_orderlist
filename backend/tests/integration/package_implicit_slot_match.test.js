require("module-alias/register");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { db, TABLES } = require("@/db");
const service = require("@/domains/products/services/packageProductService");

test("implicit slot matching works without enabling warehouse tracking rule", { timeout: 20000 }, async (t) => {
  const token = randomUUID();
  let product;
  let pn;
  let pkgGroup;
  let term;
  let tag;
  let otherTag;
  const accounts = [];
  const slots = [];
  const packages = [];
  const orderCodes = [];

  t.after(async () => {
    if (orderCodes.length) await db(TABLES.ORDER_LIST).whereIn("id_order", orderCodes).del();
    if (slots.length) await db(TABLES.WAREHOUSE_SOURCE_TAGS).whereIn("slot_id", slots.map((s) => s.id)).del();
    if (packages.length) await db(TABLES.PACKAGE_PRODUCT).whereIn("id", packages.map((p) => p.id)).del();
    if (slots.length) await db(TABLES.ACCOUNT_SLOTS).whereIn("id", slots.map((s) => s.id)).del();
    if (accounts.length) await db(TABLES.ACCOUNTS).whereIn("id", accounts.map((a) => a.id)).del();
    if (pkgGroup) await db(TABLES.WAREHOUSE_PACKAGE_RULES).where("package_id", pkgGroup.id).del();
    if (term) await db(TABLES.PACKAGE_TERM).where("id", term.id).del();
    if (pkgGroup) await db(TABLES.PRODUCT_PACKAGE).where("id", pkgGroup.id).del();
    if (pn) await db(TABLES.PRODUCT_NAMES).where("id", pn.id).del();
    if (tag || otherTag) {
      await db(TABLES.WAREHOUSE_TAGS).whereIn("id", [tag?.id, otherTag?.id].filter(Boolean)).del();
    }
    if (product) await db(TABLES.PRODUCT).where("id", product.id).del();
    await db.destroy();
  });

  [product] = await db(TABLES.PRODUCT)
    .insert({ package_name: `GoogleOne-${token}`, is_active: true })
    .returning("*");
  [pn] = await db(TABLES.PRODUCT_NAMES)
    .insert({ name: `GoogleOne-${token}`, product_id: product.id, is_package: true, requires_storage: true })
    .returning("*");
  [pkgGroup] = await db(TABLES.PRODUCT_PACKAGE)
    .insert({ product_id: product.id, name: `GeminiPro_Add_${token}`, is_active: true })
    .returning("*");
  [term] = await db(TABLES.PACKAGE_TERM)
    .insert({ package_id: pkgGroup.id, duration_value: 12, duration_unit: "month", is_active: true })
    .returning("*");
  [tag] = await db(TABLES.WAREHOUSE_TAGS)
    .insert({ name: `Gemini Pro ${token}`, kind: "service", product_id: product.id })
    .returning("*");
  [otherTag] = await db(TABLES.WAREHOUSE_TAGS)
    .insert({ name: `Storage Only ${token}`, kind: "service", product_id: product.id })
    .returning("*");

  await db(TABLES.WAREHOUSE_PACKAGE_RULES).insert({
    package_id: pkgGroup.id,
    tag_id: tag.id,
    enabled: false,
    auto_create_key: false,
    slots: 1,
  });

  const sharedEmail = `kelvin-${token}@example.test`;
  const [account] = await db(TABLES.ACCOUNTS)
    .insert({ product_name_id: pn.id, account_username: sharedEmail })
    .returning("*");
  accounts.push(account);

  const [matchingSlot] = await db(TABLES.ACCOUNT_SLOTS)
    .insert({ account_id: account.id, name_id: pn.id, slot_index: 1, status: "AVAILABLE", status_check_enabled: false })
    .returning("*");
  const [nonMatchingSlot] = await db(TABLES.ACCOUNT_SLOTS)
    .insert({ account_id: account.id, name_id: pn.id, slot_index: 2, status: "AVAILABLE", status_check_enabled: false })
    .returning("*");
  slots.push(matchingSlot, nonMatchingSlot);

  await db(TABLES.WAREHOUSE_SOURCE_TAGS).insert([
    { slot_id: matchingSlot.id, tag_id: tag.id },
    { slot_id: nonMatchingSlot.id, tag_id: otherTag.id },
  ]);

  const [matchingPkg] = await db(TABLES.PACKAGE_PRODUCT)
    .insert({ account_id: account.id, product_name_id: pn.id, account_slot_id: matchingSlot.id, slot: 5, match_rule: "slot" })
    .returning("*");
  const [nonMatchingPkg] = await db(TABLES.PACKAGE_PRODUCT)
    .insert({ account_id: account.id, product_name_id: pn.id, account_slot_id: nonMatchingSlot.id, slot: 5, match_rule: "slot" })
    .returning("*");
  packages.push(matchingPkg, nonMatchingPkg);

  const orderCode = `IMPLICIT-${token.slice(0, 8).toUpperCase()}`;
  orderCodes.push(orderCode);
  await db(TABLES.ORDER_LIST).insert({
    id_order: orderCode,
    id_product: String(term.id),
    customer: "@halyth1903",
    information_order: "halyth.2714@gmail.com",
    slot: sharedEmail,
    status: "PAID",
    expired_at: "2099-01-01",
  });

  const listed = await service.getPackageProducts({ productNameId: pn.id });
  const matched = listed.find((p) => p.id === matchingPkg.id);
  const unmatched = listed.find((p) => p.id === nonMatchingPkg.id);

  assert.equal(matched.usedSlots, 1);
  assert.equal(matched.capacityIncomplete, false);
  assert.equal(matched.remainingCapacity, null);
  assert.equal(matched.slotAssignments.length, 1);
  assert.equal(matched.slotAssignments[0].orderCode, orderCode);
  assert.equal(matched.slotAssignments[0].matchedBy, "slot");
  assert.equal(matched.slotAssignments[0].capacity, 0);
  assert.equal(matched.slotAssignments[0].capacityMissing, false);

  assert.equal(unmatched.usedSlots, 0);
  assert.equal(unmatched.slotAssignments.length, 0);

  const usageRows = await service.getPackageProducts({ productNameId: pn.id, usageOnly: true });
  assert.equal(usageRows.find((r) => Number(r.packageProductId) === Number(matchingPkg.id)).usedSlots, 1);
  assert.equal(usageRows.find((r) => Number(r.packageProductId) === Number(nonMatchingPkg.id)).usedSlots, 0);
});
