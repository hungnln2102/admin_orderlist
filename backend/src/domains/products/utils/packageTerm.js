const fail = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });

function validateDuration(value, unit) {
  const text = String(value ?? "").trim();
  const amount = Number(text);
  if (!/^[1-9]\d*$/.test(text) || !Number.isSafeInteger(amount) || amount > 2147483647) {
    throw fail("Thời hạn phải là số nguyên dương hợp lệ.");
  }
  if (unit !== "day" && unit !== "month") throw fail("Đơn vị thời hạn phải là day hoặc month.");
  return { duration_value: amount, duration_unit: unit };
}

function formatTermDuration(value, unit) {
  const term = validateDuration(value, unit);
  return {
    duration: `${term.duration_value} ${unit === "month" ? "tháng" : "ngày"}`,
    durationTag: `${term.duration_value}${unit === "month" ? "T" : "N"}`,
    durationMonths: unit === "month" ? term.duration_value : null,
  };
}

function formatTermName(packageName, value, unit) {
  return `${String(packageName || "").trim()} · ${formatTermDuration(value, unit).duration}`;
}

module.exports = { fail, validateDuration, formatTermDuration, formatTermName };
