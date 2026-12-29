const service = require('../services/warehouseBrowserService');
function handler(fn) { return async (req,res) => {
  try { res.json(await fn(req)); }
  catch(e) { res.status(e.status || 500).json({error:e.status ? e.message : 'Không thể xử lý phiên trình duyệt.'}); }
}; }
module.exports = {
  launch:handler(req=>service.launch(req.params.id,req.params.slotId)),
  status:handler(req=>service.status(req.params.id)),
  close:handler(req=>service.close(req.params.id)),
  list:handler(()=>service.listSessions()),
  closeAll:handler(()=>service.closeAll()),
  updateSettings:handler(req=>service.updateSettings(req.body, req.user?.username || 'admin')),
};
