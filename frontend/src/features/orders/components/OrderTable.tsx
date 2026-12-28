import { TablePagination } from "@/shared/components/TablePagination";
import React, { useState } from "react";
import {
  Eye,
  Edit2,
  Trash2,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  KeyRound,
  ShoppingBag,
} from "lucide-react";
import {
  Order,
  OrderDatasetKey,
  CatalogProduct,
  CatalogSupplier,
  calculateImportRemainingValue,
  calculateRemainingDays,
  calculateRemainingValue,
  formatDateDisplay,
  getDisplayProductName,
  isPurchaseOrder,
} from "../types";
import { getOrderPrefixConfig, ORDER_PREFIX } from "../constants/orderPrefix";
import { ORDER_STATUS } from "../constants/orderStatus";
import { renderStatusBadge } from "./StatusBadge";

interface OrderTableProps {
  orders: Order[];
  loading: boolean;
  activeTab: OrderDatasetKey;
  productsCatalog: CatalogProduct[];
  allSuppliersCatalog?: CatalogSupplier[];
  page: number;
  pageSize?: number;
  totalPages: number;
  totalOrders: number;
  onPageChange: (newPage: number) => void;
  onPageSizeChange?: (newPageSize: number) => void;
  onOpenView: (order: Order) => void;
  onOpenEdit: (order: Order) => void;
  onOpenDelete: (order: Order) => void;
  onRenewOrder?: (order: Order) => void;
  onMarkPaid?: (order: Order) => void;
  onPayWithCredit?: (order: Order) => void;
  onCompleteOrder?: (order: Order) => void;
  onRecreateOrder?: (order: Order) => void;
  recreatingOrderId?: number | null;
  onIssueKey?: (order: Order) => void;
  issuingKeyOrderId?: number | null;
}

