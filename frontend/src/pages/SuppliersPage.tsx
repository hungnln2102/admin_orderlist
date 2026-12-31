import { apiClient } from "@/shared/api/apiClient";
import React, { useState, useEffect, useCallback, useMemo } from "react";
import { useNotification } from "@/shared/context/NotificationContext";
import { useRealtimeEvent } from "@/shared/context/RealtimeContext";
import {
  SupplierItem,
  SupplierCostLogItem,
  SupplierDetailData,
  SupplierFormData,
  SupplierFilterBar,
  SupplierOverviewTable,
  SupplierDetailModal,
  SupplierCreateEditModal,
  SupplierDeleteModal,
} from "../features/suppliers";

export const SuppliersPage: React.FC = () => {
  const notify = useNotification();

  // Suppliers Overview Data
  const [suppliers, setSuppliers] = useState<SupplierItem[]>([]);
  const [loadingOverview, setLoadingOverview] = useState<boolean>(true);
  const [searchOverview, setSearchOverview] = useState<string>("");
  const [activeFilter, setActiveFilter] = useState<"" | "active" | "inactive">("");
  const [sortBy, setSortBy] = useState<string>("priority");
  const [onlyUnpaid, setOnlyUnpaid] = useState<boolean>(false);

  const [stats, setStats] = useState({
    totalOrders: 0,
    totalImportCost: 0,
    totalRefund: 0,
    totalUnpaidCost: 0,
  });

  // Slide-Over Drawer (Detail + Logs unified)
  const [selectedSupplierSnapshot, setSelectedSupplierSnapshot] =
    useState<SupplierItem | null>(null);
  const [isDetailDrawerOpen, setIsDetailDrawerOpen] = useState<boolean>(false);
  const [supplierDetail, setSupplierDetail] = useState<SupplierDetailData | null>(null);
  const [loadingDetail, setLoadingDetail] = useState<boolean>(false);

  const [supplierLogsMap, setSupplierLogsMap] = useState<
    Record<
      number,
      {
        logs: SupplierCostLogItem[];
        total: number;
        totalPages: number;
        loading: boolean;
      }
    >
  >({});
  const [supplierPageMap, setSupplierPageMap] = useState<Record<number, number>>({});
  const [supplierPageSizeMap, setSupplierPageSizeMap] = useState<Record<number, number>>({});

  // Modals state (Create, Edit, Delete)
  const [isCreateModalOpen, setIsCreateModalOpen] = useState<boolean>(false);
  const [editingSupplier, setEditingSupplier] = useState<SupplierItem | null>(null);
  const [deletingSupplier, setDeletingSupplier] = useState<SupplierItem | null>(null);

  const [formData, setFormData] = useState<SupplierFormData>({
    supplier_name: "",
    number_bank: "",
    bin_bank: "",
    account_holder: "",
    active_supply: true,
  });

  const [submitting, setSubmitting] = useState<boolean>(false);
  const [copyingUnpaidSupplierId, setCopyingUnpaidSupplierId] = useState<number | null>(null);
  const [copiedUnpaidSupplierId, setCopiedUnpaidSupplierId] = useState<number | null>(null);

  const formatCurrency = (val: number) => {
    if (!val || isNaN(val)) return "0 ₫";
    return new Intl.NumberFormat("vi-VN").format(val) + " ₫";
  };

  const formatDate = (dateStr?: string | null) => {
    if (!dateStr) return "—";
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return "—";
    return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(
      2,
      "0"
    )}/${d.getFullYear()}`;
  };

  const fetchSuppliersOverview = useCallback(async () => {
    setLoadingOverview(true);
    try {
      const res = await apiClient(
        `/api/suppliers/overview?search=${encodeURIComponent(
          searchOverview
        )}&activeFilter=${activeFilter}&sortBy=${sortBy}`
      );
      const data = await res.json();
      if (res.ok) {
        setSuppliers(data.data || []);
        if (data.stats) {
          setStats(data.stats);
        }
      } else {
        notify.error("Không thể tải danh sách Nhà cung cấp", "Lỗi Dữ Liệu");
      }
    } catch {
      notify.error("Lỗi khi kết nối máy chủ", "Lỗi Hệ Thống");
    } finally {
      setLoadingOverview(false);
    }
  }, [searchOverview, activeFilter, sortBy]);

  const fetchSupplierLogs = useCallback(
    async (supplierId: number, page = 1, limit = 10) => {
      setSupplierLogsMap((prev) => ({
        ...prev,
        [supplierId]: {
          logs: prev[supplierId]?.logs || [],
          total: prev[supplierId]?.total ?? 0,
          totalPages: prev[supplierId]?.totalPages ?? 1,
          loading: true,
        },
      }));
      try {
        const res = await apiClient(
          `/api/suppliers/${supplierId}/logs?page=${page}&limit=${limit}`
        );
        const data = await res.json();
        if (res.ok) {
          const logs = data.data || [];
          setSupplierLogsMap((prev) => ({
            ...prev,
            [supplierId]: {
              logs,
              total: data.pagination?.total ?? logs.length,
              totalPages: data.pagination?.totalPages ?? 1,
              loading: false,
            },
          }));
        } else {
          setSupplierLogsMap((prev) => ({
            ...prev,
            [supplierId]: {
              logs: prev[supplierId]?.logs || [],
              total: prev[supplierId]?.total ?? 0,
              totalPages: prev[supplierId]?.totalPages ?? 1,
              loading: false,
            },
          }));
        }
      } catch (err) {
        console.error("Lỗi khi tải lịch sử đơn NCC:", err);
        setSupplierLogsMap((prev) => ({
          ...prev,
          [supplierId]: { logs: [], total: 0, totalPages: 1, loading: false },
        }));
      }
    },
    []
  );

  const fetchSupplierDetail = useCallback(async (supplierId: number) => {
    setLoadingDetail(true);
    try {
      const res = await apiClient(`/api/suppliers/${supplierId}/detail`);
      const data = await res.json();
      if (res.ok) {
        setSupplierDetail(data || null);
      } else {
        notify.error(
          data.error || "Không thể tải chi tiết Nhà cung cấp",
          "Lỗi Dữ Liệu"
        );
      }
    } catch {
      notify.error("Lỗi khi kết nối máy chủ", "Lỗi Hệ Thống");
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  useEffect(() => {
    fetchSuppliersOverview();
  }, [fetchSuppliersOverview]);

  const activeSupplier = useMemo(() => {
    if (!selectedSupplierSnapshot) return null;
    return (
      suppliers.find((s) => s.id === selectedSupplierSnapshot.id) ??
      selectedSupplierSnapshot
    );
  }, [suppliers, selectedSupplierSnapshot]);

  // Realtime sync cho danh sách & Drawer đang mở
  useRealtimeEvent(
    [
      "SUPPLIER_DEBT_PAID",
      "SUPPLIER_COST_ADDED",
      "SUPPLIER_COST_UPDATED",
      "SUPPLIER_COST_DELETED",
      "SUPPLIER_UPDATED",
      "SUPPLIER_STATUS_TOGGLED",
      "SUPPLIER_CREATED",
      "SUPPLIER_DELETED",
      "WEBHOOK_MONEY_IN",
      "WEBHOOK_MONEY_OUT",
      "PAYMENT_RECEIPT_MUTATED",
    ],
    (event) => {
      if (
        event.type === "PAYMENT_RECEIPT_MUTATED" &&
        event.payload?.allocationType !== "SUPPLIER_ORDER"
      ) {
        return;
      }
      fetchSuppliersOverview();
      if (isDetailDrawerOpen && activeSupplier) {
        const id = activeSupplier.id;
        fetchSupplierDetail(id);
        fetchSupplierLogs(
          id,
          supplierPageMap[id] || 1,
          supplierPageSizeMap[id] || 10
        );
      }
    }
  );

  const handleSelectSupplier = (supplier: SupplierItem) => {
    setSelectedSupplierSnapshot(supplier);
    setIsDetailDrawerOpen(true);
    setSupplierDetail(null);
    void fetchSupplierDetail(supplier.id);
    const page = supplierPageMap[supplier.id] || 1;
    const limit = supplierPageSizeMap[supplier.id] || 10;
    void fetchSupplierLogs(supplier.id, page, limit);
  };

  const handleLogPageChange = (supplierId: number, newPage: number) => {
    const pageSize = supplierPageSizeMap[supplierId] || 10;
    setSupplierPageMap((prev) => ({ ...prev, [supplierId]: newPage }));
    void fetchSupplierLogs(supplierId, newPage, pageSize);
  };

  const handleLogPageSizeChange = (supplierId: number, newSize: number) => {
    setSupplierPageSizeMap((prev) => ({ ...prev, [supplierId]: newSize }));
    setSupplierPageMap((prev) => ({ ...prev, [supplierId]: 1 }));
    void fetchSupplierLogs(supplierId, 1, newSize);
  };

  const handleOpenCreateModal = () => {
    setFormData({
      supplier_name: "",
      number_bank: "",
      bin_bank: "",
      account_holder: "",
      active_supply: true,
    });
    setIsCreateModalOpen(true);
  };

  const handleOpenEditModal = (s: SupplierItem) => {
    setEditingSupplier(s);
    setFormData({
      supplier_name: s.supplier_name,
      number_bank: s.number_bank,
      bin_bank: s.bin_bank,
      account_holder: s.account_holder,
      active_supply: s.active_supply,
    });
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.supplier_name.trim()) {
      notify.warning("Vui lòng nhập tên nhà cung cấp!", "Thiếu Thông Tin");
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiClient("/api/suppliers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });
      const data = await res.json();
      if (res.ok) {
        notify.success("Thêm nhà cung cấp thành công!", "Thành Công");
        setIsCreateModalOpen(false);
        void fetchSuppliersOverview();
      } else {
        notify.error(data.error || "Thêm nhà cung cấp thất bại", "Lỗi Dữ Liệu");
      }
    } catch {
      notify.error("Lỗi khi kết nối máy chủ", "Lỗi Hệ Thống");
    } finally {
      setSubmitting(false);
    }
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSupplier) return;

    setSubmitting(true);
    try {
      const res = await apiClient(`/api/suppliers/${editingSupplier.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });
      const data = await res.json();
      if (res.ok) {
        notify.success("Cập nhật thông tin NCC thành công!", "Thành Công");
        const editedId = editingSupplier.id;
        setEditingSupplier(null);
        void fetchSuppliersOverview();
        if (isDetailDrawerOpen && activeSupplier?.id === editedId) {
          void fetchSupplierDetail(editedId);
        }
      } else {
        notify.error(data.error || "Cập nhật NCC thất bại", "Lỗi Sửa Dữ Liệu");
      }
    } catch {
      notify.error("Lỗi khi kết nối máy chủ", "Lỗi Hệ Thống");
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStatus = async (supplier: SupplierItem) => {
    const updatedStatus = !supplier.active_supply;
    try {
      const res = await apiClient(`/api/suppliers/${supplier.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          supplier_name: supplier.supplier_name,
          number_bank: supplier.number_bank,
          bin_bank: supplier.bin_bank,
          account_holder: supplier.account_holder,
          active_supply: updatedStatus,
        }),
      });
      if (res.ok) {
        notify.success(
          `Đã ${updatedStatus ? "kích hoạt" : "ngưng"} hợp tác với ${supplier.supplier_name}!`,
          "Cập Nhật Trạng Thái"
        );
        void fetchSuppliersOverview();
        if (isDetailDrawerOpen && activeSupplier?.id === supplier.id) {
          void fetchSupplierDetail(supplier.id);
        }
      }
    } catch {
      notify.error("Lỗi khi cập nhật trạng thái NCC", "Lỗi Hệ Thống");
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deletingSupplier) return;

    setSubmitting(true);
    try {
      const res = await apiClient(`/api/suppliers/${deletingSupplier.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (res.ok) {
        notify.success("Xóa nhà cung cấp thành công!", "Thành Công");
        if (activeSupplier?.id === deletingSupplier.id) {
          setIsDetailDrawerOpen(false);
        }
        setDeletingSupplier(null);
        void fetchSuppliersOverview();
      } else {
        notify.error(data.error || "Xóa nhà cung cấp thất bại", "Lỗi Thao Tác");
      }
    } catch {
      notify.error("Lỗi khi kết nối máy chủ", "Lỗi Hệ Thống");
    } finally {
      setSubmitting(false);
    }
  };

  const handlePayDebtSubmit = async () => {
    if (!activeSupplier) return;
    const id = activeSupplier.id;

    setSubmitting(true);
    try {
      const res = await apiClient(`/api/suppliers/${id}/pay-debt`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      const data = await res.json();
      if (res.ok) {
        notify.success("Thanh toán công nợ NCC thành công!", "Thành Công");
        void fetchSupplierDetail(id);
        void fetchSupplierLogs(
          id,
          supplierPageMap[id] || 1,
          supplierPageSizeMap[id] || 10
        );
        void fetchSuppliersOverview();
      } else {
        notify.error(data.error || "Thanh toán công nợ thất bại", "Lỗi Dữ Liệu");
      }
    } catch {
      notify.error("Lỗi khi thanh toán công nợ", "Lỗi Hệ Thống");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyUnpaidOrderInfos = async (supplier: SupplierItem) => {
    if (copyingUnpaidSupplierId !== null) return;
    setCopyingUnpaidSupplierId(supplier.id);
    try {
      const firstRes = await apiClient(
        `/api/suppliers/cost-logs?supplierId=${supplier.id}&outstandingOnly=true&limit=100&page=1`
      );
      const firstData = await firstRes.json();
      if (!firstRes.ok) {
        throw new Error(
          firstData.error || "Không thể tải danh sách đơn Chưa Thanh Toán."
        );
      }

      const allLogs: SupplierCostLogItem[] = [...(firstData.data || [])];
      const totalPages = Number(firstData.pagination?.totalPages || 1);
      if (totalPages > 1) {
        const restResponses = await Promise.all(
          Array.from({ length: totalPages - 1 }, (_, index) =>
            apiClient(
              `/api/suppliers/cost-logs?supplierId=${supplier.id}&outstandingOnly=true&limit=100&page=${index + 2}`
            ).then((r) => r.json())
          )
        );
        restResponses.forEach((pageData) => {
          if (Array.isArray(pageData?.data)) {
            allLogs.push(...pageData.data);
          }
        });
      }

      const lines = allLogs
        .map((item) => String(item.information_order || "").trim())
        .filter(Boolean);

      if (lines.length === 0) {
        notify.warning(
          `Nhà cung cấp ${supplier.supplier_name} không có thông tin đơn Chưa Thanh Toán để sao chép.`
        );
        return;
      }

      const textToCopy = lines.join("\n");
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(textToCopy);
      } else {
        const textarea = document.createElement("textarea");
        textarea.value = textToCopy;
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand("copy");
        document.body.removeChild(textarea);
      }

      setCopiedUnpaidSupplierId(supplier.id);
      setTimeout(() => {
        setCopiedUnpaidSupplierId((prev) => (prev === supplier.id ? null : prev));
      }, 2000);
      notify.success(
        `Đã sao chép ${lines.length} thông tin đơn Chưa Thanh Toán của ${supplier.supplier_name}!`
      );
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : "Không thể sao chép danh sách đơn Chưa Thanh Toán.";
      notify.error(msg, "Lỗi Sao Chép");
    } finally {
      setCopyingUnpaidSupplierId(null);
    }
  };

  const unpaidSuppliersCount = useMemo(
    () => suppliers.filter((s) => Number(s.total_debt || 0) > 0).length,
    [suppliers]
  );

  const visibleSuppliers = useMemo(
    () =>
      onlyUnpaid
        ? suppliers.filter((s) => Number(s.total_debt || 0) > 0)
        : suppliers,
    [suppliers, onlyUnpaid]
  );

  return (
    <div className="space-y-4 sm:space-y-5 pb-8">
      {/* Header, 4 Static KPI Cards & Unified Filter Bar */}
      <SupplierFilterBar
        stats={stats}
        totalSuppliersCount={suppliers.length}
        searchOverview={searchOverview}
        onSearchChange={setSearchOverview}
        activeFilter={activeFilter}
        onFilterChange={setActiveFilter}
        sortBy={sortBy}
        onSortChange={setSortBy}
        onlyUnpaid={onlyUnpaid}
        onOnlyUnpaidChange={setOnlyUnpaid}
        displayCount={visibleSuppliers.length}
        unpaidSuppliersCount={unpaidSuppliersCount}
        loadingOverview={loadingOverview}
        onRefresh={fetchSuppliersOverview}
        onOpenCreateModal={handleOpenCreateModal}
        formatCurrency={formatCurrency}
      />

      {/* Main Table Panel (panel-3d) */}
      <div className="panel-3d overflow-hidden">
        <SupplierOverviewTable
          suppliers={visibleSuppliers}
          loadingOverview={loadingOverview}
          selectedSupplierId={
            isDetailDrawerOpen ? (activeSupplier?.id ?? null) : null
          }
          onSelectSupplier={handleSelectSupplier}
          formatCurrency={formatCurrency}
          formatDate={formatDate}
          onToggleStatus={handleToggleStatus}
          onOpenEditModal={handleOpenEditModal}
          onConfirmDelete={(s) => setDeletingSupplier(s)}
        />
      </div>

      {/* Slide-Over Drawer 2xl: Công nợ + VietQR + Nhật ký đơn nhập */}
      <SupplierDetailModal
        supplier={activeSupplier}
        isOpen={isDetailDrawerOpen}
        onClose={() => setIsDetailDrawerOpen(false)}
        loadingDetail={loadingDetail}
        supplierDetail={supplierDetail}
        logsInfo={activeSupplier ? supplierLogsMap[activeSupplier.id] : undefined}
        logPage={activeSupplier ? supplierPageMap[activeSupplier.id] || 1 : 1}
        logPageSize={
          activeSupplier ? supplierPageSizeMap[activeSupplier.id] || 10 : 10
        }
        onLogPageChange={(p) => {
          if (activeSupplier) handleLogPageChange(activeSupplier.id, p);
        }}
        onLogPageSizeChange={(sz) => {
          if (activeSupplier) handleLogPageSizeChange(activeSupplier.id, sz);
        }}
        formatCurrency={formatCurrency}
        formatDate={formatDate}
        onPayDebtSubmit={handlePayDebtSubmit}
        submitting={submitting}
        onOpenEditModal={handleOpenEditModal}
        onConfirmDelete={(s) => setDeletingSupplier(s)}
        onCopyUnpaidOrderInfos={handleCopyUnpaidOrderInfos}
        copyingUnpaidSupplierId={copyingUnpaidSupplierId}
        copiedUnpaidSupplierId={copiedUnpaidSupplierId}
      />

      {/* Create / Edit / Delete Modals */}
      <SupplierCreateEditModal
        isOpen={isCreateModalOpen || editingSupplier !== null}
        editingSupplier={editingSupplier}
        onClose={() => {
          setIsCreateModalOpen(false);
          setEditingSupplier(null);
        }}
        formData={formData}
        setFormData={setFormData}
        onSubmit={editingSupplier ? handleEditSubmit : handleCreateSubmit}
        submitting={submitting}
      />

      <SupplierDeleteModal
        deletingSupplier={deletingSupplier}
        onClose={() => setDeletingSupplier(null)}
        onConfirmDelete={handleDeleteConfirm}
        submitting={submitting}
      />
    </div>
  );
};
