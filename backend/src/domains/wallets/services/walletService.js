/**
 * walletService.js (V2)
 * Quản lý Tài khoản Thanh toán (Bank) và Ví USDT (USDT) từ DB (finance.financial_accounts)
 */
const { db, TABLES, COLS, withTransaction } = require("@/db");
const { EVENTS, publishEventInTrx } = require("@/events");
const { usesVpbankNotificationBalance } = require("@/domains/finance/services/vpbankBalanceSource");

const BANK_TABLE = TABLES.SHOP_BANK_ACCOUNTS;
const USDT_TABLE = TABLES.USDT_WALLETS;
const BANK_LEDGER_TABLE = TABLES.SHOP_BANK_ACCOUNT_LEDGER;
const USDT_LEDGER_TABLE = TABLES.USDT_WALLET_LEDGER;

const toNumber = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

async function publishAccountEvent(trx, { action, accountType, accountId, beforeState = null, afterState = null, payload = {}, reason = null }) {
  await publishEventInTrx(trx, {
    eventName: action === "WITHDRAW" ? EVENTS.FINANCIAL_ACCOUNT_WITHDRAWN : EVENTS.FINANCIAL_ACCOUNT_MUTATED,
    aggregateType: "FINANCIAL_ACCOUNT",
    aggregateId: accountId,
    action,
    beforeState,
    afterState,
    changedFields: payload.changedFields || {},
    source: "API",
    reason,
    payload: { accountType, accountId: Number(accountId), ...payload },
  });
}

// --- BANK ACCOUNTS ---

const LIQUID_ACCOUNT_TYPES = ["bank", "cash"];

async function listBankAccounts() {
  const rows = await db(BANK_TABLE)
    .select(
      "id",
      "account_type as accountType",
      "label",
      "account_number as accountNumber",
      "account_holder as accountHolder",
      "bank_bin as bankBin",
      "bank_short_code as bankShortCode",
      "bank_display_name as bankDisplayName",
      "qr_note_prefix as qrNotePrefix",
      "account_scope as accountScope",
      "is_default as isDefault",
      "is_active as isActive",
      "total_withdrawn as totalWithdrawn",
      "total_received as totalReceived",
      "balance as balanceRemaining",
      "card_last_digits as cardLastDigits",
      "created_at as createdAt",
      "updated_at as updatedAt"
    )
    .whereIn("account_type", LIQUID_ACCOUNT_TYPES)
    .where("is_deleted", false)
    .orderBy("is_default", "desc")
    .orderBy("is_active", "desc")
    .orderBy("id", "desc");

  return rows.map((r) => ({
    ...r,
    id: Number(r.id),
    accountType: r.accountType || "bank",
    accountScope: r.accountScope || "SHOP",
    totalWithdrawn: toNumber(r.totalWithdrawn),
    totalReceived: toNumber(r.totalReceived),
    balanceRemaining: toNumber(r.balanceRemaining),
    cardLastDigits: r.cardLastDigits || null,
    isDefault: Boolean(r.isDefault),
    isActive: Boolean(r.isActive),
  }));
}

async function syncBankInstrumentMappingInTrx(trx, { accountId, accountNumber, cardLastDigits, bankDisplayName, bankShortCode, accountHolder }) {
  if (!TABLES.BANK_INSTRUMENT_MAPPINGS) return;
  const numericId = Number(accountId);
  const cleanDigits = cardLastDigits ? String(cardLastDigits).trim() : null;

  if (cleanDigits) {
    const bankCode = String(bankShortCode || bankDisplayName || "VPB").toUpperCase();
    const provider = bankCode.includes("VPB") || bankCode.includes("VPBANK") ? "VPBANK" : (bankShortCode || "OTHER").toUpperCase();

    const existing = await trx(TABLES.BANK_INSTRUMENT_MAPPINGS)
      .where("linked_financial_account_id", numericId)
      .where("instrument_kind", "DEBIT_CARD")
      .first();

    if (existing) {
      await trx(TABLES.BANK_INSTRUMENT_MAPPINGS)
        .where("id", existing.id)
        .update({
          provider,
          account_number: accountNumber ? String(accountNumber).replace(/\D/g, "") || null : null,
        masked_suffix: cleanDigits,
          card_holder_name: accountHolder ? String(accountHolder).trim() : existing.card_holder_name,
          product_hint: bankDisplayName || existing.product_hint,
          status: "ACTIVE",
          updated_at: trx.fn.now(),
        });
    } else {
      await trx(TABLES.BANK_INSTRUMENT_MAPPINGS).insert({
        provider,
        account_number: accountNumber ? String(accountNumber).replace(/\D/g, "") || null : null,
        instrument_kind: "DEBIT_CARD",
        masked_suffix: cleanDigits,
        card_holder_name: accountHolder ? String(accountHolder).trim() : null,
        product_hint: bankDisplayName || null,
        linked_financial_account_id: numericId,
        status: "ACTIVE",
      });
    }
  } else {
    await trx(TABLES.BANK_INSTRUMENT_MAPPINGS)
      .where("linked_financial_account_id", numericId)
      .where("instrument_kind", "DEBIT_CARD")
      .update({
        status: "INACTIVE",
        updated_at: trx.fn.now(),
      });
  }
}

