const { db, withTransaction } = require("@/db");
const { TABLES, COLS } = require("@/db/tables");
const SS = COLS.ACCOUNT_SLOTS;
const { EVENTS, publishEventInTrx } = require("@/events");
const { getVietnamDateString, formatDateDisplay } = require("@/utils/time");
const warehouseSlotService = require("./warehouseSlotService");
const { slotProviderSettings, effectiveSlotStatus, isAdobeManualProfileAvailable } = require("./slotProviderSettings");
const { renameWarehouseAccountInTrx } = require("./warehouseAssignmentSyncService");
const { getPackageProducts } = require("@/domains/products/services/packageProductService");
const { parseVariantTags, formatVariantTags, hasVariantTag } = require("../utils/variantTags");
const publishWarehouseEvent = (trx, eventName, payload) => publishEventInTrx(trx, {
  eventName,
  aggregateType: "WAREHOUSE",
  aggregateId: payload.id || payload.accountId || "WAREHOUSE",
  source: "WAREHOUSE",
  payload,
});

/**
 * Format date value sang chuỗi hiển thị DD/MM/YYYY
 */
/**
 * Lấy danh sách toàn bộ tài khoản kho và các dịch vụ bên trong
 */
const listWarehouseAccounts = async () => {

  const stocks = await db(TABLES.PRODUCT_KEYS)
    .select("id", "account_username", "created_at")
    .orderBy("id", "desc");

  if (!stocks || stocks.length === 0) return [];

  const stockIds = stocks.map((s) => s.id);

  const services = await db(`${TABLES.STOCK_SERVICES} as ss`)
    .leftJoin(`${TABLES.PRODUCT_NAMES} as pn`, "pn.id", "ss.name_id")
    .select(
      "ss.id",
      "ss.account_id",
      "ss.name_id",
      "ss.variant_tag",
      "ss." + SS.PROVIDER_KEY + " as provider_key",
      "ss." + SS.OTP_ENABLED,
      "ss." + SS.STATUS_CHECK_ENABLED,
      "ss." + SS.STATUS_PROVIDER_KEY,
      "ss." + SS.PROFILE_NAME,
      "pn.name as display_name",
      `pn.${COLS.PRODUCT_NAMES.IS_PACKAGE}`,
      "pn.login_url as login_url",
      "ss.password",
      "ss.backup_email",
      "ss.two_fa",
      "ss.expired_at as expires_at",
      "ss.status",
      "ss." + SS.SESSION_AUTH_STATE,
      "ss." + SS.SESSION_IS_AUTHENTICATED,
      "ss." + SS.SESSION_CHECKED_AT,
      "ss.service_note as note",
      "ss.created_at",
      "ss.updated_at"
    )
    .whereIn("ss.account_id", stockIds)
    .orderBy("ss.id", "asc");

  const packageSlotColumn = COLS.PACKAGE_PRODUCT.ACCOUNT_SLOT_ID;
  const linkedSlotIds = new Set((await db(TABLES.PACKAGE_PRODUCT)
    .whereNotNull(packageSlotColumn).pluck(packageSlotColumn)).map(Number));
  const usageBySlot = new Map();
  for (const pkg of await getPackageProducts({ usageOnly: true })) {
    const usage = usageBySlot.get(pkg.warehouseSlotId) || { used: 0, total: 0 };
    usage.used += pkg.usedSlots;
    usage.total = Math.max(usage.total, pkg.totalSlots);
    usageBySlot.set(pkg.warehouseSlotId, usage);
  }
  const servicesByStock = new Map();
  const structured = await require("./warehouseResourceService").sourceState(db);
  services.forEach((srv) => {
    const sId = Number(srv.account_id);
    if (!servicesByStock.has(sId)) {
      servicesByStock.set(sId, []);
    }
    const tags = structured.links.filter((tag) => String(tag.slot_id) === String(srv.id));
    const resolvedTag = tags.map((tag) => tag.name).join(", ");
    const packageUsage = usageBySlot.get(Number(srv.id));
    const hasLinkedPackage = linkedSlotIds.has(Number(srv.id));
    let status = effectiveSlotStatus(srv, srv.display_name);
    const manualProfile = isAdobeManualProfileAvailable(srv, srv.display_name);
    if (!manualProfile) {
      if (hasLinkedPackage) status = "IN_USE";
      else if (srv[COLS.PRODUCT_NAMES.IS_PACKAGE]) status = "AVAILABLE";
      else if (status === "UNAVAILABLE") status = "IN_USE";
    }
    const rawSessionState = typeof srv[SS.SESSION_AUTH_STATE] === "string"
      ? srv[SS.SESSION_AUTH_STATE].trim().toUpperCase()
      : "";
    const sessionAuthState = ["VERIFYING", "IDLE", "AUTHENTICATED"].includes(rawSessionState)
      ? rawSessionState
      : (srv[SS.SESSION_IS_AUTHENTICATED] ? "AUTHENTICATED" : "IDLE");
    servicesByStock.get(sId).push({
      id: Number(srv.id),
      display_name: srv.display_name || "Dịch vụ",
      login_url: srv.login_url || "",
      category: resolvedTag || srv.display_name || "Dịch vụ",
      variant_tag: resolvedTag,
      provider_key: srv.provider_key || "",
      otp_enabled: srv[SS.OTP_ENABLED],
      status_check_enabled: srv[SS.STATUS_CHECK_ENABLED],
      status_provider_key: srv[SS.STATUS_PROVIDER_KEY],
      profile_name: srv[SS.PROFILE_NAME] || null,
      password: srv.password || "",
      backup_email: srv.backup_email || "",
      two_fa: srv.two_fa || "",
      expires_at: formatDateDisplay(srv.expires_at),
      raw_expires_at: srv.expires_at ? new Date(srv.expires_at).toISOString().split("T")[0] : "",
      status,
      session_auth_state: sessionAuthState,
      is_authenticated: sessionAuthState === "AUTHENTICATED",
      session_checked_at: srv[SS.SESSION_CHECKED_AT]
        ? new Date(srv[SS.SESSION_CHECKED_AT]).toISOString()
        : null,
      package_usage: packageUsage,
      note: srv.note || "",
    });
  });

  return stocks.map((s) => ({
    id: Number(s.id),
    account: s.account_username || "—",
    created_at: formatDateDisplay(s.created_at),
    updated_at: formatDateDisplay(s.created_at),
    services: servicesByStock.get(Number(s.id)) || [],
  }));
};

