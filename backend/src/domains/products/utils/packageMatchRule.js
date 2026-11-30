function normalizeMatchRule(matchRule) {
  return typeof matchRule === "string" ? matchRule.trim().toLowerCase() : "";
}

/**
 * Evaluate package match_rule ("slot", "both", "information", "information_order")
 * using the same fallback semantics as Kho Gói Sản Phẩm (defaulting to information_order).
 */
function matchesPackageOrderRule(matchRule, { matchesInfo = false, matchesSlot = false } = {}) {
  switch (normalizeMatchRule(matchRule) || "information") {
    case "slot":
      return Boolean(matchesSlot);
    case "both":
      return Boolean(matchesInfo || matchesSlot);
    case "information":
    case "information_order":
    default:
      return Boolean(matchesInfo);
  }
}

module.exports = {
  normalizeMatchRule,
  matchesPackageOrderRule,
};
