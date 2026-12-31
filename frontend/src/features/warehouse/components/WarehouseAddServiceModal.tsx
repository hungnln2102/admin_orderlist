import React, { useState, useEffect } from "react";
import {
  PlusCircle,
  Eye,
  EyeOff,
  Calendar,
  KeyRound,
  Mail,
  ShieldCheck,
  FileText,
  Loader2,
  PackageCheck,
  Sparkles,
} from "lucide-react";
import {
  BaseModal,
  CustomSelect,
  DateInputVN,
  FormSection,
  IconPedestal,
  QuickDateAddButtons,
} from "@/shared/components";
import { useNotification } from "@/shared/context/NotificationContext";
import {
  WarehouseAccountItem,
  WarehouseAddServiceFormData,
  ServiceNameCategoryItem,
} from "../types";
import { AVAILABLE_OTP_PROVIDERS } from "../providerConstants";
import { format2FAChunks } from "./warehouseRowUtils";
import { WarehouseTagEditor } from "./WarehouseTagEditor";
import { useWarehouseProviderNames } from "./WarehouseProviderCatalog";

interface WarehouseAddServiceModalProps {
  open: boolean;
  account: WarehouseAccountItem | null;
  catalogItems?: ServiceNameCategoryItem[];
  isSubmitting?: boolean;
  onClose: () => void;
  onSubmit: (formData: WarehouseAddServiceFormData) => Promise<void>;
}

