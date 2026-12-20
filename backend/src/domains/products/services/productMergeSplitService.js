const { db, TABLES, COLS, withTransaction } = require("@/db");
const { EVENTS, publishEventInTrx } = require("@/events");

const P = COLS.PRODUCT;
const V = COLS.PACKAGE_TERM;
const G = COLS.PRODUCT_PACKAGE;
const PA = COLS.PRODUCT_API_CONFIGS;
const PO = COLS.PURCHASE_ORDERS;
const AK = COLS.ACTIVATION_KEYS;
const PN = COLS.PRODUCT_NAMES;

const PRODUCT_MUTATION_LOCK_ID = 720019;

function parsePositiveId(value, label = "ID") {
  const num = Number(value);
  if (!/^[1-9]\d*$/.test(String(value ?? "").trim()) || !Number.isSafeInteger(num)) {
    throw Object.assign(new Error(`${label} không hợp lệ.`), { statusCode: 400 });
  }
  return num;
}

async function findLowestAvailableProductIdInTrx(trx) {
  const rows = await trx(TABLES.PRODUCT).orderBy(P.ID, "asc").select(P.ID);
  let candidate = 1;
  for (const row of rows) {
    const existingId = Number(row[P.ID]);
    if (existingId === candidate) {
      candidate += 1;
    } else if (existingId > candidate) {
      break;
    }
  }
  return candidate;
}

async function syncProductSequenceInTrx(trx) {
  await trx.raw(
    `SELECT SETVAL(pg_get_serial_sequence(?, ?), GREATEST(COALESCE((SELECT MAX(${P.ID}) FROM ${TABLES.PRODUCT}), 1), 1), true)`,
    [TABLES.PRODUCT, P.ID]
  );
}

/**
 * Gộp nhiều Product (business.product) về 1 Product chuẩn theo ID nhỏ nhất.
 * Giữ nguyên toàn bộ variant.id, supplier_cost, variant_price, order_list và package_variant_configs.
 */
