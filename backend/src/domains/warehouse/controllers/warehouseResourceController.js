const service = require("../services/warehouseResourceService");
const { withTransaction } = require("@/db");
const handle = (work) => async (req, res, next) => {
  try { res.json({ success: true, data: await work(req) }); }
  catch (error) {
    if (error.code === "23505") error = Object.assign(new Error("Tên tag đã tồn tại."), { status: 409 });
    if (error.status) return res.status(error.status).json({ error: error.message });
    next(error);
  }
};
exports.tags = handle(() => service.listTags());
exports.saveTag = handle((req) => service.saveTag(req.body, req.params.id));
exports.deleteTag = handle((req) => service.deleteTag(req.params.id));
exports.source = handle((req) => service.sourceTags(require("@/db").db, req.params.id));
exports.setSource = handle((req) => withTransaction((trx) => service.setSourceTagsInTrx(trx, req.params.id, req.body.tagIds)));
exports.rules = handle(() => service.listPackageRules());
exports.sources = handle(() => service.listSources());
exports.saveRule = handle((req) => service.savePackageRule(req.params.id, req.body));
