import React, { useState, useEffect, useRef, lazy, Suspense } from "react";
import { ShoppingBag, Plus } from "lucide-react";
import { useNotification } from "@/shared/context/NotificationContext";
import { useRealtimeEvent } from "@/shared/context/RealtimeContext";
import {
  Order,
  OrdersPageProps,
  OrderFormData,
  DEFAULT_FORM_DATA,
  ORDER_STATUS,
  useOrders,
  useOrderCatalog,
  OrderFilterBar,
  OrderTable,
  ordersApiClient,
  isPurchaseOrder,
} from "../features/orders";

import { OrderDetailModal } from "../features/orders/components/OrderDetailModal";

const OrderCreateEditModal = lazy(() =>
  import("../features/orders/components/OrderCreateEditModal").then((m) => ({
    default: m.OrderCreateEditModal,
  }))
);
const OrderDeleteModal = lazy(() =>
  import("../features/orders/components/OrderDeleteModal").then((m) => ({
    default: m.OrderDeleteModal,
  }))
);
const PayWithCreditModal = lazy(() =>
  import("../features/orders/components/PayWithCreditModal").then((m) => ({
    default: m.PayWithCreditModal,
  }))
);
import {
  ORDER_PREFIX,
  getOrderPrefixConfig,
  resolvePriceByPrefix,
} from "../features/orders/constants/orderPrefix";
import {
  calculateExpirationDateFromStart,
  formatDateYYYYMMDD,
} from "../features/orders/utils/durationUtils";

