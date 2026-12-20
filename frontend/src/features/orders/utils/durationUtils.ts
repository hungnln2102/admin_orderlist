/** Date helpers; catalog durations are explicit day/month fields. */

export function parseDateToMidnight(dateInput?: string | Date | null): Date | null {
  if (!dateInput) return null;
  if (dateInput instanceof Date) {
    if (isNaN(dateInput.getTime())) return null;
    const d = new Date(dateInput);
    d.setHours(0, 0, 0, 0);
    return d;
  }

  const str = String(dateInput).trim();
  if (!str) return null;

  // Nếu là ISO timestamp (ví dụ 2026-10-24T17:00:00.000Z hoặc có chứa giờ)
  if (str.includes("T") || str.includes(":")) {
    const parsed = new Date(str);
    if (!isNaN(parsed.getTime())) {
      return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate(), 0, 0, 0, 0);
    }
  }

  // Nếu là chuỗi ngày thuần túy YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    const [y, m, d] = str.split("-").map(Number);
    return new Date(y, m - 1, d, 0, 0, 0, 0);
  }

  // Nếu là chuỗi ngày thuần túy DD/MM/YYYY
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(str)) {
    const [d, m, y] = str.split("/").map(Number);
    return new Date(y, m - 1, d, 0, 0, 0, 0);
  }

  const parsed = new Date(str);
  if (!isNaN(parsed.getTime())) {
    return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate(), 0, 0, 0, 0);
  }

  return null;
}

/**
 * Định dạng ngày thành chuỗi YYYY-MM-DD theo múi giờ địa phương (tránh lỗi lệch múi giờ của toISOString).
 */
export function formatDateYYYYMMDD(dateInput?: string | Date | null): string {
  const d = parseDateToMidnight(dateInput);
  if (!d) return "";
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * Tính ngày hết hạn (chuỗi YYYY-MM-DD) từ ngày đăng ký (baseDate) và số ngày sử dụng (days).
 */
export function calculateExpirationDate(baseDateInput?: string | Date | null, days: number = 365): string {
  const baseDate = parseDateToMidnight(baseDateInput) || new Date();
  baseDate.setHours(0, 0, 0, 0);
  const expiry = new Date(baseDate.getTime() + days * 24 * 60 * 60 * 1000);
  return formatDateYYYYMMDD(expiry);
}


/**
 * Tính số ngày sử dụng bao gồm cả ngày bắt đầu và ngày kết thúc (inclusive).
 * Ví dụ: 28/11/2026 -> 27/11/2027 = 365 ngày.
 */
export function calculateInclusiveDays(
  startDateInput?: string | Date | null,
  endDateInput?: string | Date | null
): number {
  const start = parseDateToMidnight(startDateInput);
  const end = parseDateToMidnight(endDateInput);
  if (!start || !end) return 1;
  const startUtc = Date.UTC(start.getFullYear(), start.getMonth(), start.getDate());
  const endUtc = Date.UTC(end.getFullYear(), end.getMonth(), end.getDate());
  return Math.max(1, Math.round((endUtc - startUtc) / (1000 * 60 * 60 * 24)) + 1);
}

/** Tính hạn bao gồm ngày đầu, dùng thời hạn catalog và tháng lịch. */
export function calculateExpirationDateFromStart(
  startDateInput?: string | Date | null,
  term?: { duration_value?: number; duration_unit?: "day" | "month" } | null,
  fallbackDays = 365
): { expired_at: string; days: number } {
  const start = parseDateToMidnight(startDateInput) || new Date();
  const value = term?.duration_value;
  const unit = term?.duration_unit;
  const target = new Date(start);
  if (value && Number.isInteger(value) && unit === "month") {
    target.setDate(1);
    target.setMonth(start.getMonth() + value);
    const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
    target.setDate(Math.min(start.getDate(), lastDay));
    target.setDate(target.getDate() - 1);
  } else {
    const days = value && unit === "day" ? value : fallbackDays;
    target.setDate(start.getDate() + Math.max(1, days) - 1);
  }
  return { expired_at: formatDateYYYYMMDD(target), days: calculateInclusiveDays(start, target) };
}