/**
 * Tạo mới tài khoản kho
 */
const createWarehouseAccount = async (payload) => {
  const {
    account,
    serviceName,
    category,
    password,
    backupEmail,
    twoFa,
    expiresAt,
    note,
    variantTag,
    services = [],
    createPackage = false,
    linkedAccountRole = "storage", // "storage" | "main" (Chỉ đạo của Master)
    linkedAccountId = null,
    storageTotal = null,
  } = payload;

  if (!account || !String(account).trim()) {
    throw new Error("Tài khoản kho không được để trống!");
  }

  const normalizedAccount = String(account).trim().toLowerCase();

  return await withTransaction(async (trx) => {
    const now = new Date();
    const slotIdsByService = new Map();

    const [stock] = await trx(TABLES.PRODUCT_KEYS)
      .insert({
        account_username: normalizedAccount,
        created_at: now,
      })
      .returning("*");

    const stockId = stock.id;

    // Chuẩn bị danh sách slot cần thêm
    const slotsToInsert = [...services];
    if (slotsToInsert.length === 0 && (serviceName || category || password)) {
      slotsToInsert.push({
        display_name: serviceName || category || "Dịch vụ",
        password,
        backup_email: backupEmail,
        two_fa: twoFa,
        expires_at: expiresAt,
        note,
        variant_tag: formatVariantTags(variantTag),
        tagIds: payload.tagIds,
        status: "AVAILABLE",
        otpEnabled: payload.otpEnabled,
        statusCheckEnabled: payload.statusCheckEnabled,
        profileName: payload.profileName,
        statusProviderKey: payload.statusProviderKey,
        providerKey: payload.providerKey,
      });
    }

    for (const slot of slotsToInsert) {
      const inputExpiry = String(slot.expires_at ?? "").trim();
      const vnDate = inputExpiry.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
      const dateInput = vnDate ? `${vnDate[3]}-${vnDate[2]}-${vnDate[1]}` : inputExpiry;
      const expiry = dateInput ? new Date(dateInput) : null;
      if (expiry && (!Number.isFinite(expiry.getTime()) ||
        (/^\d{4}-\d{2}-\d{2}$/.test(dateInput) && expiry.toISOString().slice(0, 10) !== dateInput))) {
        throw new Error("Ngày hết hạn không hợp lệ. Vui lòng nhập theo dd/mm/yyyy.");
      }
      const providerSettings = slotProviderSettings(slot);
      const slotName = slot.display_name || slot.category || "Dịch vụ";
      let pName = await trx(TABLES.PRODUCT_NAMES)
        .whereRaw("LOWER(name) = ?", [slotName.toLowerCase().trim()])
        .first();

      let nameId = pName?.id;
      if (!nameId) {
        const [insertedP] = await trx(TABLES.PRODUCT_NAMES)
          .insert({ name: slotName.trim() })
          .returning("id");
        nameId = insertedP.id || insertedP;
      }

      const variantTag = formatVariantTags(slot.variantTag ?? slot.variant_tag) || "";
      const existingService = await trx(TABLES.STOCK_SERVICES)
        .where({ account_id: stockId, name_id: nameId })
        .whereRaw("COALESCE(variant_tag, '') = ?", [variantTag])
        .first();

      Object.assign(providerSettings, slotProviderSettings(slot, existingService || { [SS.STATUS]: "AVAILABLE" }, slotName));
      if (existingService) {
        await trx(TABLES.STOCK_SERVICES)
          .where({ id: existingService.id })
          .update({
            password: slot.password || existingService.password,
            backup_email: slot.backup_email || existingService.backup_email,
            two_fa: slot.two_fa || existingService.two_fa,
            expired_at: expiry ?? existingService.expired_at,
            service_note: slot.note || existingService.service_note,
            variant_tag: variantTag || null,
            ...providerSettings,
            updated_at: now,
          });
        if (slot.tagIds !== undefined) await require("./warehouseResourceService").setSourceTagsInTrx(trx, existingService.id, slot.tagIds);
        else await require("./warehouseResourceService").syncLegacyTagsInTrx(trx, existingService.id, variantTag);
        slotIdsByService.set(`${nameId}:${variantTag}`, existingService.id);
      } else {
        const [insertedService] = await trx(TABLES.STOCK_SERVICES).insert({
          account_id: stockId,
          name_id: nameId,
          password: slot.password || null,
          backup_email: slot.backup_email || null,
          two_fa: slot.two_fa || null,
          expired_at: expiry,
          status: "AVAILABLE",
          service_note: slot.note || null,
          variant_tag: variantTag || null,
          ...providerSettings,
          created_at: now,
          updated_at: now,
        }).returning(SS.ID);
        if (slot.tagIds !== undefined) await require("./warehouseResourceService").setSourceTagsInTrx(trx, insertedService[SS.ID], slot.tagIds);
        else await require("./warehouseResourceService").syncLegacyTagsInTrx(trx, insertedService[SS.ID], variantTag);
        slotIdsByService.set(`${nameId}:${variantTag}`, insertedService[SS.ID]);
      }
    }

    // Nếu Master chọn tạo Gói Kho cho tài khoản này
    if (createPackage) {
      const slotName = serviceName || category || "Dịch vụ";
      let pnRecord = await trx(TABLES.PRODUCT_NAMES)
        .whereRaw("LOWER(name) = ?", [String(slotName).trim().toLowerCase()])
        .first();

      if (!pnRecord) {
        const [createdPn] = await trx(TABLES.PRODUCT_NAMES)
          .insert({
            name: String(slotName).trim(),
            is_package: true,
          })
          .returning("*");
        pnRecord = createdPn;
      } else if (!pnRecord.is_package) {
        await trx(TABLES.PRODUCT_NAMES)
          .where("id", pnRecord.id)
          .update({ is_package: true, updated_at: now });
      }

      // Xác định rõ vai trò tài khoản liên kết (Chỉ đạo của Master: không mặc định là dung lượng)
      let resolvedMainAccountId = stockId;
      let resolvedStorageAccountId = null;

      if (linkedAccountId) {
        const parsedLinkedId = Number(linkedAccountId);
        if (linkedAccountRole === "main") {
          // Master chọn tài khoản liên kết từ kho là TÀI KHOẢN CHÍNH
          resolvedMainAccountId = parsedLinkedId;
          resolvedStorageAccountId = stockId; // tài khoản mới tạo là tài khoản phụ/dung lượng
        } else {
          // Mặc định hoặc Master chọn tài khoản liên kết là TÀI KHOẢN DUNG LƯỢNG
          resolvedMainAccountId = stockId; // tài khoản mới tạo là tài khoản chính
          resolvedStorageAccountId = parsedLinkedId;
        }
      }

      const defaultSlots = 1;
      let packageSlotId = slotIdsByService.get(`${pnRecord.id}:${formatVariantTags(variantTag) || ""}`);
      if (!packageSlotId && linkedAccountId) {
        const linkedSlots = await trx(TABLES.ACCOUNT_SLOTS)
          .where({ [SS.ACCOUNT_ID]: pnRecord.requires_storage ? resolvedStorageAccountId : resolvedMainAccountId, [SS.NAME_ID]: pnRecord.id })
          .modify((query) => { if (variantTag) query.where(SS.VARIANT_TAG, variantTag.trim()); })
          .forUpdate().limit(2);
        if (linkedSlots.length === 1) packageSlotId = linkedSlots[0][SS.ID];
      }
      if (!packageSlotId) throw new Error("Gói phải liên kết với đúng một dịch vụ trong Kho Hàng.");

      // TUYỆT ĐỐI KHÔNG LƯU id_order theo chỉ đạo của Master
      await trx(TABLES.PACKAGE_PRODUCT).insert({
        product_name_id: pnRecord.id,
        account_id: resolvedMainAccountId,
        [COLS.PACKAGE_PRODUCT.ACCOUNT_SLOT_ID]: packageSlotId,
        storage_account_id: resolvedStorageAccountId,
        storage_total: null,
        supplier: "Mavryk",
        cost: 0,
        slot: defaultSlots,
        package_note: note || null,
        created_at: now,
        updated_at: now,
      });
    }

    const result = { id: stockId, account: normalizedAccount };
    await publishWarehouseEvent(trx, EVENTS.WAREHOUSE_STOCK_CREATED, result);
    return result;
  });
};

