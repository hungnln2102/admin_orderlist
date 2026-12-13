require("module-alias/register");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { slotProviderSettings, isAdobeManualProfileAvailable, effectiveSlotStatus } = require("../../src/domains/warehouse/services/slotProviderSettings");

test("slot settings preserve omitted fields and explicit false, normalize profile", () => {
  assert.deepEqual(slotProviderSettings({}), {});
  assert.deepEqual(slotProviderSettings({ statusCheckEnabled: false, profileName: "  Profile 1  " }), {
    status_check_enabled: false, profile_name: "Profile 1",
  });
  assert.deepEqual(slotProviderSettings({ profileName: " " }), { profile_name: null });
  assert.deepEqual(slotProviderSettings({ profileName: null }), { profile_name: null });
});

test("slot settings reject invalid profile before persistence", () => {
  assert.throws(() => slotProviderSettings({ profileName: "x".repeat(256) }), /255/);
  assert.throws(() => slotProviderSettings({ profileName: 5 }), /profileName/);
  assert.throws(() => slotProviderSettings({ statusCheckEnabled: null }), /statusCheckEnabled/);
});


test("manual Adobe policy merges partial settings and only recovers raw UNAVAILABLE", () => {
  const existing = { status: "UNAVAILABLE", status_check_enabled: false, profile_name: "Profile A", password: "untouched" };
  assert.equal(slotProviderSettings({ profileName: "Profile B" }, existing, "Adobe Premium").status, "AVAILABLE");
  assert.equal(slotProviderSettings({ statusCheckEnabled: false }, { ...existing, status_check_enabled: true }, "Adobe").status, "AVAILABLE");
  assert.deepEqual(slotProviderSettings({}, existing, "Adobe"), { status: "AVAILABLE" });
  assert.deepEqual(slotProviderSettings({}, existing, "Netflix"), {});
  assert.equal(slotProviderSettings({ statusCheckEnabled: true }, existing, "Adobe").status, undefined);
  assert.equal(slotProviderSettings({ profileName: " " }, existing, "Adobe").status, undefined);
  assert.equal(slotProviderSettings({ profileName: "B" }, existing, "Netflix").status, undefined);
  assert.equal(slotProviderSettings({ profileName: "B" }, { ...existing, status: "IN_USE" }, "Adobe").status, undefined);
  assert.equal(effectiveSlotStatus(existing, "Adobe"), "AVAILABLE");
  assert.equal(effectiveSlotStatus({ ...existing, status: "IN_USE" }, "Adobe"), "IN_USE");
  assert.equal(effectiveSlotStatus(existing, "Netflix"), "UNAVAILABLE");
  assert.equal(isAdobeManualProfileAvailable({ ...existing, status_check_enabled: null }, "Adobe"), false);
  assert.equal(isAdobeManualProfileAvailable({ ...existing, profile_name: " " }, "Adobe"), false);
  assert.equal(isAdobeManualProfileAvailable(existing, "AdobeOther"), false);
});
