const { applyConversion } = require("../catalogConversion");

exports.up = async (trx) => applyConversion(trx, "prefix");

exports.down = async () => {
  throw new Error("Không tự hạ schema sau chuyển đổi danh mục. Khôi phục đồng bộ mã nguồn và database từ bản sao lưu trước chuyển đổi.");
};
