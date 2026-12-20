const productService = require("../services/productService");
const productMergeSplitService = require("../services/productMergeSplitService");
const { getClientErrorMessage } = require("@/utils/clientError");

const getProductPrices = async (req, res) => {
  try {
    const { page, limit, search, activeOnly, status, editorialStatus, category, grouped } = req.query;
    const isActiveOnly = activeOnly === "true" || activeOnly === "1";
    const isGrouped = grouped === "true" || grouped === "1";
    const result = await productService.getProductPrices({
      page,
      limit,
      search,
      activeOnly: isActiveOnly,
      status,
      editorialStatus,
      category,
      grouped: isGrouped,
    });
    res.json(result);
  } catch (error) {
    console.error("Lỗi getProductPrices:", error);
    res.status(500).json({ error: "Không thể lấy danh sách bảng giá sản phẩm" });
  }
};

const getPackageProducts = async (req, res) => {
  try {
    const data = await productService.getPackageProducts({ includeUnlinked: req.query.includeUnlinked === "true" });
    res.json({ data });
  } catch (error) {
    console.error("Lỗi getPackageProducts:", error);
    res.status(500).json({ error: "Không thể lấy danh sách kho gói sản phẩm" });
  }
};

const getPackageCategories = async (_req, res) => {
  try {
    const data = await productService.getPackageCategories();
    res.json({ data });
  } catch (error) {
    console.error("Lỗi getPackageCategories:", error);
    res.status(500).json({ error: getClientErrorMessage(error, "Không thể lấy danh mục loại gói") });
  }
};

const getAllCatalogProductNames = async (_req, res) => {
  try {
    const data = await productService.getAllCatalogProductNames();
    res.json({ data });
  } catch (error) {
    console.error("Lỗi getAllCatalogProductNames:", error);
    res.status(500).json({ error: getClientErrorMessage(error, "Không thể lấy danh sách tên sản phẩm Master Catalog") });
  }
};

const createPackageCategory = async (req, res) => {
  try {
    const result = await productService.createPackageCategory(req.body);
    res.status(201).json({ message: "Tạo loại gói thành công", data: result });
  } catch (error) {
    console.error("Lỗi createPackageCategory:", error);
    res.status(400).json({ error: getClientErrorMessage(error, "Không thể tạo loại gói") });
  }
};

const updatePackageCategory = async (req, res) => {
  try {
    const result = await productService.updatePackageCategory(req.body);
    res.json({ message: "Cập nhật loại gói thành công", data: result });
  } catch (error) {
    console.error("Lỗi updatePackageCategory:", error);
    res.status(400).json({ error: getClientErrorMessage(error, "Không thể cập nhật loại gói") });
  }
};

const deletePackageCategory = async (req, res) => {
  try {
    const { name } = req.params;
    const result = await productService.deletePackageCategory(name);
    res.json({ message: "Xóa loại gói thành công", data: result });
  } catch (error) {
    console.error("Lỗi deletePackageCategory:", error);
    res.status(400).json({ error: getClientErrorMessage(error, "Không thể xóa loại gói") });
  }
};

const createPackageProduct = async (req, res) => {
  try {
    const result = await productService.createPackageProduct(req.body);
    res.status(201).json({ message: "Thêm gói sản phẩm thành công", data: result });
  } catch (error) {
    console.error("Lỗi createPackageProduct:", error);
    res.status(400).json({ error: getClientErrorMessage(error, "Không thể thêm gói sản phẩm") });
  }
};

const updatePackageProduct = async (req, res) => {
  try {
    const { id } = req.params;
    const result = await productService.updatePackageProduct(id, req.body);
    res.json({ message: "Cập nhật gói sản phẩm thành công", data: result });
  } catch (error) {
    console.error("Lỗi updatePackageProduct:", error);
    res.status(400).json({ error: getClientErrorMessage(error, "Không thể cập nhật gói sản phẩm") });
  }
};

const deletePackageProduct = async (req, res) => {
  try {
    const { id } = req.params;
    const result = await productService.deletePackageProduct(id);
    res.json({ message: "Xóa gói sản phẩm thành công", data: result });
  } catch (error) {
    console.error("Lỗi deletePackageProduct:", error);
    res.status(400).json({ error: getClientErrorMessage(error, "Không thể xóa gói sản phẩm") });
  }
};


const getSuppliersForVariant = async (req, res) => {
  try {
    const { productId } = req.params;
    const result = await productService.getSuppliersForVariant(productId);
    res.json({ data: result });
  } catch (error) {
    console.error("Lỗi getSuppliersForVariant:", error);
    res.status(500).json({ error: "Không thể lấy danh sách NCC của sản phẩm" });
  }
};

