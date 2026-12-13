require("module-alias/register");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { slotProviderSettings } = require("../../src/domains/warehouse/services/slotProviderSettings");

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