/**
 * Xóa tài khoản kho và các dịch vụ con
 */
const deleteWarehouseAccount = async (id) => {
  const stockId = Number(id);
  if (!stockId) throw new Error("ID tài khoản kho không hợp lệ!");

  return await withTransaction(async (trx) => {
    await trx(TABLES.STOCK_SERVICES).where("account_id", stockId).del();
    const deletedCount = await trx(TABLES.PRODUCT_KEYS).where("id", stockId).del();
    return { success: true, deleted: deletedCount > 0 };
  });
};

/**
 * Lấy danh mục dịch vụ (Catalog) kèm số lượng slot tồn kho
 */
/**
 * Cập nhật tài khoản gốc (đổi tên/email tài khoản mẹ)
 */
const updateWarehouseAccount = async (id, payload) => {
  const stockId = Number(id);
  if (!stockId) throw new Error("ID tài khoản kho không hợp lệ!");

  const { account } = payload || {};
  if (!account || !String(account).trim()) {
    throw new Error("Tên/Email tài khoản kho không được để trống!");
  }

  const normalizedAccount = String(account).trim().toLowerCase();

  return await withTransaction(async (trx) => {
    const existing = await trx(TABLES.PRODUCT_KEYS).where("id", stockId).first();
    if (!existing) {
      throw new Error(`Không tìm thấy tài khoản kho với ID ${stockId}`);
    }

    await renameWarehouseAccountInTrx(trx, stockId, normalizedAccount);

    const result = { id: stockId, account: normalizedAccount };
    await publishWarehouseEvent(trx, EVENTS.WAREHOUSE_STOCK_UPDATED, {
      accountId: stockId,
      accountUsername: normalizedAccount,
    });

    return result;
  });
};

