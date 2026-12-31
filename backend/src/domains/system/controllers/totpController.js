const { generateTotp } = require("../services/totpService");
const { getClientErrorMessage } = require("@/utils/clientError");

async function generate(req, res) {
  try {
    res.json(generateTotp(req.body?.secret));
  } catch (error) {
    res.status(400).json({ error: getClientErrorMessage(error, "Không thể tạo mã 2FA.") });
  }
}

module.exports = { generate };