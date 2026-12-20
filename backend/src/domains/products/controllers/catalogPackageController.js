const service = require("../services/catalogPackageService");
const { getClientErrorMessage } = require("@/utils/clientError");
const handle = (action) => async (req, res) => {
  try { res.json({ data: await action(req) }); }
  catch (error) {
    console.error("[CatalogPackage]", error);
    res.status(error.statusCode || 500).json({ error: getClientErrorMessage(error, "Không thể xử lý gói sản phẩm.") });
  }
};
exports.list = handle((req) => service.listPackages(req.query.product_id));
exports.create = handle((req) => service.savePackage(null, req.body));
exports.update = handle((req) => service.savePackage(req.params.id, req.body));
exports.remove = handle((req) => service.deletePackage(req.params.id));
const products = require("../services/catalogProductService");
exports.listProducts = handle(() => products.listCatalogProducts());
exports.createProduct = handle((req) => products.saveCatalogProduct(null, req.body));
exports.updateProduct = handle((req) => products.saveCatalogProduct(req.params.id, req.body));
exports.removeProduct = handle((req) => products.deleteCatalogProduct(req.params.id));
