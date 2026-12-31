const express = require("express");
const controller = require("../controllers/warehouseController");

const router = express.Router();
const resources = require("../controllers/warehouseResourceController");
router.get("/tags", resources.tags);
router.post("/tags", resources.saveTag);
router.put("/tags/:id", resources.saveTag);
router.delete("/tags/:id", resources.deleteTag);
router.get("/services/:id/tags", resources.source);
router.put("/services/:id/tags", resources.setSource);
router.get("/package-rules", resources.rules);
router.get("/resource-sources", resources.sources);
router.put("/package-rules/:id", resources.saveRule);
const browser = require('../controllers/warehouseBrowserController');
router.get('/browser-sessions', browser.list);
router.delete('/browser-sessions', browser.closeAll);
router.put('/browser-sessions/settings', browser.updateSettings);
router.post('/accounts/:id/slots/:slotId/browser-session', browser.launch);
router.get('/accounts/:id/browser-session', browser.status);
router.delete('/accounts/:id/browser-session', browser.close);
router.get('/accounts/:id/google-one-storage', async (req,res,next) => {
  try { res.json(await require('../services/googleOneStorageService').getSnapshot(req.params.id) || null); }
  catch(error) { next(error); }
});
router.post('/accounts/:id/google-one-storage/check', async (req,res,next) => {
  try { res.json(await require('../services/googleOneStorageService').checkAccountStorage(req.params.id, { requireAuthenticated: true })); }
  catch(error) { next(error); }
});

router.get("/", controller.getWarehouseAccounts);
router.post("/", controller.createWarehouseAccount);
router.delete("/:id", controller.deleteWarehouseAccount);
router.put("/accounts/:id", controller.updateWarehouseAccount);
router.get("/sync-order-date", controller.syncOrderDate);

router.get("/system-products", controller.getSystemProducts);
router.get("/catalog", controller.getCatalogItems);
router.post("/catalog", controller.createCatalogItem);
const legacyTagWrite = (_req, res) => res.status(409).json({ error: "Quản lý tag theo ID tại Kho → Cấu hình → Quản lý tag." });
router.put("/catalog/tags/rename", legacyTagWrite);
router.delete("/catalog/tags", legacyTagWrite);
router.delete("/catalog/:id", controller.deleteCatalogItem);
router.put("/catalog/:id", controller.updateCatalogItem);
router.put("/catalog/:id/toggle-package", controller.toggleCatalogPackage);
router.post("/accounts/:id/slots/:slotId/launch-ticket", controller.issueLocalBrowserLaunchTicket);
router.post("/accounts/:id/services", controller.addServiceSlotToAccount);
router.put("/services/:id/session-state", controller.updateWarehouseSlotSessionState);
router.put("/services/:id", controller.updateWarehouseServiceSlot);
router.delete("/services/:id", controller.deleteWarehouseServiceSlot);

router.get("/slot-daily-logs", controller.getSlotDailyLogs);
router.post("/slot-daily-logs/calculate", controller.calculateSlotDailyCosts);
router.post("/slot-daily-logs/backfill", controller.backfillSlotDailyCosts);

module.exports = router;
