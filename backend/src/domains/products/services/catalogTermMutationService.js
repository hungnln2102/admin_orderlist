const { catalogTerms } = require("./catalogTermQuery");
const { TABLES, COLS, withTransaction } = require("@/db");
const { EVENTS, publishEventInTrx } = require("@/events");
const V_COLS = COLS.PACKAGE_TERM;
const VP_COLS = COLS.TERM_PRICE;
const SC_COLS = COLS.SUPPLIER_COST;
const S_COLS = COLS.SUPPLIER;
const P_COLS = COLS.PRODUCT;
const G = COLS.PRODUCT_PACKAGE;
const { orderTable } = require("@/domains/orders/services/orderStorage");
const O_COLS = COLS.ORDER_LIST;
const { normalizeDescription, assertLegacyDescriptionChangeAllowed } = require("../utils/termDescription");
const { validateDuration, formatTermName } = require("../utils/packageTerm");
const { resolvePackage, assertUniqueTerm, positiveId } = require("./catalogPackageService");

const resolveCatalogProductInTrx = async (trx, { productId, productName, fallbackName, category }) => {
  const normalizedCategory = typeof category === "string" && category.trim() ? category.trim() : null;
  let catalogProduct;
  if (productId != null && productId !== "") {
    const id = positiveId(productId, "Sản phẩm");
    catalogProduct = await trx(TABLES.PRODUCT).where(P_COLS.ID, id).first();
    if (!catalogProduct) throw Object.assign(new Error("Sản phẩm không tồn tại."), { statusCode: 404 });
  } else {
    const name = String(productName || "").trim();
    if (!name) throw Object.assign(new Error("Vui lòng chọn sản phẩm hoặc nhập tên sản phẩm mới."), { statusCode: 400 });
    const matches = await trx(TABLES.PRODUCT).where(P_COLS.PACKAGE_NAME, name).limit(2);
    if (matches.length > 1) throw Object.assign(new Error("Có nhiều sản phẩm cùng tên. Vui lòng chọn bằng ID."), { statusCode: 409 });
    catalogProduct = matches[0];
    if (!catalogProduct) [catalogProduct] = await trx(TABLES.PRODUCT).insert({ [P_COLS.PACKAGE_NAME]: name,
      [P_COLS.CATEGORY]: normalizedCategory || "Khác", [P_COLS.IS_ACTIVE]: true }).returning("*");
  }

  if (normalizedCategory && catalogProduct[P_COLS.CATEGORY] !== normalizedCategory) {
    await trx(TABLES.PRODUCT)
      .where({ [P_COLS.ID]: catalogProduct[P_COLS.ID] })
      .update({ [P_COLS.CATEGORY]: normalizedCategory, [P_COLS.UPDATED_AT]: trx.fn.now() });
    catalogProduct = { ...catalogProduct, [P_COLS.CATEGORY]: normalizedCategory };
  }

  return catalogProduct;
};

/**
 * Thêm mới Sản phẩm & Bảng giá (Event: PRODUCT_CREATED)
 * Hỗ trợ chọn Product chính, variant_name, display_name và gắn sẵn NCC + Giá NCC trong cùng transaction.
 */
