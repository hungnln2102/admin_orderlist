/**
 * Tự động sinh tên hiển thị (display_name) thân thiện từ Product chính và mã biến thể (variant_name).
 * Ví dụ:
 *  - ("Adobe", "Adobe_Add--3m")       -> "Adobe Add 3 Tháng"
 *  - ("YouTube", "Youtube_Fam--12m")  -> "YouTube Fam 12 Tháng"
 *  - ("Canva", "Pro--1y")             -> "Canva Pro 1 Năm"
 *  - ("Netflix", "4K_Slot--30d")      -> "Netflix 4K Slot 30 Ngày"
 */
export function formatAutoDisplayName(productName?: string | null, variantName?: string | null): string {
  const cleanProduct = String(productName || "").trim();
  const cleanVariant = String(variantName || "").trim();

  if (!cleanVariant) return cleanProduct;

  let durationLabel = "";
  let stem = cleanVariant;

  const durationMatch = stem.match(/--(\d+)\s*([myd])/i);
  if (durationMatch) {
    const qty = Number(durationMatch[1]);
    const unit = durationMatch[2].toLowerCase();
    if (qty > 0) {
      if (unit === "m") durationLabel = `${qty} Tháng`;
      else if (unit === "y") durationLabel = `${qty} Năm`;
      else if (unit === "d") durationLabel = `${qty} Ngày`;
    }
    stem = stem.replace(durationMatch[0], " ").trim();
  }

  const formattedStem = stem
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean)
    .map((word) => {
      // Giữ nguyên các từ đã có chữ in hoa (VD: iCloud, YouTube, 4K, VIP, AI, Add)
      if (/[A-Z]/.test(word)) return word;
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(" ");

  let baseLabel = formattedStem;
  if (cleanProduct) {
    const lowerProduct = cleanProduct.toLowerCase();
    const lowerStem = formattedStem.toLowerCase();
    if (!formattedStem) {
      baseLabel = cleanProduct;
    } else if (lowerStem === lowerProduct || lowerStem.startsWith(`${lowerProduct} `)) {
      // Giữ đúng viết hoa chuẩn của Product chính ở phần đầu
      baseLabel = `${cleanProduct}${formattedStem.slice(cleanProduct.length)}`;
    } else {
      baseLabel = `${cleanProduct} ${formattedStem}`;
    }
  }

  return [baseLabel, durationLabel].filter(Boolean).join(" ").trim();
}
