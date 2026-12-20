const { TABLES, COLS, withTransaction } = require("@/db");
const { EVENTS, publishEventInTrx } = require("@/events");
const { normalizeDescription, assertLegacyDescriptionChangeAllowed } = require("../utils/termDescription");
const V_COLS = COLS.PACKAGE_TERM;

const updateVariantDescription = async (id, value) => {
  const variantId = Number(id);
  if (!/^\d+$/.test(id) || !Number.isSafeInteger(variantId) || variantId <= 0) {
    throw Object.assign(new Error("Mã biến thể không hợp lệ."), { statusCode: 400 });
  }
  if (value !== null && typeof value !== "string") {
    throw Object.assign(new Error("Mô tả phải là văn bản hoặc null."), { statusCode: 400 });
  }

  return withTransaction(async (trx) => {
    const variants = trx(TABLES.PACKAGE_TERM).where(V_COLS.ID, variantId);
    const current = await variants.clone().forUpdate().first(V_COLS.DESCRIPTION, V_COLS.EDITORIAL_VERSION);
    if (!current) {
      throw Object.assign(new Error("Không tìm thấy biến thể."), { statusCode: 404 });
    }
    const description = normalizeDescription(value);
    assertLegacyDescriptionChangeAllowed(current, description);
    const result = { id: variantId, description };
    if (current[V_COLS.DESCRIPTION] === description) return result;

    await variants.update({
      [V_COLS.DESCRIPTION]: description,
      [V_COLS.UPDATED_AT]: trx.fn.now(),
    });
    await publishEventInTrx(trx, {
      eventName: EVENTS.PRODUCT_UPDATED,
      aggregateType: "PRODUCT",
      aggregateId: variantId,
      source: "PRODUCT",
      payload: {
        ...result,
        changed_fields: ["description"],
        changes: { description: { old: current[V_COLS.DESCRIPTION], new: description } },
        summary: "Cập nhật mô tả sản phẩm",
      },
    });
    return result;
  });
};


module.exports = { updateVariantDescription };