const createProduct = async (data) => withTransaction(async (trx) => {
  await trx.raw("SELECT pg_advisory_xact_lock(?)", [720019]);
  const {
    product_id,
    product_name,
    category,
    description,
    supplier_id,
    supplier_price = 0,
    base_price = 0,
    retail_price = 0,
    ctv_price = 0,
    student_price = 0,
    promo_price = 0,
    is_active = true,
  } = data;

  const duration = validateDuration(data.duration_value, data.duration_unit);
  const packageName = String(data.package_name || "").trim();
  if (!packageName && !data.package_id) throw Object.assign(new Error("Vui lòng chọn hoặc nhập tên gói."), { statusCode: 400 });
  let variantName = packageName;


  const normalizedDescription = normalizeDescription(description);
  const parsedSupplierId = parseInt(supplier_id, 10) || 0;
  const parsedSupplierPrice = Math.max(0, parseFloat(supplier_price || 0) || 0);
  const parsedBasePrice = Math.max(0, parseFloat(base_price || 0) || 0);
  const effectiveBasePrice = parsedBasePrice > 0 ? parsedBasePrice : (parsedSupplierId > 0 && parsedSupplierPrice > 0 ? parsedSupplierPrice : 0);

  const catalogProduct = await resolveCatalogProductInTrx(trx, {
    productId: product_id,
    productName: product_name,
    category,
  });

  const catalogPackage = await resolvePackage(trx, { packageId: data.package_id, productId: catalogProduct[P_COLS.ID], packageName: packageName || undefined });
  await assertUniqueTerm(trx, catalogPackage[G.ID], duration);
  variantName = catalogPackage[G.NAME];
  const displayName = formatTermName(variantName, duration.duration_value, duration.duration_unit);
  const [insertedVariant] = await trx(TABLES.PACKAGE_TERM)
    .insert({
      [V_COLS.PACKAGE_ID]: catalogPackage[G.ID],
      [V_COLS.DURATION_VALUE]: duration.duration_value,
      [V_COLS.DURATION_UNIT]: duration.duration_unit,
      [V_COLS.DESCRIPTION]: normalizedDescription,
      [V_COLS.BASE_PRICE]: effectiveBasePrice || null,
      [V_COLS.IS_ACTIVE]: is_active ?? true,
      [V_COLS.CREATED_AT]: trx.fn.now(),
      [V_COLS.UPDATED_AT]: trx.fn.now(),
    })
    .returning("*");

  const variantId = insertedVariant[V_COLS.ID];

  // Insert tier prices (1: CTV/Sỉ, 2: Bán lẻ, 3: Khuyến mãi, 4: Sinh viên)
  const tierPrices = [
    { [VP_COLS.PACKAGE_TERM_ID]: variantId, [VP_COLS.TIER_ID]: 1, [VP_COLS.PRICE]: Math.max(0, parseFloat(ctv_price || 0) || 0) },
    { [VP_COLS.PACKAGE_TERM_ID]: variantId, [VP_COLS.TIER_ID]: 2, [VP_COLS.PRICE]: Math.max(0, parseFloat(retail_price || 0) || 0) },
    { [VP_COLS.PACKAGE_TERM_ID]: variantId, [VP_COLS.TIER_ID]: 3, [VP_COLS.PRICE]: Math.max(0, parseFloat(promo_price || 0) || 0) },
    { [VP_COLS.PACKAGE_TERM_ID]: variantId, [VP_COLS.TIER_ID]: 4, [VP_COLS.PRICE]: Math.max(0, parseFloat(student_price || 0) || 0) },
  ].filter((p) => p[VP_COLS.PRICE] > 0);

  if (tierPrices.length > 0) {
    await trx(TABLES.TERM_PRICE).insert(tierPrices);
  }

  let createdSupplierCost = null;
  if (parsedSupplierId > 0 && parsedSupplierPrice > 0) {
    const supplier = await trx(TABLES.SUPPLIER).where({ [S_COLS.ID]: parsedSupplierId }).first();
    if (!supplier) {
      throw Object.assign(new Error("Nhà cung cấp được chọn không tồn tại."), { statusCode: 400 });
    }
    const maxRes = await trx(TABLES.SUPPLIER_COST).max(`${SC_COLS.ID} as maxId`).first();
    const nextId = (parseInt(maxRes?.maxId || 0, 10)) + 1;
    const [insertedCost] = await trx(TABLES.SUPPLIER_COST)
      .insert({
        [SC_COLS.ID]: nextId,
        [SC_COLS.PACKAGE_TERM_ID]: variantId,
        [SC_COLS.SUPPLIER_ID]: parsedSupplierId,
        [SC_COLS.PRICE]: parsedSupplierPrice,
        [SC_COLS.CREATED_AT]: trx.fn.now(),
        [SC_COLS.UPDATED_AT]: trx.fn.now(),
      })
      .returning("*");

    createdSupplierCost = {
      id: insertedCost[SC_COLS.ID],
      supplier_id: parsedSupplierId,
      supplier_name: supplier[S_COLS.SUPPLIER_NAME] || "",
      price: parsedSupplierPrice,
    };

    const formatMoney = (v) => new Intl.NumberFormat("vi-VN").format(v) + " ₫";
    await publishEventInTrx(trx, {
      eventName: EVENTS.SUPPLIER_COST_ADDED,
      aggregateType: "PRODUCT",
      aggregateId: variantId,
      source: "PRODUCT",
      payload: {
        id: insertedCost[SC_COLS.ID],
        variant_id: variantId,
        supplier_id: parsedSupplierId,
        supplier_name: supplier[S_COLS.SUPPLIER_NAME] || "",
        price: parsedSupplierPrice,
        summary: `Thêm nguồn NCC "${supplier[S_COLS.SUPPLIER_NAME] || parsedSupplierId}" với giá nhập ${formatMoney(parsedSupplierPrice)}`,
      },
    });
  }

  const resultProduct = {
    id: variantId,
    product_id: catalogProduct[P_COLS.ID],
    package_id: catalogPackage[G.ID], package_name: catalogPackage[G.NAME], ...duration,
    parent_package_name: catalogProduct[P_COLS.PACKAGE_NAME] || "",
    category: catalogProduct[P_COLS.CATEGORY] || "Khác",
    san_pham: displayName,
    package_product: variantName,
    display_name: displayName,
    variant_name: variantName,
    base_price: effectiveBasePrice,
    retail_price: Math.max(0, parseFloat(retail_price || 0) || 0),
    ctv_price: Math.max(0, parseFloat(ctv_price || 0) || 0),
    student_price: Math.max(0, parseFloat(student_price || 0) || 0),
    promo_price: Math.max(0, parseFloat(promo_price || 0) || 0),
    supplier_cost: createdSupplierCost,
    is_active,
  };

  // Emit Domain Event
  await publishEventInTrx(trx, { eventName: EVENTS.PRODUCT_CREATED, aggregateType: "PRODUCT", aggregateId: variantId, source: "PRODUCT", payload: resultProduct });

  return resultProduct;
});

