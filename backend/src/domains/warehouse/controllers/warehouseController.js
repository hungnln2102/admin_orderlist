const warehouseService = require("../services/warehouseService");
const { issueLaunchTicket, redeemLaunchTicket, LocalBrowserLaunchError } = require("../services/localBrowserLaunchService");
const { getWarehouseRoiSummary } = require("../services/warehouseRoiService");
const { getClientErrorMessage } = require("@/utils/clientError");

const getWarehouseAccounts = async (req, res) => {
  try {
    const data = await warehouseService.listWarehouseAccounts();
    return res.json(data);
  } catch (err) {
    console.error("[WarehouseController] getWarehouseAccounts error:", err);
    return res.status(500).json({ error: getClientErrorMessage(err, "Không thể tải danh sách tài khoản kho.") });
  }
};

const createWarehouseAccount = async (req, res) => {
  try {
    const result = await warehouseService.createWarehouseAccount(req.body);
    return res.status(201).json(result);
  } catch (err) {
    console.error("[WarehouseController] createWarehouseAccount error:", err);
    return res.status(400).json({ error: getClientErrorMessage(err, "Không thể tạo tài khoản kho.") });
  }
};

const deleteWarehouseAccount = async (req, res) => {
  try {
    const result = await warehouseService.deleteWarehouseAccount(req.params.id);
    return res.json(result);
  } catch (err) {
    console.error("[WarehouseController] deleteWarehouseAccount error:", err);
    return res.status(400).json({ error: getClientErrorMessage(err, "Không thể xóa tài khoản kho.") });
  }
};

const updateWarehouseAccount = async (req, res) => {
  try {
    const result = await warehouseService.updateWarehouseAccount(req.params.id, req.body);
    return res.json(result);
  } catch (err) {
    console.error("[WarehouseController] updateWarehouseAccount error:", err);
    return res.status(400).json({ error: getClientErrorMessage(err, "Không thể cập nhật tài khoản kho.") });
  }
};

const getCatalogItems = async (req, res) => {
  try {
    const data = await warehouseService.listCatalogItems();
    return res.json(data);
  } catch (err) {
    console.error("[WarehouseController] getCatalogItems error:", err);
    return res.status(500).json({ error: getClientErrorMessage(err, "Không thể tải danh mục dịch vụ.") });
  }
};

const createCatalogItem = async (req, res) => {
  try {
    const result = await warehouseService.createCatalogItem(req.body);
    return res.status(201).json(result);
  } catch (err) {
    console.error("[WarehouseController] createCatalogItem error:", err);
    return res.status(400).json({ error: getClientErrorMessage(err, "Không thể tạo dịch vụ danh mục.") });
  }
};

const deleteCatalogItem = async (req, res) => {
  try {
    const result = await warehouseService.deleteCatalogItem(req.params.id);
    return res.json(result);
  } catch (err) {
    console.error("[WarehouseController] deleteCatalogItem error:", err);
    return res.status(400).json({ error: getClientErrorMessage(err, "Không thể xóa dịch vụ kho.") });
  }
};

const issueLocalBrowserLaunchTicket = async (req, res, next) => {
  res.set("Cache-Control", "no-store");
  try {
    return res.json(await issueLaunchTicket(req.params.id, req.params.slotId));
  } catch (err) {
    if (err instanceof LocalBrowserLaunchError) return res.status(err.status).json({ error: err.message });
    return next(err);
  }
};

const redeemLocalBrowserLaunchTicket = (req, res, next) => {
  res.set("Cache-Control", "no-store");
  try {
    return res.json(redeemLaunchTicket(req.body?.ticket));
  } catch (err) {
    if (err instanceof LocalBrowserLaunchError) return res.status(err.status).json({ error: err.message });
    return next(err);
  }
};

const updateWarehouseServiceSlot = async (req, res) => {
  try {
    const result = await warehouseService.updateWarehouseServiceSlot(req.params.id, req.body);
    return res.json(result);
  } catch (err) {
    console.error("[WarehouseController] updateWarehouseServiceSlot error:", err);
    return res.status(400).json({ error: getClientErrorMessage(err, "Không thể cập nhật dịch vụ kho.") });
  }
};

const addServiceSlotToAccount = async (req, res) => {
  try {
    const result = await warehouseService.addServiceSlotToAccount(req.params.id, req.body);
    return res.status(201).json(result);
  } catch (err) {
    console.error("[WarehouseController] addServiceSlotToAccount error:", err);
    return res.status(400).json({ error: getClientErrorMessage(err, "Không thể thêm dịch vụ vào tài khoản kho.") });
  }
};

