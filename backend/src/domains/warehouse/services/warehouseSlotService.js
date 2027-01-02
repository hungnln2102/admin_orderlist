const { db, withTransaction } = require("@/db");
const { TABLES, COLS } = require("@/db/tables");
const { decryptIfEncrypted, encryptForStorage } = require("@/utils/secretCipher");
const SS = COLS.ACCOUNT_SLOTS;
const { slotProviderSettings } = require("./slotProviderSettings");
const { formatVariantTags } = require("../utils/variantTags");
const { renameWarehouseAccountInTrx } = require("./warehouseAssignmentSyncService");
const { EVENTS, publishEventInTrx } = require("@/events");
const { getVietnamDateString, formatDateDisplay } = require("@/utils/time");
const { normalizeWarehouseLoginUrl } = require("./warehouseLoginUrl");

const VALID_SESSION_AUTH_STATES = new Set(["VERIFYING", "IDLE", "AUTHENTICATED"]);

const normalizeSessionAuthState = (rawState, isAuthenticated) => {
  const upper = typeof rawState === "string" ? rawState.trim().toUpperCase() : "";
  if (VALID_SESSION_AUTH_STATES.has(upper)) return upper;
  return isAuthenticated ? "AUTHENTICATED" : "IDLE";
};

const publishWarehouseEvent = (trx, eventName, payload) => publishEventInTrx(trx, {
  eventName,
  aggregateType: "WAREHOUSE",
  aggregateId: payload.slotId || payload.accountId || payload.id || "WAREHOUSE",
  source: "WAREHOUSE",
  payload,
});