async function createBankAccount(payload) {
  return withTransaction(async (trx) => {
    const isCash = payload.accountType === "cash" || String(payload.bankShortCode || "").toUpperCase() === "CASH";
    const accountType = isCash ? "cash" : "bank";
    const rawAccountNumber = String(payload.accountNumber || "").trim();
    const accountNumber = isCash
      ? (rawAccountNumber || `CASH-${Date.now().toString(36).toUpperCase()}`)
      : rawAccountNumber;
    const bankShortCode = isCash ? "CASH" : (payload.bankShortCode || null);
    const bankBin = isCash ? "CASH" : (payload.bankBin || null);
    const bankDisplayName = isCash ? (payload.bankDisplayName || "Tiền Mặt") : (payload.bankDisplayName || null);
    const accountScope = isCash ? "PERSONAL" : (payload.accountScope || "SHOP");

    if (!isCash && accountNumber) {
      let query = trx(BANK_TABLE)
        .where("account_type", "bank")
        .where("is_deleted", false)
        .where("account_number", accountNumber);

      if (bankShortCode) {
        query = query.where("bank_short_code", bankShortCode);
      } else if (bankBin) {
        query = query.where("bank_bin", bankBin);
      }

      const existing = await query.first();
      if (existing) {
        const bankName = existing.bank_display_name || existing.bank_short_code || "ngân hàng này";
        throw new Error(`Số tài khoản "${accountNumber}" đã tồn tại tại ${bankName}! Vui lòng kiểm tra lại.`);
      }
    }

    if (!isCash && payload.isDefault) {
      await trx(BANK_TABLE).where("account_type", "bank").update({ is_default: false });
    }

    const [inserted] = await trx(BANK_TABLE)
      .insert({
        account_type: accountType,
        label: payload.label || (isCash ? "Ví Tiền Mặt" : null),
        account_number: accountNumber,
        account_holder: String(payload.accountHolder || "").trim(),
        bank_bin: bankBin,
        bank_short_code: bankShortCode,
        bank_display_name: bankDisplayName,
        qr_note_prefix: isCash ? null : (payload.qrNotePrefix || null),
        account_scope: accountScope,
        is_default: isCash ? false : Boolean(payload.isDefault),
        is_active: payload.isActive !== undefined ? Boolean(payload.isActive) : true,
        total_withdrawn: 0,
        total_received: 0,
        balance: toNumber(payload.balance),
        card_last_digits: isCash ? null : (payload.cardLastDigits ? String(payload.cardLastDigits).trim() : null),
        is_deleted: false,
      })
      .returning("*");

    if (!isCash && payload.cardLastDigits) {
      await syncBankInstrumentMappingInTrx(trx, {
        accountId: inserted.id,
        accountNumber: inserted.account_number,
        cardLastDigits: payload.cardLastDigits,
        bankDisplayName: payload.bankDisplayName,
        bankShortCode: payload.bankShortCode,
        accountHolder: payload.accountHolder,
      });
    }

    await publishAccountEvent(trx, {
      action: "CREATE",
      accountType,
      accountId: inserted.id,
      afterState: inserted,
    });
    if (inserted.account_scope === "PERSONAL" && inserted.is_active !== false && !inserted.is_deleted && toNumber(inserted.balance) !== 0) {
      const { scheduleMonthlyFinanceDeltaInTrx } = require("@/domains/notifications/telegram/dispatchers/financeNotifier");
      scheduleMonthlyFinanceDeltaInTrx(trx, {
        personalAssetsDelta: toNumber(inserted.balance),
        context: isCash ? `Tạo ví tiền mặt #${inserted.id}` : `Tạo bank cá nhân #${inserted.id}`,
      });
    }
    return { id: inserted.id };
  });
}

async function updateBankAccount(id, payload) {
  const numericId = Number(id);
  return withTransaction(async (trx) => {
    const beforeState = await trx(BANK_TABLE).where("id", numericId).forUpdate().first();
    if (!beforeState) throw new Error("Không tìm thấy tài khoản ngân hàng");
    const isCash = beforeState.account_type === "cash" || payload.accountType === "cash" || String(payload.bankShortCode || "").toUpperCase() === "CASH";
    const resolvedAccountType = isCash ? "cash" : "bank";
    if (!isCash && (payload.accountNumber !== undefined || payload.bankShortCode !== undefined || payload.bankBin !== undefined)) {
      const currentAcc = await trx(BANK_TABLE).where("id", numericId).first();
      if (currentAcc) {
        const accountNumber = payload.accountNumber !== undefined ? String(payload.accountNumber || "").trim() : currentAcc.account_number;
        const bankShortCode = payload.bankShortCode !== undefined ? payload.bankShortCode : currentAcc.bank_short_code;
        const bankBin = payload.bankBin !== undefined ? payload.bankBin : currentAcc.bank_bin;

        if (accountNumber) {
          let query = trx(BANK_TABLE)
            .where("account_type", "bank")
            .where("is_deleted", false)
            .whereNot("id", numericId)
            .where("account_number", accountNumber);

          if (bankShortCode) {
            query = query.where("bank_short_code", bankShortCode);
          } else if (bankBin) {
            query = query.where("bank_bin", bankBin);
          }

          const existing = await query.first();
          if (existing) {
            const bankName = existing.bank_display_name || existing.bank_short_code || "ngân hàng này";
            throw new Error(`Số tài khoản "${accountNumber}" đã tồn tại tại ${bankName}! Vui lòng kiểm tra lại.`);
          }
        }
      }
    }

    if (!isCash && payload.isDefault) {
      await trx(BANK_TABLE).where("account_type", "bank").whereNot("id", numericId).update({ is_default: false });
    }

    const updateData = { updated_at: trx.fn.now(), account_type: resolvedAccountType };
    if (payload.label !== undefined) updateData.label = payload.label;
    if (payload.accountNumber !== undefined) {
      const cleanAccNum = String(payload.accountNumber || "").trim();
      updateData.account_number = isCash ? (cleanAccNum || beforeState.account_number || `CASH-${numericId}`) : cleanAccNum;
    }
    if (payload.accountHolder !== undefined) updateData.account_holder = String(payload.accountHolder).trim();
    if (payload.bankBin !== undefined) updateData.bank_bin = isCash ? "CASH" : payload.bankBin;
    if (payload.bankShortCode !== undefined) updateData.bank_short_code = isCash ? "CASH" : payload.bankShortCode;
    if (payload.bankDisplayName !== undefined) updateData.bank_display_name = isCash ? (payload.bankDisplayName || "Tiền Mặt") : payload.bankDisplayName;
    if (payload.qrNotePrefix !== undefined) updateData.qr_note_prefix = isCash ? null : payload.qrNotePrefix;
    if (payload.accountScope !== undefined) updateData.account_scope = isCash ? "PERSONAL" : payload.accountScope;
    if (payload.isDefault !== undefined) updateData.is_default = isCash ? false : Boolean(payload.isDefault);
    if (payload.isActive !== undefined) updateData.is_active = Boolean(payload.isActive);
    if (payload.balance !== undefined
      && toNumber(payload.balance) !== toNumber(beforeState.balance)) {
      if (await usesVpbankNotificationBalance(trx, { ...beforeState, ...updateData })
        || await usesVpbankNotificationBalance(trx, beforeState)) {
        throw new Error("Số dư tài khoản VPBank được cập nhật từ thông báo ngân hàng.");
      }
      updateData.balance = toNumber(payload.balance);
    }
    if (payload.cardLastDigits !== undefined) updateData.card_last_digits = isCash ? null : (payload.cardLastDigits ? String(payload.cardLastDigits).trim() : null);

    await trx(BANK_TABLE).whereIn("account_type", LIQUID_ACCOUNT_TYPES).where("id", numericId).update(updateData);

    if (!isCash && payload.cardLastDigits !== undefined) {
      await syncBankInstrumentMappingInTrx(trx, {
        accountId: numericId,
        accountNumber: updateData.account_number || beforeState.account_number,
        cardLastDigits: updateData.card_last_digits,
        bankDisplayName: updateData.bank_display_name || beforeState.bank_display_name,
        bankShortCode: updateData.bank_short_code || beforeState.bank_short_code,
        accountHolder: updateData.account_holder || beforeState.account_holder,
      });
    }
    const afterState = await trx(BANK_TABLE).where("id", numericId).first();
    await publishAccountEvent(trx, {
      action: "UPDATE",
      accountType: resolvedAccountType,
      accountId: numericId,
      beforeState,
      afterState,
      payload: { changedFields: updateData },
    });
    const personalContrib = (row) => (
      row && LIQUID_ACCOUNT_TYPES.includes(row.account_type) && row.account_scope === "PERSONAL" && row.is_active !== false && !row.is_deleted
        ? toNumber(row.balance)
        : 0
    );
    const personalDelta = personalContrib(afterState) - personalContrib(beforeState);
    if (personalDelta !== 0) {
      const { scheduleMonthlyFinanceDeltaInTrx } = require("@/domains/notifications/telegram/dispatchers/financeNotifier");
      scheduleMonthlyFinanceDeltaInTrx(trx, {
        personalAssetsDelta: personalDelta,
        context: `Cập nhật bank cá nhân #${numericId}`,
      });
    }
    return { success: true };
  });
}

