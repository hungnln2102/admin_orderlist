const express = require("express");
const productController = require("../controllers/productController");
const activationKeyController = require("../controllers/activationKeyController");
const productImageRoutes = require("./productImageRoutes");
const variantDescriptionController = require("../controllers/variantDescriptionController");

const router = express.Router();
const catalogPackage = require("../controllers/catalogPackageController");
router.get("/catalog-products", catalogPackage.listProducts);
router.post("/catalog-products", catalogPackage.createProduct);
router.put("/catalog-products/:id", catalogPackage.updateProduct);
router.delete("/catalog-products/:id", catalogPackage.removeProduct);
router.get("/catalog-packages", catalogPackage.list);
router.post("/catalog-packages", catalogPackage.create);
router.put("/catalog-packages/:id", catalogPackage.update);
router.delete("/catalog-packages/:id", catalogPackage.remove);
const packageVariantConfig = require("../controllers/packageVariantConfigController");
router.get("/packages/variant-configs/options", packageVariantConfig.options);
router.get("/packages/variant-configs", packageVariantConfig.list);
router.post("/packages/variant-configs", packageVariantConfig.save);
router.put("/packages/variant-configs/bulk", packageVariantConfig.bulkSave);
router.put("/packages/variant-configs/:id", packageVariantConfig.save);
router.delete("/packages/variant-configs/:id", packageVariantConfig.remove);

router.use("/images", productImageRoutes);
router.patch("/variants/:id/description", variantDescriptionController.updateVariantDescription);
router.get("/variants/:id/editorial", variantDescriptionController.getEditorial);
router.patch("/variants/:id/editorial", variantDescriptionController.saveEditorial);
router.post("/variants/:id/editorial/actions", variantDescriptionController.takeEditorialAction);

// Quản lý Mã Kích Hoạt Key (Activation Keys)
router.get("/activation-keys", activationKeyController.getActivationKeys);
router.get("/activation-keys/eligible-orders", activationKeyController.getEligibleOrders);
router.post("/activation-keys", activationKeyController.createActivationKeys);
router.post("/activation-keys/:id/revoke", activationKeyController.revokeActivationKey);
router.delete("/activation-keys/:id", activationKeyController.deleteActivationKey);

// Quản lý Quy Tắc Cấp Key Tự Động theo Variant + NCC (Activation Key Rules)
router.get("/activation-key-rules", activationKeyController.getActivationKeyRules);
router.post("/activation-key-rules", activationKeyController.saveActivationKeyRule);
router.put("/activation-key-rules/:id", activationKeyController.saveActivationKeyRule);
router.put("/activation-key-rules/:id/toggle", activationKeyController.toggleActivationKeyRule);
router.delete("/activation-key-rules/:id", activationKeyController.deleteActivationKeyRule);
router.get("/activation-key-rules/check", activationKeyController.checkMatchingKeyRule);

router.get("/prices", productController.getProductPrices);
router.get("/packages", productController.getPackageProducts);
router.post("/packages", productController.createPackageProduct);
router.put("/packages/:id", productController.updatePackageProduct);
router.delete("/packages/:id", productController.deletePackageProduct);
router.get("/packages/categories", productController.getPackageCategories);
router.get("/packages/catalog-names", productController.getAllCatalogProductNames);
router.post("/packages/categories", productController.createPackageCategory);
router.put("/packages/categories", productController.updatePackageCategory);
router.delete("/packages/categories/:name", productController.deletePackageCategory);
router.get("/all-suppliers", productController.getAllSuppliersList);
router.get("/:productId/suppliers", productController.getSuppliersForVariant);

router.post("/merge", productController.mergeProducts);
router.post("/split", productController.splitProductVariants);
router.post("/", productController.createProduct);
router.put("/:productId", productController.updateProduct);
router.delete("/:productId", productController.deleteProduct);

router.post("/:productId/suppliers", productController.addSupplierCost);
router.put("/suppliers/:supplierCostId", productController.updateSupplierCost);
router.delete("/suppliers/:supplierCostId", productController.deleteSupplierCost);

module.exports = router;
