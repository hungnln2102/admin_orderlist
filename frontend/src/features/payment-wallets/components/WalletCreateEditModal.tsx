import { POPULAR_BANKS } from "@/shared/utils/bankCatalog";
import React from "react";
import { Building2, Wallet, XCircle, Loader2, Plus, Trash2 } from "lucide-react";
import { CustomSelect, ToggleSwitch } from "@/shared/components";
import { PaymentTabKey, BankAccountItem, UsdtWalletItem, WalletFormData, UsdtNetworkAddress } from "../types";

const USDT_NETWORK_OPTIONS = [
  { value: "TRC20", label: "TRC20" },
  { value: "BEP20", label: "BEP20" },
  { value: "ERC20", label: "ERC20" },
  { value: "SOL", label: "SOL" },
  { value: "TON", label: "TON" },
  { value: "POLYGON", label: "POLYGON" },
];

interface WalletCreateEditModalProps {
  open: boolean;
  activeTab: PaymentTabKey;
  editingItem: BankAccountItem | UsdtWalletItem | null;
  formData: WalletFormData;
  submitting: boolean;
  onClose: () => void;
  onFormChange: (data: WalletFormData) => void;
  onSubmit: (e: React.FormEvent) => void;
}

const ACCOUNT_PROVIDERS = [
  ...POPULAR_BANKS,
  { name: "Momo", shortCode: "MOMO", bin: "MOMO" },
  { name: "ZaloPay", shortCode: "ZLP", bin: "ZLP" },
];