const addServiceSlotToAccount = async (accountId, payload) => {
  const stockId = Number(accountId);
  if (!stockId) throw new Error("ID tài khoản kho không hợp lệ!");

  const {
    serviceName,
    category,
    password,
    backupEmail,
    twoFa,
    expiresAt,
    note,
    variantTag,
  } = payload || {};
  const rawProviderKey = payload?.providerKey ?? payload?.provider_key;
  const cleanProviderKey = rawProviderKey === undefined
    ? null
    : String(rawProviderKey || "").trim() || null;

  const slotName = String(serviceName || category || "").trim();
  if (!slotName) {
    throw new Error("Tên loại dịch vụ không được để trống!");
  }

  return await withTransaction(async (trx) => {
    const account = await trx(TABLES.PRODUCT_KEYS).where("id", stockId).first();
    if (!account) {
      throw new Error(`Không tìm thấy tài khoản kho với ID ${stockId}`);
    }

    const now = new Date();

    // 1. Tìm hoặc tạo mới tên dịch vụ trong PRODUCT_NAMES
    let pName = await trx(TABLES.PRODUCT_NAMES)
      .whereRaw("LOWER(name) = ?", [slotName.toLowerCase()])
      .first();

    let nameId = pName?.id;
    if (!nameId) {
      const [insertedP] = await trx(TABLES.PRODUCT_NAMES)
        .insert({ name: slotName })
        .returning("id");
      nameId = insertedP.id || insertedP;
    }

    // 2. Tính toán slot_index lớn nhất hiện tại
    const maxSlot = await trx(TABLES.STOCK_SERVICES)
      .where({ account_id: stockId })
      .max("slot_index as max_index")
      .first();
    const nextSlotIndex = (Number(maxSlot?.max_index) || 0) + 1;

    // 3. Xử lý định dạng ngày hết hạn
    let parsedExpiredAt = null;
    if (expiresAt && String(expiresAt).trim()) {
      const s = String(expiresAt).trim();
      const dmyMatch = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
      if (dmyMatch) {
        const [, day, month, year] = dmyMatch;
        parsedExpiredAt = new Date(`${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}T00:00:00.000Z`);
      } else {
        const d = new Date(s);
        parsedExpiredAt = isNaN(d.getTime()) ? null : d;
      }
    }

    // 3b. Kế thừa trạng thái Đã đăng nhập nếu tài khoản đã có dịch vụ cùng login_url ở trạng thái AUTHENTICATED
    const normalizedNewLoginUrl = normalizeWarehouseLoginUrl(pName?.[COLS.PRODUCT_NAMES.LOGIN_URL] || "");
    let inheritedSessionState = null;
    if (normalizedNewLoginUrl) {
      const siblingSlots = await trx({ s: TABLES.ACCOUNT_SLOTS })
        .join({ pn: TABLES.PRODUCT_NAMES }, `pn.${COLS.PRODUCT_NAMES.ID}`, `s.${SS.NAME_ID}`)
        .where(`s.${SS.ACCOUNT_ID}`, stockId)
        .select(
          `pn.${COLS.PRODUCT_NAMES.LOGIN_URL} as login_url`,
          `s.${SS.SESSION_AUTH_STATE} as session_auth_state`,
          `s.${SS.SESSION_IS_AUTHENTICATED} as session_is_authenticated`,
          `s.${SS.SESSION_CHECKED_AT} as session_checked_at`
        );
      const authSibling = siblingSlots.find((row) =>
        normalizeWarehouseLoginUrl(row.login_url || "") === normalizedNewLoginUrl
        && normalizeSessionAuthState(row.session_auth_state, row.session_is_authenticated) === "AUTHENTICATED"
      );
      if (authSibling) {
        inheritedSessionState = {
          [SS.SESSION_AUTH_STATE]: "AUTHENTICATED",
          [SS.SESSION_IS_AUTHENTICATED]: true,
          [SS.SESSION_CHECKED_AT]: authSibling.session_checked_at || now,
        };
      }
    }

    // 4. Insert slot dịch vụ mới
    const [insertedSlot] = await trx(TABLES.STOCK_SERVICES)
      .insert({
        account_id: stockId,
        name_id: nameId,
        slot_index: nextSlotIndex,
        password: password ? encryptForStorage(String(password).trim()) : null,
        backup_email: backupEmail ? String(backupEmail).trim() : null,
        two_fa: twoFa ? encryptForStorage(String(twoFa).trim()) : null,
        expired_at: parsedExpiredAt,
        status: "AVAILABLE",
        service_note: note ? String(note).trim() : null,
        variant_tag: formatVariantTags(variantTag),
        [SS.PROVIDER_KEY]: cleanProviderKey,
        ...slotProviderSettings(payload || {}, { [SS.STATUS]: "AVAILABLE" }, slotName),
        ...(inheritedSessionState || {}),
        created_at: now,
        updated_at: now,
      })
      .returning("*");
    if (payload.tagIds !== undefined) await require("./warehouseResourceService").setSourceTagsInTrx(trx, insertedSlot.id, payload.tagIds);
    else await require("./warehouseResourceService").syncLegacyTagsInTrx(trx, insertedSlot.id, variantTag);

    const result = {
      id: Number(insertedSlot.id),
      account_id: stockId,
      name_id: nameId,
      display_name: slotName,
      variant_tag: insertedSlot.variant_tag || "",
      provider_key: insertedSlot[SS.PROVIDER_KEY] || "",
      otp_enabled: insertedSlot[SS.OTP_ENABLED] ?? null,
      status_check_enabled: insertedSlot[SS.STATUS_CHECK_ENABLED] ?? null,
      status_provider_key: insertedSlot[SS.STATUS_PROVIDER_KEY] || null,
      profile_name: insertedSlot[SS.PROFILE_NAME] || null,
      password: decryptIfEncrypted(insertedSlot.password) || "",
      backup_email: insertedSlot.backup_email || "",
      two_fa: decryptIfEncrypted(insertedSlot.two_fa) || "",
      expires_at: formatDateDisplay(insertedSlot.expired_at),
      raw_expires_at: insertedSlot.expired_at ? new Date(insertedSlot.expired_at).toISOString().split("T")[0] : "",
      status: insertedSlot.status || "AVAILABLE",
      session_auth_state: normalizeSessionAuthState(
        insertedSlot[SS.SESSION_AUTH_STATE],
        insertedSlot[SS.SESSION_IS_AUTHENTICATED]
      ),
      is_authenticated: Boolean(insertedSlot[SS.SESSION_IS_AUTHENTICATED]),
      session_checked_at: insertedSlot[SS.SESSION_CHECKED_AT]
        ? new Date(insertedSlot[SS.SESSION_CHECKED_AT]).toISOString()
        : null,
      note: insertedSlot.service_note || "",
    };

    await publishWarehouseEvent(trx, EVENTS.WAREHOUSE_STOCK_UPDATED, {
      slotId: Number(insertedSlot.id),
      accountId: stockId,
      accountUsername: account.account_username,
      serviceName: slotName,
    });

    return result;
  });
};