/**
 * Thêm một slot dịch vụ mới vào tài khoản kho hiện có
 */
const addServiceSlotToAccount = (...args) => warehouseSlotService.addServiceSlotToAccount(...args);

const deleteWarehouseServiceSlot = (...args) => warehouseSlotService.deleteWarehouseServiceSlot(...args);

const listCatalogItems = async () => {
  const pNames = await db(`${TABLES.PRODUCT_NAMES} as pn`)
    .leftJoin(`${TABLES.PRODUCT} as p`, "p.id", "pn.product_id")
    .select(
      "pn.id",
      "pn.name",
      "pn.category",
      "pn.login_url",
      "pn.product_id",
      "pn.is_package",
      "pn.requires_storage",
      "p.package_name as system_product_name"
    )
    .orderBy("pn.id", "asc");

  const accountStats = await db(TABLES.STOCK_SERVICES)
    .select("name_id")
    .select(db.raw("COUNT(DISTINCT account_id) AS total_accounts"))
    .select(db.raw("COUNT(DISTINCT CASE WHEN status = 'AVAILABLE' THEN account_id END) AS in_stock_accounts"))
    .select(db.raw("COUNT(DISTINCT CASE WHEN status = 'RESERVED' THEN account_id END) AS reserved_accounts"))
    .groupBy("name_id");

  const variantStats = await db(TABLES.STOCK_SERVICES)
    .select("name_id", "variant_tag")
    .select(db.raw("COUNT(DISTINCT account_id) AS account_count"))
    .groupBy("name_id", "variant_tag")
    .orderBy("variant_tag", "asc");

  const statMap = new Map();
  accountStats.forEach((st) => {
    statMap.set(st.name_id, {
      total: Number(st.total_accounts || 0),
      inStock: Number(st.in_stock_accounts || 0),
      reserved: Number(st.reserved_accounts || 0),
    });
  });
  const variantMap = new Map();
  variantStats.forEach((variant) => {
    const rawTags = parseVariantTags(variant.variant_tag);
    const count = Number(variant.account_count || 0);
    const list = variantMap.get(variant.name_id) || [];
    if (rawTags.length === 0) {
      const existing = list.find((v) => v.tag === "Chưa gắn tag");
      if (existing) existing.accountCount += count;
      else list.push({ tag: "Chưa gắn tag", accountCount: count });
    } else {
      for (const singleTag of rawTags) {
        const existing = list.find((v) => v.tag.toLowerCase() === singleTag.toLowerCase());
        if (existing) existing.accountCount += count;
        else list.push({ tag: singleTag, accountCount: count });
      }
    }
    variantMap.set(variant.name_id, list);
  });
  return pNames.map((p) => {
    const stats = statMap.get(p.id) || { total: 0, inStock: 0, reserved: 0 };
    let status = "ACTIVE";
    if (stats.inStock === 0) status = "OUT_OF_STOCK";
    else if (stats.inStock <= 3) status = "LOW_STOCK";

    const existingTagsSet = new Set();
    parseVariantTags(p.category).forEach((t) => existingTagsSet.add(t));
    (variantMap.get(p.id) || []).forEach((v) => {
      if (v.tag && v.tag !== "Chưa gắn tag" && String(v.tag).trim()) {
        existingTagsSet.add(String(v.tag).trim());
      }
    });
    return {
      id: p.id,
      name: p.name,
      category: p.category || "",
      loginUrl: p.login_url || null,
      productId: p.product_id ? Number(p.product_id) : null,
      systemProductName: p.system_product_name || null,
      isPackage: Boolean(p.is_package),
      requiresStorage: Boolean(p.requires_storage),
      totalAccounts: stats.total,
      inStockAccounts: stats.inStock,
      reservedAccounts: stats.reserved,
      totalSlots: stats.total,
      inStockSlots: stats.inStock,
      reservedSlots: stats.reserved,
      variants: variantMap.get(p.id) || [],
      availableTags: Array.from(existingTagsSet),
      status,
    };
  });
};