/**
 * Cập nhật Sản phẩm & Bảng giá (Event: PRODUCT_UPDATED)
 * Tự động tính toán diff chi tiết (trường thay đổi, giá trị cũ/mới, summary)
 */
const updateProduct = async (id, data) => withTransaction(async (trx) => {
  const variantId = positiveId(id, "Thời hạn");
  await trx.raw("SELECT pg_advisory_xact_lock(?)", [720019]);
  const oldVariant = await trx(TABLES.PACKAGE_TERM).where({ [V_COLS.ID]: variantId }).forUpdate().first();
  if (!oldVariant) throw new Error("Sản phẩm không tồn tại");

  const oldPackage = await trx(TABLES.PRODUCT_PACKAGE).where(G.ID, oldVariant[V_COLS.PACKAGE_ID]).forUpdate().first();
  const oldPrices = await trx(TABLES.TERM_PRICE).where({ [VP_COLS.PACKAGE_TERM_ID]: variantId });
  const getOldPrice = (tierId) => {
    const found = oldPrices.find((price) => Number(price[VP_COLS.TIER_ID]) === tierId);
    return found ? Number(found[VP_COLS.PRICE] || 0) : 0;
  };
  const oldState = {
    san_pham: formatTermName(oldPackage[G.NAME], oldVariant[V_COLS.DURATION_VALUE], oldVariant[V_COLS.DURATION_UNIT]),
    package_product: oldPackage[G.NAME],
    base_price: Number(oldVariant[V_COLS.BASE_PRICE] || 0),
    is_active: Boolean(oldVariant[V_COLS.IS_ACTIVE]),
    ctv_price: getOldPrice(1),
    retail_price: getOldPrice(2),
    promo_price: getOldPrice(3),
    student_price: getOldPrice(4),
  };
  const { product_id, product_name, base_price, retail_price, ctv_price, student_price, promo_price, is_active, description, category } = data;

  const updateFields = { [V_COLS.UPDATED_AT]: trx.fn.now() };
  let resolvedProductId = oldPackage[G.PRODUCT_ID];
  if (product_id !== undefined || (typeof product_name === "string" && product_name.trim())) {
    const resolvedProduct = await resolveCatalogProductInTrx(trx, {
      productId: product_id,
      productName: product_name,
      category,
    });
    if (resolvedProduct?.[P_COLS.ID]) {
      resolvedProductId = resolvedProduct[P_COLS.ID];

    }
  }
  if (data.package_id !== undefined || data.package_name !== undefined || String(resolvedProductId) !== String(oldPackage[G.PRODUCT_ID])) {
    const catalogPackage = await resolvePackage(trx, {
      packageId: data.package_id !== undefined ? data.package_id : (String(resolvedProductId) === String(oldPackage[G.PRODUCT_ID]) ? oldPackage[G.ID] : null),
      productId: resolvedProductId, packageName: data.package_name ?? oldPackage[G.NAME],
    });
    updateFields[V_COLS.PACKAGE_ID] = catalogPackage[G.ID];
  }
  if (data.duration_value !== undefined || data.duration_unit !== undefined) {
    const duration = validateDuration(data.duration_value ?? oldVariant[V_COLS.DURATION_VALUE], data.duration_unit ?? oldVariant[V_COLS.DURATION_UNIT]);
    updateFields[V_COLS.DURATION_VALUE] = duration.duration_value;
    updateFields[V_COLS.DURATION_UNIT] = duration.duration_unit;
  }
  if (description !== undefined) {
    const normalizedDescription = normalizeDescription(description);
    assertLegacyDescriptionChangeAllowed(oldVariant, normalizedDescription);
    if (normalizedDescription !== oldVariant[V_COLS.DESCRIPTION]) {
      updateFields[V_COLS.DESCRIPTION] = normalizedDescription;
    }
  }
  if (base_price !== undefined) updateFields[V_COLS.BASE_PRICE] = base_price || null;
  if (is_active !== undefined) updateFields[V_COLS.IS_ACTIVE] = is_active;
  await assertUniqueTerm(trx, updateFields[V_COLS.PACKAGE_ID] ?? oldVariant[V_COLS.PACKAGE_ID], {
    duration_value: updateFields[V_COLS.DURATION_VALUE] ?? oldVariant[V_COLS.DURATION_VALUE],
    duration_unit: updateFields[V_COLS.DURATION_UNIT] ?? oldVariant[V_COLS.DURATION_UNIT],
  }, variantId);
  await trx(TABLES.PACKAGE_TERM).where({ [V_COLS.ID]: variantId }).update(updateFields);

  if (category !== undefined && resolvedProductId) {
    const normalizedCat = typeof category === "string" && category.trim() ? category.trim() : "Khác";
    await trx(TABLES.PRODUCT)
      .where({ [P_COLS.ID]: resolvedProductId })
      .update({ [P_COLS.CATEGORY]: normalizedCat, [P_COLS.UPDATED_AT]: trx.fn.now() });
  }

  const upsertPrice = async (tierId, price) => {
    if (price === undefined) return;
    const criteria = { [VP_COLS.PACKAGE_TERM_ID]: variantId, [VP_COLS.TIER_ID]: tierId };
    const existing = await trx(TABLES.TERM_PRICE).where(criteria).first();
    if (existing) {
      await trx(TABLES.TERM_PRICE).where(criteria).update({ [VP_COLS.PRICE]: price || 0 });
    } else if (price > 0) {
      await trx(TABLES.TERM_PRICE).insert({ ...criteria, [VP_COLS.PRICE]: price });
    }
  };
  await upsertPrice(1, ctv_price);
  await upsertPrice(2, retail_price);
  await upsertPrice(3, promo_price);
  await upsertPrice(4, student_price);

  const changes = {};
  const changedFields = [];
  const summaryParts = [];
  const formatMoney = (value) => new Intl.NumberFormat("vi-VN").format(value) + " VND";
  const trackChange = (key, label, isMoney = false) => {
    if (data[key] === undefined || data[key] === oldState[key]) return;
    changes[key] = { old: oldState[key], new: data[key] };
    changedFields.push(key);
    summaryParts.push(isMoney
      ? label + ": " + formatMoney(oldState[key]) + " -> " + formatMoney(data[key])
      : label + ": \"" + oldState[key] + "\" -> \"" + data[key] + "\"");
  };
  for (const key of ["package_id", "package_name", "duration_value", "duration_unit"]) {
    if (data[key] !== undefined) {
      changes[key] = { old: key === "package_name" ? oldPackage[G.NAME] : key === "package_id" ? oldPackage[G.ID] : oldVariant[key], new: data[key] };
      changedFields.push(key);
    }
  }
  trackChange("san_pham", "Tên sản phẩm");
  trackChange("package_product", "Tên gói");
  trackChange("base_price", "Giá gốc", true);
  trackChange("retail_price", "Giá bán lẻ", true);
  trackChange("ctv_price", "Giá CTV", true);
  trackChange("student_price", "Giá sinh viên", true);
  trackChange("promo_price", "Giá khuyến mại", true);
  if (is_active !== undefined && Boolean(is_active) !== oldState.is_active) {
    changes.is_active = { old: oldState.is_active, new: Boolean(is_active) };
    changedFields.push("is_active");
    summaryParts.push("Trạng thái: " + (oldState.is_active ? "Hoạt động" : "Ẩn") + " -> " + (is_active ? "Hoạt động" : "Ẩn"));
  }

  const updatedProductPayload = {
    id: variantId,
    san_pham: formatTermName(data.package_name ?? oldPackage[G.NAME], updateFields[V_COLS.DURATION_VALUE] ?? oldVariant[V_COLS.DURATION_VALUE], updateFields[V_COLS.DURATION_UNIT] ?? oldVariant[V_COLS.DURATION_UNIT]),
    package_product: data.package_name ?? oldPackage[G.NAME],
    base_price: base_price !== undefined ? base_price : oldState.base_price,
    retail_price: retail_price !== undefined ? retail_price : oldState.retail_price,
    ctv_price: ctv_price !== undefined ? ctv_price : oldState.ctv_price,
    student_price: student_price !== undefined ? student_price : oldState.student_price,
    promo_price: promo_price !== undefined ? promo_price : oldState.promo_price,
    is_active: is_active !== undefined ? is_active : oldState.is_active,
    changed_fields: changedFields,
    changes,
    old_values: oldState,
    summary: summaryParts.join("; ") || "Cập nhật sản phẩm",
  };
  await publishEventInTrx(trx, { eventName: EVENTS.PRODUCT_UPDATED, aggregateType: "PRODUCT", aggregateId: variantId, source: "PRODUCT", payload: updatedProductPayload });
  return updatedProductPayload;
});
const deleteProduct = async (id) => withTransaction(async (trx) => {
  await trx.raw("SELECT pg_advisory_xact_lock(?)", [720019]);
  const variantId = parseInt(id, 10);
  if (!variantId) {
    const err = new Error("ID sản phẩm không hợp lệ");
    err.statusCode = 400;
    throw err;
  }

  await trx(TABLES.PACKAGE_TERM).where({ [V_COLS.ID]: variantId }).forUpdate().first();
  const variant = await catalogTerms(trx).where({ [V_COLS.ID]: variantId }).first();
  if (!variant) {
    const err = new Error("Sản phẩm không tồn tại");
    err.statusCode = 404;
    throw err;
  }

  // 1. Kiểm tra toàn bộ đơn hàng liên quan tới sản phẩm (id_product trỏ tới variantId)
  const variantIdStr = String(variantId);
  const purchase = COLS.PURCHASE_ORDERS;
  const [linkedOrders, linkedPurchases] = await Promise.all([
    orderTable(trx).whereRaw("CAST(?? AS TEXT) = ?", [O_COLS.ID_PRODUCT, variantIdStr]),
    orderTable(trx, true).where(purchase.PRODUCT_ID, variantIdStr),
  ]);

  if (linkedOrders.length || linkedPurchases.length) {
    throw Object.assign(new Error("Thời hạn đã có lịch sử đơn hàng. Hãy chuyển sang trạng thái ẩn để bảo toàn dữ liệu."), { statusCode: 409 });
  }
  const deletedOrdersCount = 0;

  // 4. Xóa các bảng liên quan đến variant
  await trx(TABLES.TERM_PRICE).where({ [VP_COLS.PACKAGE_TERM_ID]: variantId }).del();
  await trx(TABLES.SUPPLIER_COST).where({ [SC_COLS.PACKAGE_TERM_ID]: variantId }).del();
  await trx(TABLES.PACKAGE_TERM).where({ [V_COLS.ID]: variantId }).del();

  const summary = `Đã xóa thời hạn "${variant.display_name}" chưa có lịch sử đơn hàng.`;

  const deletedPayload = {
    id: variantId,
    san_pham: variant.display_name,
    variant_name: variant.variant_name,
    deleted_orders_count: deletedOrdersCount,
    summary,
  };

  // 5. Emit Domain Event sau khi transaction đã commit thành công
  await publishEventInTrx(trx, { eventName: EVENTS.PRODUCT_DELETED, aggregateType: "PRODUCT", aggregateId: variantId, source: "PRODUCT", payload: deletedPayload });

  return deletedPayload;
});

/**
 * Thêm giá nhập của Nhà Cung Cấp (NCC) cho sản phẩm (Event: SUPPLIER_COST_ADDED)
 */

module.exports = { createProduct, updateProduct, deleteProduct };
