import React, { useState } from "react";
import {
  Archive,
  RefreshCw,
  CheckCircle2,
  Boxes,
  Link2,
  HardDrive,
  UserCheck,
  ShieldCheck,
  PackageCheck,
  Mail,
  KeyRound,
  Calendar,
} from "lucide-react";
import {
  BaseModal,
  CustomSelect,
  DateInputVN,
  FormSection,
  IconPedestal,
  QuickDateAddButtons,
  ToggleSwitch,
} from "@/shared/components";
import {
  WarehouseAccountFormData,
  ServiceNameCategoryItem,
  WarehouseAccountItem,
} from "../types";
import { useNotification } from "@/shared/context/NotificationContext";
import { WarehouseTagEditor } from "./WarehouseTagEditor";
import { SlotProviderControls } from "./SlotProviderControls";

interface WarehouseCreateModalProps {
  open: boolean;
  formData: WarehouseAccountFormData;
  catalogItems?: ServiceNameCategoryItem[];
  existingAccounts?: WarehouseAccountItem[];
  onClose: () => void;
  onFormChange: (data: WarehouseAccountFormData) => void;
  onSubmit: () => void;
}

export const WarehouseCreateModal: React.FC<WarehouseCreateModalProps> = ({
  open,
  formData,
  catalogItems = [],
  existingAccounts = [],
  onClose,
  onFormChange,
  onSubmit,
}) => {
  const notify = useNotification();
  const [syncing, setSyncing] = useState(false);
  const [syncInfo, setSyncInfo] = useState<string | null>(null);

  const productNames = [...new Set(catalogItems.map((item) => item.name))];

  const handleAddDays = (days: number) => {
    const baseDate = formData.expiresAt ? new Date(formData.expiresAt) : new Date();
    const d = isNaN(baseDate.getTime()) ? new Date() : baseDate;
    d.setDate(d.getDate() + days);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    onFormChange({ ...formData, expiresAt: `${yyyy}-${mm}-${dd}` });
  };

  // Đồng bộ ngày hết hạn từ đơn nhập MAVN theo email (TUYỆT ĐỐI KHÔNG LƯU id_order)
  const handleSyncOrderDate = async () => {
    const emailToSearch = String(formData.account || "").trim();
    if (!emailToSearch) {
      notify.warning("Vui lòng nhập Email tài khoản kho trước khi đồng bộ!", "Thiếu Email");
      return;
    }

    try {
      setSyncing(true);
      setSyncInfo(null);
      const res = await fetch(
        `/api/warehouse/sync-order-date?email=${encodeURIComponent(emailToSearch)}`
      );
      const json = await res.json();

      if (!res.ok || !json.found) {
        notify.warning(
          json.message || "Không tìm thấy đơn hàng nhập MAVN nào chứa email này.",
          "Chưa Khớp Đơn"
        );
        return;
      }

      if (json.expiredAt) {
        onFormChange({
          ...formData,
          expiresAt: json.expiredAt,
        });
        setSyncInfo(`Đơn nhập #${json.orderCode} (Hạn: ${json.expiredAt})`);
        notify.success(
          `Đã tự động điền ngày hết hạn: ${json.expiredAt}`,
          "Đồng Bộ Thành Công"
        );
      }
    } catch (err: any) {
      console.error("[WarehouseCreateModal] Lỗi đồng bộ ngày:", err);
      notify.error(err.message || "Lỗi máy chủ khi tra cứu ngày đơn nhập", "Thất Bại");
    } finally {
      setSyncing(false);
    }
  };

  const isSubmitDisabled =
    !formData.serviceName ||
    (productNames.length > 0 && !productNames.includes(formData.serviceName));

  return (
    <BaseModal
      isOpen={open}
      onClose={onClose}
      size="5xl"
      title="Thêm Tài Khoản Kho Mới"
      subtitle="Nhập thông tin tài khoản kho, cấu hình cổng giải OTP và thiết lập gói liên kết tự động"
      icon={<IconPedestal icon={Archive} accent="sky" size="md" />}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-white/[0.045] hover:bg-white/[0.09] border border-white/10 text-slate-300 transition cursor-pointer"
          >
            Hủy bỏ
          </button>
          <button
            type="button"
            onClick={onSubmit}
            disabled={isSubmitDisabled}
            className="btn-3d-primary px-5 py-2 rounded-xl text-xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Lưu tài khoản
          </button>
        </>
      }
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start text-xs">
        {/* CỘT TRÁI (6/12): THÔNG TIN ĐĂNG NHẬP & BẢO MẬT OTP */}
        <div className="lg:col-span-6 space-y-4">
          <FormSection
            title="1. Thông tin tài khoản kho"
            icon={<Mail className="w-3.5 h-3.5 text-sky-400" />}
            badge={
              syncInfo && (
                <span className="text-[11px] text-emerald-300 font-mono font-medium inline-flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" />
                  <span>{syncInfo}</span>
                </span>
              )
            }
          >
            <div>
              <label className="block font-semibold text-slate-300 mb-1.5">
                Email Tài Khoản Kho (*)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Ví dụ: fs.context.5381@colegiomontealto.us"
                  value={formData.account}
                  onChange={(e) => {
                    onFormChange({ ...formData, account: e.target.value });
                    if (syncInfo) setSyncInfo(null);
                  }}
                  className="input-m2 flex-1 px-3.5 py-2.5 rounded-xl font-mono text-xs"
                />
                <button
                  type="button"
                  onClick={handleSyncOrderDate}
                  disabled={syncing || !String(formData.account || "").trim()}
                  className="px-3.5 py-2.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/30 text-sky-200 font-semibold text-xs inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50 cursor-pointer transition shrink-0"
                  title="Dò tìm đơn hàng nhập MAVN trong hệ thống để tự động điền ngày hết hạn"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />
                  <span>{syncing ? "Đang dò..." : "Đồng bộ MAVN"}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block font-semibold text-slate-300 mb-1.5 flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-amber-400" />
                  <span>Mật khẩu</span>
                </label>
                <input
                  type="text"
                  placeholder="Nhập mật khẩu..."
                  value={formData.password}
                  onChange={(e) => onFormChange({ ...formData, password: e.target.value })}
                  className="input-m2 w-full px-3.5 py-2.5 rounded-xl font-mono text-xs"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-300 mb-1.5 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-sky-400" />
                  <span>Mã 2FA Secret Key</span>
                </label>
                <input
                  type="text"
                  placeholder="Mã 2FA (nếu có)..."
                  value={formData.twoFa}
                  onChange={(e) => onFormChange({ ...formData, twoFa: e.target.value })}
                  className="input-m2 w-full px-3.5 py-2.5 rounded-xl font-mono text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block font-semibold text-slate-300 mb-1.5 flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-sky-400" />
                  <span>Email Backup</span>
                </label>
                <input
                  type="text"
                  placeholder="Email khôi phục..."
                  value={formData.backupEmail}
                  onChange={(e) =>
                    onFormChange({ ...formData, backupEmail: e.target.value })
                  }
                  className="input-m2 w-full px-3.5 py-2.5 rounded-xl font-mono text-xs"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-1 mb-1.5">
                  <label className="font-semibold text-slate-300 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-sky-400" />
                    <span>Ngày hết hạn</span>
                  </label>
                  <QuickDateAddButtons
                    onAddDays={handleAddDays}
                    onClear={() => onFormChange({ ...formData, expiresAt: "" })}
                    hasValue={Boolean(formData.expiresAt)}
                  />
                </div>
                <DateInputVN
                  placeholder="dd/mm/yyyy"
                  value={formData.expiresAt}
                  onChange={(expiresAt) => onFormChange({ ...formData, expiresAt })}
                />
              </div>
            </div>
          </FormSection>

          <FormSection
            title="2. Bảo mật & Cổng điều phối OTP"
            icon={<ShieldCheck className="w-3.5 h-3.5 text-sky-400" />}
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <SlotProviderControls
                label="Lấy OTP"
                enabled={formData.otpEnabled ?? false}
                provider={formData.providerKey || ""}
                onToggle={(enabled) => onFormChange({ ...formData, otpEnabled: enabled })}
                onProviderChange={(key) => onFormChange({ ...formData, providerKey: key })}
              />
              <SlotProviderControls
                label="Kiểm tra trạng thái"
                enabled={formData.statusCheckEnabled ?? false}
                provider={formData.statusProviderKey || ""}
                status
                onToggle={(enabled) =>
                  onFormChange({ ...formData, statusCheckEnabled: enabled })
                }
                onProviderChange={(key) =>
                  onFormChange({ ...formData, statusProviderKey: key })
                }
              />
            </div>
          </FormSection>
        </div>

        {/* CỘT PHẢI (6/12): SẢN PHẨM, TAG & TẠO GÓI KHO LIÊN KẾT */}
        <div className="lg:col-span-6 space-y-4">
          <FormSection
            title="3. Phân loại sản phẩm & Tag"
            icon={<PackageCheck className="w-3.5 h-3.5 text-emerald-400" />}
          >
            <div>
              <label
                htmlFor="warehouse-create-product"
                className="block font-semibold text-slate-300 mb-1.5"
              >
                Sản phẩm (*)
              </label>
              <CustomSelect
                ariaLabel="Sản phẩm"
                value={formData.serviceName}
                placeholder="Chọn sản phẩm"
                accent="cyan"
                size="sm"
                onChange={(selectedName) => {
                  onFormChange({
                    ...formData,
                    serviceName: selectedName,
                    category: selectedName,
                    variantTag: "",
                  });
                }}
                options={productNames.map((name) => ({ value: name, label: name }))}
              />
            </div>

            <WarehouseTagEditor
              key={formData.serviceName}
              productId={
                catalogItems.find((c) => c.name === formData.serviceName)?.productId
              }
              onChange={(tagIds) => onFormChange({ ...formData, tagIds })}
            />
          </FormSection>

          <FormSection
            title="4. Gói kho & Tài khoản liên kết"
            icon={<Boxes className="w-3.5 h-3.5 text-sky-400" />}
          >
            <div className="flex items-center justify-between p-3 rounded-xl bg-[#091120]/80 border border-white/[0.06]">
              <div>
                <span className="text-xs font-bold text-white block">
                  Tạo Gói Kho Cho Tài Khoản Này
                </span>
                <span className="text-[11px] text-slate-400 block mt-0.5">
                  Tự động đưa tài khoản vào Kho Gói Sản Phẩm với các slot tương ứng
                </span>
              </div>

              <ToggleSwitch
                checked={!!formData.createPackage}
                onChange={(checked) =>
                  onFormChange({ ...formData, createPackage: checked })
                }
                variant="cyan"
                size="lg"
              />
            </div>

            {formData.createPackage && (
              <div className="p-3.5 rounded-xl bg-[#091120]/85 border border-sky-400/25 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Link2 className="w-4 h-4 text-sky-400 shrink-0" />
                    <div>
                      <span className="text-xs font-bold text-sky-200 block">
                        Cần tài khoản liên kết cùng gói này không?
                      </span>
                      <span className="text-[10px] text-slate-400 block">
                        Áp dụng cho gói cần gắn thêm tài khoản dung lượng hoặc tài khoản chính
                      </span>
                    </div>
                  </div>

                  <ToggleSwitch
                    checked={!!formData.hasLinkedAccount}
                    onChange={(checked) =>
                      onFormChange({
                        ...formData,
                        hasLinkedAccount: checked,
                        linkedAccountRole: formData.linkedAccountRole || "storage",
                      })
                    }
                    variant="cyan"
                    size="md"
                  />
                </div>

                {formData.hasLinkedAccount && (
                  <div className="space-y-3 pt-3 border-t border-white/[0.07]">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-300 uppercase tracking-wider mb-1.5">
                        Vai trò của tài khoản liên kết (*)
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            onFormChange({ ...formData, linkedAccountRole: "storage" })
                          }
                          className={`p-2.5 rounded-xl border text-left cursor-pointer transition ${
                            formData.linkedAccountRole !== "main"
                              ? "bg-sky-500/15 border-sky-400/45 text-sky-200"
                              : "bg-slate-900/70 border-white/10 text-slate-400 hover:text-white"
                          }`}
                        >
                          <div className="flex items-center gap-1.5 mb-0.5">
                            <HardDrive className="w-3.5 h-3.5 text-sky-400" />
                            <span className="font-bold">TK Dung Lượng</span>
                          </div>
                          <span className="text-[10px] text-slate-400 block leading-tight">
                            Tài khoản mới tạo là TK chính; TK liên kết là dung lượng
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            onFormChange({ ...formData, linkedAccountRole: "main" })
                          }
                          className={`p-2.5 rounded-xl border text-left cursor-pointer transition ${
                            formData.linkedAccountRole === "main"
                              ? "bg-sky-500/15 border-sky-400/45 text-sky-200"
                              : "bg-slate-900/70 border-white/10 text-slate-400 hover:text-white"
                          }`}
                        >
                          <div className="flex items-center gap-1.5 mb-0.5">
                            <UserCheck className="w-3.5 h-3.5 text-sky-400" />
                            <span className="font-bold">TK Chính</span>
                          </div>
                          <span className="text-[10px] text-slate-400 block leading-tight">
                            TK liên kết từ kho là TK chính; TK mới tạo là dung lượng/phụ
                          </span>
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-300 uppercase tracking-wider mb-1">
                        Chọn tài khoản từ kho tồn (*)
                      </label>
                      <CustomSelect
                        ariaLabel="Chọn Tài Khoản Từ Kho Tồn"
                        value={
                          formData.linkedAccountId ? String(formData.linkedAccountId) : ""
                        }
                        placeholder="-- Bấm để chọn tài khoản tồn kho --"
                        accent="cyan"
                        size="sm"
                        searchable
                        onChange={(val) =>
                          onFormChange({
                            ...formData,
                            linkedAccountId: val ? Number(val) : null,
                          })
                        }
                        options={[
                          { value: "", label: "-- Bấm để chọn tài khoản tồn kho --" },
                          ...existingAccounts
                            .filter(
                              (acc) =>
                                acc.account.toLowerCase() !==
                                String(formData.account || "").toLowerCase().trim()
                            )
                            .map((acc) => ({
                              value: String(acc.id),
                              label: `${acc.account} (${
                                acc.services.map((s) => s.display_name).join(", ") ||
                                "Chưa có DV"
                              })`,
                            })),
                        ]}
                      />
                    </div>

                    <p className="text-[11px] text-slate-400">
                      Dung lượng tự nhận từ tag tài nguyên trên dịch vụ nguồn đã chọn.
                    </p>
                  </div>
                )}
              </div>
            )}
          </FormSection>
        </div>
      </div>
    </BaseModal>
  );
};