/**
 * Tạo dịch vụ mới trong danh mục
 */
const createCatalogItem = async ({ name, category, productId = null, loginUrl = null }) => {
  const title = (name || "").trim();
  if (!title) throw new Error("Tên dịch vụ không được để trống!");

  const resolvedCategory = category ? String(category).trim() : null;
  const resolvedProductId = productId ? Number(productId) : null;
  const resolvedLoginUrl = loginUrl ? String(loginUrl).trim() : null;

  return withTransaction(async (trx) => {
    const existing = await trx(TABLES.PRODUCT_NAMES)
      .whereRaw("LOWER(name) = ?", [title.toLowerCase()])
      .forUpdate()
      .first();

    if (existing) {
      const updates = {};
      if (existing.category !== resolvedCategory) updates.category = resolvedCategory;
      if (existing.login_url !== resolvedLoginUrl) updates.login_url = resolvedLoginUrl;
      if (existing.product_id !== resolvedProductId) updates.product_id = resolvedProductId;
      if (Object.keys(updates).length > 0) {
        const [updated] = await trx(TABLES.PRODUCT_NAMES).where("id", existing.id).update(updates).returning("*");
        await publishWarehouseEvent(trx, EVENTS.WAREHOUSE_CATALOG_UPDATED, {
          id: updated.id,
          name: updated.name,
          category: updated.category,
          loginUrl: updated.login_url,
          productId: updated.product_id,
        });
        return updated;
      }
      return existing;
    }

    const [inserted] = await trx(TABLES.PRODUCT_NAMES)
      .insert({ name: title, category: resolvedCategory, product_id: resolvedProductId, login_url: resolvedLoginUrl })
      .returning("*");
    await publishWarehouseEvent(trx, EVENTS.WAREHOUSE_CATALOG_CREATED, inserted);
    return inserted;
  });
};