async function mergeProducts(payload, actorId = null) {
  const rawIds = Array.isArray(payload?.productIds) ? payload.productIds : [];
  const productIds = [...new Set(rawIds.map((id) => parsePositiveId(id, "Product ID")))];
  if (productIds.length < 2) {
    throw Object.assign(new Error("Cần chọn ít nhất 2 Product để gộp."), { statusCode: 400 });
  }

  const targetName = String(payload?.targetName || "").trim();
  if (!targetName) {
    throw Object.assign(new Error("Vui lòng nhập tên Product sau khi gộp."), { statusCode: 400 });
  }

  const nextCategory =
    typeof payload?.category === "string" && payload.category.trim()
      ? payload.category.trim()
      : null;

  return withTransaction(async (trx) => {
    await trx.raw("SELECT pg_advisory_xact_lock(?)", [PRODUCT_MUTATION_LOCK_ID]);

    const lockedProducts = await trx(TABLES.PRODUCT)
      .whereIn(P.ID, productIds)
      .orderBy(P.ID, "asc")
      .forUpdate()
      .select("*");

    if (lockedProducts.length !== productIds.length) {
      throw Object.assign(new Error("Một hoặc nhiều Product được chọn không còn tồn tại."), {
        statusCode: 404,
      });
    }

    const nameCollision = await trx(TABLES.PRODUCT)
      .whereRaw(`LOWER(BTRIM(${P.PACKAGE_NAME})) = ?`, [targetName.toLowerCase()])
      .whereNotIn(P.ID, productIds)
      .first();
    if (nameCollision) {
      throw Object.assign(
        new Error(
          `Tên Product "${targetName}" đã tồn tại ở Product #${nameCollision[P.ID]}. Hãy chọn gộp cùng Product đó hoặc đặt tên khác.`
        ),
        { statusCode: 409 }
      );
    }

    const targetProduct = lockedProducts[0];
    const targetId = Number(targetProduct[P.ID]);
    const sourceProducts = lockedProducts.slice(1);
    const sourceIds = sourceProducts.map((p) => Number(p[P.ID]));

    const targetUpdate = {
      [P.PACKAGE_NAME]: targetName,
      [P.UPDATED_AT]: trx.fn.now(),
    };
    if (nextCategory) {
      targetUpdate[P.CATEGORY] = nextCategory;
    }
    const [updatedTarget] = await trx(TABLES.PRODUCT)
      .where(P.ID, targetId)
      .update(targetUpdate)
      .returning("*");

    // 1. Chuyển toàn bộ biến thể sang targetId (giữ nguyên variant.id, supplier_cost, variant_price...)
    const packages = await trx(TABLES.PRODUCT_PACKAGE).whereIn(G.PRODUCT_ID, sourceIds).forUpdate();
    const movedVariants = packages.length ? await trx(TABLES.PACKAGE_TERM)
      .whereIn(V.PACKAGE_ID, packages.map((row) => row[G.ID])).select(V.ID) : [];
    await trx(TABLES.PRODUCT_PACKAGE).whereIn(G.PRODUCT_ID, sourceIds)
      .update({ [G.PRODUCT_ID]: targetId, [G.UPDATED_AT]: trx.fn.now() });

    // 2. Chuyển product_api_configs & khử trùng (product_id, provider_key)
    const allApiConfigs = await trx(TABLES.PRODUCT_API_CONFIGS)
      .whereIn(PA.PRODUCT_ID, [targetId, ...sourceIds])
      .orderBy(PA.PRODUCT_ID, "asc")
      .orderBy(PA.ID, "asc")
      .forUpdate()
      .select("*");

    const targetProviders = new Set();
    let targetHasDefault = false;
    for (const cfg of allApiConfigs) {
      if (Number(cfg[PA.PRODUCT_ID]) === targetId) {
        targetProviders.add(cfg[PA.PROVIDER_KEY]);
        if (cfg[PA.IS_DEFAULT]) targetHasDefault = true;
      }
    }

    let movedApiCount = 0;
    let deduplicatedApiCount = 0;
    for (const cfg of allApiConfigs) {
      if (Number(cfg[PA.PRODUCT_ID]) === targetId) continue;
      if (targetProviders.has(cfg[PA.PROVIDER_KEY])) {
        await trx(TABLES.PRODUCT_API_CONFIGS).where(PA.ID, cfg[PA.ID]).del();
        deduplicatedApiCount += 1;
        continue;
      }
      targetProviders.add(cfg[PA.PROVIDER_KEY]);
      const keepDefault = Boolean(cfg[PA.IS_DEFAULT]) && !targetHasDefault;
      if (keepDefault) targetHasDefault = true;
      await trx(TABLES.PRODUCT_API_CONFIGS)
        .where(PA.ID, cfg[PA.ID])
        .update({
          [PA.PRODUCT_ID]: targetId,
          [PA.IS_DEFAULT]: keepDefault,
          [PA.UPDATED_AT]: trx.fn.now(),
        });
      movedApiCount += 1;
    }

    // 3. Chuyển các bảng tham chiếu product_id còn lại
    // purchase_orders.product_id identifies a term, whose ID does not change.
    const movedPurchaseOrders = 0;

    const movedActivationKeys = await trx(TABLES.ACTIVATION_KEYS)
      .whereIn(AK.PRODUCT_ID, sourceIds)
      .update({ [AK.PRODUCT_ID]: targetId, [AK.UPDATED_AT]: trx.fn.now() });

    const movedProductNames = await trx(TABLES.PRODUCT_NAMES)
      .whereIn(PN.PRODUCT_ID, sourceIds)
      .update({ [PN.PRODUCT_ID]: targetId, [PN.UPDATED_AT]: trx.fn.now() });

    // 4. Xóa các Product nguồn thừa
    await trx(TABLES.PRODUCT).whereIn(P.ID, sourceIds).del();
    await syncProductSequenceInTrx(trx);

    const result = {
      targetId,
      targetName: updatedTarget[P.PACKAGE_NAME],
      category: updatedTarget[P.CATEGORY],
      sourceIds,
      movedVariantIds: movedVariants.map((row) => Number(row[V.ID])),
      movedVariantCount: movedVariants.length,
      movedApiCount,
      deduplicatedApiCount,
      movedPurchaseOrders,
      movedActivationKeys,
      movedProductNames,
    };

    await publishEventInTrx(trx, {
      eventName: EVENTS.PRODUCT_MERGED,
      aggregateType: "PRODUCT",
      aggregateId: targetId,
      actorType: actorId ? "USER" : "SYSTEM",
      actorId,
      source: "PRODUCT",
      beforeState: { products: lockedProducts },
      afterState: updatedTarget,
      payload: {
        ...result,
        summary: `Gộp ${lockedProducts.map((p) => `#${p[P.ID]} ${p[P.PACKAGE_NAME]}`).join(" + ")} → #${targetId} ${result.targetName} (${result.movedVariantCount} biến thể chuyển sang)`,
      },
    });

    return result;
  });
}

/**
 * Tách một số Variant được chọn từ 1 Product gốc sang Product mới,
 * tự động tìm ID nhỏ nhất đang trống trong business.product để gán.
 */