export const OrdersPage: React.FC<OrdersPageProps> = ({ initialTab = "active" }) => {
  const notify = useNotification();

  // Custom Hooks for Orders Data & Catalog Data
  const {
    activeTab,
    setActiveTab,
    orders,
    loading,
    search,
    setSearch,
    statusFilter,
    setStatusFilter,
    startDate,
    setStartDate,
    endDate,
    setEndDate,
    page,
    setPage,
    totalPages,
    totalOrders,
    pageSize,
    setPageSize,
    tabCounts,
    summaryData,
    fetchOrders,
    refreshOrders,
  } = useOrders(initialTab);

  // Lắng nghe sự kiện Realtime làm mới đơn hàng lập tức (Chỉ đạo của Master)
  useRealtimeEvent(
    [
      "ORDER_CREATED",
      "ORDER_UPDATED",
      "ORDER_DELETED",
      "ORDER_PAID",
      "PAYMENT_RECEIPT_MUTATED",
      "ORDER_RENEWED",
      "ORDER_EXPIRED",
      "WEBHOOK_MONEY_IN",
    ],
    (event) => {
      if (event.type === "PAYMENT_RECEIPT_MUTATED" && event.payload?.allocationType !== "ORDER") return;
      refreshOrders();
    }
  );

  const {
    productsCatalog,
    allSuppliersCatalog,
    packageProductsList,
    packageCategoriesList,
    loadingCatalog,
    ensureOrderCatalog,
    productSuppliersCatalog,
    setProductSuppliersCatalog,
    loadingSuppliers,
    selectedProductId,
    setSelectedProductId,
    fetchSuppliersForProduct,
  } = useOrderCatalog();

  // Modal states
  const [isCreateModalOpen, setIsCreateModalOpen] = useState<boolean>(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState<boolean>(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState<boolean>(false);
  const [isViewModalOpen, setIsViewModalOpen] = useState<boolean>(false);
  const [isPayWithCreditModalOpen, setIsPayWithCreditModalOpen] = useState<boolean>(false);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const orderModalRequest = useRef(0);

  // Form states
  const [formData, setFormData] = useState<OrderFormData>(DEFAULT_FORM_DATA);
  const [isCustomPriceMode, setIsCustomPriceMode] = useState<boolean>(false);
  const [recreatingOrderId, setRecreatingOrderId] = useState<number | null>(null);

  const handleMarkPaid = async (order: Order) => {
    try {
      await ordersApiClient.processOrder(order.id);
      notify.success(`Đã chuyển đơn #${order.id_order} sang Đang Xử Lý thành công!`);
      refreshOrders();
    } catch (err: any) {
      console.error("Lỗi chuyển đơn sang Đang Xử Lý:", err);
      notify.error(err.message || "Lỗi hệ thống.");
    }
  };

  const [issuingKeyOrderId, setIssuingKeyOrderId] = useState<number | null>(null);

  const handleCompleteOrder = async (order: Order) => {
    try {
      await ordersApiClient.completeOrder(order.id);
      notify.success(`Đã hoàn thành đơn #${order.id_order} (Đã Thanh Toán)! Đã ghi nhận doanh thu.`);
      refreshOrders();
    } catch (err: any) {
      console.error("Lỗi hoàn thành đơn hàng:", err);
      notify.error(err.message || "Lỗi hệ thống.");
    }
  };

  const handleOpenPayWithCredit = (order: Order) => {
    setSelectedOrder(order);
    setIsPayWithCreditModalOpen(true);
  };

  const handleIssueKey = async (order: Order) => {
    setIssuingKeyOrderId(order.id);
    try {
      const issued = await ordersApiClient.issueOrderActivationKey(order.id);
      notify.success(`Đã cấp mã kích hoạt ${issued.key_code} cho đơn #${order.id_order}!`, "Cấp Key Thành Công");
      refreshOrders();
    } catch (err: any) {
      console.error("Lỗi cấp key tự động:", err);
      notify.error(err.message || "Không thể cấp mã kích hoạt cho đơn hàng.");
    } finally {
      setIssuingKeyOrderId(null);
    }
  };

  const handleRenewOrder = async (order: Order) => {
    try {
      await ordersApiClient.renewOrder(order);
      if (isPurchaseOrder(order)) {
        notify.success(`Đã gia hạn đơn nhập hàng #${order.id_order} thành công (Đã Thanh Toán)!`);
      } else {
        notify.success(`Yêu cầu gia hạn đơn #${order.id_order} thành công!`);
      }
      refreshOrders();
    } catch (err: any) {
      console.error("Lỗi gia hạn:", err);
      notify.error(err.message || "Lỗi hệ thống khi gia hạn.");
    }
  };

  const handlePrefixChange = (prefixVal: string) => {
    const isImport = prefixVal.startsWith(ORDER_PREFIX.MAVN);
    const isGift = prefixVal.startsWith(ORDER_PREFIX.MAVT);

    setFormData((prev) => {
      const updated = { ...prev, order_prefix: prefixVal };

      if (isImport) {
        updated.status = ORDER_STATUS.PAID;
        if (!prev.customer || prev.customer === "Khách Hàng" || prev.customer === "test") {
          updated.customer = "Mavryk";
        }
        updated.price = 0;
        updated.gross_selling_price = 0;
      } else {
        if (!isEditModalOpen) {
          updated.status = ORDER_STATUS.UNPAID;
        }
        if (selectedProductId) {
          const prod = productsCatalog.find((p) => p.id === selectedProductId);
          if (prod) {
            const resolvedPrice = isGift ? 0 : resolvePriceByPrefix(prod, prefixVal);
            let existingSuffix = 0;
            if (isEditModalOpen && selectedOrder && !isGift) {
              const p = Number(selectedOrder.price || 0);
              const g = Number(selectedOrder.gross_selling_price || 0);
              if (p > 0 && g > 0 && p > g && p - g >= 1 && p - g <= 100) {
                existingSuffix = Math.round(p - g);
              } else if (p > 0) {
                const rem = Math.round(p) % 100;
                existingSuffix = rem === 0 ? 100 : rem;
              }
            }
            updated.price = isGift ? 0 : (existingSuffix > 0 ? resolvedPrice + existingSuffix : resolvedPrice);
            updated.gross_selling_price = isGift ? 0 : resolvedPrice;
          }
        }
      }

      return updated;
    });
  };

  const handleProductChange = async (productIdVal: string) => {
    if (!productIdVal) {
      setSelectedProductId(null);
      setProductSuppliersCatalog([]);
      setFormData((prev) => ({ ...prev, id_product: "", supply_id: "", cost: 0 }));
      return;
    }

    const pId = Number(productIdVal);
    const prod = productsCatalog.find(
      (p) => p.id === pId || String(p.id) === String(productIdVal) || p.san_pham === productIdVal
    );
    if (!prod) return;

    setSelectedProductId(prod.id);
    const prefix = formData.order_prefix || ORDER_PREFIX.MAVC;
    const isImport = prefix.startsWith(ORDER_PREFIX.MAVN);
    const sellingPrice = isImport ? 0 : resolvePriceByPrefix(prod, prefix);

    await fetchSuppliersForProduct(prod.id);

    const baseDateStr = formData.order_date || formatDateYYYYMMDD(new Date());
    const duration = calculateExpirationDateFromStart(baseDateStr, prod, formData.days);

    let existingSuffix = 0;
    if (isEditModalOpen && selectedOrder && !isImport) {
      const p = Number(selectedOrder.price || 0);
      const g = Number(selectedOrder.gross_selling_price || 0);
      if (p > 0 && g > 0 && p > g && p - g >= 1 && p - g <= 100) {
        existingSuffix = Math.round(p - g);
      } else if (p > 0) {
        const rem = Math.round(p) % 100;
        existingSuffix = rem === 0 ? 100 : rem;
      }
    }

    setFormData((prev) => ({
      ...prev,
      id_product: String(prod.id),
      warehouse_variant_tag: "",
      price: isImport ? 0 : (existingSuffix > 0 ? sellingPrice + existingSuffix : sellingPrice),
      gross_selling_price: isImport ? 0 : sellingPrice,
      supply_id: "",
      cost: 0,
      days: duration.days,
      expired_at: duration.expired_at,
    }));
  };

  const handleSupplierChange = (supplierVal: string) => {
    const prefix = formData.order_prefix || ORDER_PREFIX.MAVC;
    const isImport = prefix.startsWith(ORDER_PREFIX.MAVN);

    if (!supplierVal) {
      setFormData((prev) => ({
        ...prev,
        supply_id: "",
        cost: 0,
        price: isImport ? 0 : prev.price,
        gross_selling_price: isImport ? 0 : prev.gross_selling_price,
      }));
      return;
    }

    const foundInProduct = productSuppliersCatalog.find(
      (s) => (s.supplier_name || s.ncc_name) === supplierVal || String(s.supplier_id) === supplierVal
    );

    if (foundInProduct) {
      const costVal = Number(foundInProduct.price || foundInProduct.gia_nhap || 0);
      setFormData((prev) => ({
        ...prev,
        supply_id: foundInProduct.supplier_name || foundInProduct.ncc_name || supplierVal,
        cost: costVal,
        price: isImport ? costVal : prev.price,
        gross_selling_price: isImport ? costVal : prev.gross_selling_price,
      }));
    } else {
      const foundInAll = allSuppliersCatalog.find(
        (s) => (s.supplier_name || s.ncc_name) === supplierVal || String(s.id) === supplierVal
      );
      setFormData((prev) => ({
        ...prev,
        supply_id: foundInAll ? (foundInAll.supplier_name || foundInAll.ncc_name || supplierVal) : supplierVal,
      }));
    }
  };

  // Lock background body scroll when any modal is open
  useEffect(() => {
    const isAnyModalOpen = isCreateModalOpen || isEditModalOpen || isDeleteModalOpen || isViewModalOpen || isPayWithCreditModalOpen;
    if (isAnyModalOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [isCreateModalOpen, isEditModalOpen, isDeleteModalOpen, isViewModalOpen, isPayWithCreditModalOpen]);

  const handleOpenCreate = async () => {
    ++orderModalRequest.current;
    try {
      await ensureOrderCatalog({ refresh: true });
    } catch (error) {
      notify.error(error instanceof Error ? error.message : "Không thể tải catalog đơn hàng.");
      return;
    }
    const today = formatDateYYYYMMDD(new Date());
    const defaultDuration = calculateExpirationDateFromStart(today, { duration_value: 12, duration_unit: "month" }, 365);
    setSelectedProductId(null);
    setProductSuppliersCatalog([]);
    setIsCustomPriceMode(false);
    if (activeTab === "import") {
      setFormData({
        ...DEFAULT_FORM_DATA,
        order_prefix: ORDER_PREFIX.MAVN,
        status: ORDER_STATUS.PAID,
        customer: "Mavryk",
        order_date: today,
        expired_at: defaultDuration.expired_at,
        days: defaultDuration.days,
        save_to_warehouse: true,
        save_to_package: true,
      });
    } else {
      setFormData({
        ...DEFAULT_FORM_DATA,
        order_prefix: ORDER_PREFIX.MAVC,
        status: ORDER_STATUS.UNPAID,
        order_date: today,
        expired_at: defaultDuration.expired_at,
        days: defaultDuration.days,
        save_to_warehouse: false,
        save_to_package: false,
      });
    }
    setIsCreateModalOpen(true);
  };

  const handleOpenView = async (order: Order) => {
    const request = ++orderModalRequest.current;
    // Mở Drawer ngay lập tức bằng dữ liệu sẵn có trên dòng (không chờ mạng)
    setSelectedOrder(order);
    setIsViewModalOpen(true);

    if (isPurchaseOrder(order)) {
      try {
        const detail = await ordersApiClient.getOrderById(order);
        if (request !== orderModalRequest.current) return;
        setSelectedOrder(detail);
      } catch (error) {
        if (request === orderModalRequest.current) {
          notify.error(error instanceof Error ? error.message : "Không thể tải chi tiết đơn nhập hàng.");
        }
      }
    }
  };

  const handleOpenEdit = async (row: Order) => {
    const request = ++orderModalRequest.current;
    let order: Order;
    try {
      [order] = await Promise.all([
        isPurchaseOrder(row) ? ordersApiClient.getOrderById(row) : row,
        ensureOrderCatalog({ refresh: true }),
      ]);
    } catch (error) {
      if (request === orderModalRequest.current) {
        notify.error(error instanceof Error ? error.message : "Không thể tải dữ liệu chỉnh sửa đơn hàng.");
      }
      return;
    }
    if (request !== orderModalRequest.current) return;

    setSelectedOrder(order);
    setIsCustomPriceMode(false);
    const prodIdOrName = order.id_product ? String(order.id_product) : "";
    const pId = Number(prodIdOrName);
    const matchedProd = productsCatalog.find(
      (p) =>
        (!isNaN(pId) && Number(p.id) === pId) ||
        String(p.id) === prodIdOrName ||
        (p.package_product && p.package_product.toLowerCase() === prodIdOrName.toLowerCase()) ||
        p.san_pham.toLowerCase() === prodIdOrName.toLowerCase()
    );

    const prefixConfig = getOrderPrefixConfig(order.id_order);
    const prefix = isPurchaseOrder(row) ? ORDER_PREFIX.MAVN : prefixConfig.prefix;

    if (matchedProd) {
      setSelectedProductId(Number(matchedProd.id));
      await fetchSuppliersForProduct(Number(matchedProd.id));
    } else if (!isNaN(pId) && pId > 0) {
      setSelectedProductId(pId);
      await fetchSuppliersForProduct(pId);
    } else {
      setSelectedProductId(null);
      setProductSuppliersCatalog([]);
    }
    if (request !== orderModalRequest.current) return;

    const suppliersPool = allSuppliersCatalog.length > 0 ? allSuppliersCatalog : [];
    const matchedSupplier = suppliersPool.find(
      (s) => String(s.id) === String(order.supply_id) || (s.supplier_name || s.ncc_name) === order.supply_id
    );
    const resolvedSupplierName =
      (order.supplier_name && order.supplier_name.trim() && !/^\d+$/.test(order.supplier_name) ? order.supplier_name : null) ||
      (matchedSupplier ? (matchedSupplier.supplier_name || matchedSupplier.ncc_name) : null) ||
      "";
    const supplierName = resolvedSupplierName || (order.supply_id ? String(order.supply_id) : "") || "";

    const resolvedVariantName = order.variant_name || matchedProd?.package_product || matchedProd?.san_pham || prodIdOrName;
    const resolvedDisplayName = order.display_name || matchedProd?.san_pham || "";

    setFormData({
      customer: order.customer || "",
      contact: order.contact || "",
      information_order: order.information_order || "",
      slot: order.slot || "",
      id_product: prodIdOrName,
      variant_name: resolvedVariantName,
      display_name: resolvedDisplayName,
      supply_id: supplierName,
      supplier_name: resolvedSupplierName || supplierName,
      price: Number(order.price || 0),
      gross_selling_price: Number(order.gross_selling_price || order.price || 0),
      cost: Number(order.cost || 0),
      status: order.status || ORDER_STATUS.UNPAID,
      payment_method: order.payment_method || "bank",
      note: order.note || "",
      days: Number(order.days || 365),
      order_date: formatDateYYYYMMDD(order.order_date),
      expired_at: formatDateYYYYMMDD(order.expired_at),
      order_prefix: prefix,
    });
    setIsEditModalOpen(true);
  };

  const handleOpenDelete = (order: Order) => {
    ++orderModalRequest.current;
    setSelectedOrder(order);
    setIsDeleteModalOpen(true);
  };

  const handleRecreateOrder = async (row: Order) => {
    if (recreatingOrderId !== null) return;
    setRecreatingOrderId(row.id);
    try {
      const isImport = isPurchaseOrder(row);
      const [order] = await Promise.all([
        isImport ? ordersApiClient.getOrderById(row) : row,
        ensureOrderCatalog(),
      ]);

      const prodIdOrName = order.id_product ? String(order.id_product) : "";
      const pId = Number(prodIdOrName);
      const matchedProd = productsCatalog.find(
        (p) =>
          (!isNaN(pId) && Number(p.id) === pId) ||
          String(p.id) === prodIdOrName ||
          (p.package_product && p.package_product.toLowerCase() === prodIdOrName.toLowerCase()) ||
          p.san_pham.toLowerCase() === prodIdOrName.toLowerCase()
      );

      const matchedSupplier = allSuppliersCatalog.find(
        (s) => String(s.id) === String(order.supply_id) || (s.supplier_name || s.ncc_name) === order.supply_id
      );
      const resolvedSupplierName =
        (order.supplier_name && order.supplier_name.trim() && !/^\d+$/.test(order.supplier_name) ? order.supplier_name : null) ||
        (matchedSupplier ? (matchedSupplier.supplier_name || matchedSupplier.ncc_name) : null) ||
        (order.supply_id ? String(order.supply_id) : "");

      const today = formatDateYYYYMMDD(new Date());
      const duration = calculateExpirationDateFromStart(
        today,
        matchedProd ?? null,
        Number(order.days || 365)
      );

      const prefix = isImport ? ORDER_PREFIX.MAVN : getOrderPrefixConfig(order.id_order).prefix;
      const generatedCode = `${prefix}${Math.random().toString(36).substring(2, 7).toUpperCase()}`;
      const basePrice = Number(order.gross_selling_price || order.price || 0);
      const baseCost = Number(order.cost || 0);

      const payload: Record<string, any> = {
        order_kind: isImport ? "purchase" : "sales",
        order_prefix: prefix,
        id_order: generatedCode,
        id_product: matchedProd ? String(matchedProd.id) : prodIdOrName,
        supply_id: resolvedSupplierName,
        customer: isImport ? (order.customer || "Mavryk") : (order.customer || "Khách Hàng"),
        contact: order.contact || "",
        information_order: order.information_order || "",
        slot: "",
        price: isImport ? baseCost : basePrice,
        gross_selling_price: isImport ? 0 : basePrice,
        cost: baseCost,
        status: isImport ? ORDER_STATUS.PAID : ORDER_STATUS.UNPAID,
        payment_method: order.payment_method || "bank",
        note: order.note || "",
        days: duration.days,
        order_date: today,
        expired_at: duration.expired_at,
        save_to_warehouse: false,
        save_to_package: false,
        prevent_duplicate_active_order: true,
      };

      const createdOrder = await ordersApiClient.createOrder(payload);
      notify.success(`Đã tạo lại đơn mới #${createdOrder?.id_order || generatedCode}!`, "Tạo Lại Đơn");
      refreshOrders();
      if (createdOrder && createdOrder.id_order) {
        setSelectedOrder(createdOrder);
        setIsViewModalOpen(true);
      }
    } catch (err: any) {
      notify.error(err?.message || "Tạo lại đơn thất bại", "Lỗi Tạo Lại Đơn");
    } finally {
      setRecreatingOrderId(null);
    }
  };

  const handleCreateSubmit = async (
    e: React.FormEvent,
    keyRuleSelection?: { variantId: number; supplierId: number; key: string },
  ) => {
    e.preventDefault();
    const isImportTab = activeTab === "import" || formData.order_prefix === ORDER_PREFIX.MAVN;
    if (!selectedProductId && !formData.id_product) {
      notify.error("Vui lòng chọn sản phẩm từ catalog", "Thiếu Thông Tin");
      return;
    }
    if (!formData.supply_id) {
      notify.error("Vui lòng chọn nhà cung cấp (NCC)", "Thiếu Thông Tin");
      return;
    }
    if (!isImportTab && (!formData.customer || !formData.customer.trim())) {
      notify.error("Vui lòng nhập tên khách hàng", "Thiếu Thông Tin");
      return;
    }
    if (!keyRuleSelection && !formData.information_order.trim()) {
      notify.error("Vui lòng nhập thông tin sản phẩm", "Thiếu Thông Tin");
      return;
    }
    try {
      const prefix = isImportTab ? ORDER_PREFIX.MAVN : (formData.order_prefix || ORDER_PREFIX.MAVC);
      const generatedCode = `${prefix}${Math.random().toString(36).substring(2, 7).toUpperCase()}`;

      const payload = {
        ...formData,
        ...(isImportTab && selectedProductId && { id_product: String(selectedProductId) }),
        ...(keyRuleSelection && {
          id_product: String(keyRuleSelection.variantId),
          supply_id: String(keyRuleSelection.supplierId),
          information_order: keyRuleSelection.key,
          slot: "",
          require_activation_key_rule: true,
        }),
        order_kind: isImportTab ? "purchase" : "sales",
        order_prefix: prefix,
        id_order: generatedCode,
        status: isImportTab ? ORDER_STATUS.PAID : ORDER_STATUS.UNPAID,
        customer: isImportTab ? "Mavryk" : (formData.customer || "Khách Hàng"),
        save_to_warehouse: isImportTab ? (formData.save_to_warehouse !== false) : false,
        save_to_package: isImportTab ? (formData.save_to_package !== false) : false,
      };

      const createdOrder = await ordersApiClient.createOrder(payload);
      setIsCreateModalOpen(false);
      refreshOrders();
      if (createdOrder && createdOrder.id_order) {
        setSelectedOrder(createdOrder);
        setIsViewModalOpen(true);
      }
    } catch (err: any) {
      notify.error(err.message || "Tạo đơn thất bại", "Lỗi Tạo Đơn");
    }
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProductId && !formData.id_product) {
      notify.error("Vui lòng chọn sản phẩm từ catalog", "Thiếu Thông Tin");
      return;
    }
    if (!formData.supply_id) {
      notify.error("Vui lòng chọn nhà cung cấp (NCC)", "Thiếu Thông Tin");
      return;
    }
    if (!formData.customer || !formData.customer.trim()) {
      notify.error("Vui lòng nhập tên khách hàng", "Thiếu Thông Tin");
      return;
    }
    if (!formData.information_order || !formData.information_order.trim()) {
      notify.error("Vui lòng nhập thông tin sản phẩm", "Thiếu Thông Tin");
      return;
    }
    if (!selectedOrder) return;
    try {
      await ordersApiClient.updateOrder(selectedOrder, formData);
      setIsEditModalOpen(false);
      notify.success("Cập nhật đơn hàng thành công!", "Cập Nhật Đơn Hàng");
      refreshOrders();
    } catch (err: any) {
      notify.error(err.message || "Cập nhật đơn thất bại", "Lỗi Cập Nhật");
    }
  };

  const handleDeleteSubmit = async () => {
    if (!selectedOrder) return;
    try {
      await ordersApiClient.deleteOrder(selectedOrder);
      setIsDeleteModalOpen(false);
      notify.success("Đã xử lý xóa đơn hàng!", "Xóa Đơn Hàng");
      refreshOrders();
    } catch (err: any) {
      notify.error(err.message || "Xóa đơn thất bại", "Lỗi Xóa Đơn");
    }
  };

  return (
    <div className="space-y-5 max-w-[1650px] mx-auto">
      {/* Flush Page Header (G1 + C3 — no card-in-card, no double-padding) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
        <div className="flex items-center gap-3">
          <div
            className="icon-3d-pedestal w-10 h-10 rounded-xl text-white shrink-0"
            style={
              {
                background: "linear-gradient(145deg, #38BDF8 0%, #0284C7 55%, #1D4ED8 100%)",
                "--ic-lip": "#1E3A8A",
                "--ic-shadow": "rgba(14, 165, 233, 0.42)",
              } as React.CSSProperties
            }
          >
            <ShoppingBag className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
              Quản lý đơn hàng
            </h1>
            <p className="text-xs text-slate-400">
              Theo dõi doanh thu, trạng thái gia hạn, đơn nhập kho & đối soát hoàn tiền
            </p>
          </div>
        </div>

        <button
          onClick={handleOpenCreate}
          className="btn-3d-primary px-4 py-2.5 rounded-xl flex items-center justify-center gap-2 cursor-pointer text-xs self-start sm:self-auto"
        >
          <Plus className="w-4 h-4 stroke-[2.5]" />
          <span>Tạo đơn hàng mới</span>
        </button>
      </div>

      {/* Filter and Tabs Section */}
      <OrderFilterBar
        activeTab={activeTab}
        onTabChange={(tab) => {
          ++orderModalRequest.current;
          setActiveTab(tab);
          setPage(1);
        }}
        tabCounts={tabCounts}
        search={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        statusFilter={statusFilter}
        onStatusFilterChange={(val) => {
          setStatusFilter(val);
          setPage(1);
        }}
        startDate={startDate}
        endDate={endDate}
        onDateRangeChange={(start, end) => {
          setStartDate(start);
          setEndDate(end);
          setPage(1);
        }}
        totalRevenue={summaryData.totalRevenue}
        totalCost={summaryData.totalCost}
        paidCount={summaryData.paidCount}
        pendingCount={summaryData.pendingCount}
        todayCount={summaryData.todayCount}
        renewCount={summaryData.renewCount}
        processingCount={summaryData.processingCount}
        totalOrdersCount={summaryData.totalOrders}
        totalRemainingValue={summaryData.totalRemainingValue}
        supplierRemainingValue={summaryData.supplierRemainingValue}
        refundCustomerAmount={summaryData.refundCustomerAmount}
        refundedCustomerAmount={summaryData.refundedCustomerAmount}
        refundSupplierAmount={summaryData.refundSupplierAmount}
        pendingRefundCount={summaryData.pendingRefundCount}
        refundedCount={summaryData.refundedCount}
        canceledCount={summaryData.canceledCount}
      />

      {/* Order Table Section */}
      <OrderTable
        orders={orders}
        loading={loading}
        activeTab={activeTab}
        selectedOrderKey={
          isViewModalOpen && selectedOrder
            ? `${isPurchaseOrder(selectedOrder) ? "purchase" : "sales"}:${selectedOrder.id}`
            : null
        }
        productsCatalog={productsCatalog}
        allSuppliersCatalog={allSuppliersCatalog}
        page={page}
        totalPages={totalPages}
        totalOrders={totalOrders}
        pageSize={pageSize}
        onPageSizeChange={setPageSize}
        onPageChange={(newPage) => setPage(newPage)}
        onOpenView={handleOpenView}
        onOpenEdit={handleOpenEdit}
        onOpenDelete={handleOpenDelete}
        onMarkPaid={handleMarkPaid}
        onCompleteOrder={handleCompleteOrder}
        onPayWithCredit={handleOpenPayWithCredit}
        onRenewOrder={handleRenewOrder}
        onRecreateOrder={handleRecreateOrder}
        recreatingOrderId={recreatingOrderId}
        onIssueKey={handleIssueKey}
        issuingKeyOrderId={issuingKeyOrderId}
      />

      {/* Lazy-loaded Modals (FE-08) */}
      <Suspense fallback={null}>
        {/* Create Order Modal */}
        {isCreateModalOpen && (() => {
          const selectedProduct = productsCatalog.find((p) => p.id === selectedProductId);
          const selectedProductName = selectedProduct ? (selectedProduct.san_pham || "").trim().toLowerCase() : "";
          const hasPackage = selectedProductName
            ? packageProductsList.some((pkg) => {
                const pkgName = (pkg.product_name || "").trim().toLowerCase();
                return pkgName === selectedProductName || selectedProductName.includes(pkgName) || pkgName.includes(selectedProductName);
              })
            : true;

          const matchedCategory = packageCategoriesList.find((cat) => {
            const catName = (cat.name || "").trim().toLowerCase();
            return selectedProductName === catName || selectedProductName.includes(catName) || catName.includes(selectedProductName);
          });
          const requiresStorage = matchedCategory ? Boolean(matchedCategory.requiresStorage) : false;

          return (
            <OrderCreateEditModal
              isOpen={isCreateModalOpen}
              isEdit={false}
              isImportTab={activeTab === "import"}
              onClose={() => setIsCreateModalOpen(false)}
              onSubmit={handleCreateSubmit}
              formData={formData}
              setFormData={setFormData}
              productsCatalog={productsCatalog}
              allSuppliersCatalog={allSuppliersCatalog}
              productSuppliersCatalog={productSuppliersCatalog}
              loadingSuppliers={loadingSuppliers || loadingCatalog}
              selectedProductId={selectedProductId}
              onProductChange={handleProductChange}
              onSupplierChange={handleSupplierChange}
              onPrefixChange={handlePrefixChange}
              isCustomPriceMode={isCustomPriceMode}
              setIsCustomPriceMode={setIsCustomPriceMode}
              hasPackage={hasPackage}
              requiresStorage={requiresStorage}
            />
          );
        })()}

        {/* Edit Order Modal */}
        {isEditModalOpen && (
          <OrderCreateEditModal
            isOpen={isEditModalOpen}
            isEdit={true}
            isImportTab={selectedOrder ? isPurchaseOrder(selectedOrder) : false}
            onClose={() => setIsEditModalOpen(false)}
            onSubmit={handleEditSubmit}
            formData={formData}
            setFormData={setFormData}
            productsCatalog={productsCatalog}
            allSuppliersCatalog={allSuppliersCatalog}
            productSuppliersCatalog={productSuppliersCatalog}
            loadingSuppliers={loadingSuppliers || loadingCatalog}
            selectedProductId={selectedProductId}
            onProductChange={handleProductChange}
            onSupplierChange={handleSupplierChange}
            onPrefixChange={handlePrefixChange}
            isCustomPriceMode={isCustomPriceMode}
            setIsCustomPriceMode={setIsCustomPriceMode}
          />
        )}

        {/* View Order Detail Slide-Over Drawer (giữ mount theo selectedOrder để trượt mượt khi đóng) */}
        {selectedOrder && (
          <OrderDetailModal
            isOpen={isViewModalOpen}
            onClose={() => setIsViewModalOpen(false)}
            order={orders.find((order) => order.id === selectedOrder?.id && order.order_kind === selectedOrder?.order_kind) ?? selectedOrder}
            productsCatalog={productsCatalog}
            allSuppliersCatalog={allSuppliersCatalog}
            onOrderUpdated={refreshOrders}
            onOpenEdit={(ord) => {
              setIsViewModalOpen(false);
              handleOpenEdit(ord);
            }}
            onOpenDelete={(ord) => {
              setIsViewModalOpen(false);
              handleOpenDelete(ord);
            }}
            onMarkPaid={handleMarkPaid}
            onCompleteOrder={handleCompleteOrder}
            onPayWithCredit={(ord) => {
              setIsViewModalOpen(false);
              handleOpenPayWithCredit(ord);
            }}
            onRenewOrder={handleRenewOrder}
            onRecreateOrder={handleRecreateOrder}
            recreatingOrderId={recreatingOrderId}
            onIssueKey={handleIssueKey}
            issuingKeyOrderId={issuingKeyOrderId}
          />
        )}

        {/* Delete Order Confirmation Modal */}
        {isDeleteModalOpen && (
          <OrderDeleteModal
            isOpen={isDeleteModalOpen}
            onClose={() => setIsDeleteModalOpen(false)}
            onConfirmDelete={handleDeleteSubmit}
            order={selectedOrder}
          />
        )}

        {/* Pay With Credit Modal */}
        {isPayWithCreditModalOpen && (
          <PayWithCreditModal
            isOpen={isPayWithCreditModalOpen}
            onClose={() => setIsPayWithCreditModalOpen(false)}
            order={selectedOrder}
            onSuccess={() => {
              refreshOrders();
            }}
          />
        )}
      </Suspense>
    </div>
  );
};