export const WarehouseAddServiceModal: React.FC<WarehouseAddServiceModalProps> = ({
  open,
  account,
  catalogItems = [],
  isSubmitting = false,
  onClose,
  onSubmit,
}) => {
  const providerNames = useWarehouseProviderNames();
  const notify = useNotification();
  const [formData, setFormData] = useState<WarehouseAddServiceFormData>({
    serviceName: "",
    category: "",
    variantTag: "",
    password: "",
    backupEmail: "",
    twoFa: "",
    providerKey: "",
    expiresAt: "",
    note: "",
  });

  const [customServiceName, setCustomServiceName] = useState("");
  const [isCustomService, setIsCustomService] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    if (open) {
      const defaultCatalog =
        catalogItems.length > 0 ? catalogItems[0].name : "Adobe All Apps 12M Slot";
      const foundCat = catalogItems.find((c) => c.name === defaultCatalog);
      setFormData({
        serviceName: defaultCatalog,
        category: foundCat ? foundCat.category : defaultCatalog,
        variantTag: "",
        password: "",
        backupEmail: "",
        twoFa: "",
        providerKey: "",
        expiresAt: "",
        note: "",
      });
      setIsCustomService(false);
      setCustomServiceName("");
      setShowPassword(false);
    }
  }, [open, catalogItems]);

  if (!account) return null;

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const finalServiceName = isCustomService
      ? customServiceName.trim()
      : formData.serviceName.trim();

    if (!finalServiceName) {
      notify.warning("Vui lòng chọn hoặc nhập tên loại dịch vụ!", "Thiếu Thông Tin");
      return;
    }

    await onSubmit({
      ...formData,
      serviceName: finalServiceName,
      category: formData.category || finalServiceName,
    });
  };

  const handleAddDays = (days: number) => {
    const baseDate = formData.expiresAt ? new Date(formData.expiresAt) : new Date();
    const d = isNaN(baseDate.getTime()) ? new Date() : baseDate;
    d.setDate(d.getDate() + days);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    setFormData((prev) => ({ ...prev, expiresAt: `${yyyy}-${mm}-${dd}` }));
  };

  return (
    <BaseModal
      isOpen={open}
      onClose={isSubmitting ? () => undefined : onClose}
      size="4xl"
      title="Thêm Dịch Vụ Mới Vào Tài Khoản"
      subtitle={
        <span className="flex items-center gap-1.5">
          <span>Tài khoản gốc:</span>
          <span className="font-mono font-semibold text-sky-300">
            {account.account}
          </span>
        </span>
      }
      icon={<IconPedestal icon={PlusCircle} accent="sky" size="md" />}
      footer={
        <>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-white/[0.045] hover:bg-white/[0.09] border border-white/10 text-xs font-semibold text-slate-300 transition cursor-pointer disabled:opacity-50"
          >
            Hủy bỏ
          </button>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => void handleSubmit()}
            className="btn-3d-primary px-5 py-2 rounded-xl text-xs inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Đang lưu...</span>
              </>
            ) : (
              <>
                <PlusCircle className="w-3.5 h-3.5" />
                <span>Thêm dịch vụ</span>
              </>
            )}
          </button>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start text-xs">
        {/* CỘT TRÁI: THÔNG TIN BẢO MẬT & ĐĂNG NHẬP */}
        <div className="lg:col-span-6 space-y-4">
          <FormSection
            title="1. Mật khẩu & Bảo mật 2FA"
            icon={<KeyRound className="w-3.5 h-3.5 text-sky-400" />}
          >
            <div>
              <label className="block font-semibold text-slate-300 mb-1.5">
                Mật khẩu dịch vụ
              </label>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  value={formData.password}
                  onChange={(e) =>
                    setFormData({ ...formData, password: e.target.value })
                  }
                  placeholder="Nhập mật khẩu dịch vụ này..."
                  className="input-m2 w-full pl-3.5 pr-10 py-2.5 rounded-xl font-mono text-xs"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white transition cursor-pointer"
                  title={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-300 mb-1.5 flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-sky-400" />
                <span>Email Backup khôi phục</span>
              </label>
              <input
                type="text"
                value={formData.backupEmail}
                onChange={(e) =>
                  setFormData({ ...formData, backupEmail: e.target.value })
                }
                placeholder="email_backup@gmail.com"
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
                value={formData.twoFa}
                onChange={(e) =>
                  setFormData({ ...formData, twoFa: e.target.value })
                }
                placeholder="ví dụ: JBSWY3DPEHPK3PXP"
                className="input-m2 w-full px-3.5 py-2.5 rounded-xl font-mono text-xs"
              />
              {formData.twoFa && (
                <div className="mt-1.5 text-[11px] font-mono text-sky-300 tracking-wider">
                  {format2FAChunks(formData.twoFa)}
                </div>
              )}
            </div>

            <div>
              <label className="block font-semibold text-slate-300 mb-1.5 flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                  <span>Cổng giải mã OTP (Provider)</span>
                </span>
                <span className="text-[10px] text-sky-400 font-mono">Tự động điều phối</span>
              </label>
              <CustomSelect
                value={formData.providerKey || ""}
                accent="cyan"
                size="sm"
                onChange={(val) => setFormData({ ...formData, providerKey: val })}
                options={[
                  { value: "", label: "-- Mặc định (Không gán cổng OTP) --" },
                  ...AVAILABLE_OTP_PROVIDERS.map((provider) => ({
                    value: provider.value,
                    label: providerNames[provider.value] || provider.value,
                  })),
                ]}
              />
            </div>
          </FormSection>
        </div>

        {/* CỘT PHẢI: LOẠI DỊCH VỤ, TAG, HẠN DÙNG & GHI CHÚ */}
        <div className="lg:col-span-6 space-y-4">
          <FormSection
            title="2. Dịch vụ, Tag & Hạn sử dụng"
            icon={<PackageCheck className="w-3.5 h-3.5 text-emerald-400" />}
          >
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="font-semibold text-slate-300">Loại dịch vụ (*)</label>
                <button
                  type="button"
                  onClick={() => setIsCustomService(!isCustomService)}
                  className="text-[11px] text-sky-400 hover:text-sky-300 underline cursor-pointer"
                >
                  {isCustomService ? "Chọn từ danh mục" : "+ Nhập tên khác"}
                </button>
              </div>

              {isCustomService ? (
                <input
                  type="text"
                  value={customServiceName}
                  onChange={(e) => setCustomServiceName(e.target.value)}
                  placeholder="Ví dụ: ChatGPT Plus 1 Slot, Midjourney Pro..."
                  required
                  className="input-m2 w-full px-3.5 py-2.5 rounded-xl text-xs"
                />
              ) : (
                <CustomSelect
                  value={formData.serviceName}
                  accent="cyan"
                  size="sm"
                  onChange={(selectedName) => {
                    const foundCat = catalogItems.find((c) => c.name === selectedName);
                    setFormData({
                      ...formData,
                      serviceName: selectedName,
                      category: foundCat ? foundCat.category : selectedName,
                    });
                  }}
                  options={
                    catalogItems.length > 0
                      ? catalogItems.map((item) => ({
                          value: item.name,
                          label: `${item.name}${item.category ? ` (${item.category})` : ""}`,
                        }))
                      : [
                          { value: "Adobe All Apps 12M Slot", label: "Adobe All Apps 12M Slot" },
                          { value: "Canva Pro Team Slot", label: "Canva Pro Team Slot" },
                          { value: "Netflix Premium 4K Slot", label: "Netflix Premium 4K Slot" },
                          { value: "ChatGPT Plus Shared Slot", label: "ChatGPT Plus Shared Slot" },
                          { value: "Mail", label: "Mail" },
                        ]
                  }
                />
              )}
            </div>

            <WarehouseTagEditor
              key={formData.serviceName}
              productId={catalogItems.find((c) => c.name === formData.serviceName)?.productId}
              onChange={(tagIds) => setFormData((prev) => ({ ...prev, tagIds }))}
            />

            <div>
              <div className="flex items-center justify-between gap-2 flex-wrap mb-1.5">
                <label className="font-semibold text-slate-300 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-sky-400" />
                  <span>Hạn sử dụng</span>
                </label>
                <QuickDateAddButtons
                  onAddDays={handleAddDays}
                  onClear={() => setFormData((prev) => ({ ...prev, expiresAt: "" }))}
                  hasValue={Boolean(formData.expiresAt)}
                />
              </div>
              <DateInputVN
                value={formData.expiresAt}
                onChange={(iso) => setFormData({ ...formData, expiresAt: iso })}
                placeholder="dd/mm/yyyy"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-300 mb-1.5 flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-slate-400" />
                <span>Ghi chú dịch vụ</span>
              </label>
              <textarea
                rows={2}
                value={formData.note}
                onChange={(e) => setFormData({ ...formData, note: e.target.value })}
                placeholder="Ghi chú về nguồn gốc, chi tiết gói hoặc tài khoản này..."
                className="input-m2 w-full px-3.5 py-2 rounded-xl text-xs resize-none"
              />
            </div>
          </FormSection>
        </div>
      </form>
    </BaseModal>
  );
};
