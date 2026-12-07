const crypto = require("crypto");

const PRIMARY_KEY_ENV = "BINANCE_PROVIDER_ENCRYPTION_KEY";
const FALLBACK_KEY_ENV = "VPBANK_MAILBOX_ENCRYPTION_KEY";
const VERSION = "v1";

function getEncryptionKey() {
  const rawKey = String(
    process.env[PRIMARY_KEY_ENV] || process.env[FALLBACK_KEY_ENV] || ""
  ).trim();

  if (!rawKey) {
    throw new Error(
      `${PRIMARY_KEY_ENV} (hoặc ${FALLBACK_KEY_ENV}) là bắt buộc để mã hóa API Key/Secret của binance_Provider.`
    );
  }

  const key = Buffer.from(rawKey, "base64");
  if (key.length !== 32) {
    throw new Error("Encryption key cho binance_Provider phải là chuỗi base64 32-byte.");
  }
  return key;
}

function encryptCredential(plainText) {
  const value = String(plainText || "").trim();
  if (!value) return null;

  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", getEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return [
    VERSION,
    iv.toString("base64url"),
    authTag.toString("base64url"),
    encrypted.toString("base64url"),
  ].join(":");
}

function decryptCredential(payload) {
  const [version, ivValue, authTagValue, encryptedValue] = String(payload || "").split(":");
  if (version !== VERSION || !ivValue || !authTagValue || !encryptedValue) {
    throw new Error("Ciphertext của binance_Provider không hợp lệ.");
  }

  try {
    const decipher = crypto.createDecipheriv(
      "aes-256-gcm",
      getEncryptionKey(),
      Buffer.from(ivValue, "base64url")
    );
    decipher.setAuthTag(Buffer.from(authTagValue, "base64url"));
    return Buffer.concat([
      decipher.update(Buffer.from(encryptedValue, "base64url")),
      decipher.final(),
    ]).toString("utf8");
  } catch (error) {
    throw new Error(`Không thể giải mã thông tin binance_Provider: ${error.message}`);
  }
}

function maskCredential(value) {
  const trimmed = String(value || "").trim();
  if (!trimmed) return "";
  if (trimmed.length <= 8) return `${trimmed.slice(0, 2)}••••`;
  return `${trimmed.slice(0, 4)}••••••${trimmed.slice(-4)}`;
}

module.exports = {
  PRIMARY_KEY_ENV,
  FALLBACK_KEY_ENV,
  encryptCredential,
  decryptCredential,
  maskCredential,
};