/**
 * Cập nhật thông tin dịch vụ trong danh mục (name, category, login_url, product_id)
 */const updateCatalogItem = async (id, payload) => {
  const numericId = Number(id);
  if (!numericId) throw new Error("ID dịch vụ không hợp lệ!");

  const { name, category, loginUrl, productId, syncSlotsTag } = payload || {};
  const title = (name || "").trim();
  if (!title) throw new Error("Tên dịch vụ không được để trống!");

  return await withTransaction(async (trx) => {
    const existing = await trx(TABLES.PRODUCT_NAMES).where("id", numericId).first();
    if (!existing) {
      throw new Error(`Không tìm thấy dịch vụ kho với ID ${numericId}!`);
    }

    const now = new Date();
    const updateData = {
      name: title,
      updated_at: now,
    };
    if (payload.isPackage !== undefined) updateData[COLS.PRODUCT_NAMES.IS_PACKAGE] = Boolean(payload.isPackage);
    if (payload.requiresStorage !== undefined) updateData[COLS.PRODUCT_NAMES.REQUIRES_STORAGE] = Boolean(payload.requiresStorage);
    if (category !== undefined) {
      updateData.category = category ? String(category).trim() : null;
    }
    if (loginUrl !== undefined) {
      updateData.login_url = loginUrl ? String(loginUrl).trim() : null;
    }
    if (productId !== undefined) {
      updateData.product_id = productId ? Number(productId) : null;
    }

    await trx(TABLES.PRODUCT_NAMES).where("id", numericId).update(updateData);

    // Đồng bộ tag cho toàn bộ slot kho của dịch vụ này nếu Master tick chọn
    if (syncSlotsTag) throw new Error("Gắn tag bằng ID tại từng dịch vụ trong Kho Hàng.");

    const updated = await trx(`${TABLES.PRODUCT_NAMES} as pn`)
      .leftJoin(`${TABLES.PRODUCT} as p`, "p.id", "pn.product_id")
      .select(
        "pn.id",
        "pn.name",
        "pn.category",
        "pn.login_url",
        "pn.product_id",
        "p.package_name as system_product_name"
      )
      .where("pn.id", numericId)
      .first();

    await publishWarehouseEvent(trx, EVENTS.WAREHOUSE_CATALOG_UPDATED, {
      id: updated.id,
      name: updated.name,
      category: updated.category,
      loginUrl: updated.login_url,
      productId: updated.product_id,
    });

    return {
      id: updated.id,
      name: updated.name,
      category: updated.category || "",
      loginUrl: updated.login_url || null,
      productId: updated.product_id ? Number(updated.product_id) : null,
      systemProductName: updated.system_product_name || null,
    };
  });
};

/**
 * Xóa dịch vụ khỏi danh mục kho (chỉ khi kho hoàn toàn trống)
 */
const deleteCatalogItem = async (id) => {
  if (!id) throw new Error("ID dịch vụ không được để trống!");

  return withTransaction(async (trx) => {
    const existing = await trx(TABLES.PRODUCT_NAMES).where("id", id).forUpdate().first();
    if (!existing) {
      throw new Error(`Không tìm thấy dịch vụ kho với ID ${id}!`);
    }

    const slotStats = await trx(TABLES.STOCK_SERVICES)
      .where("name_id", id)
      .count("id as total_slots")
      .sum({ in_stock: trx.raw("CASE WHEN status = 'AVAILABLE' THEN 1 ELSE 0 END") })
      .sum({ reserved: trx.raw("CASE WHEN status = 'RESERVED' THEN 1 ELSE 0 END") })
      .first();

    const totalSlots = Number(slotStats?.total_slots || 0);
    const inStock = Number(slotStats?.in_stock || 0);
    const reserved = Number(slotStats?.reserved || 0);
    if (inStock > 0 || reserved > 0 || totalSlots > 0) {
      throw new Error(
        `Kho dịch vụ "${existing.name}" vẫn còn ${totalSlots} slot (${inStock} tồn kho, ${reserved} đã giữ chỗ). Kho phải trống hoàn toàn (0 slot) mới có thể xóa!`
      );
    }

    const packageCount = await trx(TABLES.PACKAGE_PRODUCT)
      .where("product_name_id", id)
      .count("id as count")
      .first();
    if (Number(packageCount?.count || 0) > 0) {
      throw new Error(
        `Dịch vụ "${existing.name}" đang được liên kết trong kho gói (${packageCount.count} gói). Vui lòng gỡ liên kết trước khi xóa!`
      );
    }

    await trx(TABLES.PRODUCT_NAMES).where("id", id).del();
    const payload = { id: existing.id, name: existing.name };
    await publishWarehouseEvent(trx, EVENTS.WAREHOUSE_CATALOG_DELETED, payload);

    return {
      success: true,
      message: `Đã xóa dịch vụ "${existing.name}" khỏi danh mục kho thành công.`,
      data: payload,
    };
  });
};