const getAllSuppliersList = async (_req, res) => {
  try {
    const result = await productService.getAllSuppliersList();
    res.json({ data: result });
  } catch (error) {
    console.error("Lỗi getAllSuppliersList:", error);
    res.status(500).json({ error: "Không thể lấy danh sách Nhà cung cấp" });
  }
};

const createProduct = async (req, res) => {
  try {
    const result = await productService.createProduct(req.body);
    res.status(201).json({ message: "Tạo sản phẩm thành công", data: result });
  } catch (error) {
    console.error("Lỗi createProduct:", error);
    const status = error.statusCode || (error.code === "23505" ? 409 : 500);
    res.status(status).json({ error: getClientErrorMessage(error, "Tạo sản phẩm thất bại") });
  }
};

const updateProduct = async (req, res) => {
  try {
    const { productId } = req.params;
    const result = await productService.updateProduct(productId, req.body);
    res.json({ message: "Cập nhật sản phẩm thành công", data: result });
  } catch (error) {
    if (error.statusCode === 409) return res.status(409).json({ error: error.message });
    console.error("Lỗi updateProduct:", error);
    res.status(error.statusCode || (error.code === "23505" ? 409 : 500)).json({ error: getClientErrorMessage(error, "Cập nhật sản phẩm thất bại") });
  }
};

const deleteProduct = async (req, res) => {
  try {
    const { productId } = req.params;
    const result = await productService.deleteProduct(productId);
    res.json({ message: "Xóa sản phẩm thành công", data: result });
  } catch (error) {
    console.error("Lỗi deleteProduct:", error);
    const statusCode = error.statusCode || 400;
    res.status(statusCode).json({ error: getClientErrorMessage(error, "Xóa sản phẩm thất bại") });
  }
};

const addSupplierCost = async (req, res) => {
  try {
    const { productId } = req.params;
    const { supplier_id, price } = req.body;
    const result = await productService.addSupplierCost(productId, supplier_id, price);
    res.status(201).json({ message: "Thêm nguồn NCC thành công", data: result });
  } catch (error) {
    console.error("Lỗi addSupplierCost:", error);
    res.status(500).json({ error: getClientErrorMessage(error, "Thêm nguồn NCC thất bại") });
  }
};

const updateSupplierCost = async (req, res) => {
  try {
    const { supplierCostId } = req.params;
    const { price } = req.body;
    const result = await productService.updateSupplierCost(supplierCostId, price);
    res.json({ message: "Cập nhật giá nguồn NCC thành công", data: result });
  } catch (error) {
    console.error("Lỗi updateSupplierCost:", error);
    res.status(500).json({ error: getClientErrorMessage(error, "Cập nhật giá nguồn NCC thất bại") });
  }
};

const deleteSupplierCost = async (req, res) => {
  try {
    const { supplierCostId } = req.params;
    const result = await productService.deleteSupplierCost(supplierCostId);
    res.json({ message: "Xóa nguồn NCC thành công", data: result });
  } catch (error) {
    console.error("Lỗi deleteSupplierCost:", error);
    res.status(500).json({ error: getClientErrorMessage(error, "Xóa nguồn NCC thất bại") });
  }
};

const mergeProducts = async (req, res) => {
  try {
    const actorId = req.session?.user?.id || req.user?.id || null;
    const result = await productMergeSplitService.mergeProducts(req.body, actorId);
    res.json({ message: "Gộp Product thành công", data: result });
  } catch (error) {
    const status = error.statusCode || error.status || 500;
    if (status === 500) console.error("Lỗi mergeProducts:", error);
    res.status(status).json({ error: getClientErrorMessage(error, "Gộp Product thất bại") });
  }
};

const splitProductVariants = async (req, res) => {
  try {
    const actorId = req.session?.user?.id || req.user?.id || null;
    const result = await productMergeSplitService.splitProductVariants(req.body, actorId);
    res.status(201).json({ message: "Tách Variant thành Product mới thành công", data: result });
  } catch (error) {
    const status = error.statusCode || error.status || 500;
    if (status === 500) console.error("Lỗi splitProductVariants:", error);
    res.status(status).json({ error: getClientErrorMessage(error, "Tách Product thất bại") });
  }
};

module.exports = {
  getProductPrices,
  getPackageProducts,
  getPackageCategories,
  getAllCatalogProductNames,
  createPackageCategory,
  updatePackageCategory,
  deletePackageCategory,
  createPackageProduct,
  updatePackageProduct,
  deletePackageProduct,
  getSuppliersForVariant,
  getAllSuppliersList,
  createProduct,
  updateProduct,
  deleteProduct,
  mergeProducts,
  splitProductVariants,
  addSupplierCost,
  updateSupplierCost,
  deleteSupplierCost,
};
