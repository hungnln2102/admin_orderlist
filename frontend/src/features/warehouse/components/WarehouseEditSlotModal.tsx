import React, { useState, useEffect, useMemo } from "react";
import {
  Pencil,
  Eye,
  EyeOff,
  Calendar,
  KeyRound,
  Mail,
  ShieldCheck,
  FileText,
  Loader2,
  Tag,
} from "lucide-react";
import {
  BaseModal,
  CopyButton,
  DateInputVN,
  FormSection,
  IconPedestal,
  QuickDateAddButtons,
} from "@/shared/components";
import {
  ServiceNameCategoryItem,
  WarehouseAccountItem,
  WarehouseServiceSlot,
  WarehouseSlotEditFormData,
} from "../types";
import { AVAILABLE_OTP_PROVIDERS } from "../providerConstants";
import { format2FAChunks, getServiceBrandStyle } from "./warehouseRowUtils";
import { WarehouseTagEditor } from "./WarehouseTagEditor";
import { useWarehouseProviderNames } from "./WarehouseProviderCatalog";
import { SlotProviderControls } from "./SlotProviderControls";

interface WarehouseEditSlotModalProps {
  open: boolean;
  account: WarehouseAccountItem | null;
  slot: WarehouseServiceSlot | null;
  catalogItems?: ServiceNameCategoryItem[];
  isSubmitting?: boolean;
  onClose: () => void;
  onSubmit: (formData: WarehouseSlotEditFormData) => Promise<void>;
}