const deleteWarehouseServiceSlot = async (req, res) => {
  try {
    const result = await warehouseService.deleteWarehouseServiceSlot(req.params.id);
    return res.json(result);
  } catch (err) {
    console.error("[WarehouseController] deleteWarehouseServiceSlot error:", err);
    return res.status(400).json({ error: getClientErrorMessage(err, "Không thể xóa slot dịch vụ kho.") });
  }
};

const updateCatalogItem = async (req, res) => {
  try {
    const result = await warehouseService.updateCatalogItem(req.params.id, req.body);
    return res.json(result);
  } catch (err) {
    console.error("[WarehouseController] updateCatalogItem error:", err);
    return res.status(400).json({ error: getClientErrorMessage(err, "Không thể cập nhật dịch vụ kho.") });
  }
};

const getSystemProducts = async (req, res) => {
  try {
    const data = await warehouseService.getSystemProducts();
    return res.json(data);
  } catch (err) {
    console.error("[WarehouseController] getSystemProducts error:", err);
    return res.status(500).json({ error: getClientErrorMessage(err, "Không thể tải danh sách sản phẩm hệ thống.") });
  }
};

const renameCatalogTag = async (req, res) => {
  try {
    const { catalogId, oldTag, newTag } = req.body || {};
    const result = await warehouseService.renameCatalogTag({ catalogId, oldTag, newTag });
    return res.json({ success: true, message: `Đã đổi tên tag thành "${newTag}" thành công!`, data: result });
  } catch (err) {
    console.error("[WarehouseController] renameCatalogTag error:", err);
    return res.status(400).json({ error: getClientErrorMessage(err, "Không thể đổi tên tag.") });
  }
};

const deleteCatalogTag = async (req, res) => {
  try {
    const { catalogId, tag } = req.body || {};
    const result = await warehouseService.deleteCatalogTag({ catalogId, tag });
    return res.json({ success: true, message: `Đã xóa tag "${tag}" thành công!`, data: result });
  } catch (err) {
    console.error("[WarehouseController] deleteCatalogTag error:", err);
    return res.status(400).json({ error: getClientErrorMessage(err, "Không thể xóa tag.") });
  }
};

const getWarehouseRoiSummaryHandler = async (_req, res) => {
  try {
    const result = await getWarehouseRoiSummary();
    return res.json(result);
  } catch (err) {
    console.error("[WarehouseController] getWarehouseRoiSummary error:", err);
    return res.status(500).json({ error: getClientErrorMessage(err, "Không thể tải báo cáo tài chính kho.") });
  }
};

const syncOrderDate = async (req, res) => {
  try {
    const { email } = req.query || {};
    const result = await warehouseService.syncOrderDateByEmail(email);
    return res.json(result);
  } catch (err) {
    console.error("[WarehouseController] syncOrderDate error:", err);
    return res.status(400).json({ error: getClientErrorMessage(err, "Không thể tra cứu ngày hết hạn đơn hàng.") });
  }
};

const toggleCatalogPackage = async (req, res) => {
  try {
    const { id } = req.params;
    const { isPackage } = req.body || {};
    const result = await warehouseService.toggleCatalogPackage(id, isPackage);
    return res.json({ success: true, message: "Đã cập nhật chế độ tạo gói kho!", data: result });
  } catch (err) {
    console.error("[WarehouseController] toggleCatalogPackage error:", err);
    return res.status(400).json({ error: getClientErrorMessage(err, "Không thể cập nhật chế độ tạo gói kho.") });
  }
};

const updateWarehouseSlotSessionState = async (req, res) => {
  try {
    const { state } = req.body || {};
    const result = await warehouseService.updateWarehouseSlotSessionState(req.params.id, state);
    return res.json({ success: true, data: result });
  } catch (err) {
    console.error("[WarehouseController] updateWarehouseSlotSessionState error:", err);
    return res.status(400).json({ error: getClientErrorMessage(err, "Không thể cập nhật trạng thái đăng nhập slot.") });
  }
};

module.exports = {
  getWarehouseAccounts,
  createWarehouseAccount,
  deleteWarehouseAccount,
  updateWarehouseAccount,
  addServiceSlotToAccount,
  deleteWarehouseServiceSlot,
  updateWarehouseServiceSlot,
  getCatalogItems,
  createCatalogItem,
  updateCatalogItem,
  deleteCatalogItem,
  issueLocalBrowserLaunchTicket,
  redeemLocalBrowserLaunchTicket,
  getSystemProducts,
  renameCatalogTag,
  deleteCatalogTag,
  getWarehouseRoiSummary: getWarehouseRoiSummaryHandler,
  syncOrderDate,
  toggleCatalogPackage,
  updateWarehouseSlotSessionState,
};
