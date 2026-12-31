import React from "react";
import { AlertTriangle, Trash2, Clock } from "lucide-react";
import { BaseModal } from "@/shared/components";
import { Order, isPurchaseOrder } from "../types";
import { getOrderPrefixConfig, ORDER_PREFIX } from "../constants/orderPrefix";
import { ORDER_STATUS, ORDER_STATUS_LABELS, getOrderStatusLabel } from "../constants/orderStatus";

interface OrderDeleteModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirmDelete: () => void;
  order: Order | null;
}

export const OrderDeleteModal: React.FC<OrderDeleteModalProps> = ({
  isOpen,
  onClose,
  onConfirmDelete,
  order,
}) => {
  if (!isOpen || !order) return null;

  const prefixConfig = getOrderPrefixConfig(isPurchaseOrder(order) ? ORDER_PREFIX.MAVN : order.id_order);
  const statusLabel = getOrderStatusLabel(order.status);

  const isRenewRequired = order.status === ORDER_STATUS.RENEW_REQUIRED || order.status === "Cần Gia Hạn";
  const isPaid = order.status === ORDER_STATUS.PAID || order.status === "Đã Thanh Toán";

  return (
    <BaseModal
      isOpen={isOpen}
      onClose={onClose}
      size="md"
      title={isRenewRequired ? "Chuyển sang hết hạn" : isPaid ? "Xác nhận hủy đơn" : "Xác nhận xóa đơn"}
      subtitle="Kiểm tra cẩn thận trước khi xác nhận"
      icon={
        <div
          className="icon-3d-pedestal w-9 h-9 rounded-[11px]"
          style={
            isRenewRequired
              ? ({
                  background: "linear-gradient(145deg, #FBBF24 0%, #F59E0B 55%, #D97706 100%)",
                  color: "#291502",
                  "--ic-lip": "#92400E",
                  "--ic-shadow": "rgba(245, 158, 11, 0.38)",
                } as React.CSSProperties)
              : ({
                  background: "linear-gradient(145deg, #FB7185 0%, #E11D48 55%, #BE123C 100%)",
                  color: "#ffffff",
                  "--ic-lip": "#881337",
                  "--ic-shadow": "rgba(225, 29, 72, 0.40)",
                } as React.CSSProperties)
          }
        >
          {isRenewRequired ? <Clock className="w-4 h-4 stroke-[2]" /> : <AlertTriangle className="w-4 h-4 stroke-[2]" />}
        </div>
      }
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="sub-block-3d px-4 py-2 text-slate-300 hover:text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer"
          >
            Hủy bỏ
          </button>
          <button
            type="button"
            onClick={onConfirmDelete}
            className={`px-5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 active:scale-[0.97] ${
              isRenewRequired
                ? "bg-gradient-to-b from-amber-400 via-amber-500 to-amber-600 text-amber-950 shadow-[0_3px_0_#78350F,0_8px_18px_-6px_rgba(245,158,11,0.42)] hover:brightness-105"
                : "bg-gradient-to-b from-rose-500 via-rose-600 to-rose-700 text-white shadow-[0_3px_0_#881337,0_8px_18px_-6px_rgba(225,29,72,0.45)] hover:brightness-105"
            }`}
          >
            {isRenewRequired ? <Clock className="w-3.5 h-3.5" /> : <Trash2 className="w-3.5 h-3.5" />}
            {isRenewRequired ? "Chuyển sang hết hạn" : isPaid ? "Xác nhận hủy đơn" : "Xác nhận xóa"}
          </button>
        </>
      }
    >
      <div className="space-y-4 text-xs">
        <div className="sub-block-3d p-3.5 rounded-xl space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-400">Mã đơn hàng:</span>
            <span
              className={`px-2.5 py-0.5 rounded-md text-xs font-bold border ${prefixConfig.badgeBg} ${prefixConfig.badgeText} ${prefixConfig.badgeBorder} font-mono`}
            >
              #{order.id_order}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-400">Khách hàng:</span>
            <span className="font-bold text-white">{order.customer || "Khách Vãng Lai"}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-400">Tổng tiền đơn:</span>
            <span className="font-bold text-emerald-300 font-mono tabular-nums">
              {new Intl.NumberFormat("vi-VN").format(Number(order.price || 0))} ₫
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-400">Trạng thái hiện tại:</span>
            <span className="font-bold text-amber-300">{statusLabel}</span>
          </div>
        </div>

        {/* Action Explanation Box */}
        {isRenewRequired ? (
          <div className="p-3.5 rounded-xl border text-slate-300 leading-relaxed space-y-1 bg-amber-500/10 border-amber-500/25">
            <p>
              Đơn hàng đang ở trạng thái <strong>Cần Gia Hạn</strong>. Thao tác này sẽ chuyển đơn hàng vào danh sách{" "}
              <strong className="text-amber-300 font-bold">"{ORDER_STATUS_LABELS[ORDER_STATUS.EXPIRED]}"</strong>.
            </p>
            <p className="text-[11px] text-amber-300/80">
              Dữ liệu tài khoản, mật khẩu của khách hàng vẫn được lưu giữ an toàn tuyệt đối.
            </p>
          </div>
        ) : isPaid ? (
          <div className="p-3.5 rounded-xl border text-slate-300 leading-relaxed space-y-1 bg-rose-500/10 border-rose-500/25">
            <p>
              Đơn hàng đã thanh toán. Thao tác này sẽ chuyển trạng thái đơn hàng thành{" "}
              <strong className="text-rose-300 font-bold">"{ORDER_STATUS_LABELS[ORDER_STATUS.CANCELED]}"</strong> (tab Hoàn Tiền).
            </p>
            <p className="text-[11px] text-rose-300/80">
              Hệ thống sẽ tự động tạo credit note hoàn tiền cho khách theo số ngày sử dụng còn lại.
            </p>
          </div>
        ) : (
          <div className="p-3.5 rounded-xl border text-slate-300 leading-relaxed space-y-1 bg-rose-500/10 border-rose-500/25">
            <p>
              Đơn hàng chưa thanh toán. Nếu có mã kích hoạt chưa sử dụng, mã đó cũng sẽ bị xóa. Thao tác này sẽ{" "}
              <strong className="text-rose-300 font-bold">xóa vĩnh viễn</strong> đơn hàng nháp #{order.id_order} khỏi hệ thống.
            </p>
          </div>
        )}
      </div>
    </BaseModal>
  );
};
