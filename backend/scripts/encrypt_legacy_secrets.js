#!/usr/bin/env node
/**
 * Script backfill mã hóa AES-256-GCM (v1:) cho các giá trị nhạy cảm cũ đang lưu plaintext:
 * - system_automation.system_configs: GOOGLE_DRIVE_OAUTH_CLIENT_SECRET, GOOGLE_DRIVE_OAUTH_REFRESH_TOKEN
 * - warehouse.account_slots: password, two_fa
 *
 * Cách dùng:
 *   node scripts/encrypt_legacy_secrets.js --dry-run   (chỉ đếm, không ghi)
 *   node scripts/encrypt_legacy_secrets.js             (mã hóa trong 1 transaction ACID)
 */
require("module-alias/register");
const { db, withTransaction, TABLES, COLS } = require("@/db");
const {
  hasEncryptionKey,
  isEncrypted,
  encryptSecret,
  decryptSecret,
  PRIMARY_KEY_ENV,
  FALLBACK_KEY_ENV,
} = require("@/utils/secretCipher");

const SENSITIVE_CONFIG_KEYS = [
  "GOOGLE_DRIVE_OAUTH_CLIENT_SECRET",
  "GOOGLE_DRIVE_OAUTH_REFRESH_TOKEN",
];

async function run() {
  const dryRun = process.argv.includes("--dry-run");

  if (!hasEncryptionKey()) {
    throw new Error(
      `Thiếu khóa mã hóa hợp lệ (32-byte base64) trong ${PRIMARY_KEY_ENV} hoặc ${FALLBACK_KEY_ENV}.`
    );
  }

  const summary = {
    dryRun,
    systemConfigsTotal: 0,
    systemConfigsToEncrypt: 0,
    slotsScanned: 0,
    slotPasswordsToEncrypt: 0,
    slotTwoFaToEncrypt: 0,
    slotsUpdated: 0,
  };

  await withTransaction(async (trx) => {
    // 1. system_configs
    const C = COLS.SYSTEM_CONFIGS;
    const configRows = await trx(TABLES.SYSTEM_CONFIGS)
      .whereIn(C.CONFIG_KEY, SENSITIVE_CONFIG_KEYS)
      .forUpdate()
      .select(C.ID, C.CONFIG_KEY, C.CONFIG_VALUE);

    summary.systemConfigsTotal = configRows.length;
    for (const row of configRows) {
      const val = row[C.CONFIG_VALUE];
      if (!val || isEncrypted(val)) continue;
      summary.systemConfigsToEncrypt += 1;
      if (!dryRun) {
        const encrypted = encryptSecret(val);
        if (decryptSecret(encrypted) !== String(val)) {
          throw new Error(`Kiểm tra đối chiếu giải mã thất bại cho config #${row[C.ID]}`);
        }
        await trx(TABLES.SYSTEM_CONFIGS)
          .where(C.ID, row[C.ID])
          .update({ [C.CONFIG_VALUE]: encrypted, [C.UPDATED_AT]: trx.fn.now() });
      }
    }

    // 2. warehouse.account_slots
    const S = COLS.ACCOUNT_SLOTS;
    const slotRows = await trx(TABLES.ACCOUNT_SLOTS)
      .where((q) => {
        q.whereNotNull(S.PASSWORD).orWhereNotNull(S.TWO_FA);
      })
      .forUpdate()
      .select(S.ID, S.PASSWORD, S.TWO_FA);

    summary.slotsScanned = slotRows.length;
    for (const row of slotRows) {
      const updates = {};
      const pw = row[S.PASSWORD];
      if (typeof pw === "string" && pw.length > 0 && !isEncrypted(pw)) {
        summary.slotPasswordsToEncrypt += 1;
        if (!dryRun) {
          const encrypted = encryptSecret(pw);
          if (decryptSecret(encrypted) !== pw) {
            throw new Error(`Kiểm tra đối chiếu giải mã thất bại cho slot #${row[S.ID]} (password)`);
          }
          updates[S.PASSWORD] = encrypted;
        }
      }

      const twoFa = row[S.TWO_FA];
      if (typeof twoFa === "string" && twoFa.length > 0 && !isEncrypted(twoFa)) {
        summary.slotTwoFaToEncrypt += 1;
        if (!dryRun) {
          const encrypted = encryptSecret(twoFa);
          if (decryptSecret(encrypted) !== twoFa) {
            throw new Error(`Kiểm tra đối chiếu giải mã thất bại cho slot #${row[S.ID]} (two_fa)`);
          }
          updates[S.TWO_FA] = encrypted;
        }
      }

      if (!dryRun && Object.keys(updates).length > 0) {
        updates[S.UPDATED_AT] = trx.fn.now();
        await trx(TABLES.ACCOUNT_SLOTS).where(S.ID, row[S.ID]).update(updates);
        summary.slotsUpdated += 1;
      }
    }
  });

  console.log(JSON.stringify(summary, null, 2));
}

run()
  .catch((err) => {
    console.error("[EncryptLegacySecrets] FAILED:", err.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.destroy().catch(() => {});
  });
