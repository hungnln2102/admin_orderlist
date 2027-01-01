import React, { useState, useEffect } from "react";
import {
  Package,
  X,
  Database,
  HardDrive,
  Layers,
  Users,
  DollarSign,
  Calendar,
  FileText,
  Check,
  Link2,
  Hash,
  Cpu,
} from "lucide-react";
import { CurrencyInputVN, CustomSelect, DateInputVN, SearchableCombobox, ToggleSwitch } from "@/shared/components";
import { externalApiClient } from "@/features/external-api/api/externalApiClient";
import type { Provider } from "@/features/external-api/hooks/useExternalApiConfig";
import type { PortalSlotItem } from "@/features/external-api/types";
import { PackageItem, PackageFormData, PackageCategory } from "../types";
import { warehouseRequest, WarehouseTag } from "@/features/warehouse/api/warehouseResources";

interface PackageCreateEditModalProps {
  open: boolean;
  editingItem: PackageItem | null;
  selectedCategory: string;
  categoriesList?: PackageCategory[];
  warehouseAccounts?: string[];
  formData: PackageFormData;
  onClose: () => void;
  onFormChange: (data: PackageFormData) => void;
  onSubmit: (e: React.FormEvent, providerBySlot?: Record<string, string>) => void;
}

export const PackageCreateEditModal: React.FC<PackageCreateEditModalProps> = ({
  open,
  editingItem,
  selectedCategory,
  categoriesList = [],
  warehouseAccounts = [],
  formData,
  onClose,
  onFormChange,
  onSubmit,
}) => {
  const [currentCategory, setCurrentCategory] = useState<string>("");
  const [sources, setSources] = useState<Array<{ id: string; account: string; productName: string; tags: WarehouseTag[] }>>([]);
  const [sourceError, setSourceError] = useState("");
  useEffect(() => {
    if (!open) return;
    warehouseRequest<typeof sources>("/resource-sources").then(setSources).catch((e) => setSourceError(e.message));
  }, [open]);
  const [hasStorageAccount, setHasStorageAccount] = useState<boolean>(false);
  const [otpSlots, setOtpSlots] = useState<PortalSlotItem[]>([]);
  const [otpProviders, setOtpProviders] = useState<Provider[]>([]);
  const [otpStatus, setOtpStatus] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    if (!open) return;
    let active = true;
    setOtpStatus("loading");
    void Promise.all([externalApiClient.getPortalSlots(), externalApiClient.getProviders()])
      .then(async ([slotsResponse, providersResponse]) => {
        if (!slotsResponse.ok || !providersResponse.ok) throw new Error();
        const [slotData, providerData] = await Promise.all([slotsResponse.json(), providersResponse.json()]);
        if (!active) return;
        setOtpSlots(slotData.slots || []);
        setOtpProviders(providerData.providers || []);
        setOtpStatus("ready");
      })
      .catch(() => {
        if (active) setOtpStatus("error");
      });
    return () => {
      active = false;
    };
  }, [open]);

  useEffect(() => {
    if (open) {
      const initialCat = formData.category || selectedCategory || (categoriesList[0]?.name || "");
      setCurrentCategory(initialCat);

      const matchedCat = categoriesList.find(
        (c) => c.name.toLowerCase() === initialCat.toLowerCase()
      );
      const isReq = Boolean(matchedCat?.requiresStorage || formData.storageAccountInfo || formData.storageTotal);
      setHasStorageAccount(isReq);
    }
  }, [open, selectedCategory, categoriesList, formData.category, formData.storageAccountInfo]);

  const handleCategoryChange = (catName: string) => {
    setCurrentCategory(catName);
    const matchedCat = categoriesList.find(
      (c) => c.name.toLowerCase() === catName.toLowerCase()
    );
    const isReq = Boolean(matchedCat?.requiresStorage);
    setHasStorageAccount(isReq);
    onFormChange({
      ...formData,
      category: catName,
      accountSlotId: undefined,
      name: formData.name ? formData.name : catName,
    });
  };

  if (!open) return null;

  const category = currentCategory.trim().toLowerCase().split(/[\s_-]+/, 1)[0];
  const slotRows = otpStatus === "ready"
    ? otpSlots.filter((slot) => slot.enabled !== false && slot.category === category).map((slot) => {
        const assigned = slot.assigned_services ?? [slot.primary_service_key, slot.fallback_service_key];
        const keys = [...new Set(assigned.filter((key): key is string => Boolean(key) && key !== "none"))];
        const saved = Object.prototype.hasOwnProperty.call(formData.providerBySlot, slot.slot_key)
          ? formData.providerBySlot[slot.slot_key]
          : editingItem?.providerBySlot == null ? editingItem?.providerKey : undefined;
        return {
          slot,
          value: saved && keys.includes(saved) ? saved : "",
          options: keys.map((key) => ({ value: key, label: otpProviders.find((provider) => provider.key === key)?.name || key })),
        };
      })
    : [];

  const handleSubmit = (event: React.FormEvent) => {
    const providerBySlot = otpStatus === "ready"
      ? Object.fromEntries(slotRows.filter(({ value }) => value).map(({ slot, value }) => [slot.slot_key, value]))
      : undefined;
    onSubmit(event, providerBySlot);
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200">
      <div className="bg-[#0a1225] border border-slate-800 w-full max-w-4xl lg:max-w-5xl max-h-[92vh] overflow-y-auto custom-scrollbar rounded-2xl shadow-2xl p-5 space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Package className="w-4 h-4 text-cyan-400" />
            {editingItem
              ? `Chỉnh Sửa Gói Sản Phẩm #${editingItem.id}`
              : `Thêm Gói Mới ${currentCategory ? `• ${currentCategory}` : ""}`}
          </h3>
          <button
            onClick={onClose}
            type="button"
            className="text-slate-500 hover:text-white cursor-pointer transition-colors p-1 rounded-lg hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <p className="rounded-lg bg-cyan-500/10 p-2 text-cyan-200">Tài khoản gốc của gói kho là tài khoản dùng để đối chiếu với cột slot trên đơn. Tài khoản liên kết chỉ cung cấp dịch vụ/tài nguyên nguồn.</p>
          <div className="space-y-2 rounded-xl border border-cyan-500/30 bg-slate-950/50 p-3">
            <label className="block font-semibold text-cyan-200">Dịch vụ nguồn trong Kho Hàng</label>
            <CustomSelect ariaLabel="Dịch vụ nguồn trong Kho Hàng" value={formData.accountSlotId || String(editingItem?.warehouseSlotId || "")}
              onChange={(accountSlotId) => {
                const source = sources.find((s) => String(s.id) === accountSlotId); if (!source) return;
                const linked = Boolean(categoriesList.find((c) => c.name === currentCategory)?.requiresStorage);
                onFormChange({ ...formData, accountSlotId, ...(linked ? { storageAccountInfo: source.account } : { accountInfo: source.account }) });
              }}
              options={sources.filter((s) => s.productName === currentCategory).map((s) => ({ value: String(s.id),
                label: `${s.account} · ${s.tags.map((t) => t.kind === "resource" ? `${t.value} ${t.unit}` : t.name).join(", ") || "Chưa có tag"}` }))}
              placeholder="Chọn dịch vụ nguồn để tự nhận tài nguyên" searchable />
            <p className="text-slate-400">Tổng tài nguyên kế thừa từ nguồn. Đổi nguồn giữ nguyên định mức của các gói bán.</p>
          </div>
          {/* ════ BỐ CỤC 2 CỘT NGANG (HORIZONTAL FORM LAYOUT) ════ */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4.5">
            {/* ══════ CỘT TRÁI: THÔNG TIN GÓI & TÀI KHOẢN GỐC & PROVIDER ══════ */}
            <div className="space-y-4 flex flex-col">
              {/* Nhóm 1: Loại Gói & Tên Gói */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-slate-900/60 border border-slate-800">
                <div>
                  <label className="block text-slate-400 mb-1 font-medium flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-indigo-400" />
                    Loại Gói Sản Phẩm *
                  </label>
                  <CustomSelect
                    value={currentCategory}
                    onChange={handleCategoryChange}
                    size="sm"
                    accent="cyan"
                    placeholder="Chọn loại gói sản phẩm..."
                    className="bg-slate-950 border-slate-800"
                    options={[
                      ...categoriesList.map((c) => ({
                        value: c.name,
                        label: `${c.name}${c.requiresStorage ? " ★ (Cần Storage)" : ""}`,
                      })),
                      ...(!categoriesList.some((c) => c.name.toLowerCase() === currentCategory.toLowerCase()) && currentCategory
                        ? [{ value: currentCategory, label: currentCategory }]
                        : []),
                    ]}
                  />
                </div>

                <div>
                  <label className="block text-slate-400 mb-1 font-medium flex items-center gap-1.5">
                    <Package className="w-3.5 h-3.5 text-cyan-400" />
                    Tên Gói Hiển Thị *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Ví dụ: Canva Pro 1 Năm, Adobe 1PC..."
                    value={formData.name}
                    onChange={(e) => onFormChange({ ...formData, name: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-cyan-500"
                  />
                </div>
              </div>

              {/* Nhóm 2: Khối Tài Khoản Gốc (Stock Account) */}
              <div className="p-3.5 rounded-xl bg-slate-900/80 border border-slate-800 space-y-3">
                <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
                  <span className="font-bold text-blue-400 flex items-center gap-1.5 text-xs">
                    <Database className="w-3.5 h-3.5" />
                    1. Tài Khoản Gốc (Stock Account) *
                  </span>
                  <span className="text-[11px] text-slate-500">Tài khoản chính trong kho</span>
                </div>

                <div>
                  <label className="block text-slate-400 mb-1 font-medium">
                    Tài Khoản / Email Gốc *
                  </label>
                  <SearchableCombobox
                    value={formData.accountInfo}
                    onChange={(val) => onFormChange({ ...formData, accountInfo: val, accountSlotId: undefined })}
                    options={warehouseAccounts}
                    placeholder="Chọn hoặc nhập username/email kho (VD: stock_canva@gmail.com)"
                    required
                    accent="blue"
                    listHeaderLabel="Kho tài khoản"
                    emptyText="Không tìm thấy tài khoản nào khớp trong kho"
                    customValuePrefix="Dùng tài khoản nhập tay:"
                    toggleTitle="Chọn từ kho tài khoản"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-400 mb-1 font-medium flex items-center gap-1">
                      Nhà Cung Cấp (NCC)
                    </label>
                    <input
                      type="text"
                      value={formData.supplier}
                      onChange={(e) => onFormChange({ ...formData, supplier: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-purple-300 font-semibold focus:outline-none focus:border-cyan-500"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1 font-medium flex items-center gap-1">
                      <DollarSign className="w-3 h-3 text-emerald-400" />
                      Giá Nhập (₫)
                    </label>
                    <CurrencyInputVN
                      value={formData.costPrice}
                      onChange={(val) => onFormChange({ ...formData, costPrice: val })}
                      accentColor="emerald"
                      suffix="₫"
                      placeholder="0"
                      className="py-2 text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* Nhóm 3: Khối Cổng Provider OTP (Kho Hàng) */}
              <div className="p-3.5 rounded-xl bg-slate-900/80 border border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
                  <span className="font-bold text-cyan-300 flex items-center gap-1.5 text-xs">
                    <Cpu className="w-3.5 h-3.5 text-cyan-400" />
                    Cổng Provider OTP (Kho Hàng)
                  </span>
                </div>

                {slotRows.map(({ slot, value, options }) => (
                  <div key={slot.slot_key}>
                    <div className="mb-1 font-medium text-slate-400">{slot.name}</div>
                    {options.length > 0 ? (
                      <CustomSelect
                        value={value}
                        ariaLabel={slot.name}
                        onChange={(key) => onFormChange({
                          ...formData,
                          providerBySlot: { ...formData.providerBySlot, [slot.slot_key]: key || null },
                        })}
                        size="sm"
                        accent="cyan"
                        placeholder="Chọn provider"
                        className="bg-slate-950 border-slate-800"
                        options={options}
                      />
                    ) : (
                      <p className="text-slate-400">Ô OTP này chưa có provider được cấu hình.</p>
                    )}
                  </div>
                ))}
                {slotRows.length === 0 && (
                  <p role="status" className="text-slate-400">
                    {otpStatus === "loading" && "Đang tải cấu hình OTP…"}
                    {otpStatus === "error" && "Không thể tải cấu hình OTP."}
                    {otpStatus === "ready" && "Loại gói này chưa có ô OTP đang hoạt động."}
                  </p>
                )}
              </div>
            </div>

            {/* ══════ CỘT PHẢI: MATCH RULE, SLOTS, STORAGE & GHI CHÚ ══════ */}
            <div className="space-y-4 flex flex-col justify-between">
              {/* Nhóm 1: Chế Độ Liên Kết Đơn Hàng (Match Rule) */}
              <div className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-slate-300 font-semibold flex items-center gap-1.5 text-xs">
                    <Link2 className="w-3.5 h-3.5 text-cyan-400" />
                    Chế Độ Liên Kết Đơn Hàng (Match Rule) *
                  </label>
                  <span className="text-[10px] text-slate-500">
                    Tự động gom đơn
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => onFormChange({ ...formData, matchRule: "information" })}
                    className={`p-2 rounded-xl border text-left cursor-pointer transition-all flex flex-col justify-between gap-1.5 ${
                      (formData.matchRule || "information") === "information"
                        ? "bg-cyan-950/40 border-cyan-500/60 shadow-sm shadow-cyan-900/20 text-white"
                        : "bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-xs flex items-center gap-1 text-cyan-300">
                        <FileText className="w-3 h-3" />
                        Khớp Info Đơn
                      </span>
                      {(formData.matchRule || "information") === "information" && (
                        <Check className="w-3.5 h-3.5 text-cyan-400" />
                      )}
                    </div>
                    <p className="text-[10px] text-slate-400 leading-snug">
                      Khớp theo <span className="text-cyan-300 font-mono">information_order</span>.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => onFormChange({ ...formData, matchRule: "slot" })}
                    className={`p-2 rounded-xl border text-left cursor-pointer transition-all flex flex-col justify-between gap-1.5 ${
                      formData.matchRule === "slot"
                        ? "bg-indigo-950/40 border-indigo-500/60 shadow-sm shadow-indigo-900/20 text-white"
                        : "bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-xs flex items-center gap-1 text-indigo-300">
                        <Hash className="w-3 h-3" />
                        Khớp Theo Slot
                      </span>
                      {formData.matchRule === "slot" && (
                        <Check className="w-3.5 h-3.5 text-indigo-400" />
                      )}
                    </div>
                    <p className="text-[10px] text-slate-400 leading-snug">
                      Khớp theo cột <span className="text-indigo-300 font-mono">slot</span> đơn hàng.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => onFormChange({ ...formData, matchRule: "both" })}
                    className={`p-2 rounded-xl border text-left cursor-pointer transition-all flex flex-col justify-between gap-1.5 ${
                      formData.matchRule === "both"
                        ? "bg-purple-950/40 border-purple-500/60 shadow-sm shadow-purple-900/20 text-white"
                        : "bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-xs flex items-center gap-1 text-purple-300">
                        <Link2 className="w-3 h-3" />
                        Cả Info & Slot
                      </span>
                      {formData.matchRule === "both" && (
                        <Check className="w-3.5 h-3.5 text-purple-400" />
                      )}
                    </div>
                    <p className="text-[10px] text-slate-400 leading-snug">
                      Khớp <span className="text-purple-300">thông tin đơn</span> hoặc <span className="text-purple-300">slot</span>.
                    </p>
                  </button>
                </div>
              </div>

              {/* Nhóm 2: Slots & Dates */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-slate-900/60 border border-slate-800">
                <div>
                  <label className="block text-slate-400 mb-1 font-medium flex items-center gap-1">
                    <Users className="w-3 h-3 text-cyan-400" />
                    Tổng Slot (Vị Trí) *
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={formData.totalSlots}
                    onChange={(e) => onFormChange({ ...formData, totalSlots: Number(e.target.value) })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white font-bold focus:outline-none focus:border-cyan-500"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-medium flex items-center gap-1">
                    <Calendar className="w-3 h-3 text-amber-400" />
                    Ngày Hết Hạn
                  </label>
                  <DateInputVN
                    value={formData.expiredAt}
                    onChange={(iso) => onFormChange({ ...formData, expiredAt: iso })}
                    placeholder="dd/mm/yyyy"
                    focusBorderClass="focus:border-cyan-500"
                    className="text-amber-400"
                  />
                </div>
              </div>

              {/* Nhóm 3: Storage Account Toggle & Detail */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl bg-slate-950/80 border border-slate-800">
                  <span className="text-xs font-semibold text-amber-300 flex items-center gap-1.5">
                    <HardDrive className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    Sử dụng Tài khoản dung lượng / liên kết (Storage)
                  </span>
                  <ToggleSwitch
                    checked={hasStorageAccount}
                    variant="amber"
                    size="sm"
                    onChange={(val) => {
                      setHasStorageAccount(val);
                      if (!val) {
                        onFormChange({
                          ...formData,
                          storageAccountInfo: "",
                          storageTotal: "",
                        });
                      }
                    }}
                  />
                </div>

                {hasStorageAccount && (
                  <div className="p-3.5 rounded-xl bg-amber-950/20 border border-amber-500/30 space-y-3 animate-in fade-in duration-200">
                    <div className="flex items-center justify-between border-b border-amber-500/20 pb-2">
                      <span className="font-bold text-amber-300 flex items-center gap-1.5 text-xs">
                        <HardDrive className="w-3.5 h-3.5" />
                        2. Tài Khoản Dung Lượng / Liên Kết
                      </span>
                      <span className="text-[10px] text-amber-400/80 bg-amber-500/10 px-2 py-0.5 rounded-full border border-amber-500/20">
                        Linked Account
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-slate-300 mb-1 font-medium">
                          Tài Khoản Liên Kết *
                        </label>
                        <SearchableCombobox
                          value={formData.storageAccountInfo || ""}
                          onChange={(val) => onFormChange({ ...formData, storageAccountInfo: val, accountSlotId: undefined })}
                          options={warehouseAccounts}
                          placeholder="Chọn/nhập tài khoản (VD: storage@gmail.com)"
                          required
                          accent="amber"
                          listHeaderLabel="Kho tài khoản"
                          emptyText="Không tìm thấy tài khoản"
                          customValuePrefix="Dùng tài khoản:"
                          toggleTitle="Chọn từ kho"
                        />
                      </div>

                      <div>
                        <label className="block text-slate-300 mb-1 font-medium">
                          Tổng Dung Lượng
                        </label>
                        <p className="rounded-xl border border-amber-500/40 bg-slate-950 p-3 text-amber-200">
                          {sources.filter((s) => s.account.toLowerCase() === (formData.storageAccountInfo || "").trim().toLowerCase() && s.productName === currentCategory)
                            .flatMap((s) => s.tags.filter((t) => t.kind === "resource").map((t) => `${t.resource_key}: ${Number(t.value).toLocaleString("vi-VN")} ${t.unit}`)).join(" · ") || "Chưa có tag tài nguyên trên nguồn đã chọn"}
                        </p>
                        {sourceError && <p className="text-rose-300">{sourceError}</p>}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Nhóm 4: Ghi chú */}
              <div>
                <label className="block text-slate-400 mb-1 font-medium flex items-center gap-1">
                  <FileText className="w-3 h-3 text-slate-400" />
                  Ghi Chú Gói
                </label>
                <input
                  type="text"
                  placeholder="Ghi chú thêm về gói, quy tắc match hoặc lưu ý bảo hành..."
                  value={formData.note}
                  onChange={(e) => onFormChange({ ...formData, note: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-slate-300 focus:outline-none focus:border-cyan-500"
                />
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-800 text-slate-300 rounded-xl text-xs font-bold hover:bg-slate-700 cursor-pointer transition-colors"
            >
              Hủy
            </button>
            <button
              type="submit"
              className="px-5 py-2 bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white rounded-xl text-xs font-bold cursor-pointer transition-all shadow-md shadow-cyan-600/20"
            >
              Lưu Gói Sản Phẩm
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
