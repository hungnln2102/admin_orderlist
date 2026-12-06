const DURATION_SUFFIX_REGEX = /--(\d+)\s*([dmy])$/i;

function formatDurationUnit(amount, unit) {
  if (!Number.isFinite(amount) || amount <= 0) {
    return { duration: "", durationTag: "", durationMonths: null };
  }
  if (unit === "m") {
    return {
      duration: `${amount} tháng`,
      durationTag: `${amount}T`,
      durationMonths: amount,
    };
  }
  if (unit === "y") {
    const months = amount * 12;
    return {
      duration: `${months} tháng`,
      durationTag: `${months}T`,
      durationMonths: months,
    };
  }
  if (unit === "d") {
    return {
      duration: `${amount} ngày`,
      durationTag: `${amount}N`,
      durationMonths: Number((amount / 30).toFixed(4)),
    };
  }
  return { duration: "", durationTag: "", durationMonths: null };
}

function formatGroupLabelFromPrefix(prefix) {
  const cleaned = String(prefix || "")
    .replace(/[_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "";
  return cleaned
    .split(" ")
    .map((word) => (/[A-Z]/.test(word) ? word : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(" ");
}

/**
 * Phân giải đầy đủ thông tin thời hạn --xm / --xd / --xy và khóa nhóm từ displayName/variantName.
 * Hỗ trợ cả trường hợp --xm nằm ở displayName (Adobe_Renew--1m) lẫn variantName (Netflix_Slot--1m).
 */
function parseVariantDurationInfo(displayName, variantName, parentPackageName = "") {
  const rawDisplay = String(displayName || "").trim();
  const rawVariant = String(variantName || "").trim();
  const rawParent = String(parentPackageName || "").trim();

  const displayMatch = rawDisplay.match(DURATION_SUFFIX_REGEX);
  const variantMatch = rawVariant.match(DURATION_SUFFIX_REGEX);

  let duration = "";
  let durationTag = "";
  let durationMonths = null;
  let suffix = "";
  let prefix = "";
  let suffixLocation = null;

  if (displayMatch) {
    const amount = Number(displayMatch[1]);
    const unit = displayMatch[2].toLowerCase();
    ({ duration, durationTag, durationMonths } = formatDurationUnit(amount, unit));
    suffix = displayMatch[0];
    prefix = rawDisplay.slice(0, displayMatch.index).trim();
    suffixLocation = "display";
  } else if (variantMatch) {
    const amount = Number(variantMatch[1]);
    const unit = variantMatch[2].toLowerCase();
    ({ duration, durationTag, durationMonths } = formatDurationUnit(amount, unit));
    suffix = variantMatch[0];
    prefix = rawVariant.slice(0, variantMatch.index).trim();
    suffixLocation = "variant";
  } else {
    prefix = rawDisplay || rawVariant;
  }

  const variantGroup = (prefix || rawVariant || rawDisplay).toLowerCase();

  let groupLabel = "";
  if (rawVariant && !DURATION_SUFFIX_REGEX.test(rawVariant)) {
    groupLabel = rawVariant;
  } else if (prefix) {
    groupLabel = formatGroupLabelFromPrefix(prefix);
  } else {
    groupLabel = rawParent || rawDisplay || rawVariant;
  }

  return {
    duration,
    durationTag,
    durationMonths,
    suffix,
    prefix: prefix || rawVariant || rawDisplay,
    variantGroup,
    groupLabel,
    suffixLocation,
  };
}

/**
 * Giữ nguyên chữ ký cũ cho publicPricingService: chỉ đọc hậu tố từ displayName.
 */
function parseVariantDurationAndGroup(displayName, variantName) {
  const rawDisplay = String(displayName || "").trim();
  const rawVariant = String(variantName || "").trim();
  const match = rawDisplay.match(DURATION_SUFFIX_REGEX);

  let duration = "";
  let durationMonths = null;
  let prefix = rawDisplay;

  if (match) {
    const amount = Number(match[1]);
    const unit = match[2].toLowerCase();
    prefix = rawDisplay.slice(0, match.index).trim();
    ({ duration, durationMonths } = formatDurationUnit(amount, unit));
  }

  const variantGroup = (prefix || rawVariant || rawDisplay).toLowerCase();

  return {
    duration,
    durationMonths,
    variantGroup,
  };
}

module.exports = {
  DURATION_SUFFIX_REGEX,
  parseVariantDurationInfo,
  parseVariantDurationAndGroup,
};
