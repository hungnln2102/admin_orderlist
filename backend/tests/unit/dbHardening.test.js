require("module-alias/register");
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");

const { buildPgDumpCommand } = require("@/scheduler/tasks/autoBackupDatabaseTask");
const {
  encryptSecret,
  decryptSecret,
  decryptIfEncrypted,
  encryptForStorage,
  isEncrypted,
  hasEncryptionKey,
} = require("@/utils/secretCipher");
const { getClientErrorMessage } = require("@/utils/clientError");
const supplierService = require("@/domains/suppliers/services/supplierService");

test("buildPgDumpCommand keeps DB password out of CLI args and passes via PGPASSWORD", () => {
  const { args, env } = buildPgDumpCommand(
    "postgresql://admin_user:S3cr3t%21Pass@db.internal:5433/orderlist_v2?sslmode=require",
    "/tmp/backup.dump"
  );

  assert.equal(args.some((a) => a.includes("S3cr3t")), false);
  assert.equal(args.some((a) => a.includes("postgresql://")), false);
  assert.ok(args.includes("--host"));
  assert.ok(args.includes("db.internal"));
  assert.ok(args.includes("--port"));
  assert.ok(args.includes("5433"));
  assert.ok(args.includes("--username"));
  assert.ok(args.includes("admin_user"));
  assert.ok(args.includes("--dbname"));
  assert.ok(args.includes("orderlist_v2"));
  assert.equal(env.PGPASSWORD, "S3cr3t!Pass");
  assert.equal(env.PGSSLMODE, "require");
});

test("secretCipher encrypts/decrypts AES-256-GCM and supports dual-read for legacy plaintext", () => {
  const prevPrimary = process.env.APP_SECRET_ENCRYPTION_KEY;
  const prevFallback = process.env.VPBANK_MAILBOX_ENCRYPTION_KEY;
  try {
    process.env.APP_SECRET_ENCRYPTION_KEY = crypto.randomBytes(32).toString("base64");
    delete process.env.VPBANK_MAILBOX_ENCRYPTION_KEY;

    assert.equal(hasEncryptionKey(), true);
    const plain = "KhoMatKhau@2026!";
    const cipher = encryptSecret(plain);
    assert.equal(isEncrypted(cipher), true);
    assert.notEqual(cipher, plain);
    assert.equal(decryptSecret(cipher), plain);
    assert.equal(decryptIfEncrypted(cipher), plain);
    // Idempotent encryption
    assert.equal(encryptForStorage(cipher), cipher);
    // Dual-read legacy plaintext
    assert.equal(decryptIfEncrypted("legacy-plain-password"), "legacy-plain-password");
  } finally {
    if (prevPrimary === undefined) delete process.env.APP_SECRET_ENCRYPTION_KEY;
    else process.env.APP_SECRET_ENCRYPTION_KEY = prevPrimary;
    if (prevFallback === undefined) delete process.env.VPBANK_MAILBOX_ENCRYPTION_KEY;
    else process.env.VPBANK_MAILBOX_ENCRYPTION_KEY = prevFallback;
  }
});

test("getClientErrorMessage hides PostgreSQL and KnexTimeout errors", () => {
  const pgErr = Object.assign(new Error('invalid input syntax for type integer: "NaN"'), {
    code: "22P02",
    severity: "ERROR",
    routine: "pg_strtoint32",
  });
  const timeoutErr = Object.assign(new Error("Knex: Timeout acquiring a connection"), {
    name: "KnexTimeoutError",
  });
  assert.equal(getClientErrorMessage(pgErr, "Lỗi hệ thống."), "Lỗi hệ thống.");
  assert.equal(getClientErrorMessage(timeoutErr, "Lỗi hệ thống."), "Lỗi hệ thống.");
  assert.equal(getClientErrorMessage(new Error("Mã key không tồn tại."), "Lỗi hệ thống."), "Mã key không tồn tại.");
});

test("supplierService rejects non-integer IDs with 400 before hitting PostgreSQL", async () => {
  await assert.rejects(
    () => supplierService.getSupplierDetailById("abc"),
    (err) => err.status === 400 && /không hợp lệ/i.test(err.message)
  );
  await assert.rejects(
    () => supplierService.deleteSupplier("0"),
    (err) => err.status === 400
  );
});