export const WalletCreateEditModal: React.FC<WalletCreateEditModalProps> = ({
  open,
  activeTab,
  editingItem,
  formData,
  submitting,
  onClose,
  onFormChange,
  onSubmit,
}) => {
  if (!open) return null;

  const handleBankSelect = (selectedName: string) => {
    const found = ACCOUNT_PROVIDERS.find((b) => b.name === selectedName);
    if (found) {
      onFormChange({
        ...formData,
        bankDisplayName: found.name,
        bankShortCode: found.shortCode,
        bankBin: found.bin,
      });
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[70] flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-lg max-h-[92vh] overflow-y-auto custom-scrollbar shadow-2xl animate-in fade-in zoom-in duration-150">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            {activeTab === "bank" ? <Building2 className="w-5 h-5 text-cyan-400" /> : <Wallet className="w-5 h-5 text-purple-400" />}
            {editingItem ? (activeTab === "bank" ? "Chỉnh Sửa Tài Khoản Ngân Hàng" : "Chỉnh Sửa Ví USDT") : (activeTab === "bank" ? "Thêm Tài Khoản Ngân Hàng Mới" : "Thêm Ví USDT Mới")}
          </h3>
          <button onClick={onClose} className="text-slate-400 hover:text-white cursor-pointer">
            <XCircle className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={onSubmit} className="p-6 space-y-4">
          {activeTab === "bank" ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Số Tài Khoản (STK) *</label>
                  <input
                    type="text"
                    required
                    placeholder="VD: 9183400998"
                    value={formData.accountNumber}
                    onChange={(e) => onFormChange({ ...formData, accountNumber: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:border-cyan-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Chủ Tài Khoản *</label>
                  <input
                    type="text"
                    required
                    placeholder="VD: NGO LE NGOC HUNG"
                    value={formData.accountHolder}
                    onChange={(e) => onFormChange({ ...formData, accountHolder: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:border-cyan-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Chọn Ngân Hàng / Ví *</label>
                  <CustomSelect
                    value={formData.bankDisplayName}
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
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    4 Số Cuối Thẻ ATM / Debit
                    <span className="text-[10px] text-slate-500 ml-1 font-normal">(Tùy chọn)</span>
                  </label>
                  <input
                    type="text"
                    maxLength={4}
                    placeholder="VD: 8181"
                    value={formData.cardLastDigits || ""}
                    onChange={(e) => onFormChange({ ...formData, cardLastDigits: e.target.value.replace(/\D/g, "").slice(0, 4) })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-cyan-300 font-mono font-bold focus:border-cyan-500 focus:outline-none placeholder:text-slate-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Nhãn đại diện / Ghi chú</label>
                <input
                  type="text"
                  placeholder="VD: STK Chính Mavryk Shop"
                  value={formData.label}
                  onChange={(e) => onFormChange({ ...formData, label: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:border-cyan-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Phạm Vi Tài Khoản</label>
                <CustomSelect
                  value={formData.accountScope || "SHOP"}
                  onChange={(val) => onFormChange({ ...formData, accountScope: val as "SHOP" | "PERSONAL" })}
                  size="sm"
                  accent="cyan"
                  searchable={false}
                  className="bg-slate-950"
                  options={[
                    { value: "SHOP", label: "🏢 Tài khoản kinh doanh Shop (Nhận tiền, thanh toán đơn)" },
                    { value: "PERSONAL", label: "💳 Tài khoản / Ngân hàng cá nhân (Cash Bank / Thanh khoản)" },
                  ]}
                />
              </div>
            </>
          ) : (
            <>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Nhãn / Tên sàn (Số dư chung) *</label>
                <input
                  type="text"
                  required
                  placeholder="VD: Binance, OKX..."
                  value={formData.label}
                  onChange={(e) => onFormChange({ ...formData, label: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:border-purple-500 focus:outline-none"
                />
              </div>

              {(() => {
                const rows: UsdtNetworkAddress[] =
                  formData.networkAddresses && formData.networkAddresses.length > 0
                    ? formData.networkAddresses
                    : [{ network: formData.network || "TRC20", address: formData.walletAddress || "" }];

                const syncRows = (nextRows: UsdtNetworkAddress[]) => {
                  const safeRows = nextRows.length > 0 ? nextRows : [{ network: "TRC20", address: "" }];
                  onFormChange({
                    ...formData,
                    networkAddresses: safeRows,
                    network: safeRows[0].network,
                    walletAddress: safeRows[0].address,
                  });
                };

                const handleAddNetwork = () => {
                  const used = new Set(rows.map((r) => r.network.toUpperCase()));
                  const nextNet =
                    USDT_NETWORK_OPTIONS.find((opt) => !used.has(opt.value))?.value || "BEP20";
                  syncRows([...rows, { network: nextNet, address: "" }]);
                };

                return (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-slate-300">
                        Địa chỉ nhận theo từng mạng *
                      </label>
                      <button
                        type="button"
                        onClick={handleAddNetwork}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-purple-500/15 hover:bg-purple-500/25 border border-purple-400/35 text-purple-200 font-semibold text-[11px] cursor-pointer transition-colors"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Thêm mạng</span>
                      </button>
                    </div>

                    <div className="space-y-2">
                      {rows.map((row, idx) => (
                        <div key={idx} className="grid grid-cols-[108px_minmax(0,1fr)_auto] gap-2 items-center">
                          <CustomSelect
                            value={row.network}
                            onChange={(val) => {
                              const next = rows.map((r, i) => (i === idx ? { ...r, network: val } : r));
                              syncRows(next);
                            }}
                            size="sm"
                            accent="purple"
                            searchable={false}
                            className="bg-slate-950"
                            options={USDT_NETWORK_OPTIONS}
                          />
                          <input
                            type="text"
                            required={idx === 0}
                            placeholder={
                              row.network === "TRC20"
                                ? "VD: TX9kP2mR..."
                                : "VD: 0x1988a603..."
                            }
                            value={row.address}
                            onChange={(e) => {
                              const next = rows.map((r, i) =>
                                i === idx ? { ...r, address: e.target.value } : r
                              );
                              syncRows(next);
                            }}
                            className="w-full min-w-0 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:border-purple-500 focus:outline-none font-mono"
                          />
                          <button
                            type="button"
                            disabled={rows.length <= 1}
                            onClick={() => syncRows(rows.filter((_, i) => i !== idx))}
                            className="p-2 rounded-xl bg-rose-500/12 hover:bg-rose-500/22 border border-rose-500/25 text-rose-300 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-colors"
                            title="Xóa mạng này"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                    <p className="text-[11px] text-slate-400">
                      Các mạng trên dùng chung 1 số dư ví này. Dòng đầu tiên là mạng mặc định khi mở QR.
                    </p>
                  </div>
                );
              })()}
            </>
          )}

          <div className="flex flex-wrap items-center gap-4 sm:gap-6 pt-2">
            <ToggleSwitch
              checked={formData.isDefault}
              onChange={(checked) => onFormChange({ ...formData, isDefault: checked })}
              label="Đặt làm mặc định"
              variant="cyan"
              size="sm"
            />
            <ToggleSwitch
              checked={formData.isActive}
              onChange={(checked) => onFormChange({ ...formData, isActive: checked })}
              label="Kích hoạt (Bật nhận tiền)"
              variant="emerald"
              size="sm"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-bold text-slate-400 hover:text-white bg-slate-800 rounded-xl cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 text-xs font-bold text-slate-950 bg-gradient-to-r from-cyan-400 to-sky-500 rounded-xl flex items-center gap-2 cursor-pointer"
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{editingItem ? "Cập Nhật" : "Tạo Mới"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