export const OrderTable: React.FC<OrderTableProps> = ({
  orders,
  loading,
  activeTab,
  productsCatalog,
  allSuppliersCatalog = [],
  page,
  pageSize = 15,
  totalPages,
  totalOrders,
  onPageChange,
  onPageSizeChange,
  onOpenView,
  onOpenEdit,
  onOpenDelete,
  onRenewOrder,
  onMarkPaid,
  onPayWithCredit,
  onCompleteOrder,
  onRecreateOrder,
  recreatingOrderId,
  onIssueKey,
  issuingKeyOrderId,
}) => {
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);
  const [mobileViewMode, setMobileViewMode] = useState<"compact" | "full" | "table">("compact");

  const toggleRow = (id: string) => {
    setExpandedRowId((prev) => (prev === id ? null : id));
  };

  const getSupplierDisplayName = (order: Order): string => {
    if (order.supplier_name && order.supplier_name.trim()) {
      return order.supplier_name;
    }
    if (order.supply_id) {
      const found = allSuppliersCatalog.find(
        (s) => Number(s.id) === Number(order.supply_id) || (s.supplier_name || s.ncc_name) === String(order.supply_id)
      );
      if (found) return found.supplier_name || found.ncc_name || String(order.supply_id);
      return String(order.supply_id);
    }
    return isPurchaseOrder(order) ? "Chưa xác định" : "Mavryk";
  };

  const isImportTab = activeTab === "import";
  const showActions = activeTab !== "expired" && activeTab !== "canceled";
  const totalColumns = 7 + (isImportTab ? 1 : 0) + (showActions ? 1 : 0);
  const formatMoney = (amount: number) => new Intl.NumberFormat("vi-VN").format(amount) + " ₫";

  const renderRemainingLabel = (remainingDays: number) =>
    remainingDays === 0
      ? "Hôm nay hết hạn"
      : remainingDays > 0
        ? `Còn ${remainingDays} ngày`
        : `Hết hạn ${Math.abs(remainingDays)} ngày`;

  const renderRemainingClass = (remainingDays: number) =>
    remainingDays === 0
      ? "border-rose-500/40 bg-rose-500/15 text-rose-300 font-bold"
      : remainingDays > 30
        ? "border-slate-700/70 bg-slate-800/70 text-slate-300"
        : remainingDays > 0
          ? "border-amber-500/40 bg-amber-500/15 text-amber-300 font-semibold"
          : "border-rose-500/40 bg-rose-500/15 text-rose-300 font-semibold";

  const renderMobileWorkflowButtons = (order: Order, isMavn: boolean) => {
    const isExpiredOrder =
      (activeTab === "expired" ||
        order.status === ORDER_STATUS.EXPIRED ||
        order.status === "EXPIRED" ||
        order.status === "Hết Hạn") &&
      order.status !== ORDER_STATUS.PAID &&
      order.status !== ORDER_STATUS.CANCELED;

    if (isExpiredOrder) {
      if (order.active_duplicate_order_code) {
        return null;
      }
      return (
        onRecreateOrder && (
          <button
            type="button"
            disabled={recreatingOrderId === order.id}
            onClick={(e) => {
              e.stopPropagation();
              onRecreateOrder(order);
            }}
            className="rounded-lg bg-sky-500/18 hover:bg-sky-500/28 border border-sky-400/35 px-2.5 py-1.5 text-[11px] font-semibold text-sky-200 disabled:opacity-50 transition-colors cursor-pointer"
          >
            {recreatingOrderId === order.id ? "Đang tạo lại..." : "Tạo lại đơn"}
          </button>
        )
      );
    }

    if (order.has_partial_payment) {
      return <span className="mr-auto text-xs text-amber-300">Còn thiếu {formatMoney(Number(order.remaining_amount))}</span>;
    }
    const isMavnRenewable =
      isMavn && order.status === ORDER_STATUS.RENEW_REQUIRED;

    if (isMavnRenewable) {
      return (
        onRenewOrder && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onRenewOrder(order);
            }}
            className="rounded-lg bg-amber-500/18 hover:bg-amber-500/28 border border-amber-400/35 px-2.5 py-1.5 text-[11px] font-semibold text-amber-200 transition-colors cursor-pointer"
          >
            Gia Hạn
          </button>
        )
      );
    }

    if (!isMavn && order.status === ORDER_STATUS.PROCESSING) {
      return (
        onCompleteOrder && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onCompleteOrder(order);
            }}
            className="rounded-lg bg-emerald-500/18 hover:bg-emerald-500/28 border border-emerald-400/35 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-200 transition-colors cursor-pointer"
          >
            Hoàn thành
          </button>
        )
      );
    }

    if (isMavn || order.status === ORDER_STATUS.PAID) {
      return null;
    }

    return (
      <>
        {onPayWithCredit && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onPayWithCredit(order);
            }}
            className="rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/30 px-2.5 py-1.5 text-[11px] font-semibold text-sky-200 transition-colors cursor-pointer"
          >
            TT Credit
          </button>
        )}
        {onMarkPaid && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onMarkPaid(order);
            }}
            className="rounded-lg bg-sky-500/22 hover:bg-sky-500/32 border border-sky-400/40 px-2.5 py-1.5 text-[11px] font-semibold text-white transition-colors cursor-pointer"
          >
            Thanh Toán
          </button>
        )}
        {onRenewOrder && order.status === ORDER_STATUS.RENEW_REQUIRED && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onRenewOrder(order);
            }}
            className="rounded-lg bg-amber-500/18 hover:bg-amber-500/28 border border-amber-400/35 px-2.5 py-1.5 text-[11px] font-semibold text-amber-200 transition-colors cursor-pointer"
          >
            Gia Hạn
          </button>
        )}
      </>
    );
  };

  return (
    <div className="panel-3d rounded-[18px] overflow-hidden flex flex-col w-full">
      {/* 1. Desktop & Laptop Table View */}
      <div className="hidden sm:block overflow-x-auto custom-scrollbar flex-1 min-h-[420px] w-full">
        <table className="w-full min-w-[830px] table-fixed border-collapse text-left tabular-nums">
          <thead>
            <tr className="bg-black/25 border-b border-sky-400/15 text-[11px] font-semibold text-slate-400 uppercase tracking-wider select-none">
              <th className="py-3.5 px-2 w-9 sm:w-10 text-center">#</th>
              <th className={`py-3.5 px-2.5 sm:px-3 ${activeTab === "import" ? "w-[20%]" : "w-[24%]"}`}>Mã Đơn & Sản Phẩm</th>
              <th className={`py-3.5 px-2.5 sm:px-3 ${activeTab === "import" ? "w-[16%]" : "w-[18%]"}`}>Khách Hàng & Liên Hệ</th>
              <th className={`py-3.5 px-2.5 sm:px-3 ${activeTab === "import" ? "w-[17%]" : "w-[19%]"}`}>Thông Tin & Slot</th>
              <th className="py-3.5 px-2 w-[180px] text-center whitespace-nowrap">
                <span className="hidden xl:inline">Ngày Đăng Ký - </span>Hết Hạn
              </th>
              <th className="py-3.5 px-2 w-24 text-right whitespace-nowrap">{isImportTab ? "Giá nhập" : "Giá Bán"}</th>
              {isImportTab && <th className="py-3.5 px-2 w-32 text-right whitespace-nowrap">Giá trị còn lại</th>}
              <th className="py-3.5 px-2 w-32 text-center whitespace-nowrap">Trạng Thái</th>
              {showActions && <th className="py-3.5 px-2 w-20 text-right whitespace-nowrap">Thao Tác</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60 text-xs">
            {loading ? (
              <tr>
                <td colSpan={totalColumns} className="py-16 text-center text-slate-400">
                  <div className="flex flex-col items-center justify-center gap-3">
                    <div className="w-8 h-8 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin" />
                    <span>Đang tải danh sách đơn hàng...</span>
                  </div>
                </td>
              </tr>
            ) : orders.length === 0 ? (
              <tr>
                <td colSpan={totalColumns} className="py-16 text-center text-slate-500">
                  <div className="flex flex-col items-center justify-center gap-2">
                    <ShoppingBag className="w-10 h-10 text-slate-600 stroke-[1.5]" />
                    <span className="text-sm font-medium">Không tìm thấy đơn hàng nào</span>
                    <span className="text-xs text-slate-600">Thử thay đổi từ khóa tìm kiếm hoặc bộ lọc trạng thái</span>
                  </div>
                </td>
              </tr>
            ) : (
              orders.map((order, idx) => {
                const isMavn = isPurchaseOrder(order);
                const prefixConfig = getOrderPrefixConfig(isMavn ? ORDER_PREFIX.MAVN : order.id_order);
                const rowKey = `${isMavn ? "purchase" : "sales"}:${order.id}`;
                const displayProduct = getDisplayProductName(order.id_product, productsCatalog, order.variant_name || order.display_name, order.display_name, order);
                const remainingDays = calculateRemainingDays(order);
                const isExpanded = expandedRowId === rowKey;

                const supplierName = getSupplierDisplayName(order);
                const remainingValue = isMavn ? calculateImportRemainingValue(order) : calculateRemainingValue(order);
                const isPaid = order.status === ORDER_STATUS.PAID || order.status === "Đã Thanh Toán" || Boolean(order.was_paid);
                const rawWebhookAmount = order.webhook_amount ?? (order as any).latest_webhook_amount;
                const webhookAmount = rawWebhookAmount != null
                  ? Number(rawWebhookAmount)
                  : (isPaid ? Number(order.price || 0) : 0);
                const webhookDelta = order.remaining_amount != null
                  ? -Number(order.remaining_amount)
                  : order.batch_payment
                  ? order.batch_payment.received - order.batch_payment.expected
                  : Number(webhookAmount) - Number(order.price || 0);

                return (
                  <React.Fragment key={rowKey}>
                    <tr
                      onClick={() => toggleRow(rowKey)}
                      className={`hover:bg-slate-800/50 transition-colors group border-b border-slate-800/40 cursor-pointer ${isExpanded ? "bg-slate-800/60" : ""
                        }`}
                    >
                      {/* Index */}
                      <td className="py-3.5 px-2 text-center text-slate-500 font-mono text-[11px] whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleRow(rowKey);
                            }}
                            className="text-slate-500 hover:text-cyan-400 p-0.5 rounded transition-colors"
                          >
                            {isExpanded ? (
                              <ChevronUp className="w-3.5 h-3.5 text-cyan-400" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <span>{(page - 1) * pageSize + idx + 1}</span>
                        </div>
                      </td>

                      {/* Order Code Badge & Product Name */}
                      <td className="py-3.5 px-2.5 sm:px-3 min-w-0 overflow-hidden">
                        <div className="flex items-center gap-1.5 mb-1 min-w-0">
                          <span
                            title={`#${order.id_order}`}
                            className={`px-2 py-0.5 rounded-lg text-[11px] font-bold border ${prefixConfig.badgeBg} ${prefixConfig.badgeText} ${prefixConfig.badgeBorder} shadow-sm font-mono tracking-wider truncate max-w-full inline-block cursor-help`}
                          >
                            #{order.id_order}
                          </span>
                        </div>
                        <div
                          className="font-bold text-slate-100 group-hover:text-cyan-300 transition-colors truncate text-xs"
                          title={String(displayProduct || order.id_product || "—")}
                        >
                          {displayProduct || order.id_product || "—"}
                        </div>
                      </td>

                      {/* Customer & Contact */}
                      <td className="py-3.5 px-2.5 sm:px-3 min-w-0 overflow-hidden">
                        <div
                          className="font-bold text-slate-100 group-hover:text-cyan-300 transition-colors truncate"
                          title={order.customer || "Khách Vãng Lai"}
                        >
                          {order.customer || "Khách Vãng Lai"}
                        </div>
                        {order.contact && (
                          <div
                            className="text-[11px] text-slate-400 truncate mt-0.5"
                            title={order.contact}
                          >
                            {order.contact}
                          </div>
                        )}
                      </td>

                      {/* Order Information & Slot */}
                      <td className="py-3.5 px-2.5 sm:px-3 min-w-0 overflow-hidden">
                        {order.information_order && (
                          <div
                            className="text-slate-200 truncate font-medium"
                            title={order.information_order}
                          >
                            {order.information_order}
                          </div>
                        )}
                        {order.slot && (
                          <div
                            className="text-[10.5px] text-cyan-400/90 font-mono mt-0.5 truncate"
                            title={`Slot: ${order.slot}`}
                          >
                            Slot: {order.slot}
                          </div>
                        )}
                        {!order.information_order && !order.slot && (
                          <span className="text-slate-500">—</span>
                        )}
                      </td>

                      {/* Registration & Expiration Dates */}
                      <td
                        className="py-3.5 px-2 text-center whitespace-nowrap"
                        title={`Đăng ký: ${formatDateDisplay(order.order_date || order.created_at)} - Hết hạn: ${formatDateDisplay(order.expired_at)}`}
                      >
                        <div className="text-amber-300 font-semibold font-mono text-[11px]">
                          <span className="text-slate-400 font-normal">
                            {formatDateDisplay(order.order_date || order.created_at)}
                          </span>{" - "}
                          <span>{formatDateDisplay(order.expired_at)}</span>
                        </div>
                        {activeTab !== "canceled" && (
                          <div
                            className={`text-[10px] font-bold mt-0.5 truncate ${remainingDays === 0
                                ? "text-rose-400 font-extrabold animate-pulse"
                                : remainingDays > 30
                                  ? "text-slate-400"
                                  : remainingDays > 0
                                    ? "text-amber-400 animate-pulse"
                                    : "text-rose-400"
                              }`}
                          >
                            {remainingDays === 0
                              ? "Hôm nay hết hạn"
                              : remainingDays > 0
                                ? `Còn ${remainingDays} ngày`
                                : `Hết hạn ${Math.abs(remainingDays)} ngày`}
                          </div>
                        )}
                      </td>

                      <td className={`py-3.5 px-2 text-right font-bold font-mono text-xs whitespace-nowrap overflow-hidden ${isImportTab ? "text-purple-300" : "text-emerald-400"}`}>
                        {formatMoney(Number((isImportTab ? order.cost : order.price) || 0))}
                      </td>

                      {isImportTab && (
                        <td className="py-3.5 px-2 text-right font-semibold text-cyan-300 font-mono text-xs whitespace-nowrap overflow-hidden">
                          {formatMoney(remainingValue)}
                        </td>
                      )}

                      {/* Status Badge */}
                      <td className="py-3.5 px-2 text-center whitespace-nowrap overflow-hidden">
                        {renderStatusBadge(order.status, order.has_partial_payment)}
                      </td>

                      {/* Action Buttons */}
                      {showActions && (
                        <td className="py-3.5 px-2 text-right whitespace-nowrap overflow-hidden">
                          <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                            <button
                              onClick={() => onOpenView(order)}
                              title="Xem chi tiết"
                              className="p-1 text-slate-400 hover:text-cyan-300 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => onOpenEdit(order)}
                              title="Sửa đơn hàng"
                              className="p-1 text-slate-400 hover:text-amber-400 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => onOpenDelete(order)}
                              title="Xóa / Hủy đơn"
                              className="p-1 text-slate-400 hover:text-rose-400 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>

                    {/* Expandable Dropdown Row */}
                    {isExpanded && (
                      <tr className="bg-slate-950/70 border-b border-slate-800/80 animate-in fade-in duration-200">
                        <td colSpan={totalColumns} className="p-4 sm:p-5">

                          <div className="bg-slate-900/90 rounded-2xl p-5 border border-slate-700/60 shadow-2xl space-y-4">
                            {/* Header inside Panel */}
                            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 border-b border-slate-800/80 pb-3">
                              <div className="flex items-center gap-2">
                                <span className="text-sm font-bold text-white tracking-wide">Chi tiết đơn hàng</span>
                                <span
                                  className={`px-2.5 py-0.5 rounded-lg text-xs font-bold border ${prefixConfig.badgeBg} ${prefixConfig.badgeText} ${prefixConfig.badgeBorder} font-mono`}
                                >
                                  #{order.id_order}
                                </span>
                              </div>

                              <div className="flex items-center gap-2 flex-wrap">
                                {order.can_issue_key && onIssueKey && (
                                  <button
                                    type="button"
                                    disabled={issuingKeyOrderId === order.id}
                                    onClick={() => onIssueKey(order)}
                                    className="px-3.5 py-1.5 text-xs font-bold text-white bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 rounded-full shadow-md shadow-emerald-900/30 transition-all cursor-pointer active:scale-95 disabled:opacity-50 inline-flex items-center gap-1.5"
                                  >
                                    <KeyRound className="w-3.5 h-3.5" />
                                    <span>{issuingKeyOrderId === order.id ? "Đang cấp key..." : "Cấp Key"}</span>
                                  </button>
                                )}
                                {(() => {
                                  const isExpiredOrder = (
                                    activeTab === "expired" ||
                                    order.status === ORDER_STATUS.EXPIRED ||
                                    order.status === "EXPIRED" ||
                                    order.status === "Hết Hạn"
                                  ) && order.status !== ORDER_STATUS.PAID && order.status !== ORDER_STATUS.CANCELED;

                                  if (isExpiredOrder) {
                                    if (order.active_duplicate_order_code) {
                                      return null;
                                    }
                                    return (
                                      onRecreateOrder && (
                                        <button
                                          type="button"
                                          disabled={recreatingOrderId === order.id}
                                          onClick={() => onRecreateOrder(order)}
                                          className="px-4 py-1.5 text-xs font-bold text-white bg-gradient-to-r from-cyan-600 to-blue-700 hover:from-cyan-500 hover:to-blue-600 rounded-full shadow-md shadow-cyan-900/30 transition-all cursor-pointer active:scale-95 disabled:opacity-50"
                                        >
                                          {recreatingOrderId === order.id ? "Đang tạo lại..." : "Tạo lại đơn"}
                                        </button>
                                      )
                                    );
                                  }

                                  const isMavnRenewable = isMavn &&
                                    order.status === ORDER_STATUS.RENEW_REQUIRED;

                                  if (isMavnRenewable) {
                                    return (
                                      onRenewOrder && (
                                        <button
                                          onClick={() => onRenewOrder(order)}
                                          className="px-4 py-1.5 text-xs font-bold text-white bg-gradient-to-r from-amber-600 to-orange-700 hover:from-amber-500 hover:to-orange-600 rounded-full shadow-md shadow-amber-900/30 transition-all cursor-pointer active:scale-95 flex items-center gap-1.5"
                                        >
                                          Gia Hạn
                                        </button>
                                      )
                                    );
                                  }

                                  if (order.has_partial_payment) {
                                    return (
                                      <span className="text-xs text-slate-300">
                                        Đã thanh toán <b className="font-mono text-emerald-300">{formatMoney(Number(order.paid_amount))}</b>. Phân bổ biên lai tiếp theo tại mục Biên lai.
                                      </span>
                                    );
                                  }

                                  if (!isMavn && order.status === ORDER_STATUS.PROCESSING) {
                                    return (
                                      onCompleteOrder && (
                                        <button
                                          onClick={() => onCompleteOrder(order)}
                                          className="px-3.5 py-1.5 text-xs font-bold text-white bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-500 hover:to-teal-600 rounded-full shadow-md shadow-emerald-900/30 transition-all cursor-pointer active:scale-95"
                                        >
                                          Hoàn thành
                                        </button>
                                      )
                                    );
                                  }

                                  if (isMavn || order.status === ORDER_STATUS.PAID) {
                                    return null;
                                  }

                                  return (
                                    <>
                                      {onPayWithCredit && (
                                        <button
                                          onClick={() => onPayWithCredit(order)}
                                          className="px-3.5 py-1.5 text-xs font-bold text-white bg-gradient-to-r from-cyan-600 to-blue-700 hover:from-cyan-500 hover:to-blue-600 rounded-full shadow-md shadow-cyan-900/30 transition-all cursor-pointer active:scale-95"
                                        >
                                          Thanh Toán bằng Credit
                                        </button>
                                      )}
                                      {onMarkPaid && (
                                        <button
                                          onClick={() => onMarkPaid(order)}
                                          className="px-3.5 py-1.5 text-xs font-bold text-white bg-gradient-to-r from-blue-600 to-indigo-700 hover:from-blue-500 hover:to-indigo-600 rounded-full shadow-md shadow-blue-900/30 transition-all cursor-pointer active:scale-95"
                                        >
                                          Thanh Toán
                                        </button>
                                      )}
                                      {onRenewOrder && order.status === ORDER_STATUS.RENEW_REQUIRED && (
                                        <button
                                          onClick={() => onRenewOrder(order)}
                                          className="px-3.5 py-1.5 text-xs font-bold text-white bg-gradient-to-r from-amber-600 to-orange-700 hover:from-amber-500 hover:to-orange-600 rounded-full shadow-md shadow-amber-900/30 transition-all cursor-pointer active:scale-95"
                                        >
                                          Gia Hạn
                                        </button>
                                      )}
                                    </>
                                  );
                                })()}
                              </div>
                            </div>

                            <div className={`grid grid-cols-2 gap-3 ${isMavn ? "" : "sm:grid-cols-3 md:grid-cols-6"}`}>
                              <div className={`bg-slate-950/60 p-3 rounded-xl border border-slate-800/80 text-center space-y-1 shadow-sm ${isMavn ? "col-span-2" : ""}`}>
                                <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                                  {isMavn ? "NHÀ CUNG CẤP" : "NGUỒN"}
                                </div>
                                <div className="font-bold text-white text-xs truncate" title={supplierName}>
                                  {supplierName}
                                </div>
                              </div>

                              <div className="bg-slate-950/60 p-3 rounded-xl border border-slate-800/80 text-center space-y-1 shadow-sm">
                                <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">GIÁ NHẬP</div>
                                <div className="font-bold text-purple-300 text-xs font-mono">
                                  {formatMoney(Number(order.cost || 0))}
                                </div>
                              </div>

                              {!isMavn && (
                                <div className="bg-slate-950/60 p-3 rounded-xl border border-slate-800/80 text-center space-y-1 shadow-sm">
                                  <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">GIÁ BÁN</div>
                                  <div className="font-bold text-emerald-400 text-xs font-mono">
                                    {formatMoney(Number(order.has_partial_payment ? order.payment_price : order.price) || 0)}
                                  </div>
                                </div>
                              )}

                              <div className="bg-slate-950/60 p-3 rounded-xl border border-slate-800/80 text-center space-y-1 shadow-sm">
                                <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">GIÁ TRỊ CÒN LẠI</div>
                                <div className="font-bold text-cyan-300 text-xs font-mono">
                                  {formatMoney(remainingValue)}
                                </div>
                              </div>

                              {!isMavn && (
                                <>
                                  <div className="bg-slate-950/60 p-3 rounded-xl border border-slate-800/80 text-center space-y-1 shadow-sm">
                                    <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">{webhookDelta > 0 ? "DƯ" : "CÒN THIẾU"}</div>
                                    <div
                                      className={`font-bold text-xs font-mono ${webhookDelta < 0
                                          ? "text-rose-400"
                                          : webhookDelta > 0
                                            ? "text-amber-400"
                                            : "text-emerald-400"
                                        }`}
                                    >
                                      {formatMoney(Math.abs(webhookDelta))}
                                    </div>
                                  </div>

                                  <div className="bg-slate-950/60 p-3 rounded-xl border border-slate-800/80 text-center space-y-1 shadow-sm">
                                    <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">SỐ NGÀY</div>
                                    <div className="font-bold text-amber-300 text-xs font-mono">
                                      {order.days || 365}
                                    </div>
                                  </div>
                                </>
                              )}
                            </div>

                            {/* Full width Note Card */}
                            <div className="bg-slate-950/60 p-3 rounded-xl border border-slate-800/80 text-center space-y-1 shadow-sm">
                              <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">GHI CHÚ</div>
                              <div className="text-xs text-indigo-100 font-medium whitespace-pre-wrap">
                                {order.note && order.note.trim() !== "" ? order.note : "Không có ghi chú."}
                              </div>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* 2. Mobile Card / Table Switcher View (Visible ONLY on mobile screens < 640px) */}
      <div className="block sm:hidden p-2.5 space-y-2.5">
        {/* Mobile Header & View Switcher */}
        <div className="flex items-center justify-between gap-2 px-0.5">
          <div className="text-[11px] font-semibold text-slate-400">
            {new Intl.NumberFormat("vi-VN").format(totalOrders)} đơn · Trang {page}/{Math.max(1, totalPages)}
          </div>
          <div className="inline-flex rounded-xl border border-slate-800 bg-slate-950/80 p-0.5 text-[11px] font-bold">
            {(
              [
                { key: "compact", label: "Gọn" },
                { key: "full", label: "Đủ" },
                { key: "table", label: "Bảng" },
              ] as const
            ).map((mode) => (
              <button
                key={mode.key}
                type="button"
                onClick={() => setMobileViewMode(mode.key)}
                className={`rounded-lg px-2.5 py-1 transition ${
                  mobileViewMode === mode.key
                    ? "bg-cyan-500/20 text-cyan-300 shadow-sm"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="py-12 text-center text-slate-400 flex flex-col items-center justify-center gap-3">
            <div className="w-8 h-8 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin" />
            <span className="text-xs">Đang tải danh sách đơn hàng...</span>
          </div>
        ) : orders.length === 0 ? (
          <div className="py-12 text-center text-slate-500 flex flex-col items-center justify-center gap-2">
            <ShoppingBag className="w-8 h-8 text-slate-600" />
            <span className="text-xs font-medium">Không tìm thấy đơn hàng nào</span>
          </div>
        ) : mobileViewMode === "table" ? (
          <div className="overflow-x-auto rounded-xl border border-slate-800/80 bg-slate-950/60">
            <table className="w-full min-w-[660px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-900/90 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <th className="px-2.5 py-2">Mã Đơn</th>
                  <th className="px-2.5 py-2">Khách</th>
                  <th className="px-2.5 py-2">Sản phẩm</th>
                  <th className="px-2.5 py-2">Info / Slot</th>
                  <th className="px-2.5 py-2 text-right">{isImportTab ? "Giá nhập" : "Giá bán"}</th>
                  <th className="px-2.5 py-2 text-center">Còn lại</th>
                  <th className="px-2.5 py-2 text-center">Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {orders.map((order) => {
                  const isMavn = isPurchaseOrder(order);
                  const prefixConfig = getOrderPrefixConfig(isMavn ? ORDER_PREFIX.MAVN : order.id_order);
                  const displayProduct = getDisplayProductName(
                    order.id_product,
                    productsCatalog,
                    order.variant_name || order.display_name,
                    order.display_name, order
                  );
                  const remainingDays = calculateRemainingDays(order);
                  return (
                    <tr
                      key={`${isMavn ? "purchase" : "sales"}:tbl:${order.id}`}
                      onClick={() => onOpenView(order)}
                      className="cursor-pointer transition hover:bg-slate-800/40"
                    >
                      <td className="px-2.5 py-2 whitespace-nowrap font-mono font-bold">
                        <span className={prefixConfig.badgeText}>#{order.id_order}</span>
                      </td>
                      <td className="px-2.5 py-2 font-semibold text-cyan-200 whitespace-nowrap">
                        {isMavn ? getSupplierDisplayName(order) : order.customer || "Khách Vãng Lai"}
                      </td>
                      <td className="px-2.5 py-2 text-slate-100 max-w-[160px] truncate">
                        {displayProduct || order.id_product || "—"}
                      </td>
                      <td className="px-2.5 py-2 text-[11px] text-slate-300 max-w-[180px]">
                        <div className="truncate">{order.information_order || "—"}</div>
                        {order.slot && <div className="font-mono text-cyan-300">Slot: {order.slot}</div>}
                      </td>
                      <td className="px-2.5 py-2 text-right whitespace-nowrap font-mono font-bold text-emerald-400">
                        {formatMoney(Number((isImportTab ? order.cost : order.price) || 0))}
                      </td>
                      <td className="px-2.5 py-2 text-center whitespace-nowrap">
                        {activeTab !== "canceled" && (
                          <span className={`rounded-md border px-1.5 py-0.5 text-[10px] ${renderRemainingClass(remainingDays)}`}>
                            {renderRemainingLabel(remainingDays)}
                          </span>
                        )}
                      </td>
                      <td className="px-2.5 py-2 text-center whitespace-nowrap">
                        {renderStatusBadge(order.status, order.has_partial_payment)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="space-y-2.5">
            {orders.map((order) => {
              const isMavn = isPurchaseOrder(order);
              const prefixConfig = getOrderPrefixConfig(isMavn ? ORDER_PREFIX.MAVN : order.id_order);
              const displayProduct = getDisplayProductName(
                order.id_product,
                productsCatalog,
                order.variant_name || order.display_name,
                order.display_name, order
              );
              const remainingDays = calculateRemainingDays(order);
              const rowKey = `${isMavn ? "purchase" : "sales"}:${order.id}`;
              const isCardExpanded = expandedRowId === rowKey;
              const priceValue = Number((isImportTab ? order.cost : order.price) || 0);

              if (mobileViewMode === "compact") {
                return (
                  <div
                    key={rowKey}
                    onClick={() => onOpenView(order)}
                    className="rounded-xl border border-slate-800/90 bg-slate-900/85 p-3 shadow-md transition active:scale-[0.995]"
                  >
                    {/* Line 1: #MãĐơn + Khách hàng | Status Tag */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span
                          className={`shrink-0 rounded-md border px-1.5 py-0.5 font-mono text-[11px] font-bold ${prefixConfig.badgeBg} ${prefixConfig.badgeText} ${prefixConfig.badgeBorder}`}
                        >
                          #{order.id_order}
                        </span>
                        <span className="truncate text-xs font-bold text-cyan-200">
                          {isMavn ? getSupplierDisplayName(order) : order.customer || "Khách Vãng Lai"}
                        </span>
                      </div>
                      <div className="shrink-0">{renderStatusBadge(order.status, order.has_partial_payment)}</div>
                    </div>

                    {/* Line 2: Tên sản phẩm | Giá Tag */}
                    <div className="mt-1.5 flex items-center justify-between gap-2">
                      <div className="min-w-0 truncate text-[13px] font-bold text-white">
                        {displayProduct || order.id_product || "—"}
                      </div>
                      <span
                        className={`shrink-0 rounded-md border px-2 py-0.5 font-mono text-[11px] font-bold ${
                          isImportTab
                            ? "border-purple-500/35 bg-purple-500/12 text-purple-300"
                            : "border-emerald-500/35 bg-emerald-500/12 text-emerald-300"
                        }`}
                      >
                        {formatMoney(priceValue)}
                      </span>
                    </div>

                    {/* Line 3: Info | Số ngày còn lại Tag */}
                    <div className="mt-1.5 flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1 break-words text-[11.5px] leading-snug text-slate-300">
                        <span className="font-semibold text-slate-400">Info: </span>
                        {order.information_order || "Chưa có thông tin"}
                      </div>
                      {activeTab !== "canceled" && (
                        <span
                          className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[10px] ${renderRemainingClass(
                            remainingDays
                          )}`}
                        >
                          {renderRemainingLabel(remainingDays)}
                        </span>
                      )}
                    </div>

                    {/* Line 4: Slot (dedicated line below Info) + toggle quick actions */}
                    <div className="mt-1.5 flex items-center justify-between gap-2 border-t border-slate-800/70 pt-1.5">
                      <div className="min-w-0 break-all font-mono text-[11px] text-cyan-300">
                        <span className="font-sans font-semibold text-slate-400">Slot: </span>
                        {order.slot || "—"}
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleRow(rowKey);
                        }}
                        aria-label="Mở thao tác nhanh"
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-800/80 px-2 py-0.5 text-[10.5px] font-semibold text-slate-300"
                      >
                        {isCardExpanded ? (
                          <>
                            Thu gọn <ChevronUp className="h-3 w-3" />
                          </>
                        ) : (
                          <>
                            Thao tác <ChevronDown className="h-3 w-3" />
                          </>
                        )}
                      </button>
                    </div>

                    {isCardExpanded && (
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5 border-t border-slate-800/70 pt-2">
                        <div className="text-[10.5px] font-mono text-slate-400">
                          {formatDateDisplay(order.order_date || order.created_at)} →{" "}
                          <span className="text-amber-300">{formatDateDisplay(order.expired_at)}</span>
                        </div>
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          {renderMobileWorkflowButtons(order, isMavn)}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenView(order);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1.5 text-[11px] font-bold text-cyan-300"
                          >
                            <Eye className="h-3 w-3" /> Xem
                          </button>
                          {showActions && (
                            <>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onOpenEdit(order);
                                }}
                                className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1.5 text-[11px] font-bold text-amber-400"
                              >
                                <Edit2 className="h-3 w-3" /> Sửa
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onOpenDelete(order);
                                }}
                                className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1.5 text-[11px] font-bold text-rose-400"
                              >
                                <Trash2 className="h-3 w-3" /> Xóa
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              }

              // Full ("Đủ") Mobile Card Mode
              return (
                <div
                  key={rowKey}
                  className="bg-slate-900/80 p-3.5 rounded-xl border border-slate-800 space-y-2.5 shadow-md"
                >
                  {/* Header: Order Code Badge & Status Badge */}
                  <div className="flex items-center justify-between gap-2 border-b border-slate-800/60 pb-2">
                    <span
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${prefixConfig.badgeBg} ${prefixConfig.badgeText} ${prefixConfig.badgeBorder} font-mono`}
                    >
                      #{order.id_order}
                    </span>
                    <div>{renderStatusBadge(order.status, order.has_partial_payment)}</div>
                  </div>

                  {/* Main Product & Customer Info */}
                  <div className="space-y-1 text-xs">
                    <div className="font-bold text-white text-sm">
                      {displayProduct || order.id_product || "—"}
                    </div>
                    <div className="flex items-center justify-between text-slate-300">
                      <span className="text-slate-400">{isMavn ? "NCC:" : "Khách hàng:"}</span>
                      <span className="font-bold text-cyan-300">
                        {isMavn ? getSupplierDisplayName(order) : order.customer || "Khách Vãng Lai"}
                      </span>
                    </div>
                    {order.contact && (
                      <div className="flex items-center justify-between text-slate-400 text-[11px]">
                        <span>Liên hệ:</span>
                        <span className="truncate max-w-[200px]">{order.contact}</span>
                      </div>
                    )}
                    {order.information_order && (
                      <div className="flex items-start justify-between gap-2 text-slate-400 text-[11px]">
                        <span className="shrink-0">Thông tin:</span>
                        <span className="text-right break-words text-slate-200">{order.information_order}</span>
                      </div>
                    )}
                    {order.slot && (
                      <div className="flex items-center justify-between text-cyan-400 font-mono text-[11px]">
                        <span>Slot:</span>
                        <span>{order.slot}</span>
                      </div>
                    )}
                  </div>

                  {/* Pricing & Expiration */}
                  <div className="pt-2 border-t border-slate-800/60 flex items-center justify-between text-xs">
                    <div>
                      <div className="text-[10.5px] text-slate-400">Thời hạn sử dụng</div>
                      <div className="whitespace-nowrap font-mono text-slate-200 font-medium">
                        {formatDateDisplay(order.order_date || order.created_at)} -{" "}
                        <span className="text-amber-300 font-semibold">{formatDateDisplay(order.expired_at)}</span>
                      </div>
                      {activeTab !== "canceled" && (
                        <div className="mt-1">
                          <span className={`inline-block rounded-md border px-1.5 py-0.5 text-[10px] ${renderRemainingClass(remainingDays)}`}>
                            {renderRemainingLabel(remainingDays)}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="text-right space-y-1">
                      <div>
                        <div className="text-[10.5px] text-slate-400">{isImportTab ? "Giá nhập" : "Giá bán"}</div>
                        <div className={`font-bold font-mono text-sm ${isImportTab ? "text-purple-300" : "text-emerald-400"}`}>
                          {formatMoney(priceValue)}
                        </div>
                      </div>
                      {isImportTab && (
                        <div>
                          <div className="text-[10.5px] text-slate-400">Giá trị còn lại</div>
                          <div className="font-bold text-cyan-300 font-mono text-sm">
                            {formatMoney(calculateImportRemainingValue(order))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Mobile Actions */}
                  <div className="pt-2 border-t border-slate-800/60 flex flex-wrap items-center justify-end gap-1.5">
                    {renderMobileWorkflowButtons(order, isMavn)}
                    <button
                      type="button"
                      onClick={() => onOpenView(order)}
                      className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-cyan-300 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" /> Xem
                    </button>
                    {showActions && (
                      <>
                        <button
                          type="button"
                          onClick={() => onOpenEdit(order)}
                          className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-amber-400 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Edit2 className="w-3.5 h-3.5" /> Sửa
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenDelete(order)}
                          className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-rose-400 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Xóa
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Pagination Footer Chuẩn Master */}
      <div className="p-4 bg-slate-900/90 border-t border-slate-800">
        <TablePagination
          currentPage={page}
          totalPages={totalPages}
          pageSize={pageSize}
          onPageChange={onPageChange}
          onPageSizeChange={onPageSizeChange}
          disabled={loading}
          className="pt-0 border-t-0"
        />
      </div>
    </div>
  );
};
