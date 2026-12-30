const eventBus = require('@/events/eventBus');
const EVENTS = require('@/events/eventTypes');
const { enqueueWebhookSenderSync } = require('./sepaySenderSyncService');

function registerSepayBrowserSubscriber() {
  const handleWebhookEvent = (payload = {}) => {
    const txId = payload.transaction_id ?? payload.id ?? null;
    if (!txId) return;
    enqueueWebhookSenderSync(txId);
  };

  eventBus.on(EVENTS.WEBHOOK_MONEY_IN, handleWebhookEvent);
  eventBus.on(EVENTS.WEBHOOK_MONEY_OUT, handleWebhookEvent);
}

module.exports = { registerSepayBrowserSubscriber };