/**
 * Xóa một slot dịch vụ con khỏi tài khoản kho
 */

const deleteWarehouseServiceSlot = async (slotId) => {
  const numericSlotId = Number(slotId);
  if (!numericSlotId) throw new Error("ID slot dịch vụ không hợp lệ!");

  return await withTransaction(async (trx) => {
    const existing = await trx(TABLES.STOCK_SERVICES).where("id", numericSlotId).first();
    if (!existing) {
      throw new Error(`Không tìm thấy slot dịch vụ với ID ${numericSlotId}`);
    }

    const Q = COLS.WAREHOUSE_ALLOCATIONS;
    const todayVN = getVietnamDateString();
    const activeAllocs = await trx(TABLES.WAREHOUSE_ALLOCATIONS)
      .where(Q.SOURCE_ID, numericSlotId)
      .whereNull(Q.RELEASED_AT)
      .andWhere(function () {
        this.whereNull(Q.EXPIRES_AT).orWhere(Q.EXPIRES_AT, ">=", todayVN);
      })
      .select(Q.ID, Q.ORDER_CODE);

    if (activeAllocs.length > 0) {
      const sampleCodes = activeAllocs
        .map((a) => a[Q.ORDER_CODE])
        .filter(Boolean)
        .slice(0, 3)
        .join(", ");
      throw new Error(
        `Không thể xóa dịch vụ vì vẫn còn ${activeAllocs.length} phân bổ đang hiệu lực${sampleCodes ? ` (${sampleCodes})` : ""}.`
      );
    }

    await trx(TABLES.WAREHOUSE_ALLOCATIONS).where(Q.SOURCE_ID, numericSlotId).del();
    await trx(TABLES.STOCK_SERVICES).where("id", numericSlotId).del();

    const remainingCount = await trx(TABLES.STOCK_SERVICES)
      .where("account_id", existing.account_id)
      .count("id as count")
      .first();

    await publishWarehouseEvent(trx, EVENTS.WAREHOUSE_STOCK_UPDATED, {
      slotId: numericSlotId,
      accountId: existing.account_id,
      deleted: true,
    });

    return { success: true, deleted: true, remainingSlots: Number(remainingCount?.count || 0) };
  });
};

