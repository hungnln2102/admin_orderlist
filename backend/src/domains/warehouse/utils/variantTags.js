const TAG_SPLIT_REGEX = /\s*,\s*/;

/**
 * Tách chuỗi variant_tag (VD: "5000Gb, Gemini Plus") thành mảng tag sạch, không trùng.
 */
function parseVariantTags(raw) {
  if (!raw) return [];
  const items = Array.isArray(raw) ? raw : String(raw).split(TAG_SPLIT_REGEX);
  const seen = new Set();
  const result = [];
  for (const item of items) {
    const cleaned = String(item || "").trim();
    if (!cleaned || cleaned === "Chưa gắn tag") continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(cleaned);
  }
  return result;
}

/**
 * Chuẩn hóa mảng/chuỗi tag thành chuỗi lưu DB ("tag1, tag2") hoặc null nếu rỗng.
 */
function formatVariantTags(raw) {
  const tags = parseVariantTags(raw);
  return tags.length > 0 ? tags.join(", ") : null;
}

/**
 * Kiểm tra chuỗi variant_tag có chứa targetTag (không phân biệt hoa thường) hay không.
 */
function hasVariantTag(raw, targetTag) {
  const target = String(targetTag || "").trim().toLowerCase();
  if (!target) return false;
  return parseVariantTags(raw).some((tag) => tag.toLowerCase() === target);
}

module.exports = {
  parseVariantTags,
  formatVariantTags,
  hasVariantTag,
};
