const express = require("express");
const router = express.Router();
const {
  handleSePayWebhook,
  handleVpbankAppNotificationWebhook,
} = require("./controllers/webhookController");
const { requireSepayApiKey, requireVpbankMobileIngestKey } = require("./services/sepayAuth");

// Keep legacy paths during the SePay provider URL cutover.
router.post(
  ["/api/webhooks/sepay", "/api/webhooks", "/api/payment/notify", "/webhook"],
  requireSepayApiKey,
  handleSePayWebhook
);

router.post(
  "/api/webhooks/vpbank-notifications",
  requireVpbankMobileIngestKey,
  handleVpbankAppNotificationWebhook
);

module.exports = router;
