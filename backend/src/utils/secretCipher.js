const crypto = require("crypto");

const PRIMARY_KEY_ENV = "APP_SECRET_ENCRYPTION_KEY";
const FALLBACK_KEY_ENV = "VPBANK_MAILBOX_ENCRYPTION_KEY";
const VERSION = "v1";
const ENCRYPTED_PREFIX = `${VERSION}:`;

function getRawKeyString() {
  return String(process.env[PRIMARY_KEY_ENV] || process.env[FALLBACK_KEY_ENV] || "").trim();
}

function hasEncryptionKey() {
  const rawKey = getRawKeyString();
  if (!rawKey) return false;
  try {
    return Buffer.from(rawKey, "base64").length === 32;
  } catch {
    return false;
  }
}

function getEncryptionKey() {
  const rawKey = getRawKeyString();
  if (!rawKey) {
    throw new Error(`${PRIMARY_KEY_ENV} (hoặc ${FALLBACK_KEY_ENV}) là bắt buộc để mã hóa/giải mã dữ liệu nhạy cảm.`);
  }
  const key = Buffer.from(rawKey, "base64");
  if (key.length !== 32) {
    throw new Error(`${PRIMARY_KEY_ENV} phải là chuỗi base64 32-byte.`);
  }
  return key;
}

function isEncrypted(value) {
  if (typeof value !== "string" || !value.startsWith(ENCRYPTED_PREFIX)) return false;
  const parts = value.split(":");
  return parts.length === 4 && parts[0] === VERSION && Boolean(parts[1] && parts[2] && parts[3]);
}

function encryptSecret(plainText) {
  if (plainText === null || plainText === undefined) return plainText;
  const value = String(plainText);
  if (!value) return value;
  if (isEncrypted(value)) return value;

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

function decryptSecret(payload) {
  if (payload === null || payload === undefined) return payload;
  const raw = String(payload);
  if (!raw) return raw;
  const [version, ivValue, authTagValue, encryptedValue] = raw.split(":");
  if (version !== VERSION || !ivValue || !authTagValue || !encryptedValue) {
    throw new Error("Dữ liệu mã hóa không đúng định dạng v1.");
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
    throw new Error(`Không thể giải mã dữ liệu nhạy cảm: ${error.message}`);
  }
}

/**
 * Dual-read: giải mã nếu có tiền tố v1:, giữ nguyên nếu là dữ liệu plaintext cũ.
 */
function decryptIfEncrypted(value) {
  if (value === null || value === undefined) return value;
  if (typeof value !== "string" || !isEncrypted(value)) return value;
  return decryptSecret(value);
}

/**
 * Encrypt-on-write: tự động mã hóa khi đã cấu hình encryption key trong env;
 * nếu chưa cấu hình key (ví dụ môi trường unit test không set key) thì giữ nguyên để không làm gián đoạn.
 */
function encryptForStorage(value) {
  if (value === null || value === undefined) return value;
  const str = String(value);
  if (!str) return value;
  if (isEncrypted(str)) return str;
  if (!hasEncryptionKey()) return str;
  return encryptSecret(str);
}

module.exports = {
  PRIMARY_KEY_ENV,
  FALLBACK_KEY_ENV,
  hasEncryptionKey,
  isEncrypted,
  encryptSecret,
  decryptSecret,
  decryptIfEncrypted,
  encryptForStorage,
};