async function setDefaultBankAccount(id) {
  return withTransaction(async (trx) => {
    const affectedBefore = await trx(BANK_TABLE).where("account_type", "bank").where("is_default", true);
    await trx(BANK_TABLE).where("account_type", "bank").update({ is_default: false });
    await trx(BANK_TABLE).where("account_type", "bank").where("id", id).update({ is_default: true, updated_at: trx.fn.now() });
    const afterState = await trx(BANK_TABLE).where("id", id).first();
    await publishAccountEvent(trx, {
      action: "SET_DEFAULT",
      accountType: "bank",
      accountId: id,
      beforeState: affectedBefore,
      afterState,
      payload: { changedFields: { is_default: true }, affectedAccountIds: affectedBefore.map((account) => account.id) },
    });
    return { success: true };
  });
}

async function deleteBankAccount(id) {
  return withTransaction(async (trx) => {
    const beforeState = await trx(BANK_TABLE).whereIn("account_type", LIQUID_ACCOUNT_TYPES).where("id", id).first();
    if (!beforeState) throw new Error("Không tìm thấy tài khoản");
    await trx(BANK_TABLE).whereIn("account_type", LIQUID_ACCOUNT_TYPES).where("id", id).update({ is_deleted: true, is_active: false, updated_at: trx.fn.now() });
    const afterState = await trx(BANK_TABLE).where("id", id).first();
    await publishAccountEvent(trx, { action: "DELETE", accountType: beforeState.account_type || "bank", accountId: id, beforeState, afterState });
    if (beforeState.account_scope === "PERSONAL" && beforeState.is_active !== false && !beforeState.is_deleted && toNumber(beforeState.balance) !== 0) {
      const { scheduleMonthlyFinanceDeltaInTrx } = require("@/domains/notifications/telegram/dispatchers/financeNotifier");
      scheduleMonthlyFinanceDeltaInTrx(trx, {
        personalAssetsDelta: -toNumber(beforeState.balance),
        context: beforeState.account_type === "cash" ? `Xóa ví tiền mặt #${id}` : `Xóa bank cá nhân #${id}`,
      });
    }
    return { success: true };
  });
}

async function recordBankWithdrawal(id, amount, note = "") {
  const numAmount = toNumber(amount);
  if (numAmount <= 0) throw new Error("Số tiền rút phải lớn hơn 0");

  return withTransaction(async (trx) => {
    const account = await trx(BANK_TABLE).where("account_type", "bank").where("id", id).forUpdate().first();
    if (!account) throw new Error("Không tìm thấy tài khoản ngân hàng");
    if (await usesVpbankNotificationBalance(trx, account)) {
      throw new Error("Số dư tài khoản VPBank được cập nhật từ thông báo ngân hàng.");
    }

    const newBalance = toNumber(account.balance) - numAmount;
    const newWithdrawn = toNumber(account.total_withdrawn) + numAmount;

    await trx(BANK_TABLE).where("account_type", "bank").where("id", id).update({
      balance: newBalance,
      total_withdrawn: newWithdrawn,
      updated_at: trx.fn.now(),
    });

    await trx(BANK_LEDGER_TABLE).insert({
      [COLS.FINANCIAL_ACCOUNT_LEDGER.FINANCIAL_ACCOUNT_ID]: id,
      [COLS.FINANCIAL_ACCOUNT_LEDGER.ENTRY_TYPE]: "withdraw",
      [COLS.FINANCIAL_ACCOUNT_LEDGER.AMOUNT]: numAmount,
      [COLS.FINANCIAL_ACCOUNT_LEDGER.BALANCE_AFTER]: newBalance,
      [COLS.FINANCIAL_ACCOUNT_LEDGER.REFERENCE_TYPE]: "manual_withdraw",
      [COLS.FINANCIAL_ACCOUNT_LEDGER.REFERENCE_ID]: null,
      [COLS.FINANCIAL_ACCOUNT_LEDGER.DESCRIPTION]: note || "Rút tiền tài khoản",
      [COLS.FINANCIAL_ACCOUNT_LEDGER.METADATA]: JSON.stringify({ signed_amount: -numAmount }),
    });
    await publishAccountEvent(trx, {
      action: "WITHDRAW",
      accountType: "bank",
      accountId: id,
      beforeState: account,
      afterState: { ...account, balance: newBalance, total_withdrawn: newWithdrawn },
      payload: { amount: numAmount, balanceAfter: newBalance, note },
      reason: note || "Manual withdrawal",
    });
    if (account.account_scope === "PERSONAL" && account.is_active !== false && !account.is_deleted) {
      const { scheduleMonthlyFinanceDeltaInTrx } = require("@/domains/notifications/telegram/dispatchers/financeNotifier");
      scheduleMonthlyFinanceDeltaInTrx(trx, {
        personalAssetsDelta: -numAmount,
        context: `Rút tiền bank cá nhân #${id}`,
      });
    }

    return { success: true, balanceRemaining: newBalance, totalWithdrawn: newWithdrawn };
  });
}