async function splitProductVariants(payload, actorId = null) {
  const sourceProductId = parsePositiveId(payload?.sourceProductId, "Product nguồn");
  const rawVariantIds = Array.isArray(payload?.variantIds) ? payload.variantIds : [];
  const variantIds = [...new Set(rawVariantIds.map((id) => parsePositiveId(id, "Variant ID")))];
  if (variantIds.length === 0) {
    throw Object.assign(new Error("Vui lòng chọn ít nhất 1 biến thể để tách."), { statusCode: 400 });
  }

  const newProductName = String(payload?.newProductName || "").trim();
  if (!newProductName) {
    throw Object.assign(new Error("Vui lòng nhập tên Product mới."), { statusCode: 400 });
  }

  return withTransaction(async (trx) => {
    await trx.raw("SELECT pg_advisory_xact_lock(?)", [PRODUCT_MUTATION_LOCK_ID]);

    const sourceProduct = await trx(TABLES.PRODUCT)
      .where(P.ID, sourceProductId)
      .forUpdate()
      .first();
    if (!sourceProduct) {
      throw Object.assign(new Error("Product nguồn không tồn tại."), { statusCode: 404 });
    }

    const nameCollision = await trx(TABLES.PRODUCT)
      .whereRaw(`LOWER(BTRIM(${P.PACKAGE_NAME})) = ?`, [newProductName.toLowerCase()])
      .first();
    if (nameCollision) {
      throw Object.assign(
        new Error(`Product "${newProductName}" đã tồn tại (#${nameCollision[P.ID]}).`),
        { statusCode: 409 }
      );
    }

    const sourcePackages = await trx(TABLES.PRODUCT_PACKAGE).where(G.PRODUCT_ID, sourceProductId).forUpdate();
    const allSourceVariants = await trx(TABLES.PACKAGE_TERM)
      .whereIn(V.PACKAGE_ID, sourcePackages.map((row) => row[G.ID])).forUpdate()
      .select(V.ID, V.PACKAGE_ID);

    const sourceVariantSet = new Set(allSourceVariants.map((row) => Number(row[V.ID])));
    const invalidVariant = variantIds.find((id) => !sourceVariantSet.has(id));
    if (invalidVariant) {
      throw Object.assign(
        new Error(`Biến thể #${invalidVariant} không thuộc Product #${sourceProductId}.`),
        { statusCode: 400 }
      );
    }

    if (variantIds.length >= allSourceVariants.length) {
      throw Object.assign(
        new Error(
          "Không thể tách toàn bộ biến thể khỏi Product gốc. Nếu muốn đổi tên toàn bộ, hãy dùng chức năng Đổi tên hoặc Gộp Product."
        ),
        { statusCode: 400 }
      );
    }

    const newProductId = await findLowestAvailableProductIdInTrx(trx);
    const resolvedCategory =
      typeof payload?.category === "string" && payload.category.trim()
        ? payload.category.trim()
        : sourceProduct[P.CATEGORY] || "Khác";

    const [createdProduct] = await trx(TABLES.PRODUCT)
      .insert({
        [P.ID]: newProductId,
        [P.PACKAGE_NAME]: newProductName,
        [P.CATEGORY]: resolvedCategory,
        [P.IS_ACTIVE]: sourceProduct[P.IS_ACTIVE] ?? true,
        [P.IMAGE_URL]: sourceProduct[P.IMAGE_URL] || null,
        [P.CREATED_AT]: trx.fn.now(),
        [P.UPDATED_AT]: trx.fn.now(),
      })
      .returning("*");

    await syncProductSequenceInTrx(trx);

    const selectedIds = new Set(variantIds);
    for (const group of sourcePackages) {
      const terms = allSourceVariants.filter((row) => String(row[V.PACKAGE_ID]) === String(group[G.ID]));
      const selected = terms.filter((row) => selectedIds.has(Number(row[V.ID])));
      if (!selected.length) continue;
      if (selected.length === terms.length) {
        await trx(TABLES.PRODUCT_PACKAGE).where(G.ID, group[G.ID])
          .update({ [G.PRODUCT_ID]: newProductId, [G.UPDATED_AT]: trx.fn.now() });
      } else {
        const [copy] = await trx(TABLES.PRODUCT_PACKAGE).insert({ [G.PRODUCT_ID]: newProductId, [G.NAME]: group[G.NAME],
          [G.IS_ACTIVE]: group[G.IS_ACTIVE] }).returning("*");
        await trx(TABLES.PACKAGE_TERM).whereIn(V.ID, selected.map((row) => row[V.ID]))
          .update({ [V.PACKAGE_ID]: copy[G.ID], [V.UPDATED_AT]: trx.fn.now() });
      }
    }

    const result = {
      sourceProductId,
      sourceProductName: sourceProduct[P.PACKAGE_NAME],
      newProductId,
      newProductName: createdProduct[P.PACKAGE_NAME],
      category: createdProduct[P.CATEGORY],
      movedVariantIds: variantIds,
      movedVariantCount: variantIds.length,
    };

    await publishEventInTrx(trx, {
      eventName: EVENTS.PRODUCT_SPLIT,
      aggregateType: "PRODUCT",
      aggregateId: newProductId,
      actorType: actorId ? "USER" : "SYSTEM",
      actorId,
      source: "PRODUCT",
      beforeState: { sourceProduct, variantIds },
      afterState: createdProduct,
      payload: {
        ...result,
        summary: `Tách ${variantIds.length} biến thể từ #${sourceProductId} ${sourceProduct[P.PACKAGE_NAME]} → Product mới #${newProductId} ${createdProduct[P.PACKAGE_NAME]}`,
      },
    });

    return result;
  });
}

module.exports = {
  findLowestAvailableProductIdInTrx,
  mergeProducts,
  splitProductVariants,
};