const updateWarehouseServiceSlot = async (slotId, payload) => {
  const numericSlotId = Number(slotId);
  if (!numericSlotId) {
    throw new Error("ID slot dịch vụ không hợp lệ!");
  }

  const {
    password,
    backupEmail,
    twoFa,
    expiresAt,
    note,
    variantTag,
    accountUsername,
  } = payload || {};
  const hasProviderKey = Object.prototype.hasOwnProperty.call(payload || {}, "providerKey")
    || Object.prototype.hasOwnProperty.call(payload || {}, "provider_key");
  const rawProviderKey = Object.prototype.hasOwnProperty.call(payload || {}, "providerKey")
    ? payload.providerKey
    : payload?.provider_key;

  return await withTransaction(async (trx) => {
    let existingSlot = await trx(TABLES.STOCK_SERVICES)
      .where("id", numericSlotId)
      .first();

    if (!existingSlot) {
      throw new Error(`Không tìm thấy slot dịch vụ với ID ${numericSlotId}`);
    }
    if (payload.tagIds !== undefined) await require("./warehouseResourceService").setSourceTagsInTrx(trx, numericSlotId, payload.tagIds);

    if (accountUsername && String(accountUsername).trim()) {
      await renameWarehouseAccountInTrx(trx, existingSlot.account_id, accountUsername);
    }
    existingSlot = await trx(TABLES.STOCK_SERVICES).where("id", numericSlotId).forUpdate().first();
    if (!existingSlot) throw new Error("Warehouse service changed. Please retry.");
    const now = new Date();
    const updateData = {
      updated_at: now,
    };

    if (password !== undefined) updateData.password = password ? encryptForStorage(password) : null;
    if (backupEmail !== undefined) updateData.backup_email = backupEmail || null;
    if (twoFa !== undefined) updateData.two_fa = twoFa ? encryptForStorage(twoFa) : null;
    if (note !== undefined) updateData.service_note = note || null;
    if (variantTag !== undefined && payload.tagIds === undefined) {
      const cleanTag = formatVariantTags(variantTag) || "";
      updateData.variant_tag = cleanTag || null;

      if (cleanTag && payload?.saveTagToCatalog) {
        await trx(TABLES.PRODUCT_NAMES)
          .where(COLS.PRODUCT_NAMES.ID, existingSlot.name_id)
          .update({ [COLS.PRODUCT_NAMES.CATEGORY]: cleanTag, [COLS.PRODUCT_NAMES.UPDATED_AT]: now });
      }
    }
    if (hasProviderKey) updateData[SS.PROVIDER_KEY] = String(rawProviderKey || "").trim() || null;
    const productName = await trx(TABLES.PRODUCT_NAMES).where(COLS.PRODUCT_NAMES.ID, existingSlot.name_id)
      .first(COLS.PRODUCT_NAMES.NAME);
    Object.assign(updateData, slotProviderSettings(payload || {}, existingSlot, productName?.[COLS.PRODUCT_NAMES.NAME]));

    if (expiresAt !== undefined) {
      if (!expiresAt || !String(expiresAt).trim()) {
        updateData.expired_at = null;
      } else {
        const s = String(expiresAt).trim();
        const dmyMatch = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
        if (dmyMatch) {
          const [, day, month, year] = dmyMatch;
          updateData.expired_at = new Date(`${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}T00:00:00.000Z`);
        } else {
          const d = new Date(s);
          updateData.expired_at = isNaN(d.getTime()) ? null : d;
        }
      }
    }

    await trx(TABLES.STOCK_SERVICES)
      .where("id", numericSlotId)
      .update(updateData);
    if (variantTag !== undefined && payload.tagIds === undefined) await require("./warehouseResourceService").syncLegacyTagsInTrx(trx, numericSlotId, variantTag);

    const updatedSlot = await trx(`${TABLES.STOCK_SERVICES} as ss`)
      .leftJoin(`${TABLES.PRODUCT_NAMES} as pn`, "pn.id", "ss.name_id")
      .select(
        "ss.id",
        "ss.account_id",
        "ss.name_id",
        "ss." + SS.PROVIDER_KEY + " as provider_key",
        "ss." + SS.OTP_ENABLED,
        "ss." + SS.STATUS_CHECK_ENABLED,
        "ss." + SS.STATUS_PROVIDER_KEY,
        "ss." + SS.PROFILE_NAME,
        "pn.name as display_name",
        "ss." + SS.VARIANT_TAG + " as variant_tag",
        "ss.password",
        "ss.backup_email",
        "ss.two_fa",
        "ss.expired_at as expires_at",
        "ss.status",
        "ss." + SS.SESSION_AUTH_STATE,
        "ss." + SS.SESSION_IS_AUTHENTICATED,
        "ss." + SS.SESSION_CHECKED_AT,
        "ss.service_note as note",
        "ss.updated_at"
      )
      .where("ss.id", numericSlotId)
      .first();

    const sessionAuthState = normalizeSessionAuthState(
      updatedSlot[SS.SESSION_AUTH_STATE],
      updatedSlot[SS.SESSION_IS_AUTHENTICATED]
    );
    const result = {
      id: Number(updatedSlot.id),
      account_id: Number(updatedSlot.account_id),
      display_name: updatedSlot.display_name || "Dịch vụ",
      variant_tag: updatedSlot.variant_tag || "",
      provider_key: updatedSlot.provider_key || "",
      otp_enabled: updatedSlot[SS.OTP_ENABLED] ?? null,
      status_check_enabled: updatedSlot[SS.STATUS_CHECK_ENABLED] ?? null,
      status_provider_key: updatedSlot[SS.STATUS_PROVIDER_KEY] || null,
      profile_name: updatedSlot[SS.PROFILE_NAME] || null,
      password: decryptIfEncrypted(updatedSlot.password) || "",
      backup_email: updatedSlot.backup_email || "",
      two_fa: decryptIfEncrypted(updatedSlot.two_fa) || "",
      expires_at: formatDateDisplay(updatedSlot.expires_at),
      raw_expires_at: updatedSlot.expires_at ? new Date(updatedSlot.expires_at).toISOString().split("T")[0] : "",
      status: updatedSlot.status || "AVAILABLE",
      session_auth_state: sessionAuthState,
      is_authenticated: sessionAuthState === "AUTHENTICATED",
      session_checked_at: updatedSlot[SS.SESSION_CHECKED_AT]
        ? new Date(updatedSlot[SS.SESSION_CHECKED_AT]).toISOString()
        : null,
      note: updatedSlot.note || "",
    };

    await publishWarehouseEvent(trx, EVENTS.WAREHOUSE_STOCK_UPDATED, {
      slotId: numericSlotId,
      accountId: updatedSlot.account_id,
      updatedFields: updateData,
    });

    return result;
  });
};

