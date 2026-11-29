const express = require("express");
const router = express.Router();
const { handleSePayWebhook } = require("./controllers/webhookController");
const { requireSepayApiKey } = require("./services/sepayAuth");

// Keep legacy paths during the SePay provider URL cutover.
router.post(
  ["/api/webhooks/sepay", "/api/webhooks", "/api/payment/notify", "/webhook"],
  requireSepayApiKey,
  handleSePayWebhook
);

module.exports = router;