export const WarehouseEditSlotModal: React.FC<WarehouseEditSlotModalProps> = ({
  open,
  account,
  slot,
  catalogItems = [],
  isSubmitting = false,
  onClose,
  onSubmit,
}) => {
  const providerNames = useWarehouseProviderNames();
  const [formData, setFormData] = useState<WarehouseSlotEditFormData>({
    accountUsername: "",
    serviceName: "",
    profileName: "",
    variantTag: "",
    password: "",
    backupEmail: "",
    twoFa: "",
    otpType: "",
    providerKey: "",
    expiresAt: "",
    note: "",
    saveTagToCatalog: false,
  });

  const [saveTagToCatalog, setSaveTagToCatalog] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [apiMapping, setApiMapping] = useState<{
    byDisplayName: Record<string, any[]>;
    byPackageName: Record<string, any[]>;
    allApis: any[];
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    fetch("/api/system/product-apis/mapping")
      .then((res) => res.json())
      .then((data) => {
        if (data.success) setApiMapping(data);
      })
      .catch((err) =>
        console.error("[WarehouseEditSlotModal] Lỗi nạp mapping API:", err)
      );
  }, [open]);

  useEffect(() => {
    if (open && slot && account) {
      let initialExpires = slot.raw_expires_at || "";
      if (!initialExpires && slot.expires_at) {
        const parts = slot.expires_at.split("/");
        if (parts.length === 3) {
          initialExpires = `${parts[2]}-${parts[1].padStart(2, "0")}-${parts[0].padStart(2, "0")}`;
        }
      }

      setFormData({
        accountUsername: account.account || "",
        serviceName: slot.display_name || slot.category || "Dịch vụ",
        profileName: slot.profile_name || "",
        variantTag: slot.variant_tag || "",
        password: slot.password || "",
        backupEmail: slot.backup_email || "",
        twoFa: slot.two_fa || "",
        otpType: slot.provider_key || slot.otp_type || "",
        providerKey: slot.provider_key || slot.otp_type || "",
        otpEnabled: slot.otp_enabled ?? undefined,
        statusCheckEnabled: slot.status_check_enabled ?? undefined,
        statusProviderKey: slot.status_provider_key || "",
        expiresAt: initialExpires,
        note: slot.note || "",
        saveTagToCatalog: false,
      });
      setSaveTagToCatalog(false);
      setShowPassword(false);
    }
  }, [open, account, slot]);

  const matchingCatalog = useMemo(() => {
    if (!slot || !catalogItems?.length) return null;
    const slotName = String(slot.display_name || slot.category || "")
      .trim()
      .toLowerCase();
    return (
      catalogItems.find(
        (c) =>
          c.name.trim().toLowerCase() === slotName ||
          (slot.category &&
            c.category.trim().toLowerCase() === slot.category.trim().toLowerCase())
      ) || null
    );
  }, [slot, catalogItems]);

  const availableOtpApis = useMemo(() => {
    if (!apiMapping || !slot) return [];
    const name = String(slot.display_name || slot.category || "")
      .trim()
      .toLowerCase();
    if (name && apiMapping.byDisplayName?.[name]?.length) {
      return apiMapping.byDisplayName[name];
    }
    for (const [pkgName, apis] of Object.entries(apiMapping.byPackageName || {})) {
      if (apis.length > 0 && name.includes(pkgName)) {
        return apis;
      }
    }
    return apiMapping.allApis || [];
  }, [apiMapping, slot]);

  const combinedProviders = useMemo(() => {
    const list: Array<{ value: string; label: string }> = [];
    const seen = new Set<string>();

    availableOtpApis.forEach((api: any) => {
      const key = api.service_key || api.key;
      if (key && !seen.has(key)) {
        seen.add(key);
        list.push({ value: key, label: providerNames[key] || key });
      }
    });

    AVAILABLE_OTP_PROVIDERS.forEach((prov) => {
      if (!seen.has(prov.value)) {
        seen.add(prov.value);
        list.push({ value: prov.value, label: providerNames[prov.value] || prov.value });
      }
    });

    return list;
  }, [availableOtpApis, providerNames]);

  if (!slot || !account) return null;

  const brand = getServiceBrandStyle(
    slot.display_name || slot.category,
    slot.status === "AVAILABLE"
  );

  const handleAddDays = (days: number) => {
    const baseDate = formData.expiresAt ? new Date(formData.expiresAt) : new Date();
    const d = isNaN(baseDate.getTime()) ? new Date() : baseDate;
    d.setDate(d.getDate() + days);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    setFormData((prev) => ({ ...prev, expiresAt: `${yyyy}-${mm}-${dd}` }));
  };

  const handleClearExpiry = () => {
    setFormData((prev) => ({ ...prev, expiresAt: "" }));
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    await onSubmit({
      ...formData,
      saveTagToCatalog,
    });
  };

  return (
    <BaseModal
      isOpen={open}
      onClose={isSubmitting ? () => undefined : onClose}
      size="5xl"
      title={
        <div className="flex items-center gap-2 flex-wrap">
          <span>Chỉnh Sửa Dịch Vụ Kho</span>
          <span
            className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-md border ${brand.badgeClass}`}
          >
            {formData.serviceName}
          </span>
        </div>
      }
      subtitle={
        <span className="font-mono">
          Tài khoản gốc: <span className="text-sky-300 font-semibold">{account.account}</span>
        </span>
      }
      icon={<IconPedestal icon={Pencil} accent="amber" size="md" />}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-white/[0.045] hover:bg-white/[0.09] border border-white/10 text-slate-300 transition cursor-pointer disabled:opacity-50"
          >
            Hủy bỏ
          </button>
          <button
            type="button"
            onClick={() => void handleSubmit()}
            disabled={isSubmitting}
            className="btn-3d-primary inline-flex items-center gap-2 px-5 py-2 rounded-xl text-xs cursor-pointer disabled:opacity-50"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Đang lưu...</span>
              </>
            ) : (
              <>
                <Pencil className="w-3.5 h-3.5" />
                <span>Lưu thay đổi</span>
              </>
            )}
          </button>
        </>
      }
    >
      <form
        onSubmit={handleSubmit}
        className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start text-xs"
      >
        {/* CỘT TRÁI (6/12): THÔNG TIN ĐĂNG NHẬP & BẢO MẬT 2FA / OTP */}
        <div className="lg:col-span-6 space-y-4">
          <FormSection
            title="1. Thông tin đăng nhập tài khoản"
            icon={<Mail className="w-3.5 h-3.5 text-sky-400" />}
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block font-semibold text-slate-300 mb-1.5 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-sky-400" />
                    <span>Email (Username)</span>
                  </span>
                  {formData.accountUsername && (
                    <CopyButton
                      text={formData.accountUsername}
                      copiedLabel=""
                      itemKey="user"
                      size="xs"
                      variant="ghost"
                    />
                  )}
                </label>
                <input
                  type="text"
                  value={formData.accountUsername}
                  onChange={(e) =>
                    setFormData({ ...formData, accountUsername: e.target.value })
                  }
                  className="input-m2 w-full px-3.5 py-2.5 rounded-xl font-mono text-xs"
                  placeholder="ví dụ: user@gmail.com"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-300 mb-1.5 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5 text-amber-400" />
                    <span>Mật khẩu dịch vụ</span>
                  </span>
                  {formData.password && (
                    <CopyButton
                      text={formData.password}
                      label="Sao chép"
                      copiedLabel="Đã sao chép"
                      itemKey="pass"
                      size="xs"
                      variant="ghost"
                    />
                  )}
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? "text" : "password"}
                    value={formData.password}
                    onChange={(e) =>
                      setFormData({ ...formData, password: e.target.value })
                    }
                    placeholder="Nhập mật khẩu..."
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
            </div>
          </FormSection>

          <FormSection
            title="2. Bảo mật 2FA & Cổng điều phối OTP"
            icon={<ShieldCheck className="w-3.5 h-3.5 text-sky-400" />}
            badge={
              availableOtpApis.length > 0 && (
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-sky-500/15 border border-sky-400/30 text-sky-300 font-medium tabular-nums">
                  {availableOtpApis.length} cổng khả dụng
                </span>
              )
            }
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <SlotProviderControls
                label="Lấy OTP"
                enabled={formData.otpEnabled ?? true}
                provider={formData.providerKey || ""}
                providers={combinedProviders}
                onToggle={(enabled) => setFormData({ ...formData, otpEnabled: enabled })}
                onProviderChange={(key) => setFormData({ ...formData, providerKey: key })}
              />
              <SlotProviderControls
                label="Kiểm tra trạng thái"
                enabled={formData.statusCheckEnabled ?? true}
                provider={formData.statusProviderKey || ""}
                status
                onToggle={(enabled) =>
                  setFormData({ ...formData, statusCheckEnabled: enabled })
                }
                onProviderChange={(key) =>
                  setFormData({ ...formData, statusProviderKey: key })
                }
              />
            </div>

            {/adobe/i.test(`${slot.display_name} ${slot.category}`) && (
              <div>
                <label
                  htmlFor="warehouse-slot-profile-name"
                  className="block font-semibold text-slate-300 mb-1.5"
                >
                  Tên profile Adobe
                </label>
                <input
                  id="warehouse-slot-profile-name"
                  type="text"
                  maxLength={255}
                  value={formData.profileName || ""}
                  onChange={(e) =>
                    setFormData({ ...formData, profileName: e.target.value })
                  }
                  placeholder="Tên profile khách cần chọn khi đăng nhập Adobe"
                  className="input-m2 w-full px-3.5 py-2.5 rounded-xl text-xs"
                />
              </div>
            )}

            <div>
              <label className="block font-semibold text-slate-300 mb-1.5 flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-sky-400" />
                  <span>Email Backup khôi phục</span>
                </span>
                {formData.backupEmail && (
                  <CopyButton
                    text={formData.backupEmail}
                    copiedLabel=""
                    itemKey="backup"
                    size="xs"
                    variant="ghost"
                  />
                )}
              </label>
              <input
                type="text"
                value={formData.backupEmail}
                onChange={(e) =>
                  setFormData({ ...formData, backupEmail: e.target.value })
                }
                placeholder="ví dụ: recovery@domain.com"
                className="input-m2 w-full px-3.5 py-2.5 rounded-xl font-mono text-xs"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-300 mb-1.5 flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-sky-400" />
                  <span>Mã 2FA Secret Key (Base32)</span>
                </span>
                {formData.twoFa && (
                  <CopyButton
                    text={formData.twoFa}
                    label="Sao chép mã 2FA"
                    copiedLabel="Đã sao chép"
                    itemKey="2fa"
                    size="xs"
                    variant="ghost"
                  />
                )}
              </label>
              <input
                type="text"
                value={formData.twoFa}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    twoFa: e.target.value.replace(/\s+/g, ""),
                  })
                }
                placeholder="ví dụ: JBSWY3DPEHPK3PXP"
                className="input-m2 w-full px-3.5 py-2.5 rounded-xl font-mono text-xs"
              />
              {formData.twoFa && (
                <div className="mt-2 px-3 py-2 rounded-xl bg-[#091120]/85 border border-sky-400/20 flex items-center gap-2 font-mono text-xs text-sky-300 tracking-wider overflow-x-auto">
                  <span className="text-[10px] text-slate-500 uppercase tracking-normal shrink-0">
                    Định dạng khối:
                  </span>
                  <span className="font-semibold select-all">
                    {format2FAChunks(formData.twoFa)}
                  </span>
                </div>
              )}
            </div>
          </FormSection>
        </div>

        {/* CỘT PHẢI (6/12): TAG GÓI, HẠN DÙNG & GHI CHÚ */}
        <div className="lg:col-span-6 space-y-4">
          <FormSection
            title="3. Tag biến thể gói"
            icon={<Tag className="w-3.5 h-3.5 text-emerald-400" />}
          >
            <WarehouseTagEditor
              sourceId={slot.id}
              productId={matchingCatalog?.productId}
              onChange={(tagIds) => setFormData((prev) => ({ ...prev, tagIds }))}
            />
          </FormSection>

          <FormSection
            title="4. Hạn sử dụng & Ghi chú"
            icon={<Calendar className="w-3.5 h-3.5 text-sky-400" />}
          >
            <div>
              <div className="flex items-center justify-between mb-1.5 flex-wrap gap-1.5">
                <label className="font-semibold text-slate-300">
                  Ngày hết hạn dịch vụ
                </label>
                <QuickDateAddButtons
                  onAddDays={handleAddDays}
                  onClear={handleClearExpiry}
                  hasValue={!!formData.expiresAt}
                />
              </div>
              <DateInputVN
                value={formData.expiresAt}
                onChange={(isoDate) =>
                  setFormData({ ...formData, expiresAt: isoDate })
                }
                placeholder="dd/mm/yyyy"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-300 mb-1.5 flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-slate-400" />
                <span>Ghi chú dịch vụ</span>
              </label>
              <textarea
                rows={3}
                value={formData.note}
                onChange={(e) => setFormData({ ...formData, note: e.target.value })}
                placeholder="Nhập ghi chú cho tài khoản này..."
                className="input-m2 w-full px-3.5 py-2.5 rounded-xl text-xs resize-none"
              />
            </div>
          </FormSection>
        </div>
      </form>
    </BaseModal>
  );
};
