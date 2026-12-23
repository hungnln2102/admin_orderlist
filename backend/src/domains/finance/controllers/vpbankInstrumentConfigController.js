const { readInstrumentConfig, updateInstrumentConfig } = require("../services/vpbankInstrumentConfigService");
const { activateVpbankBaseline } = require("../services/vpbankBalanceSource");

async function get(req, res, next) {
  try { res.json(await readInstrumentConfig(req.params)); } catch (error) { next(error); }
}

async function put(req, res, next) {
  try { res.json(await updateInstrumentConfig(req.params, req.body)); } catch (error) { next(error); }
}

async function activateBaseline(req, res, next) {
  try {
    const actor = req.session?.user?.username || req.session?.user?.userid || req.session?.user?.id || "admin";
    const data = await activateVpbankBaseline(req.params.id, {
      ...req.body,
      verifiedBy: req.body?.verifiedBy || String(actor),
    });
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

module.exports = { get, put, activateBaseline };
