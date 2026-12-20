const service = require("../services/packageVariantConfigService");

const handle = (operation) => async (req, res) => {
  try {
    res.json({ data: await operation(req) });
  } catch (error) {
    const status = error.status || (error.code === "23505" ? 409 : 500);
    if (status === 500) console.error("[PackageVariantConfig]", error.message);
    res.status(status).json({ error: status === 500 ? "Không thể xử lý cấu hình biến thể." : error.code === "23505" ? "Cấu hình bị trùng." : error.message });
  }
};

module.exports = {
  list: handle(() => service.listConfigs()),
  options: handle(() => service.listVariantOptions()),
  save: handle(() => { throw Object.assign(new Error("Cấu hình đã chuyển về cấp gói tại Kho → Cấu hình."), { status: 409 }); }),
  bulkSave: handle(() => { throw Object.assign(new Error("Cấu hình đã chuyển về cấp gói tại Kho → Cấu hình."), { status: 409 }); }),
  remove: handle(() => { throw Object.assign(new Error("Cấu hình đã chuyển về cấp gói tại Kho → Cấu hình."), { status: 409 }); }),
};
