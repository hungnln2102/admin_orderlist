import { POPULAR_BANKS } from "@/shared/utils/bankCatalog";
import React, { useState, useEffect } from "react";
import { Building2, XCircle, Loader2 } from "lucide-react";
import { CurrencyInputVN, CustomSelect } from "@/shared/components";
import { useNotification } from "@/shared/context/NotificationContext";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  editingItem?: any | null;
}

const ACCOUNT_PROVIDERS = [
  { name: "Tiền Mặt", shortCode: "CASH", bin: "CASH" },
  ...POPULAR_BANKS,
  { name: "Momo", shortCode: "MOMO", bin: "MOMO" },
  { name: "ZaloPay", shortCode: "ZLP", bin: "ZLP" },
];

const formatAmountInput = (value: string) => {
  const digits = value.replace(/\D/g, "");
  return digits ? Number(digits).toLocaleString("vi-VN") : "";
};

const parseAmountInput = (value: string) => Number(value.replace(/\D/g, "")) || 0;

export const PersonalBankAccountModal: React.FC<Props> = ({ isOpen, onClose, onSuccess, editingItem }) => {
  const notify = useNotification();
  const [submitting, setSubmitting] = useState(false);
  const [formData, setFormData] = useState({
    accountNumber: "",
    accountHolder: "",
    bankDisplayName: "MBBank",
    bankShortCode: "MB",
    bankBin: "970422",
    qrNotePrefix: "PERS",
    label: "",
    balance: "",
    cardLastDigits: "",
  });

  useEffect(() => {
    if (isOpen) {
      if (editingItem) {
        const isEditingCash = editingItem.accountType === "cash" || editingItem.bankShortCode === "CASH" || editingItem.bank_short_code === "CASH";
        setFormData({
          accountNumber: isEditingCash ? "" : (editingItem.accountNumber || editingItem.account_number || ""),
          accountHolder: editingItem.accountHolder || editingItem.account_holder || "",
          bankDisplayName: isEditingCash ? "Tiền Mặt" : (editingItem.bankDisplayName || editingItem.bank_display_name || "MBBank (Ngân hàng Quân Đội)"),
          bankShortCode: isEditingCash ? "CASH" : (editingItem.bankShortCode || editingItem.bank_short_code || "MB"),
          bankBin: isEditingCash ? "CASH" : (editingItem.bankBin || editingItem.bank_bin || "970422"),
          qrNotePrefix: editingItem.qrNotePrefix || editingItem.qr_note_prefix || "PERS",
          label: (editingItem.label && editingItem.label !== "Tài khoản cá nhân") ? editingItem.label : "",
          balance: formatAmountInput(String(editingItem.amount !== undefined ? editingItem.amount : (editingItem.balance !== undefined ? editingItem.balance : 0))),
          cardLastDigits: editingItem.cardLastDigits || editingItem.card_last_digits || "",
        });
      } else {
        setFormData({
          accountNumber: "",
          accountHolder: "",
          bankDisplayName: "MBBank (Ngân hàng Quân Đội)",
          bankShortCode: "MB",
          bankBin: "970422",
          qrNotePrefix: "PERS",
          label: "",
          balance: "",
          cardLastDigits: "",
        });
      }
    }
  }, [isOpen, editingItem]);

  if (!isOpen) return null;

  const isCash = formData.bankShortCode === "CASH";

  const handleBankSelect = (selectedName: string) => {
    const found = ACCOUNT_PROVIDERS.find((b) => b.name === selectedName);
    if (found) {
      setFormData({
        ...formData,
        bankDisplayName: found.name,
        bankShortCode: found.shortCode,
        bankBin: found.bin,
      });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const targetId = editingItem ? (editingItem.bankAccountId || (editingItem.id > 100000 ? editingItem.id - 1000000 : editingItem.id)) : null;
      const url = editingItem ? `/api/wallets/shop-bank-accounts/${targetId}` : "/api/wallets/shop-bank-accounts";
      const method = editingItem ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...formData,
          accountType: isCash ? "cash" : "bank",
          accountNumber: isCash ? "" : formData.accountNumber,
          accountHolder: isCash ? (formData.accountHolder || "") : formData.accountHolder,
          cardLastDigits: isCash ? null : (formData.cardLastDigits ? formData.cardLastDigits.trim() : null),
          balance: parseAmountInput(formData.balance),
          accountScope: "PERSONAL",
          isActive: true,
          isDefault: false,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || data.error || "Không thể lưu tài khoản cá nhân.");

      notify.success(
        editingItem
          ? `Đã cập nhật ${isCash ? "Ví Tiền Mặt" : "tài khoản cá nhân"} thành công!`
          : `Đã thêm ${isCash ? "Ví Tiền Mặt" : "tài khoản ngân hàng cá nhân"} thành công!`,
        "Thành Công"
      );
      onSuccess();
      onClose();
    } catch (err: any) {
      notify.error(err.message || "Lỗi kết nối máy chủ.", "Thất Bại");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[70] flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-lg max-h-[92vh] overflow-y-auto custom-scrollbar shadow-2xl animate-in fade-in zoom-in duration-150">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <Building2 className="w-5 h-5 text-cyan-400" />
            {editingItem ? "Chỉnh Sửa Tài Khoản Cá Nhân" : "Thêm Tài Khoản Ngân Hàng Cá Nhân"}
          </h3>
          <button onClick={onClose} className="text-slate-400 hover:text-white cursor-pointer">
            <XCircle className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Chọn Ngân Hàng / Ví / Tiền Mặt *</label>
              <CustomSelect
                value={
                  ACCOUNT_PROVIDERS.find(
                    (b) => b.name === formData.bankDisplayName || formData.bankDisplayName.startsWith(b.name)
                  )?.name || formData.bankDisplayName
                }
                onChange={handleBankSelect}
                size="sm"
                accent="cyan"
                className="bg-slate-950"
                options={ACCOUNT_PROVIDERS.map((b) => ({
                  value: b.name,
                  label: `${b.name} (${b.shortCode})`,
                }))}
              />
            </div>
            {!isCash ? (
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  4 Số Cuối Thẻ ATM / Debit
                  <span className="text-[10px] text-slate-500 ml-1 font-normal">(Tùy chọn)</span>
                </label>
                <input
                  type="text"
                  maxLength={4}
                  placeholder="VD: 8181"
                  value={formData.cardLastDigits}
                  onChange={(e) => setFormData({ ...formData, cardLastDigits: e.target.value.replace(/\D/g, "").slice(0, 4) })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-cyan-300 font-mono font-bold focus:border-cyan-500 focus:outline-none placeholder:text-slate-600"
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Tên Ví Tiền Mặt</label>
                <input
                  type="text"
                  placeholder="VD: Ví Tiền Mặt, Tiền mặt ở nhà..."
                  value={formData.label}
                  onChange={(e) => setFormData({ ...formData, label: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:border-cyan-500 focus:outline-none"
                />
              </div>
            )}
          </div>

          {!isCash && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Số Tài Khoản (STK) *</label>
                <input
                  type="text"
                  required
                  placeholder="VD: 1903xxxxxx"
                  value={formData.accountNumber}
                  onChange={(e) => setFormData({ ...formData, accountNumber: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:border-cyan-500 focus:outline-none font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Chủ Tài Khoản *</label>
                <input
                  type="text"
                  required
                  placeholder="VD: NGUYEN VAN A"
                  value={formData.accountHolder}
                  onChange={(e) => setFormData({ ...formData, accountHolder: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:border-cyan-500 focus:outline-none"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Số Dư / Số Tiền (₫) *</label>
              <CurrencyInputVN
                value={parseAmountInput(formData.balance)}
                onChange={(val) =>
                  setFormData({
                    ...formData,
                    balance: val > 0 ? val.toLocaleString("vi-VN") : "",
                  })
                }
                accentColor="emerald"
                suffix="₫"
                required
                placeholder="0"
                className="py-2 text-xs"
              />
            </div>
            {!isCash && (
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Nhãn Hiển Thị / Ghi Chú</label>
                <input
                  type="text"
                  placeholder="VD: MB Chi tiêu, VCB Lương (không bắt buộc)"
                  value={formData.label}
                  onChange={(e) => setFormData({ ...formData, label: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:border-cyan-500 focus:outline-none"
                />
              </div>
            )}
          </div>

          <div className="flex justify-end gap-3 pt-3 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-800 text-slate-300 hover:bg-slate-700 transition-colors cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-xl text-xs font-bold bg-cyan-600 text-white hover:bg-cyan-500 transition-colors shadow-lg shadow-cyan-600/30 flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{editingItem ? "Cập Nhật Tài Khoản" : "Lưu Tài Khoản Cá Nhân"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