const updateWarehouseSlotSessionState = async (slotId, state) => {
  const numericSlotId = Number(slotId);
  if (!Number.isSafeInteger(numericSlotId) || numericSlotId <= 0) {
    throw new Error("ID slot dịch vụ không hợp lệ!");
  }

  const normalizedState = typeof state === "string" ? state.trim().toUpperCase() : "";
  if (!VALID_SESSION_AUTH_STATES.has(normalizedState)) {
    throw new Error("Trạng thái đăng nhập không hợp lệ. Chỉ chấp nhận: VERIFYING, IDLE, AUTHENTICATED.");
  }

  const isAuthenticated = normalizedState === "AUTHENTICATED";

  return await withTransaction(async (trx) => {
    const existing = await trx(TABLES.ACCOUNT_SLOTS)
      .where(SS.ID, numericSlotId)
      .forUpdate()
      .first();

    if (!existing) {
      throw new Error(`Không tìm thấy slot dịch vụ với ID ${numericSlotId}`);
    }

    const catalog = existing[SS.NAME_ID]
      ? await trx(TABLES.PRODUCT_NAMES)
        .where(COLS.PRODUCT_NAMES.ID, existing[SS.NAME_ID])
        .first(COLS.PRODUCT_NAMES.LOGIN_URL)
      : null;
    const normalizedLoginUrl = normalizeWarehouseLoginUrl(catalog?.[COLS.PRODUCT_NAMES.LOGIN_URL] || "");

    let targetSlotIds = [numericSlotId];
    if (normalizedLoginUrl) {
      const siblingRows = await trx({ s: TABLES.ACCOUNT_SLOTS })
        .join({ pn: TABLES.PRODUCT_NAMES }, `pn.${COLS.PRODUCT_NAMES.ID}`, `s.${SS.NAME_ID}`)
        .where(`s.${SS.ACCOUNT_ID}`, existing[SS.ACCOUNT_ID])
        .select(`s.${SS.ID} as id`, `pn.${COLS.PRODUCT_NAMES.LOGIN_URL} as login_url`)
        .orderBy(`s.${SS.ID}`, "asc");

      const matchedIds = siblingRows
        .filter((row) => normalizeWarehouseLoginUrl(row.login_url || "") === normalizedLoginUrl)
        .map((row) => Number(row.id));

      targetSlotIds = [...new Set([numericSlotId, ...matchedIds])].sort((a, b) => a - b);
      await trx(TABLES.ACCOUNT_SLOTS)
        .whereIn(SS.ID, targetSlotIds)
        .orderBy(SS.ID, "asc")
        .forUpdate();
    }

    const now = new Date();
    await trx(TABLES.ACCOUNT_SLOTS)
      .whereIn(SS.ID, targetSlotIds)
      .update({
        [SS.SESSION_AUTH_STATE]: normalizedState,
        [SS.SESSION_IS_AUTHENTICATED]: isAuthenticated,
        [SS.SESSION_CHECKED_AT]: now,
        [SS.UPDATED_AT]: now,
      });

    const result = {
      id: numericSlotId,
      account_id: Number(existing[SS.ACCOUNT_ID]),
      session_auth_state: normalizedState,
      is_authenticated: isAuthenticated,
      session_checked_at: now.toISOString(),
      synced_slot_ids: targetSlotIds,
    };

    await publishWarehouseEvent(trx, EVENTS.WAREHOUSE_STOCK_UPDATED, {
      slotId: numericSlotId,
      accountId: Number(existing[SS.ACCOUNT_ID]),
      sessionAuthState: normalizedState,
      isAuthenticated,
      syncedSlotIds: targetSlotIds,
    });

    return result;
  });
};

module.exports = {
  addServiceSlotToAccount,
  deleteWarehouseServiceSlot,
  updateWarehouseServiceSlot,
  updateWarehouseSlotSessionState,
};