// --- USDT WALLETS ---

function normalizeUsdtNetworkAddresses(inputList, fallbackAddress = "", fallbackNetwork = "TRC20") {
  const cleaned = [];
  const seen = new Set();
  if (Array.isArray(inputList)) {
    for (const item of inputList) {
      const address = String(item?.address || "").trim();
      const network = String(item?.network || "").trim().toUpperCase();
      if (!address || !network) continue;
      const key = `${network}:${address.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      cleaned.push({ network, address });
    }
  }
  if (cleaned.length === 0) {
    const addr = String(fallbackAddress || "").trim();
    const net = String(fallbackNetwork || "TRC20").trim().toUpperCase() || "TRC20";
    if (addr) cleaned.push({ network: net, address: addr });
  }
  return cleaned;
}

async function listUsdtWallets() {
  const rows = await db(USDT_TABLE)
    .select(
      "id",
      "label",
      "account_number as walletAddress",
      "bank_short_code as network",
      "network_addresses as networkAddresses",
      "is_default as isDefault",
      "is_active as isActive",
      "total_received as totalReceived",
      "total_withdrawn as totalWithdrawn",
      "balance as balanceRemaining",
      "created_at as createdAt",
      "updated_at as updatedAt"
    )
    .where("account_type", "usdt")
    .where("is_deleted", false)
    .orderBy("is_default", "desc")
    .orderBy("is_active", "desc")
    .orderBy("id", "desc");

  return rows.map((r) => {
    const networkAddresses = normalizeUsdtNetworkAddresses(
      r.networkAddresses,
      r.walletAddress,
      r.network
    );
    return {
      ...r,
      id: Number(r.id),
      walletAddress: networkAddresses[0]?.address || r.walletAddress || "",
      network: networkAddresses[0]?.network || r.network || "TRC20",
      networkAddresses,
      totalReceived: toNumber(r.totalReceived),
      totalWithdrawn: toNumber(r.totalWithdrawn),
      balanceRemaining: toNumber(r.balanceRemaining),
      isDefault: Boolean(r.isDefault),
      isActive: Boolean(r.isActive),
    };
  });
}

async function createUsdtWallet(payload) {
  return withTransaction(async (trx) => {
    if (payload.isDefault) {
      await trx(USDT_TABLE).where("account_type", "usdt").update({ is_default: false });
    }

    const networkAddresses = normalizeUsdtNetworkAddresses(
      payload.networkAddresses,
      payload.walletAddress,
      payload.network
    );
    const primary = networkAddresses[0] || {
      address: String(payload.walletAddress || "").trim(),
      network: String(payload.network || "TRC20").trim().toUpperCase() || "TRC20",
    };

    const [inserted] = await trx(USDT_TABLE)
      .insert({
        account_type: "usdt",
        label: payload.label || null,
        account_number: primary.address,
        bank_short_code: primary.network,
        network_addresses: JSON.stringify(networkAddresses),
        is_default: Boolean(payload.isDefault),
        is_active: payload.isActive !== undefined ? Boolean(payload.isActive) : true,
        total_received: 0,
        total_withdrawn: 0,
        balance: 0,
        is_deleted: false,
      })
      .returning("*");

    await publishAccountEvent(trx, {
      action: "CREATE",
      accountType: "usdt",
      accountId: inserted.id,
      afterState: inserted,
    });
    return { id: inserted.id };
  });
}

async function updateUsdtWallet(id, payload) {
  return withTransaction(async (trx) => {
    const beforeState = await trx(USDT_TABLE).where("account_type", "usdt").where("id", id).first();
    if (!beforeState) throw new Error("Không tìm thấy ví USDT");
    if (payload.isDefault) {
      await trx(USDT_TABLE).where("account_type", "usdt").whereNot("id", id).update({ is_default: false });
    }

    const updateData = { updated_at: trx.fn.now() };
    if (payload.label !== undefined) updateData.label = payload.label;
    if (payload.networkAddresses !== undefined) {
      const networkAddresses = normalizeUsdtNetworkAddresses(
        payload.networkAddresses,
        payload.walletAddress ?? beforeState.account_number,
        payload.network ?? beforeState.bank_short_code
      );
      updateData.network_addresses = JSON.stringify(networkAddresses);
      if (networkAddresses[0]) {
        updateData.account_number = networkAddresses[0].address;
        updateData.bank_short_code = networkAddresses[0].network;
      }
    } else {
      if (payload.walletAddress !== undefined) updateData.account_number = String(payload.walletAddress).trim();
      if (payload.network !== undefined) updateData.bank_short_code = payload.network;
      if (payload.walletAddress !== undefined || payload.network !== undefined) {
        const nextList = normalizeUsdtNetworkAddresses(
          beforeState.network_addresses,
          payload.walletAddress ?? beforeState.account_number,
          payload.network ?? beforeState.bank_short_code
        );
        if (nextList.length > 0) {
          nextList[0] = {
            network: String(payload.network ?? nextList[0].network).trim().toUpperCase(),
            address: String(payload.walletAddress ?? nextList[0].address).trim(),
          };
          updateData.network_addresses = JSON.stringify(nextList);
        }
      }
    }
    if (payload.isDefault !== undefined) updateData.is_default = Boolean(payload.isDefault);
    if (payload.isActive !== undefined) updateData.is_active = Boolean(payload.isActive);

    await trx(USDT_TABLE).where("account_type", "usdt").where("id", id).update(updateData);
    const afterState = await trx(USDT_TABLE).where("id", id).first();
    await publishAccountEvent(trx, {
      action: "UPDATE",
      accountType: "usdt",
      accountId: id,
      beforeState,
      afterState,
      payload: { changedFields: updateData },
    });
    return { success: true };
  });
}

async function setDefaultUsdtWallet(id) {
  return withTransaction(async (trx) => {
    const affectedBefore = await trx(USDT_TABLE).where("account_type", "usdt").where("is_default", true);
    await trx(USDT_TABLE).where("account_type", "usdt").update({ is_default: false });
    await trx(USDT_TABLE).where("account_type", "usdt").where("id", id).update({ is_default: true, updated_at: trx.fn.now() });
    const afterState = await trx(USDT_TABLE).where("id", id).first();
    await publishAccountEvent(trx, {
      action: "SET_DEFAULT",
      accountType: "usdt",
      accountId: id,
      beforeState: affectedBefore,
      afterState,
      payload: { changedFields: { is_default: true }, affectedAccountIds: affectedBefore.map((account) => account.id) },
    });
    return { success: true };
  });
}

async function deleteUsdtWallet(id) {
  return withTransaction(async (trx) => {
    const beforeState = await trx(USDT_TABLE).where("account_type", "usdt").where("id", id).first();
    if (!beforeState) throw new Error("Không tìm thấy ví USDT");
    await trx(USDT_TABLE).where("account_type", "usdt").where("id", id).update({ is_deleted: true, is_active: false, updated_at: trx.fn.now() });
    const afterState = await trx(USDT_TABLE).where("id", id).first();
    await publishAccountEvent(trx, { action: "DELETE", accountType: "usdt", accountId: id, beforeState, afterState });
    return { success: true };
  });
}

async function recordUsdtWithdrawal(id, amount, note = "") {
  const numAmount = toNumber(amount);
  if (numAmount <= 0) throw new Error("Số tiền rút phải lớn hơn 0 USDT");

  return withTransaction(async (trx) => {
    const wallet = await trx(USDT_TABLE).where("account_type", "usdt").where("id", id).forUpdate().first();
    if (!wallet) throw new Error("Không tìm thấy ví USDT");

    const currentBalance = toNumber(wallet.balance);
    if (currentBalance < numAmount) {
      throw new Error(`Số dư ví không đủ (Hiện có: ${currentBalance.toLocaleString("en-US")} USDT, muốn rút: ${numAmount.toLocaleString("en-US")} USDT). Ví không thể âm!`);
    }

    const newBalance = currentBalance - numAmount;
    const newWithdrawn = toNumber(wallet.total_withdrawn) + numAmount;

    await trx(USDT_TABLE).where("account_type", "usdt").where("id", id).update({
      balance: newBalance,
      total_withdrawn: newWithdrawn,
      updated_at: trx.fn.now(),
    });

    await trx(USDT_LEDGER_TABLE).insert({
      [COLS.FINANCIAL_ACCOUNT_LEDGER.FINANCIAL_ACCOUNT_ID]: id,
      [COLS.FINANCIAL_ACCOUNT_LEDGER.ENTRY_TYPE]: "withdraw",
      [COLS.FINANCIAL_ACCOUNT_LEDGER.AMOUNT]: numAmount,
      [COLS.FINANCIAL_ACCOUNT_LEDGER.BALANCE_AFTER]: newBalance,
      [COLS.FINANCIAL_ACCOUNT_LEDGER.REFERENCE_TYPE]: "manual_withdraw",
      [COLS.FINANCIAL_ACCOUNT_LEDGER.REFERENCE_ID]: null,
      [COLS.FINANCIAL_ACCOUNT_LEDGER.DESCRIPTION]: note || "Rút tiền ví USDT",
      [COLS.FINANCIAL_ACCOUNT_LEDGER.METADATA]: JSON.stringify({ signed_amount: -numAmount }),
    });
    await publishAccountEvent(trx, {
      action: "WITHDRAW",
      accountType: "usdt",
      accountId: id,
      beforeState: wallet,
      afterState: { ...wallet, balance: newBalance, total_withdrawn: newWithdrawn },
      payload: { amount: numAmount, balanceAfter: newBalance, note },
      reason: note || "Manual withdrawal",
    });
    if (wallet.account_scope === "PERSONAL" && wallet.is_active !== false && !wallet.is_deleted) {
      const { scheduleMonthlyFinanceDeltaInTrx } = require("@/domains/notifications/telegram/dispatchers/financeNotifier");
      scheduleMonthlyFinanceDeltaInTrx(trx, {
        personalAssetsDelta: -numAmount,
        context: `Rút tiền ví USDT cá nhân #${id}`,
      });
    }

    return { success: true, balanceRemaining: newBalance, totalWithdrawn: newWithdrawn };
  });
}

