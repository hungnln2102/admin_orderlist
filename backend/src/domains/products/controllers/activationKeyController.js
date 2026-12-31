const activationKeyService = require("../services/activationKeyService");
const { getClientErrorMessage } = require("@/utils/clientError");

const getActivationKeys = async (req, res) => {
  try {
    const result = await activationKeyService.listActivationKeys(req.query);
    return res.json({ success: true, ...result });
  } catch (err) {
    console.error("[ActivationKey] listActivationKeys failed:", err);
    const message = getClientErrorMessage(err, "Lỗi tải danh sách mã kích hoạt.");
    return res.status(500).json({ success: false, error: message, message });
  }
};

const getEligibleOrders = async (req, res) => {
  try {
    const data = await activationKeyService.listEligibleOrders(req.query);
    return res.set("Cache-Control", "no-store").json({ data });
  } catch (err) {
    const message = getClientErrorMessage(err, "Không thể tải danh sách đơn đủ điều kiện.");
    return res.status(400).json({ success: false, error: message, message });
  }
};

const createActivationKeys = async (req, res) => {
  try {
    const items = await activationKeyService.createActivationKeys(req.body, req.user);
    return res.status(201).json({
      success: true,
      data: items,
      count: items.length,
      message: `Đã tạo thành công ${items.length} mã kích hoạt!`,
    });
  } catch (err) {
    const message = getClientErrorMessage(err, "Không thể tạo mã kích hoạt.");
    return res.status(400).json({ success: false, error: message, message });
  }
};

const revokeActivationKey = async (req, res) => {
  try {
    const { id } = req.params;
    const { reason } = req.body || {};
    const updated = await activationKeyService.revokeActivationKey(id, reason);
    return res.json({
      success: true,
      data: updated,
      message: `Đã thu hồi mã key #${id} thành công!`,
    });
  } catch (err) {
    const message = getClientErrorMessage(err, "Không thể thu hồi mã key.");
    return res.status(400).json({ success: false, error: message, message });
  }
};

const deleteActivationKey = async (req, res) => {
  try {
    const { id } = req.params;
    const result = await activationKeyService.deleteActivationKey(id);
    return res.json(result);
  } catch (err) {
    const message = getClientErrorMessage(err, "Không thể xóa mã key.");
    return res.status(400).json({ success: false, error: message, message });
  }
};

const publicActivateKey = async (req, res) => {
  try {
    const keyCode = req.body?.key || req.body?.keyCode || req.body?.search || req.body?.code;
    const customerInfo = req.body?.customer || req.body?.email || req.body?.contact || "";
    const result = await activationKeyService.activateKeyWithTransaction({ keyCode, customerInfo });
    return res.json(result);
  } catch (err) {
    const message = getClientErrorMessage(err, "Lỗi khi kích hoạt mã key.");
    return res.status(400).json({
      success: false,
      error: message,
      message,
    });
  }
};

const getActivationKeyRules = async (_req, res) => {
  try {
    const rules = await activationKeyService.listActivationKeyRules();
    return res.json({ success: true, data: rules });
  } catch (err) {
    console.error("[ActivationKey] listActivationKeyRules failed:", err);
    const message = getClientErrorMessage(err, "Lỗi tải danh sách cấu hình cấp key.");
    return res.status(500).json({ success: false, error: message, message });
  }
};

const saveActivationKeyRule = async (req, res) => {
  try {
    const rule = await activationKeyService.saveActivationKeyRule(req.body, req.params.id);
    return res.status(201).json({ success: true, data: rule, message: "Đã lưu cấu hình cấp key thành công!" });
  } catch (err) {
    const message = getClientErrorMessage(err, "Không thể lưu cấu hình cấp key.");
    return res.status(400).json({ success: false, error: message, message });
  }
};

const toggleActivationKeyRule = async (req, res) => {
  try {
    const { id } = req.params;
    const rule = await activationKeyService.toggleActivationKeyRule(id);
    return res.json({ success: true, data: rule, message: "Đã đổi trạng thái cấu hình!" });
  } catch (err) {
    const message = getClientErrorMessage(err, "Không thể đổi trạng thái cấu hình.");
    return res.status(400).json({ success: false, error: message, message });
  }
};

const deleteActivationKeyRule = async (req, res) => {
  try {
    const { id } = req.params;
    const result = await activationKeyService.deleteActivationKeyRule(id);
    return res.json(result);
  } catch (err) {
    const message = getClientErrorMessage(err, "Không thể xóa cấu hình cấp key.");
    return res.status(400).json({ success: false, error: message, message });
  }
};

const checkMatchingKeyRule = async (req, res) => {
  try {
    const { variantId, supplierId } = req.query;
    const { rule } = await activationKeyService.resolveOrderActivationRule({ variantId, supplierId });
    const previewKey = rule ? activationKeyService.generateOrderActivationKey() : null;
    return res.set("Cache-Control", "no-store").json({
      success: true, matched: Boolean(rule), rule, previewKey,
    });
  } catch (err) {
    return res.status(400).json({ success: false, error: err.message });
  }
};

module.exports = {
  getActivationKeys,
  getEligibleOrders,
  createActivationKeys,
  revokeActivationKey,
  deleteActivationKey,
  publicActivateKey,
  getActivationKeyRules,
  saveActivationKeyRule,
  toggleActivationKeyRule,
  deleteActivationKeyRule,
  checkMatchingKeyRule,
};

