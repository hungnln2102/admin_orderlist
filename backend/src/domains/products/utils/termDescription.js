const { COLS } = require("@/db/tables");
const V_COLS = COLS.PACKAGE_TERM;
const normalizeDescription = (description) =>
  typeof description === "string" && description.trim() ? description.trim() : null;

const assertLegacyDescriptionChangeAllowed = (variant, description) => {
  if (variant[V_COLS.EDITORIAL_VERSION] > 0 && description !== variant[V_COLS.DESCRIPTION]) {
    throw Object.assign(new Error("Mô tả đã được quản lý trong quy trình biên tập."), { statusCode: 409 });
  }
};


module.exports = { normalizeDescription, assertLegacyDescriptionChangeAllowed };
