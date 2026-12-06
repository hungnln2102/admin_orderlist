const { readInstrumentConfig, updateInstrumentConfig } = require("../services/vpbankInstrumentConfigService");

async function get(req, res, next) {
  try { res.json(await readInstrumentConfig(req.params)); } catch (error) { next(error); }
}

async function put(req, res, next) {
  try { res.json(await updateInstrumentConfig(req.params, req.body)); } catch (error) { next(error); }
}

module.exports = { get, put };
