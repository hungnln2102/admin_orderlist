const crypto = require("crypto");

const getIncomingApiKey = (req) => {
  const authorization = String(req.get("Authorization") || "").trim();
  const directApiKey = String(req.get("X-API-KEY") || "").trim();
  const apiKeyMatch = authorization.match(/^Apikey\s+(.+)$/i);

  return directApiKey || (apiKeyMatch ? apiKeyMatch[1].trim() : authorization);
};

const isValidTimingSafeApiKey = (req, expectedValue) => {
  const expectedApiKey = String(expectedValue || "").trim();
  const incomingApiKey = getIncomingApiKey(req);

  if (!expectedApiKey || !incomingApiKey) return false;

  const expectedBuffer = Buffer.from(expectedApiKey);
  const incomingBuffer = Buffer.from(incomingApiKey);
  return expectedBuffer.length === incomingBuffer.length
    && crypto.timingSafeEqual(expectedBuffer, incomingBuffer);
};

const isValidSepayApiKey = (req) => isValidTimingSafeApiKey(req, process.env.SEPAY_API_KEY);

const isValidVpbankMobileIngestKey = (req) =>
  isValidTimingSafeApiKey(req, process.env.VPBANK_MOBILE_INGEST_KEY);

function requireSepayApiKey(req, res, next) {
  if (isValidSepayApiKey(req)) return next();
  return res.status(401).json({ error: "Unauthorized webhook" });
}

function requireVpbankMobileIngestKey(req, res, next) {
  if (!process.env.VPBANK_MOBILE_INGEST_KEY?.trim()) {
    return res.status(503).json({
      error: "VPBANK_INGEST_UNCONFIGURED",
      message: "Máy chủ chưa cấu hình đồng bộ VPBank.",
    });
  }
  if (isValidVpbankMobileIngestKey(req)) return next();
  return res.status(401).json({ error: "Unauthorized webhook" });
}

module.exports = {
  requireSepayApiKey,
  isValidSepayApiKey,
  requireVpbankMobileIngestKey,
  isValidVpbankMobileIngestKey,
};
