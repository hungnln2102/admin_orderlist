import { apiClient } from "@/shared/api/apiClient";
import React, { useState, useEffect, useCallback, useMemo } from "react";
import { TablePagination } from "@/shared/components/TablePagination";
import { useNotification } from "@/shared/context/NotificationContext";
import { useUrlPagination } from "@/shared/hooks/useUrlPagination";
import { CatalogPackageModal } from "../features/pricing/components/CatalogPackageModal";
import {
  CatalogProductOption,
  PricingItem,
  PricingGroup,
  PricingProductGroup,
  QuickAddVariantPayload,
  SupplierCostItem,
  Supplier,
  EditingSupplierCostState,
  ProductFormData,
  PricingFilterBar,
  PricingTable,
  PricingCreateEditModal,
  QuickAddVariantModal,
  SupplierCostModal,
  PricingDeleteModal,
  ProductMergeSplitModal,
  ProductMergeSplitInitialState,
  PricingStatusTab,
  PricingCounts,
} from "../features/pricing";
import type { PricingSortKey } from "../features/pricing/components/PricingFilterBar";
import { buildPricingProductHierarchy } from "../features/pricing/utils/variantGroup";

export interface PricingPageProps {
  embedded?: boolean;
}

export const PricingPage: React.FC<PricingPageProps> = ({ embedded = false }) => {
  const notify = useNotification();
  const [isPackageManagerOpen, setIsPackageManagerOpen] = useState(false);
  const [items, setItems] = useState<PricingItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [search, setSearch] = useState<string>("");
  const [totalPages, setTotalPages] = useState<number>(1);
  const { page, setPage, resetPage } = useUrlPagination(totalPages);
  const [totalItems, setTotalItems] = useState<number>(0);
  const [pageSize, setPageSize] = useState<number>(15);
  const [activeTab, setActiveTab] = useState<PricingStatusTab>("all");
  const [counts, setCounts] = useState<PricingCounts>({ total: 0, active: 0, inactive: 0 });
  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");
  const [sortBy, setSortBy] = useState<PricingSortKey>("default");

  // Expandable Row state for 3-level Hierarchy & Supplier Prices
  const [expandedProductKeys, setExpandedProductKeys] = useState<Record<string, boolean>>({});
  const [expandedGroupKey, setExpandedGroupKey] = useState<string | null>(null);
  const [highlightedVariantId, setHighlightedVariantId] = useState<number | null>(null);
  const [expandedRowId, setExpandedRowId] = useState<number | null>(null);
  const [supplierCosts, setSupplierCosts] = useState<Record<number, SupplierCostItem[]>>({});
  const [loadingSuppliers, setLoadingSuppliers] = useState<Record<number, boolean>>({});

  // All suppliers & catalog products list
  const [allSuppliers, setAllSuppliers] = useState<Supplier[]>([]);
  const [catalogProducts, setCatalogProducts] = useState<CatalogProductOption[]>([]);

  // Modal States
  const [isCreateModalOpen, setIsCreateModalOpen] = useState<boolean>(false);
  const [quickAddGroup, setQuickAddGroup] = useState<PricingGroup | null>(null);
  const [editingItem, setEditingItem] = useState<PricingItem | null>(null);
  const [deletingItem, setDeletingItem] = useState<PricingItem | null>(null);
  const [addSupplierProductId, setAddSupplierProductId] = useState<number | null>(null);
  const [editingSupplierCost, setEditingSupplierCost] = useState<EditingSupplierCostState | null>(null);
  const [mergeSplitState, setMergeSplitState] = useState<ProductMergeSplitInitialState | null>(null);
  const [togglingId, setTogglingId] = useState<number | null>(null);

  // Form States
  const [productForm, setProductForm] = useState<ProductFormData>({
    product_id: null,
    product_name: "",
    package_id: null, package_name: "", duration_value: 1, duration_unit: "month",

    category: "Khác",
    description: "",
    supplier_id: 0,
    supplier_price: 0,
    base_price: 0,
    retail_price: 0,
    ctv_price: 0,
    student_price: 0,
    promo_price: 0,
    is_active: true,
  });

  const [supplierForm, setSupplierForm] = useState({
    supplier_id: 0,
    price: 0,
  });

  const [submitting, setSubmitting] = useState<boolean>(false);

  const formatCurrency = (val: number) => {
    if (!val || isNaN(val) || val <= 0) return "-";
    return new Intl.NumberFormat("vi-VN").format(val) + " ₫";
  };

  const fetchPricingData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient(
        `/api/products/prices?page=${page}&limit=${pageSize}&search=${encodeURIComponent(search)}&status=${activeTab}&grouped=true`
      );
      const data = await res.json();
      if (res.ok) {
        setItems(data.data || []);
        setTotalPages(data.pagination?.totalPages || 1);
        setTotalItems(data.pagination?.total || 0);
        if (data.counts) {
          setCounts(data.counts);
        }
      } else {
        notify.error("Không thể tải danh sách bảng giá sản phẩm", "Lỗi Dữ Liệu");
      }
    } catch (err) {
      notify.error("Lỗi kết nối máy chủ", "Lỗi Hệ Thống");
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, search, activeTab]);

  const handleTabChange = (tab: PricingStatusTab) => {
    setActiveTab(tab);
    resetPage();
  };

  const handlePageSizeChange = (newSize: number) => {
    setPageSize(newSize);
    resetPage();
  };

  const fetchAllSuppliers = useCallback(async () => {
    try {
      const res = await apiClient("/api/products/all-suppliers");
      const data = await res.json();
      if (res.ok) {
        setAllSuppliers(Array.isArray(data) ? data : data.data || []);
      }
    } catch (err) {
      console.error("Lỗi khi tải danh sách NCC:", err);
    }
  }, []);

  const fetchCatalogProducts = useCallback(async () => {
    try {
      const res = await apiClient("/api/products/catalog-products");
      const data = await res.json();
      if (res.ok) {
        setCatalogProducts(Array.isArray(data) ? data : data.data || []);
      }
    } catch (err) {
      console.error("Lỗi khi tải danh sách Product chính:", err);
    }
  }, []);

  const fetchSupplierCosts = async (productId: number) => {
    setLoadingSuppliers((prev) => ({ ...prev, [productId]: true }));
    try {
      const res = await apiClient(`/api/products/${productId}/suppliers`);
      const data = await res.json();
      if (res.ok) {
        setSupplierCosts((prev) => ({
          ...prev,
          [productId]: Array.isArray(data) ? data : data.data || [],
        }));
      }
    } catch (err) {
      console.error("Lỗi khi tải giá nhà cung cấp:", err);
    } finally {
      setLoadingSuppliers((prev) => ({ ...prev, [productId]: false }));
    }
  };

  useEffect(() => {
    fetchPricingData();
  }, [fetchPricingData]);

  useEffect(() => {
    fetchAllSuppliers();
    fetchCatalogProducts();
  }, [fetchAllSuppliers, fetchCatalogProducts]);

  const toggleExpandProduct = (productKey: string) => {
    setExpandedProductKeys((prev) => {
      const current = search.trim() ? (prev[productKey] ?? true) : Boolean(prev[productKey]);
      return { ...prev, [productKey]: !current };
    });
  };

  const resolvedExpandedProductKeys = useMemo(() => {
    if (!search.trim()) return expandedProductKeys;
    const next: Record<string, boolean> = {};
    for (const item of items) {
      const key = item.product_id ? `p:${item.product_id}` : `u:${item.group_key || item.id}`;
      next[key] = expandedProductKeys[key] ?? true;
    }
    return next;
  }, [search, items, expandedProductKeys]);

  const toggleExpandGroup = (groupKey: string) => {
    setExpandedGroupKey((prev) => {
      if (prev === groupKey) {
        setHighlightedVariantId(null);
        return null;
      }
      return groupKey;
    });
  };

  const handleSelectDurationTag = (groupKey: string, variantId: number) => {
    setExpandedGroupKey(groupKey);
    setHighlightedVariantId(variantId);
    if (expandedGroupKey === groupKey && highlightedVariantId === variantId) {
      toggleExpandRow(variantId);
    }
  };

  const handleQuickAddSubmit = async (payload: QuickAddVariantPayload) => {
    setSubmitting(true);
    try {
      const res = await apiClient("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          product_id: payload.group.productId,
          product_name: payload.group.parentPackageName || payload.group.groupLabel,
          category: payload.group.category,
          package_id: payload.group.packageId, package_name: payload.group.groupLabel,
          duration_value: payload.duration_value, duration_unit: payload.duration_unit,

          base_price: payload.base_price,
          ctv_price: payload.ctv_price,
          retail_price: payload.retail_price,
          student_price: payload.student_price,
          promo_price: payload.promo_price,
          is_active: true,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        notify.success(
          `Đã thêm mốc ${payload.duration_value} ${payload.duration_unit === "month" ? "tháng" : "ngày"} vào ${payload.group.groupLabel}!`,
          "Thành Công"
        );
        setExpandedGroupKey(payload.group.groupKey);
        setQuickAddGroup(null);
        fetchPricingData();
        fetchCatalogProducts();
      } else {
        notify.error(data.error || "Thêm mốc mới thất bại", "Lỗi Dữ Liệu");
      }
    } catch (err) {
      notify.error("Lỗi khi kết nối máy chủ", "Lỗi Hệ Thống");
    } finally {
      setSubmitting(false);
    }
  };

  const toggleExpandRow = (productId: number) => {
    if (expandedRowId === productId) {
      setExpandedRowId(null);
    } else {
      setExpandedRowId(productId);
      if (!supplierCosts[productId]) {
        fetchSupplierCosts(productId);
      }
    }
  };

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSearch(e.target.value);
    resetPage();
  };

  const handleExportExcel = () => {
    notify.info("Tính năng Xuất Excel cho Bảng giá đang được phát triển.", "Thông Báo Hệ Thống");
  };

  const handleOpenCreateForProduct = (product: PricingProductGroup) => {
    setEditingItem(null);
    setProductForm({
      product_id: product.productId,
      product_name: product.productName,
      package_id: null, package_name: "", duration_value: 1, duration_unit: "month",

      category: product.category || "Khác",
      description: "",
      supplier_id: allSuppliers[0]?.id || 0,
      supplier_price: 0,
      base_price: 0,
      retail_price: 0,
      ctv_price: 0,
      student_price: 0,
      promo_price: 0,
      is_active: true,
    });
    setIsCreateModalOpen(true);
  };

  const handleOpenCreateModal = () => {
    setProductForm({
      product_id: null,
      product_name: "",
      package_id: null, package_name: "", duration_value: 1, duration_unit: "month",

      category: "Khác",
      description: "",
      supplier_id: 0,
      supplier_price: 0,
      base_price: 0,
      retail_price: 0,
      ctv_price: 0,
      student_price: 0,
      promo_price: 0,
      is_active: true,
    });
    setIsCreateModalOpen(true);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!productForm.package_name?.trim() || !productForm.duration_value) {
      notify.warning("Vui lòng nhập đầy đủ mã biến thể và tên hiển thị!", "Thiếu Thông Tin");
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiClient("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...productForm,

          product_name: productForm.product_name.trim(),
        }),
      });
      const data = await res.json();
      if (res.ok) {
        notify.success("Tạo sản phẩm thành công! Đã phát event PRODUCT_CREATED", "Thành Công");
        setIsCreateModalOpen(false);
        fetchPricingData();
        fetchCatalogProducts();
      } else {
        notify.error(data.error || "Tạo sản phẩm thất bại", "Lỗi Sửa Dữ Liệu");
      }
    } catch (err) {
      notify.error("Lỗi khi kết nối máy chủ", "Lỗi Hệ Thống");
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenEditModal = (item: PricingItem) => {
    setEditingItem(item);
    setProductForm({
      product_id: item.product_id ?? null,
      package_id: item.package_id, package_name: item.package_name,
      duration_value: item.duration_value, duration_unit: item.duration_unit,
      product_name: item.parent_package_name || "",

      category: item.category || "Khác",
      description: item.description || "",
      supplier_id: 0,
      supplier_price: 0,
      base_price: item.base_price || 0,
      retail_price: item.retail_price || 0,
      ctv_price: item.ctv_price || 0,
      student_price: item.student_price || 0,
      promo_price: item.promo_price || 0,
      is_active: item.is_active ?? true,
    });
  };

  const handleToggleActive = async (item: PricingItem) => {
    setTogglingId(item.id);
    const newStatus = !item.is_active;
    try {
      const res = await apiClient(`/api/products/${item.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_active: newStatus }),
      });
      const data = await res.json();
      if (res.ok) {
        notify.success(
          `Đã chuyển "${item.san_pham}" sang ${newStatus ? "Hoạt động" : "Ẩn"}!`,
          "Cập Nhật Thành Công"
        );
        setCounts((prev) => ({
          ...prev,
          active: newStatus ? prev.active + 1 : Math.max(0, prev.active - 1),
          inactive: newStatus ? Math.max(0, prev.inactive - 1) : prev.inactive + 1,
        }));
        if (activeTab === "active" && !newStatus) {
          setItems((prev) => prev.filter((it) => it.id !== item.id));
          setTotalItems((prev) => Math.max(0, prev - 1));
        } else if (activeTab === "inactive" && newStatus) {
          setItems((prev) => prev.filter((it) => it.id !== item.id));
          setTotalItems((prev) => Math.max(0, prev - 1));
        } else {
          setItems((prev) =>
            prev.map((it) => (it.id === item.id ? { ...it, is_active: newStatus } : it))
          );
        }
      } else {
        notify.error(data.error || "Không thể cập nhật trạng thái", "Lỗi Cập Nhật");
      }
    } catch (err) {
      notify.error("Lỗi khi kết nối máy chủ", "Lỗi Hệ Thống");
    } finally {
      setTogglingId(null);
    }
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;

    const description = editingItem.editorial_status || productForm.description === (editingItem.description || "")
      ? undefined
      : productForm.description;
    setSubmitting(true);
    try {
      const res = await apiClient(`/api/products/${editingItem.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...productForm,
          description,

          product_name: productForm.product_name.trim(),
        }),
      });
      const data = await res.json();
      if (res.ok) {
        notify.success("Cập nhật sản phẩm thành công! Đã phát event PRODUCT_UPDATED", "Thành Công");
        setEditingItem(null);
        fetchPricingData();
      } else {
        notify.error(data.error || "Cập nhật sản phẩm thất bại", "Lỗi Sửa Dữ Liệu");
      }
    } catch (err) {
      notify.error("Lỗi khi kết nối máy chủ", "Lỗi Hệ Thống");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deletingItem) return;

    setSubmitting(true);
    try {
      const res = await apiClient(`/api/products/${deletingItem.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (res.ok) {
        notify.success(data.data?.summary || data.message || "Xóa sản phẩm thành công! Đã phát event PRODUCT_DELETED", "Thành Công");
        setDeletingItem(null);
        fetchPricingData();
      } else {
        notify.error(data.error || "Xóa sản phẩm thất bại", "Từ Chối Thao Tác");
      }
    } catch (err) {
      notify.error("Lỗi khi kết nối máy chủ", "Lỗi Hệ Thống");
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddSupplierSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addSupplierProductId) return;
    if (!supplierForm.supplier_id || supplierForm.price <= 0) {
      notify.warning("Vui lòng chọn NCC và nhập giá nhập hợp lệ!", "Thiếu Thông Tin");
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiClient(`/api/products/${addSupplierProductId}/suppliers`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(supplierForm),
      });
      const data = await res.json();
      if (res.ok) {
        notify.success("Thêm nguồn NCC thành công! Đã phát event SUPPLIER_COST_ADDED", "Thành Công");
        const prodId = addSupplierProductId;
        setAddSupplierProductId(null);
        setSupplierForm({ supplier_id: 0, price: 0 });
        fetchSupplierCosts(prodId);
      } else {
        notify.error(data.error || "Thêm nguồn NCC thất bại", "Lỗi Dữ Liệu");
      }
    } catch (err) {
      notify.error("Lỗi khi kết nối máy chủ", "Lỗi Hệ Thống");
    } finally {
      setSubmitting(false);
    }
  };

  const handleEditSupplierCostSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSupplierCost) return;

    setSubmitting(true);
    try {
      const res = await apiClient(`/api/products/suppliers/${editingSupplierCost.supplierCostId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ price: editingSupplierCost.price }),
      });
      const data = await res.json();
      if (res.ok) {
        notify.success("Cập nhật giá NCC thành công! Đã phát event SUPPLIER_COST_UPDATED", "Thành Công");
        const prodId = editingSupplierCost.productId;
        setEditingSupplierCost(null);
        fetchSupplierCosts(prodId);
      } else {
        notify.error(data.error || "Cập nhật giá NCC thất bại", "Lỗi Sửa Dữ Liệu");
      }
    } catch (err) {
      notify.error("Lỗi khi kết nối máy chủ", "Lỗi Hệ Thống");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteSupplierCost = async (productId: number, supplierCostId: number) => {
    try {
      const res = await apiClient(`/api/products/suppliers/${supplierCostId}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (res.ok) {
        notify.success("Đã xóa nguồn NCC! Đã phát event SUPPLIER_COST_DELETED", "Thành Công");
        fetchSupplierCosts(productId);
      } else {
        notify.error(data.error || "Xóa nguồn NCC thất bại", "Lỗi Dữ Liệu");
      }
    } catch (err) {
      notify.error("Lỗi khi xóa NCC", "Lỗi Hệ Thống");
    }
  };

  const allProductGroups = useMemo(() => buildPricingProductHierarchy(items), [items]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    allProductGroups.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, "vi"));
  }, [allProductGroups]);

  const filteredProductGroups = useMemo(() => {
    const list =
      selectedCategory === "ALL"
        ? [...allProductGroups]
        : allProductGroups.filter((p) => p.category === selectedCategory);

    if (sortBy === "orders_desc") {
      list.sort((a, b) => b.totalOrders - a.totalOrders);
    } else if (sortBy === "margin_desc") {
      list.sort((a, b) => (b.maxMarginPct ?? 0) - (a.maxMarginPct ?? 0));
    } else if (sortBy === "name_asc") {
      list.sort((a, b) => a.productName.localeCompare(b.productName, "vi"));
    }
    return list;
  }, [allProductGroups, selectedCategory, sortBy]);

  const displayVariantCount = useMemo(
    () => filteredProductGroups.reduce((sum, p) => sum + p.totalVariants, 0),
    [filteredProductGroups]
  );

  const isAllExpanded = useMemo(
    () =>
      filteredProductGroups.length > 0 &&
      filteredProductGroups.every((p) => Boolean(expandedProductKeys[p.productKey])),
    [filteredProductGroups, expandedProductKeys]
  );

  const handleToggleExpandAll = () => {
    if (isAllExpanded) {
      setExpandedProductKeys({});
      setExpandedGroupKey(null);
      return;
    }
    const next: Record<string, boolean> = {};
    filteredProductGroups.forEach((p) => {
      next[p.productKey] = true;
    });
    setExpandedProductKeys(next);
  };

  return (
    <div className={embedded ? "space-y-6" : "p-3 sm:p-6 space-y-6 max-w-[1650px] mx-auto pb-12"}>
      {/* Header & Filter Toolbar */}
      <PricingFilterBar
        search={search}
        onSearchChange={handleSearchChange}
        loading={loading}
        onRefresh={fetchPricingData}
        onExportExcel={handleExportExcel}
        onOpenCreateModal={handleOpenCreateModal}
        onOpenMergeSplitModal={() => setMergeSplitState({ mode: "merge" })}
        onOpenPackageManager={() => setIsPackageManagerOpen(true)}
        displayProductCount={filteredProductGroups.length}
        displayVariantCount={displayVariantCount}
        totalCount={totalItems}
        activeTab={activeTab}
        onTabChange={handleTabChange}
        counts={counts}
        categories={categories}
        selectedCategory={selectedCategory}
        onCategoryChange={setSelectedCategory}
        sortBy={sortBy}
        onSortChange={setSortBy}
        isAllExpanded={isAllExpanded}
        onToggleExpandAll={handleToggleExpandAll}
      />

      {/* Main Container */}
      <CatalogPackageModal isOpen={isPackageManagerOpen} onClose={() => setIsPackageManagerOpen(false)}
        products={catalogProducts} onChanged={() => { void fetchPricingData(); void fetchCatalogProducts(); }} />
      <div className="bg-[#0b0f19]/90 border border-slate-800/80 rounded-2xl p-5 shadow-2xl backdrop-blur-xl space-y-4">
        {/* Pricing Data Table Component */}
        <PricingTable
          items={items}
          productsOverride={filteredProductGroups}
          loading={loading}
          expandedProductKeys={resolvedExpandedProductKeys}
          onToggleProduct={toggleExpandProduct}
          expandedRowId={expandedRowId}
          toggleExpandRow={toggleExpandRow}
          expandedGroupKey={expandedGroupKey}
          highlightedVariantId={highlightedVariantId}
          onToggleGroup={toggleExpandGroup}
          onSelectDurationTag={handleSelectDurationTag}
          onOpenQuickAddModal={(group) => setQuickAddGroup(group)}
          onOpenCreateForProduct={handleOpenCreateForProduct}
          onOpenSplitProductModal={(prodId) =>
            setMergeSplitState({ mode: "split", sourceProductId: prodId })
          }
          supplierCosts={supplierCosts}
          loadingSuppliers={loadingSuppliers}
          allSuppliers={allSuppliers}
          formatCurrency={formatCurrency}
          onOpenEditModal={handleOpenEditModal}
          onConfirmDelete={(item) => setDeletingItem(item)}
          onOpenAddSupplierModal={(prodId) => {
            setAddSupplierProductId(prodId);
            setSupplierForm({ supplier_id: allSuppliers[0]?.id || 0, price: 0 });
          }}
          onOpenEditSupplierCostModal={(costState) => setEditingSupplierCost(costState)}
          onDeleteSupplierCost={handleDeleteSupplierCost}
          onToggleActive={handleToggleActive}
          togglingId={togglingId}
        />

        {/* Pagination Footer Chuẩn Master */}
        {totalPages > 0 && totalItems > 0 && (
          <TablePagination
            currentPage={page}
            totalPages={totalPages}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={handlePageSizeChange}
            disabled={loading}
          />
        )}
      </div>

      {/* Modals */}
      <PricingCreateEditModal
        isOpen={isCreateModalOpen || editingItem !== null}
        editingItem={editingItem}
        onClose={() => {
          setIsCreateModalOpen(false);
          setEditingItem(null);
        }}
        productForm={productForm}
        setProductForm={setProductForm}
        catalogProducts={catalogProducts}
        existingVariants={items}
        allSuppliers={allSuppliers}
        onSubmit={editingItem ? handleEditSubmit : handleCreateSubmit}
        submitting={submitting}
      />

      <QuickAddVariantModal
        group={quickAddGroup}
        onClose={() => setQuickAddGroup(null)}
        onSubmit={handleQuickAddSubmit}
        submitting={submitting}
      />

      <PricingDeleteModal
        deletingItem={deletingItem}
        onClose={() => setDeletingItem(null)}
        onConfirmDelete={handleDeleteConfirm}
        submitting={submitting}
      />

      <SupplierCostModal
        addSupplierProductId={addSupplierProductId}
        onCloseAddModal={() => setAddSupplierProductId(null)}
        supplierForm={supplierForm}
        setSupplierForm={setSupplierForm}
        allSuppliers={allSuppliers}
        onAddSubmit={handleAddSupplierSubmit}
        editingSupplierCost={editingSupplierCost}
        onCloseEditModal={() => setEditingSupplierCost(null)}
        setEditingSupplierCost={setEditingSupplierCost}
        onEditSubmit={handleEditSupplierCostSubmit}
        product={
          items.find(
            (it) => it.id === (addSupplierProductId ?? editingSupplierCost?.productId)
          ) || null
        }
        submitting={submitting}
      />

      <ProductMergeSplitModal
        isOpen={mergeSplitState !== null}
        initialState={mergeSplitState}
        catalogProducts={catalogProducts}
        onClose={() => setMergeSplitState(null)}
        onSuccess={async () => {
          await Promise.all([fetchPricingData(), fetchCatalogProducts()]);
        }}
      />
    </div>
  );
};