// Fetch live Binance rate or return fallback rate
async function syncUsdtWalletBalance(id) {
  const { getRawConfig } = require("@/domains/finance/services/binanceProviderConfigService");
  const { fetchUsdtBalance } = require("@/domains/finance/services/binanceProviderClient");

  const config = await getRawConfig();
  if (!config?.apiKey || !config?.apiSecret) {
    throw Object.assign(
      new Error("Chưa cấu hình API Key / Secret Key Binance. Vui lòng thiết lập trong Cấu hình Binance trước khi đồng bộ."),
      { status: 400 }
    );
  }

  const liveBalance = await fetchUsdtBalance({
    apiKey: config.apiKey,
    apiSecret: config.apiSecret,
  });

  return withTransaction(async (trx) => {
    const wallet = await trx(USDT_TABLE)
      .where("account_type", "usdt")
      .where("id", Number(id))
      .where("is_deleted", false)
      .forUpdate()
      .first();
    if (!wallet) {
      throw Object.assign(new Error("Không tìm thấy ví USDT."), { status: 404 });
    }

    const previousBalance = Math.round(toNumber(wallet.balance) * 10000) / 10000;
    const nextBalance = liveBalance.totalUsdt;
    const delta = Math.round((nextBalance - previousBalance) * 10000) / 10000;

    await trx(USDT_TABLE)
      .where("account_type", "usdt")
      .where("id", Number(id))
      .update({
        balance: nextBalance,
        updated_at: trx.fn.now(),
      });

    if (Math.abs(delta) >= 0.0001) {
      await trx(USDT_LEDGER_TABLE).insert({
        [COLS.FINANCIAL_ACCOUNT_LEDGER.FINANCIAL_ACCOUNT_ID]: Number(id),
        [COLS.FINANCIAL_ACCOUNT_LEDGER.ENTRY_TYPE]: delta > 0 ? "deposit" : "withdraw",
        [COLS.FINANCIAL_ACCOUNT_LEDGER.AMOUNT]: Math.abs(delta),
        [COLS.FINANCIAL_ACCOUNT_LEDGER.BALANCE_AFTER]: nextBalance,
        [COLS.FINANCIAL_ACCOUNT_LEDGER.REFERENCE_TYPE]: "binance_balance_sync",
        [COLS.FINANCIAL_ACCOUNT_LEDGER.REFERENCE_ID]: null,
        [COLS.FINANCIAL_ACCOUNT_LEDGER.DESCRIPTION]: `Đồng bộ số dư Binance (Spot: ${liveBalance.spotUsdt} · Funding: ${liveBalance.fundingUsdt} · Chênh lệch: ${delta >= 0 ? "+" : ""}${delta} USDT)`,
        [COLS.FINANCIAL_ACCOUNT_LEDGER.METADATA]: JSON.stringify({
          signed_amount: delta,
          previous_balance: previousBalance,
          spot_usdt: liveBalance.spotUsdt,
          funding_usdt: liveBalance.fundingUsdt,
        }),
      });
    }

    await publishAccountEvent(trx, {
      action: "SYNC_BALANCE",
      accountType: "usdt",
      accountId: Number(id),
      beforeState: wallet,
      afterState: { ...wallet, balance: nextBalance },
      payload: {
        previousBalance,
        balance: nextBalance,
        delta,
        spotUsdt: liveBalance.spotUsdt,
        fundingUsdt: liveBalance.fundingUsdt,
      },
      reason: "Binance live balance sync",
    });

    return {
      success: true,
      id: Number(id),
      previousBalance,
      balance: nextBalance,
      delta,
      spotUsdt: liveBalance.spotUsdt,
      fundingUsdt: liveBalance.fundingUsdt,
    };
  });
}

