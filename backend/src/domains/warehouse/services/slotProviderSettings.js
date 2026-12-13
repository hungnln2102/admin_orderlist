const { COLS } = require("@/db/tables");
const SS = COLS.ACCOUNT_SLOTS;

function isAdobeManualProfileAvailable(slot, productName) {
  return /^adobe\b/i.test(String(productName || "").trim())
    && slot[SS.STATUS_CHECK_ENABLED] === false
    && typeof slot[SS.PROFILE_NAME] === "string"
    && slot[SS.PROFILE_NAME].trim().length > 0;
}

function effectiveSlotStatus(slot, productName) {
  const status = slot[SS.STATUS] || "AVAILABLE";
  return String(status).trim().toUpperCase() === "UNAVAILABLE" && isAdobeManualProfileAvailable(slot, productName)
    ? "AVAILABLE" : status;
}

function slotProviderSettings(payload, existingSlot = {}, productName = "") {
  const values = {};
  for (const [property, column] of [
    ["otpEnabled", SS.OTP_ENABLED],
    ["statusCheckEnabled", SS.STATUS_CHECK_ENABLED],
  ]) {
    if (payload[property] === undefined) continue;
    if (typeof payload[property] !== "boolean") throw new TypeError(`Invalid ${property}`);
    values[column] = payload[property];
  }
  for (const [property, column] of [
    ["providerKey", SS.PROVIDER_KEY],
    ["statusProviderKey", SS.STATUS_PROVIDER_KEY],
  ]) {
    if (payload[property] !== undefined) values[column] = String(payload[property] ?? "").trim() || null;
  }
  if (payload.profileName !== undefined) {
    if (payload.profileName !== null && typeof payload.profileName !== "string") {
      throw new TypeError("Invalid profileName");
    }
    const profileName = payload.profileName?.trim() || null;
    if (profileName && profileName.length > 255) throw new TypeError("Profile name must not exceed 255 characters");
    values[SS.PROFILE_NAME] = profileName;
  }
  const merged = { ...existingSlot, ...values };
  if (String(existingSlot[SS.STATUS] || "").trim().toUpperCase() === "UNAVAILABLE"
      && isAdobeManualProfileAvailable(merged, productName)) values[SS.STATUS] = "AVAILABLE";
  return values;
}

module.exports = { slotProviderSettings, isAdobeManualProfileAvailable, effectiveSlotStatus };