const updateWarehouseServiceSlot = (...args) => warehouseSlotService.updateWarehouseServiceSlot(...args);
const updateWarehouseSlotSessionState = (...args) => warehouseSlotService.updateWarehouseSlotSessionState(...args);

const getSystemProducts = async () => {
  const list = await db(TABLES.PRODUCT)
    .select("id", "package_name as name", "is_active")
    .orderBy("package_name", "asc");

  return list.map((p) => ({
    id: Number(p.id),
    name: p.name || "",
    isActive: Boolean(p.is_active),
  }));
};

async function updateCatalogTag(catalogId, tag, replacement) {
  const id = Number(catalogId);
  if (!Number.isSafeInteger(id) || id <= 0 || !tag) {
    throw new Error("Cần chọn dịch vụ kho và nhập tag hợp lệ.");
  }
  const { PRODUCT_NAMES: P, ACCOUNT_SLOTS: S, ACTIVATION_KEY_RULES: R, ACTIVATION_KEYS: K } = COLS;
  const normalized = tag.toLowerCase();
  return withTransaction(async (trx) => {
    const catalog = await trx(TABLES.PRODUCT_NAMES).where(P.ID, id).forUpdate().first();
    if (!catalog) throw new Error("Không tìm thấy dịch vụ kho.");
    const references = (table, C) => trx(table)
      .where(C.PRODUCT_NAME_ID, id)
      .whereRaw("LOWER(TRIM(??)) = ?", [C.TARGET_VARIANT_TAG, normalized]);
    const rules = references(TABLES.ACTIVATION_KEY_RULES, R);
    const keys = references(TABLES.ACTIVATION_KEYS, K);
    if (replacement === null) {
      if (await rules.first(R.ID) || await keys.first(K.ID)) {
        throw new Error("Tag đang được quy tắc cấp key hoặc key sử dụng.");
      }
    } else {
      const target = replacement.toLowerCase();
      const slotsForCatalog = await trx(TABLES.ACCOUNT_SLOTS)
        .where(S.NAME_ID, id)
        .whereNotNull(S.VARIANT_TAG)
        .select(S.ID, S.VARIANT_TAG);
      if (target !== normalized &&
          (hasVariantTag(catalog[P.CATEGORY], target) ||
           slotsForCatalog.some((s) => hasVariantTag(s[S.VARIANT_TAG], target)))) {
        throw new Error("Tên tag đã tồn tại trong dịch vụ kho.");
      }
      await rules.update({ [R.TARGET_VARIANT_TAG]: replacement, [R.UPDATED_AT]: trx.fn.now() });
      await keys.update({ [K.TARGET_VARIANT_TAG]: replacement, [K.UPDATED_AT]: trx.fn.now() });
    }
    await trx(TABLES.PRODUCT_NAMES).where(P.ID, id)
      .whereRaw("LOWER(TRIM(??)) = ?", [P.CATEGORY, normalized])
      .update({ [P.CATEGORY]: replacement, [P.UPDATED_AT]: trx.fn.now() });
    const taggedSlots = await trx(TABLES.ACCOUNT_SLOTS)
      .where(S.NAME_ID, id)
      .whereNotNull(S.VARIANT_TAG)
      .select(S.ID, S.VARIANT_TAG);
    for (const slotRow of taggedSlots) {
      if (!hasVariantTag(slotRow[S.VARIANT_TAG], normalized)) continue;
      const updatedTags = parseVariantTags(slotRow[S.VARIANT_TAG]).flatMap((t) => {
        if (t.toLowerCase() !== normalized) return [t];
        return replacement === null ? [] : [replacement];
      });
      await trx(TABLES.ACCOUNT_SLOTS)
        .where(S.ID, slotRow[S.ID])
        .update({ [S.VARIANT_TAG]: formatVariantTags(updatedTags), [S.UPDATED_AT]: trx.fn.now() });
    }
    await publishWarehouseEvent(trx, EVENTS.WAREHOUSE_CATALOG_UPDATED, { id });
  });
}