async function getUsdtExchangeRate() {
  const systemConfigService = require("@/domains/system/services/systemConfigService");
  const { getRawConfig } = require("@/domains/finance/services/binanceProviderConfigService");
  const { getOnlineUsdtRate } = require("@/domains/finance/services/binanceProviderRateService");

  const configuredRaw = Number(systemConfigService.get("USDT_EXCHANGE_RATE"));
  if (Number.isFinite(configuredRaw) && configuredRaw > 1000) {
    return {
      vndPerUsdt: Math.round(configuredRaw),
      symbol: "USDT/VND",
      source: "system_config",
    };
  }

  try {
    const config = await getRawConfig();
    const rateInfo = await getOnlineUsdtRate({
      rateSource: config?.rateSource || "BINANCE_P2P",
      rateSpreadVnd: config?.rateSpreadVnd || 0,
      forceRefresh: false,
    });
    return {
      vndPerUsdt: Math.round(Number(rateInfo.effectiveRate)),
      symbol: "USDT/VND",
      source: rateInfo.source || "BINANCE_P2P",
    };
  } catch {
    return { vndPerUsdt: 0, symbol: "USDT/VND", source: "unavailable" };
  }
}

// --- FINANCIAL ACCOUNT CREDIT & DEBIT (WEBHOOK MONEY IN / OUT) ---

/**
 * So khớp tên ngân hàng từ Webhook SePay (gateway/bankBrandName) với tài khoản trong hệ thống
 * @param {string} gateway - Giá trị gateway từ webhook SePay (vd: "MBBank", "MB", "VPBank", "TPBank"...)
 * @param {object} account - Bản ghi financial_accounts (chứa bank_short_code, label, bank_display_name)
 * @returns {boolean}
 */
function matchBankGateway(gateway, account, { strict = false } = {}) {
  if (!gateway || !account) return false;
  const normalize = (value) => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "d").toLowerCase().replace(/[^a-z0-9]/g, "");
  const cleanGateway = normalize(gateway);
  if (!cleanGateway) return false;
  const BANK_ALIASES = [
    { code: "mb", aliases: ["mb", "mbbank", "militarybank", "quandoi"] },
    { code: "vpb", aliases: ["vpb", "vpbank", "vietnamthinhvuong", "thinhvuong"] },
    { code: "tpb", aliases: ["tpb", "tpbank", "tienphong"] },
    { code: "vcb", aliases: ["vcb", "vietcombank", "ngoainthuong", "vietcom"] },
    { code: "tcb", aliases: ["tcb", "techcombank", "kythuong", "techcom"] },
    { code: "acb", aliases: ["acb", "acbbank", "achau"] },
    { code: "bidv", aliases: ["bidv", "dautuphattrien"] },
    { code: "ctg", aliases: ["ctg", "vietinbank", "congthuong", "vietin"] },
    { code: "stb", aliases: ["stb", "sacombank", "saigonthuongtin"] },
    { code: "vib", aliases: ["vib", "quocte"] },
    { code: "shb", aliases: ["shb", "saigonhanoi"] },
    { code: "ocb", aliases: ["ocb", "phuongdong"] },
    { code: "msb", aliases: ["msb", "hanghai"] },
    { code: "hdb", aliases: ["hdb", "hdbank", "phattrien"] },
  ];
  const aliases = BANK_ALIASES.flatMap((group) => group.aliases.map((alias) => ({ alias, code: group.code })))
    .sort((left, right) => right.alias.length - left.alias.length);
  const resolveCode = (value) => aliases.find(({ alias }) => value === alias || (alias.length > 3 && value.includes(alias)))?.code;
  const gatewayCode = resolveCode(cleanGateway);
  const shortCode = normalize(account.bank_short_code);
  const displayName = normalize(account.bank_display_name);
  const label = normalize(account.label);
  if (strict) {
    const exact = aliases.find(({ alias }) => alias === cleanGateway)?.code;
    const registered = resolveCode(shortCode || displayName);
    if (exact && registered) return exact === registered;
    return Boolean(shortCode && shortCode === cleanGateway || displayName && displayName === cleanGateway
      || account.bank_bin && String(account.bank_bin) === cleanGateway);
  }
  const accountCode = resolveCode(shortCode) || resolveCode(displayName) || resolveCode(label);
  if (gatewayCode && accountCode) return gatewayCode === accountCode;
  return [shortCode, displayName, label].some((value) => value && value === cleanGateway);
}

