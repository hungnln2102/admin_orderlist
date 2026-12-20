const { validateDuration } = require("./packageTerm");

function addTermToDate(date, value, unit) {
  validateDuration(value, unit);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Ngày bắt đầu không hợp lệ.");
  const [y, m, d] = date.split("-").map(Number);
  const original = new Date(Date.UTC(y, m - 1, d));
  if (original.toISOString().slice(0, 10) !== date) throw new Error("Ngày bắt đầu không hợp lệ.");
  if (unit === "day") original.setUTCDate(d + Number(value));
  else {
    const target = new Date(Date.UTC(y, m - 1 + Number(value), 1));
    const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
    target.setUTCDate(Math.min(d, lastDay));
    return target.toISOString().slice(0, 10);
  }
  return original.toISOString().slice(0, 10);
}

module.exports = { addTermToDate };