const renameCatalogTag = async ({ catalogId, oldTag, newTag }) => {
  const oldName = String(oldTag || "").trim();
  const newName = String(newTag || "").trim();
  if (!newName) throw new Error("Tên tag mới không được để trống.");
  await updateCatalogTag(catalogId, oldName, newName);
  return { success: true, oldTag: oldName, newTag: newName };
};

const deleteCatalogTag = async ({ catalogId, tag }) => {
  const targetTag = String(tag || "").trim();
  await updateCatalogTag(catalogId, targetTag, null);
  return { success: true, deletedTag: targetTag };
};

/**
 * Tra cứu ngày hết hạn từ đơn nhập hàng MAVN theo email tài khoản
 * TUYỆT ĐỐI KHÔNG LƯU id_order theo chỉ đạo của Master
 */
const syncOrderDateByEmail = async (email) => {
  if (!email || !String(email).trim()) {
    throw new Error("Email cần tra cứu không được để trống!");
  }
  const cleanEmail = String(email).trim().toLowerCase();

  const purchase = COLS.PURCHASE_ORDERS;
  const order = await db(TABLES.PURCHASE_ORDERS)
    .where((builder) => {
      builder
        .whereRaw("LOWER(??) LIKE ?", [purchase.ORDER_INFO, `%${cleanEmail}%`])
        .orWhereRaw("LOWER(??) LIKE ?", [purchase.CUSTOMER, `%${cleanEmail}%`]);
    })
    .orderBy(purchase.ORDER_DATE, "desc")
    .orderBy(purchase.EXPIRED_AT, "desc")
    .first();

  if (!order) {
    return {
      found: false,
      message: `Không tìm thấy đơn hàng nhập MAVN nào chứa email: ${cleanEmail}`,
    };
  }

  const expiredAt = order[purchase.EXPIRED_AT];
  const expiredAtStr = expiredAt ? getVietnamDateString(expiredAt) : "";

  return {
    found: true,
    expiredAt: expiredAtStr,
    orderCode: order[purchase.ORDER_CODE],
    orderDate: order[purchase.ORDER_DATE],
    days: order[purchase.DAYS],
    cost: Number(order[purchase.PURCHASE_COST] || 0),
    message: `Đã tìm thấy đơn nhập #${order[purchase.ORDER_CODE]} (Hạn: ${expiredAtStr})`,
  };
};

/**
 * Bật/tắt chế độ tự động tạo Gói Kho cho Dịch Vụ (Chỉ đạo của Master)
 */
const toggleCatalogPackage = async (id, isPackage) => {
  const numericId = Number(id);
  if (!numericId) throw new Error("ID dịch vụ không hợp lệ!");

  const existing = await db(TABLES.PRODUCT_NAMES).where("id", numericId).first();
  if (!existing) throw new Error(`Không tìm thấy dịch vụ kho với ID ${numericId}`);

  const nextVal = typeof isPackage === "boolean" ? isPackage : !existing.is_package;
  await db(TABLES.PRODUCT_NAMES).where("id", numericId).update({
    is_package: nextVal,
    updated_at: new Date(),
  });

  return { id: numericId, isPackage: nextVal };
};

module.exports = {
  listWarehouseAccounts,
  createWarehouseAccount,
  deleteWarehouseAccount,
  updateWarehouseAccount,
  addServiceSlotToAccount,
  deleteWarehouseServiceSlot,
  updateWarehouseServiceSlot,
  updateWarehouseSlotSessionState,
  listCatalogItems,
  createCatalogItem,
  updateCatalogItem,
  deleteCatalogItem,
  getSystemProducts,
  renameCatalogTag,
  deleteCatalogTag,
  syncOrderDateByEmail,
  toggleCatalogPackage,
};