async function resolveFinancialAccount(trxContext, {
  accountNumber = null,
  accountId = null,
  gateway = null,
  accountScope = null,
} = {}) {
  const queryDb = trxContext || db;

  if (accountId) {
    const acc = await queryDb(BANK_TABLE)
      .where({ id: Number(accountId), is_deleted: false })
      .first();
    if (acc) return acc;
  }

  const cleanAccNum = String(accountNumber || "").replace(/\s+/g, "").trim();
  if (cleanAccNum) {
    const candidates = await queryDb(BANK_TABLE)
      .whereRaw("REPLACE(account_number, ' ', '') = ?", [cleanAccNum])
      .where("is_deleted", false);

    if (candidates && candidates.length > 0) {
      // 1. Nếu có gateway: Bắt buộc đối chiếu đồng thời cả Số tài khoản VÀ Ngân hàng (Gateway)
      if (gateway) {
        // Ưu tiên 1.1: Khớp ngân hàng + Khớp đúng accountScope (nếu có yêu cầu, ví dụ SHOP)
        if (accountScope) {
          const matchScopeAndBank = candidates.find(
            (c) => c.account_scope === accountScope && matchBankGateway(gateway, c) && c.is_active !== false
          );
          if (matchScopeAndBank) return matchScopeAndBank;
        }

        // Ưu tiên 1.2: Khớp ngân hàng (bất kể scope nào, active trước)
        const matchBankActive = candidates.find(
          (c) => matchBankGateway(gateway, c) && c.is_active !== false
        );
        if (matchBankActive) return matchBankActive;

        const matchBankAny = candidates.find((c) => matchBankGateway(gateway, c));
        if (matchBankAny) return matchBankAny;
      }

      // 2. Nếu không có gateway hoặc gateway không match được: Sắp xếp theo thứ tự ưu tiên an toàn
      const sorted = [...candidates].sort((a, b) => {
        // Ưu tiên accountScope (ví dụ: SHOP lên trước PERSONAL)
        if (accountScope) {
          if (a.account_scope === accountScope && b.account_scope !== accountScope) return -1;
          if (b.account_scope === accountScope && a.account_scope !== accountScope) return 1;
        } else {
          // Mặc định luôn ưu tiên SHOP lên trước PERSONAL để bảo vệ tiền Shop
          if (a.account_scope === "SHOP" && b.account_scope !== "SHOP") return -1;
          if (b.account_scope === "SHOP" && a.account_scope !== "SHOP") return 1;
        }
        // Ưu tiên tài khoản mặc định
        if (a.is_default && !b.is_default) return -1;
        if (!a.is_default && b.is_default) return 1;
        // Ưu tiên tài khoản đang hoạt động
        if (a.is_active && !b.is_active) return -1;
        if (!a.is_active && b.is_active) return 1;
        return a.id - b.id;
      });

      return sorted[0];
    }
  }

  // Fallback 1: Tài khoản ngân hàng mặc định đang hoạt động
  const defaultAcc = await queryDb(BANK_TABLE)
    .where({ account_type: "bank", is_default: true, is_active: true, is_deleted: false })
    .first();
  if (defaultAcc) return defaultAcc;

  // Fallback 2: Bất kỳ tài khoản ngân hàng nào đang active
  const anyActiveBank = await queryDb(BANK_TABLE)
    .where({ account_type: "bank", is_active: true, is_deleted: false })
    .first();
  if (anyActiveBank) return anyActiveBank;

  // Fallback 3: Bất kỳ tài khoản ngân hàng nào trong hệ thống
  return await queryDb(BANK_TABLE)
    .where({ account_type: "bank", is_deleted: false })
    .first();
}

/**
 * Cộng tiền vào tài khoản ngân hàng hoặc ví (khi nhận Webhook tiền vào)
 */
async function creditFinancialAccount(trxContext, {
  accountNumber = null,
  accountId = null,
  gateway = null,
  accountScope = null,
  amount,
  sourceKind = "payment_receipt",
  sourceId = null,
  receiptId = null,
  note = null,
}) {
  const numAmount = toNumber(amount);
  if (numAmount <= 0) return { skipped: true, reason: "invalid_amount" };

  const execute = async (trx) => {
    const account = await resolveFinancialAccount(trx, { accountNumber, accountId, gateway, accountScope });
    if (!account) {
      console.warn("[WalletService] Không tìm thấy tài khoản ngân hàng/ví để cộng tiền Webhook.");
      return { skipped: true, reason: "no_account_found" };
    }

    // Khóa hàng FOR UPDATE để tránh race-condition
    const lockedAccount = await trx(BANK_TABLE)
      .where({ id: account.id })
      .forUpdate()
      .first();

    if (await usesVpbankNotificationBalance(trx, lockedAccount)) {
      return { success: true, accountId: lockedAccount.id, balanceAfter: Number(lockedAccount.balance), awaitingBankNotification: true };
    }

    // Chống ghi trùng qua sổ cái (Idempotency)
    if (receiptId != null || (sourceKind && sourceId)) {
      const ledger = trx(BANK_LEDGER_TABLE);
      if (receiptId != null) {
        ledger.where(COLS.FINANCIAL_ACCOUNT_LEDGER.RECEIPT_ID, receiptId);
      } else {
        ledger.where({ reference_type: String(sourceKind), reference_id: String(sourceId) });
      }
      const existingLedger = await ledger.first();

      if (existingLedger) {
        return {
          skipped: true,
          reason: "duplicate",
          ledgerId: existingLedger.id,
          balanceAfter: Number(lockedAccount.balance),
        };
      }
    }

    const currentBalance = toNumber(lockedAccount.balance);
    const currentReceived = toNumber(lockedAccount.total_received);
    const newBalance = currentBalance + numAmount;
    const newReceived = currentReceived + numAmount;

    await trx(BANK_TABLE)
      .where({ id: lockedAccount.id })
      .update({
        balance: newBalance,
        total_received: newReceived,
        updated_at: trx.fn.now(),
      });

    let ledgerId = null;
    try {
      const [insertedLedger] = await trx(BANK_LEDGER_TABLE)
        .insert({
          financial_account_id: lockedAccount.id,
          entry_type: "receipt_in",
          amount: numAmount,
          balance_after: newBalance,
          reference_type: String(sourceKind),
          reference_id: sourceId ? String(sourceId) : null,
          ...(receiptId == null ? {} : { [COLS.FINANCIAL_ACCOUNT_LEDGER.RECEIPT_ID]: receiptId }),
          description: note || `Webhook tiền vào: +${numAmount} ₫`,
          metadata: JSON.stringify({ signed_amount: numAmount }),
        })
        .returning("id");
      ledgerId = insertedLedger?.id || insertedLedger;
    } catch (e) {
      console.warn("[WalletService] Bỏ qua lỗi ghi sổ cái:", e.message);
    }

    console.log(
      `💰 [WalletService] Đã cộng +${numAmount.toLocaleString("vi-VN")} ₫ vào TK #${lockedAccount.id} (${lockedAccount.account_number || lockedAccount.label}). Số dư mới: ${newBalance.toLocaleString("vi-VN")} ₫`
    );
    if (lockedAccount.account_type === "bank" && lockedAccount.account_scope === "PERSONAL" && lockedAccount.is_active !== false && !lockedAccount.is_deleted) {
      const { scheduleMonthlyFinanceDeltaInTrx } = require("@/domains/notifications/telegram/dispatchers/financeNotifier");
      scheduleMonthlyFinanceDeltaInTrx(trx, {
        personalAssetsDelta: numAmount,
        context: `Cộng tiền bank cá nhân #${lockedAccount.id}`,
      });
    }

    return {
      success: true,
      accountId: lockedAccount.id,
      ledgerId,
      amount: numAmount,
      balanceBefore: currentBalance,
      balanceAfter: newBalance,
    };
  };

  if (trxContext) {
    return await execute(trxContext);
  }
  return await withTransaction(execute);
}

/**
 * Trừ tiền khỏi tài khoản ngân hàng hoặc ví (khi nhận Webhook tiền ra)
 */
async function debitFinancialAccount(trxContext, {
  accountNumber = null,
  accountId = null,
  gateway = null,
  accountScope = null,
  allowNegativeBalance = false,
  amount,
  sourceKind = "payment_receipt",
  sourceId = null,
  receiptId = null,
  note = null,
}) {
  const numAmount = toNumber(amount);
  if (numAmount <= 0) return { skipped: true, reason: "invalid_amount" };

  const execute = async (trx) => {
    const account = await resolveFinancialAccount(trx, { accountNumber, accountId, gateway, accountScope });
    if (!account) {
      console.warn("[WalletService] Không tìm thấy tài khoản ngân hàng/ví để trừ tiền Webhook.");
      return { skipped: true, reason: "no_account_found" };
    }

    // Khóa hàng FOR UPDATE để tránh race-condition
    const lockedAccount = await trx(BANK_TABLE)
      .where({ id: account.id })
      .forUpdate()
      .first();

    if (await usesVpbankNotificationBalance(trx, lockedAccount)) {
      return { success: true, accountId: lockedAccount.id, balanceAfter: Number(lockedAccount.balance), awaitingBankNotification: true };
    }

    // Chống ghi trùng qua sổ cái (Idempotency)
    if (receiptId != null || (sourceKind && sourceId)) {
      const ledger = trx(BANK_LEDGER_TABLE);
      if (receiptId != null) {
        ledger.where(COLS.FINANCIAL_ACCOUNT_LEDGER.RECEIPT_ID, receiptId);
      } else {
        ledger.where({ reference_type: String(sourceKind), reference_id: String(sourceId) });
      }
      const existingLedger = await ledger.first();

      if (existingLedger) {
        return {
          skipped: true,
          reason: "duplicate",
          ledgerId: existingLedger.id,
          balanceAfter: Number(lockedAccount.balance),
        };
      }
    }

    const currentBalance = toNumber(lockedAccount.balance);
    const newBalance = currentBalance - numAmount;
    if (newBalance < 0 && !allowNegativeBalance) {
      throw new Error(`Số dư tài khoản không đủ (Hiện có: ${currentBalance.toLocaleString("vi-VN")} ₫, muốn trừ: ${numAmount.toLocaleString("vi-VN")} ₫). Ví/Tài khoản không thể âm!`);
    }
    const currentWithdrawn = toNumber(lockedAccount.total_withdrawn);
    const newWithdrawn = currentWithdrawn + numAmount;

    await trx(BANK_TABLE)
      .where({ id: lockedAccount.id })
      .update({
        balance: newBalance,
        total_withdrawn: newWithdrawn,
        updated_at: trx.fn.now(),
      });

    const [insertedLedger] = await trx(BANK_LEDGER_TABLE)
      .insert({
        financial_account_id: lockedAccount.id,
        entry_type: "receipt_out",
        amount: numAmount,
        balance_after: newBalance,
        reference_type: String(sourceKind),
        reference_id: sourceId ? String(sourceId) : null,
        ...(receiptId == null ? {} : { [COLS.FINANCIAL_ACCOUNT_LEDGER.RECEIPT_ID]: receiptId }),
        description: note || `Webhook tiền ra: -${numAmount} ₫`,
        metadata: JSON.stringify({ signed_amount: -numAmount }),
      })
      .returning("id");
    const ledgerId = insertedLedger?.id || insertedLedger;

    console.log(
      `💸 [WalletService] Đã trừ -${numAmount.toLocaleString("vi-VN")} ₫ từ TK #${lockedAccount.id} (${lockedAccount.account_number || lockedAccount.label}). Số dư mới: ${newBalance.toLocaleString("vi-VN")} ₫`
    );
    if (lockedAccount.account_type === "bank" && lockedAccount.account_scope === "PERSONAL" && lockedAccount.is_active !== false && !lockedAccount.is_deleted) {
      const { scheduleMonthlyFinanceDeltaInTrx } = require("@/domains/notifications/telegram/dispatchers/financeNotifier");
      scheduleMonthlyFinanceDeltaInTrx(trx, {
        personalAssetsDelta: -numAmount,
        context: `Trừ tiền bank cá nhân #${lockedAccount.id}`,
      });
    }

    return {
      success: true,
      accountId: lockedAccount.id,
      ledgerId,
      amount: numAmount,
      balanceBefore: currentBalance,
      balanceAfter: newBalance,
    };
  };

  if (trxContext) {
    return await execute(trxContext);
  }
  return await withTransaction(execute);
}

module.exports = {
  listBankAccounts,
  createBankAccount,
  updateBankAccount,
  setDefaultBankAccount,
  deleteBankAccount,
  recordBankWithdrawal,
  listUsdtWallets,
  createUsdtWallet,
  updateUsdtWallet,
  setDefaultUsdtWallet,
  deleteUsdtWallet,
  recordUsdtWithdrawal,
  syncUsdtWalletBalance,
  getUsdtExchangeRate,
  matchBankGateway,
  resolveFinancialAccount,
  creditFinancialAccount,
  debitFinancialAccount,
};
