import React, { lazy, Suspense, useState, useMemo } from "react";
import { GlassCard } from "@/shared/components/GlassCard";
import { CopyButton } from "@/shared/components";
import { formatVND } from "@/shared/utils";
import { calculateSavingsProfit } from "../utils/savingsProfit";
import { useNotification } from "@/shared/context/NotificationContext";
import { PersonalAsset, PersonalAssetType, UsdtRateInfo } from "../types";
import {
  Banknote,
  Building2,
  Coins,
  CreditCard,
  Edit2,
  Landmark,
  PiggyBank,
  Plus,
  RefreshCw,
  Settings2,
  Sparkles,
  Star,
  Trash2,
  TrendingUp,
  Wallet,
} from "lucide-react";
const PersonalAssetsModal = lazy(() => import("./PersonalAssetsModal").then((module) => ({ default: module.PersonalAssetsModal })));
import { PersonalBankAccountModal } from "./PersonalBankAccountModal";
import { PersonalFinanceBalanceLogSection } from "./PersonalFinanceBalanceLogSection";
import { VpbankInstrumentConfigModal } from "./VpbankInstrumentConfigModal";

interface Props {
  assets: PersonalAsset[];
  shopBalanceTotal: number;
  shopBankAccounts?: any[];
  usdtWallets?: any[];
  usdtRate?: UsdtRateInfo | null;
  onAdd: (payload: any) => Promise<void>;
  onEdit: (id: number, payload: any) => Promise<void>;
  onDelete: (item: any) => Promise<void>;
  onRefresh?: () => void | Promise<void>;
  hideSummaryCards?: boolean;
  hideBalanceLog?: boolean;
}

export const SavingsAndAssetsSection: React.FC<Props> = ({
  assets,
  shopBalanceTotal,
  shopBankAccounts = [],
  usdtWallets = [],
  usdtRate = null,
  onAdd,
  onEdit,
  onDelete,
  onRefresh,
  hideSummaryCards = false,
  hideBalanceLog = false,
}) => {

  const notify = useNotification();
  const [modalOpen, setModalOpen] = useState(false);
  const [bankModalOpen, setBankModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<PersonalAsset | null>(null);
  const [editingBankItem, setEditingBankItem] = useState<any | null>(null);
  const [modalDefaultType, setModalDefaultType] = useState<PersonalAssetType>("SAVINGS");
  const [accountFilter, setAccountFilter] = useState<"ALL" | "SHOP" | "PERSONAL">("ALL");
  const [settingDefaultBankId, setSettingDefaultBankId] = useState<number | null>(null);
  const [syncingUsdtId, setSyncingUsdtId] = useState<number | null>(null);

  const handleSyncUsdtBalance = async (walletId: number) => {
    if (syncingUsdtId !== null) return;
    setSyncingUsdtId(walletId);
    try {
      const res = await fetch(`/api/wallets/usdt-wallets/${walletId}/sync-balance`, {
        method: "POST",
        credentials: "same-origin",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Không thể đồng bộ số dư từ Binance.");
      }
      notify.success(
        `Số dư Binance: ${Number(data.balance || 0).toLocaleString("en-US")} USDT (Spot: ${data.spotUsdt ?? 0} · Funding: ${data.fundingUsdt ?? 0})`,
        "Đồng Bộ USDT Thành Công"
      );
      if (onRefresh) await onRefresh();
    } catch (err: any) {
      notify.error(err?.message || "Không thể đồng bộ số dư từ Binance.", "Lỗi Đồng Bộ");
    } finally {
      setSyncingUsdtId(null);
    }
  };
  const [vpbankTarget, setVpbankTarget] = useState<{
    id: number;
    name: string;
    accountNumber?: string;
    cardNumber?: string | null;
  } | null>(null);

  const savingsList = assets.filter(
    (a) => a.type === "SAVINGS" || a.type === "CASH_BANK" || a.type === "GOLD_INVESTMENT"
  );

  const walletItems = savingsList.filter((a) => a.type === "CASH_BANK");
  const savingsItems = savingsList.filter((a) => a.type === "SAVINGS" || a.type === "GOLD_INVESTMENT");

  const walletTotal = walletItems.reduce((sum, a) => sum + a.amount, 0);
  const savingsTotal = savingsItems.reduce((sum, a) => sum + a.amount, 0);
  const personalSavingsTotal = savingsList.reduce((sum, a) => sum + a.amount, 0);
  const totalAllAssets = shopBalanceTotal + personalSavingsTotal;

  interface UnifiedAccountItem {
    id: string;
    scope: "SHOP" | "PERSONAL";
    subType: "SHOP_BANK" | "SHOP_USDT" | "PERSONAL_BANK" | "PERSONAL_CASH" | "PERSONAL_SAVINGS" | "PERSONAL_INVEST";
    scopeLabel: string;
    bankName: string;
    accountNumber: string;
    accountHolder?: string;
    amount: number;
    isUSDT?: boolean;
    usdtAmount?: number;
    note?: string;
    profitRate?: number;
    cardLastDigits?: string | null;
    rawItem: any;
  }

  const unifiedAccounts: UnifiedAccountItem[] = useMemo(() => {
    const list: UnifiedAccountItem[] = [];

    // 1. Shop Bank Accounts
    shopBankAccounts.forEach((acc) => {
      list.push({
        id: `shop_bank_${acc.id}`,
        scope: "SHOP",
        subType: "SHOP_BANK",
        scopeLabel: "Shop Bank",
        bankName: acc.bankDisplayName || acc.label || "Shop Bank",
        accountNumber: acc.accountNumber || "-",
        accountHolder: acc.accountHolder || "",
        amount: Number(acc.balance || 0),
        cardLastDigits: acc.cardLastDigits || null,
        rawItem: acc,
      });
    });

    // 2. Shop USDT Wallets
    usdtWallets.forEach((wallet) => {
      list.push({
        id: `shop_usdt_${wallet.id}`,
        scope: "SHOP",
        subType: "SHOP_USDT",
        scopeLabel: "Shop USDT",
        bankName: wallet.label || "Ví USDT",
        accountNumber: wallet.walletAddress || "-",
        accountHolder: wallet.network || "USDT",
        amount: 0,
        isUSDT: true,
        usdtAmount: Number(wallet.balance || 0),
        rawItem: wallet,
      });
    });

    // 3. Personal Bank Accounts first, then Savings / Invest
    const orderedPersonalAssets = [
      ...savingsList.filter((item) => item.type === "CASH_BANK"),
      ...savingsList.filter((item) => item.type !== "CASH_BANK"),
    ];

    orderedPersonalAssets.forEach((item) => {
      const isWallet = item.type === "CASH_BANK";
      const isCashWallet = isWallet && ((item as any).accountType === "cash" || (item as any).bankShortCode === "CASH");
      const isSavings = item.type === "SAVINGS";

      let stk = isCashWallet ? "" : ((item as any).accountNumber || (item as any).account_number || "");
      if (!stk && isWallet && !isCashWallet) {
        const match = String(item.name || "").match(/\(([0-9a-zA-Z]+)\)/);
        if (match) stk = match[1];
      }

      let bankName = isCashWallet
        ? ((item as any).label?.trim() || (item as any).bankDisplayName || "Ví Tiền Mặt")
        : ((item as any).bankDisplayName || (item as any).bank_display_name || (item as any).bankShortCode || "");
      if (!bankName) {
        if (isWallet) {
          bankName = String(item.name || "")
            .replace(/\s*[-–—]\s*Tài khoản cá nhân/gi, "")
            .replace(/\s*\([0-9a-zA-Z]{5,}\)/g, "")
            .trim();
        } else {
          bankName = item.name;
        }
      }
      if (!bankName) bankName = isCashWallet ? "Ví Tiền Mặt" : isWallet ? "Ngân hàng cá nhân" : item.name;
      bankName = String(bankName).replace(/\s*\([A-Za-z0-9]{2,6}\)/g, "").trim();

      let accountHolder = (item as any).accountHolder || (item as any).account_holder || "";
      if (!accountHolder && item.note && item.note.includes("Chủ TK:")) {
        accountHolder = item.note.replace("Chủ TK:", "").trim();
      }

      list.push({
        id: `personal_${item.id}`,
        scope: "PERSONAL",
        subType: isCashWallet ? "PERSONAL_CASH" : isWallet ? "PERSONAL_BANK" : isSavings ? "PERSONAL_SAVINGS" : "PERSONAL_INVEST",
        scopeLabel: isCashWallet ? "Tiền Mặt" : isWallet ? "Cá Nhân" : isSavings ? "Tiết Kiệm" : "Đầu Tư",
        bankName,
        accountNumber: isCashWallet ? "" : (stk || (isWallet ? "-" : "")),
        accountHolder: isCashWallet ? "Tiền mặt cá nhân" : accountHolder,
        amount: item.amount,
        note: item.note && !item.note.startsWith("Chủ TK:") ? item.note : undefined,
        profitRate: item.profitEnabled ? item.annualInterestRate : undefined,
        cardLastDigits: isCashWallet ? null : ((item as any).cardLastDigits || (item as any).card_last_digits || null),
        rawItem: item,
      });
    });

    return list;
  }, [shopBankAccounts, usdtWallets, savingsList]);

  const shopAccountsCount = shopBankAccounts.length + usdtWallets.length;
  const personalAccountsCount = savingsList.length;

  const filteredAccounts = useMemo(() => {
    if (accountFilter === "SHOP") return unifiedAccounts.filter((a) => a.scope === "SHOP");
    if (accountFilter === "PERSONAL") return unifiedAccounts.filter((a) => a.scope === "PERSONAL");
    return unifiedAccounts;
  }, [unifiedAccounts, accountFilter]);

  const handleOpenAdd = (type: PersonalAssetType) => {
    setEditingItem(null);
    setModalDefaultType(type);
    setModalOpen(true);
  };

  const handleOpenAddBank = () => {
    setEditingBankItem(null);
    setBankModalOpen(true);
  };

  const handleOpenEdit = (item: PersonalAsset) => {
    if (item.type === "CASH_BANK") {
      setEditingBankItem(item);
      setBankModalOpen(true);
    } else {
      setEditingItem(item);
      setModalDefaultType(item.type);
      setModalOpen(true);
    }
  };

  const handleSetDefaultShopBank = async (accountId: number) => {
    if (settingDefaultBankId !== null) return;

    setSettingDefaultBankId(accountId);
    try {
      const res = await fetch(`/api/wallets/shop-bank-accounts/${accountId}/set-default`, {
        method: "POST",
      });
      if (!res.ok) throw new Error("Không thể đặt tài khoản nhận tiền đơn.");

      notify.success("Đã đặt tài khoản nhận tiền đơn mặc định.", "Cập Nhật Thành Công");
      await onRefresh?.();
    } catch (err: any) {
      notify.error(err.message || "Không thể cập nhật tài khoản nhận tiền đơn.", "Lỗi");
    } finally {
      setSettingDefaultBankId(null);
    }
  };

  const handleSave = async (payload: any) => {
    try {
      if (editingItem) {
        await onEdit(editingItem.id, payload);
        notify.success(`Đã cập nhật mục "${payload.name || editingItem.name}"`);
      } else {
        await onAdd(payload);
        notify.success(`Đã thêm mục "${payload.name}"`);
      }
    } catch (err: any) {
      notify.error(err.message || "Lỗi lưu tài sản");
    }
  };

  const confirmDelete = (item: PersonalAsset) => {
    const isWallet = item.type === "CASH_BANK";
    notify.confirm({
      title: isWallet ? "Xác Nhận Xóa Tài Khoản Cá Nhân" : "Xác Nhận Xóa Quỹ Tích Lũy",
      message: `Bạn có chắc muốn xóa "${item.name}" (${formatVND(item.amount)})?`,
      confirmText: "Xóa Ngay",
      cancelText: "Hủy",
      onConfirm: async () => {
        try {
          await onDelete(item);
          notify.success(`Đã xóa "${item.name}"`);
        } catch (err: any) {
          notify.error(err.message || "Xóa thất bại");
        }
      },
    });
  };

  return (
    <div className="space-y-6">
      {/* 1. Contextual Stat Cards for Savings & Assets */}
      {!hideSummaryCards && (
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <GlassCard className="!p-4 bg-gradient-to-br from-emerald-950/40 via-slate-900 to-slate-950 border-emerald-500/20 rounded-2xl flex flex-col justify-between">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Tổng Tài Sản Tích Lũy</span>
          <span className="text-xl sm:text-2xl font-black font-mono text-emerald-300 mt-1 block">{formatVND(totalAllAssets)}</span>
          <span className="text-[11px] text-slate-500 mt-1 block">Ví Shop + Tiết kiệm & tài khoản cá nhân</span>
        </GlassCard>
        <GlassCard className="!p-4 bg-gradient-to-br from-cyan-950/40 via-slate-900 to-slate-950 border-cyan-500/20 rounded-2xl flex flex-col justify-between">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Số Dư Ví Shop (Bank & USDT)</span>
          <span className="text-xl sm:text-2xl font-black font-mono text-cyan-300 mt-1 block">{formatVND(shopBalanceTotal)}</span>
          <span className="text-[11px] text-slate-500 mt-1 block">Đồng bộ tự động từ hệ thống</span>
        </GlassCard>
        <GlassCard className="!p-4 bg-gradient-to-br from-blue-950/40 via-slate-900 to-slate-950 border-blue-500/20 rounded-2xl flex flex-col justify-between">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Tích Lũy & Tiết Kiệm Cá Nhân</span>
          <span className="text-xl sm:text-2xl font-black font-mono text-teal-300 mt-1 block">{formatVND(personalSavingsTotal)}</span>
          <span className="text-[11px] text-slate-500 mt-1 block">{savingsList.length} tài khoản / sổ tích lũy</span>
        </GlassCard>
      </div>
      )}

      {/* 2. BẢNG 1: BẢNG HỢP NHẤT TÀI KHOẢN & VÍ (SHOP & CÁ NHÂN) - 1 BẢNG DUY NHẤT */}
      <GlassCard className="!p-4 sm:!p-5 bg-slate-900/90 border-slate-800 rounded-2xl space-y-4">
        {/* Header Bảng Hợp Nhất */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between border-b border-slate-800 pb-3.5 gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center text-cyan-400">
              <Landmark className="w-4 h-4" />
            </div>
            <div>
              <h4 className="text-base font-bold text-white flex items-center gap-2">
                1. Danh Mục Tài Khoản & Ví (Shop & Cá Nhân)
                <span className="text-xs font-mono font-normal px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700">
                  {unifiedAccounts.length} tài khoản
                </span>
              </h4>
              <p className="text-xs text-slate-400 mt-0.5">
                Ví Shop: <span className="font-mono font-bold text-cyan-300">{formatVND(shopBalanceTotal)}</span> ({shopAccountsCount} ví) · 
                Cá nhân: <span className="font-mono font-bold text-emerald-300">{formatVND(personalSavingsTotal)}</span> ({personalAccountsCount} tài khoản/sổ)
              </p>
            </div>
          </div>

          {/* Nhóm Bộ Lọc & Nút Hành Động */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Bộ lọc phân loại */}
            <div className="flex items-center gap-1 p-1 bg-slate-950/80 rounded-xl border border-slate-800 text-xs">
              <button
                type="button"
                onClick={() => setAccountFilter("ALL")}
                className={`px-2.5 py-1 rounded-lg font-medium transition-colors cursor-pointer ${
                  accountFilter === "ALL"
                    ? "bg-slate-800 text-white shadow-sm"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                Tất cả ({unifiedAccounts.length})
              </button>
              <button
                type="button"
                onClick={() => setAccountFilter("SHOP")}
                className={`px-2.5 py-1 rounded-lg font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${
                  accountFilter === "SHOP"
                    ? "bg-cyan-500/20 text-cyan-300 border border-cyan-500/30"
                    : "text-slate-400 hover:text-cyan-300"
                }`}
              >
                <Building2 className="w-3.5 h-3.5" />
                <span>Ví Shop ({shopAccountsCount})</span>
              </button>
              <button
                type="button"
                onClick={() => setAccountFilter("PERSONAL")}
                className={`px-2.5 py-1 rounded-lg font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${
                  accountFilter === "PERSONAL"
                    ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                    : "text-slate-400 hover:text-emerald-300"
                }`}
              >
                <CreditCard className="w-3.5 h-3.5" />
                <span>Cá Nhân ({personalAccountsCount})</span>
              </button>
            </div>

            {/* Các nút thêm mới & Quản lý */}
            <div className="flex items-center gap-1.5">
              <button
                onClick={handleOpenAddBank}
                className="px-2.5 py-1.5 rounded-xl text-xs font-bold bg-cyan-500/15 text-cyan-300 hover:bg-cyan-500/25 border border-cyan-500/30 flex items-center gap-1.5 transition-all cursor-pointer shadow-sm"
                title="Thêm tài khoản ngân hàng cá nhân"
              >
                <CreditCard className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">+ TK Cá Nhân</span>
                <span className="sm:hidden">+ TK</span>
              </button>

              <button
                onClick={() => handleOpenAdd("SAVINGS")}
                className="px-2.5 py-1.5 rounded-xl text-xs font-bold bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 border border-emerald-500/30 flex items-center gap-1.5 transition-all cursor-pointer shadow-sm"
                title="Thêm sổ tiết kiệm hoặc tài sản đầu tư có sinh lời"
              >
                <Plus className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">+ Sổ Tiết Kiệm</span>
                <span className="sm:hidden">+ Sổ</span>
              </button>

            </div>
          </div>
        </div>

        {/* Lưới Thẻ Tài Khoản & Ví Fintech (2 Tầng Co Giãn Thông Minh) */}
        {filteredAccounts.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 border border-dashed border-slate-800 rounded-xl space-y-1">
            <p className="font-semibold text-slate-400">Không tìm thấy tài khoản hoặc ví nào phù hợp.</p>
            <p>Bấm các nút phía trên để tạo tài khoản cá nhân, sổ tiết kiệm hoặc quản lý ví shop.</p>
          </div>
        ) : (() => {
          const shopAccounts = filteredAccounts.filter((a) => a.scope === "SHOP");
          const personalAccounts = filteredAccounts.filter((a) => a.scope === "PERSONAL");

          const gridClassForCount = (count: number) => {
            if (count <= 1) return "grid grid-cols-1 gap-3.5";
            if (count === 2) return "grid grid-cols-1 lg:grid-cols-2 gap-3.5";
            return "grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5";
          };

          const renderAccountCard = (acc: UnifiedAccountItem) => {
            const isShop = acc.scope === "SHOP";
            const isUSDT = !!acc.isUSDT;
            const isCashWallet = acc.subType === "PERSONAL_CASH";
            const isWallet = acc.subType === "PERSONAL_BANK" || isCashWallet;
            const isSavings = acc.subType === "PERSONAL_SAVINGS";

            const badgeColor = isShop
              ? isUSDT
                ? "bg-purple-500/15 text-purple-300 border-purple-500/30"
                : "bg-cyan-500/15 text-cyan-300 border-cyan-500/30"
              : isCashWallet
              ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
              : isWallet
              ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
              : isSavings
              ? "bg-teal-500/15 text-teal-300 border-teal-500/30"
              : "bg-amber-500/15 text-amber-300 border-amber-500/30";

            const cardAccent = isShop
              ? isUSDT
                ? "border-purple-500/20 hover:border-purple-400/45"
                : "border-cyan-500/20 hover:border-cyan-400/40"
              : isCashWallet
              ? "border-amber-500/25 hover:border-amber-400/50"
              : "border-emerald-500/20 hover:border-emerald-400/45";

            const IconComp = isShop
              ? isUSDT
                ? Wallet
                : Building2
              : isCashWallet
              ? Banknote
              : isWallet
              ? CreditCard
              : isSavings
              ? PiggyBank
              : Coins;

            const hasAccountNumber = Boolean(acc.accountNumber && acc.accountNumber !== "-");
            const showVpbankConfig =
              (acc.subType === "SHOP_BANK" || acc.subType === "PERSONAL_BANK") &&
              (acc.subType === "SHOP_BANK" || acc.rawItem.bankAccountId) &&
              /vp\s*bank|việt nam thịnh vượng/i.test(acc.bankName);

            const showProfitBox = isSavings && Boolean(acc.rawItem.profitEnabled);
            const profitSummary = showProfitBox
              ? calculateSavingsProfit(
                  acc.amount,
                  acc.rawItem.annualInterestRate ?? 0,
                  acc.rawItem.profitDeductionRate ?? 0
                )
              : null;

            const savingsFooterNote =
              isSavings && acc.rawItem.profitDestination === "ESTIMATE_ONLY"
                ? acc.note || "Chỉ dự tính • Thực nhận theo ngân hàng"
                : acc.note || "—";

            return (
              <div
                key={acc.id}
                className={`group p-4 rounded-2xl bg-slate-950/85 border ${cardAccent} transition-all flex flex-col justify-between gap-3`}
              >
                {/* Card Top: Badge + Actions */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 ${
                        isShop
                          ? isUSDT
                            ? "bg-purple-500/10 border-purple-500/25 text-purple-300"
                            : "bg-cyan-500/10 border-cyan-500/25 text-cyan-300"
                          : isSavings
                          ? "bg-teal-500/10 border-teal-500/25 text-teal-300"
                          : "bg-emerald-500/10 border-emerald-500/25 text-emerald-300"
                      }`}
                    >
                      <IconComp className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${badgeColor}`}
                        >
                          {acc.scopeLabel}
                        </span>
                        {acc.profitRate ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-purple-500/12 text-purple-300 border border-purple-500/30">
                            +{acc.profitRate}%/năm
                            {acc.rawItem?.profitDeductionRate !== undefined &&
                            acc.rawItem?.profitDeductionRate !== null
                              ? ` · Khấu trừ ${acc.rawItem.profitDeductionRate}%`
                              : ""}
                          </span>
                        ) : null}
                      </div>
                      <h4 className="font-bold text-slate-100 text-xs mt-1 truncate" title={acc.bankName}>
                        {acc.bankName}
                      </h4>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {showVpbankConfig && (
                      <button
                        type="button"
                        className="px-2 py-1 rounded-lg bg-white/[0.03] border border-white/[0.08] text-[10.5px] font-semibold text-cyan-300 hover:bg-white/[0.08] flex items-center gap-1 transition-colors cursor-pointer"
                        title="Cấu hình đồng bộ biến động VPBank"
                        onClick={() =>
                          setVpbankTarget({
                            id: Number(acc.subType === "SHOP_BANK" ? acc.rawItem.id : acc.rawItem.bankAccountId),
                            name: acc.bankName,
                            accountNumber: acc.accountNumber === "-" ? undefined : acc.accountNumber,
                            cardNumber: acc.cardLastDigits,
                          })
                        }
                      >
                        <Settings2 className="w-3 h-3" />
                        <span>VPBank</span>
                      </button>
                    )}

                    {acc.subType === "SHOP_BANK" ? (
                      <button
                        type="button"
                        onClick={() => handleSetDefaultShopBank(acc.rawItem.id)}
                        disabled={Boolean(acc.rawItem.isDefault) || settingDefaultBankId !== null}
                        className={`p-1.5 rounded-lg border transition-colors cursor-pointer disabled:cursor-default disabled:opacity-100 ${
                          acc.rawItem.isDefault
                            ? "border-amber-400/40 bg-amber-400/10 text-amber-300"
                            : "border-slate-700 bg-slate-800/70 text-slate-400 hover:border-cyan-400/50 hover:bg-cyan-400/10 hover:text-cyan-300"
                        }`}
                        title={
                          acc.rawItem.isDefault
                            ? "Tài khoản mặc định nhận tiền đơn"
                            : "Đặt làm tài khoản nhận tiền đơn"
                        }
                      >
                        <Star className="w-3.5 h-3.5" fill={acc.rawItem.isDefault ? "currentColor" : "none"} />
                      </button>
                    ) : (
                      <>
                        {acc.subType === "SHOP_USDT" && (
                          <button
                            type="button"
                            onClick={() => handleSyncUsdtBalance(Number(acc.rawItem.id))}
                            disabled={syncingUsdtId !== null}
                            className="p-1.5 text-purple-300 hover:text-amber-300 rounded-lg hover:bg-purple-500/15 transition-colors cursor-pointer disabled:opacity-50"
                            title="Đồng bộ số dư USDT trực tiếp từ Binance"
                          >
                            <RefreshCw
                              className={`w-3.5 h-3.5 ${
                                syncingUsdtId === Number(acc.rawItem.id) ? "animate-spin text-amber-300" : ""
                              }`}
                            />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(acc.rawItem)}
                          className="p-1.5 text-slate-400 hover:text-cyan-300 rounded-lg hover:bg-white/[0.06] transition-colors cursor-pointer"
                          title="Chỉnh sửa tài khoản"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => confirmDelete(acc.rawItem)}
                          className="p-1.5 text-slate-400 hover:text-rose-400 rounded-lg hover:bg-white/[0.06] transition-colors cursor-pointer"
                          title="Xóa tài khoản"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Card Middle: Balance */}
                <div className="flex items-baseline justify-between gap-2 pt-0.5">
                  <div className="min-w-0">
                    <span className="text-[10.5px] font-semibold text-slate-400 uppercase block">
                      {isSavings ? "Số dư tích lũy" : isWallet ? "Số dư hiện tại" : "Số dư"}
                    </span>
                    {isUSDT && usdtRate?.effectiveRate ? (
                      <span
                        className="text-[11px] font-mono font-semibold text-purple-300/90 mt-0.5 block"
                        title={
                          usdtRate.fetchedAt
                            ? `Nguồn: ${usdtRate.source} · Cập nhật: ${new Date(usdtRate.fetchedAt).toLocaleString("vi-VN")}`
                            : undefined
                        }
                      >
                        1$ = {usdtRate.effectiveRate.toLocaleString("vi-VN")} VND
                      </span>
                    ) : null}
                  </div>
                  {isUSDT ? (
                    <span className="font-mono font-black text-purple-300 text-lg tabular-nums whitespace-nowrap">
                      {acc.usdtAmount?.toLocaleString("en-US")} USDT
                    </span>
                  ) : (
                    <span
                      className={`font-mono font-black text-lg tabular-nums whitespace-nowrap ${
                        isShop ? "text-cyan-300" : "text-emerald-300"
                      }`}
                    >
                      {formatVND(acc.amount)}
                    </span>
                  )}
                </div>

                {/* Middle Strip: 1-row profit preview for Savings OR inset STK bar for Personal Bank */}
                {isShop ? (
                  isUSDT && Array.isArray((acc.rawItem as any)?.networkAddresses) && (acc.rawItem as any).networkAddresses.length > 0 ? (
                    <div className="pt-2.5 border-t border-white/[0.06] space-y-1.5">
                      {((acc.rawItem as any).networkAddresses as Array<{ network: string; address: string }>).map((entry, idx) => (
                        <div
                          key={`${entry.network}-${idx}`}
                          className="flex items-center justify-between gap-2 px-2 py-1 rounded-lg bg-black/25 border border-white/[0.06]"
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="shrink-0 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-purple-500/20 text-purple-200 border border-purple-400/35">
                              {entry.network}
                            </span>
                            <span
                              className="font-mono font-semibold text-slate-200 text-[11px] truncate"
                              title={entry.address}
                            >
                              {entry.address}
                            </span>
                          </div>
                          <CopyButton text={entry.address} size="xs" />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="pt-2.5 border-t border-white/[0.06] space-y-1">
                      {hasAccountNumber && (
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className="font-mono font-semibold text-slate-200 text-xs truncate"
                            title={acc.accountNumber}
                          >
                            {acc.accountNumber}
                          </span>
                          <CopyButton text={acc.accountNumber} size="xs" />
                        </div>
                      )}
                      <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] text-slate-400">
                        <span className="truncate max-w-[200px]" title={acc.accountHolder || acc.note || ""}>
                          {acc.accountHolder
                            ? acc.accountHolder.startsWith("Chủ TK:")
                              ? acc.accountHolder
                              : `Chủ TK: ${acc.accountHolder}`
                            : acc.note || "—"}
                        </span>
                        {acc.cardLastDigits && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-slate-800 text-cyan-300 border border-slate-700">
                            •••• {acc.cardLastDigits}
                          </span>
                        )}
                      </div>
                    </div>
                  )
                ) : isWallet ? (
                  <>
                    <div className="rounded-xl bg-white/[0.025] border border-white/[0.06] px-3 py-2 flex items-center justify-between gap-2 text-[11px] min-h-[46px]">
                      <span className="text-slate-400 shrink-0">Số tài khoản</span>
                      {hasAccountNumber ? (
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className="font-mono font-bold text-slate-200 truncate"
                            title={acc.accountNumber}
                          >
                            {acc.accountNumber}
                          </span>
                          <CopyButton text={acc.accountNumber} size="xs" />
                        </div>
                      ) : (
                        <span className="text-slate-500">—</span>
                      )}
                    </div>

                    <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between gap-2 text-[11px] text-slate-400">
                      <span className="truncate" title={acc.accountHolder || acc.note || ""}>
                        {acc.accountHolder
                          ? acc.accountHolder.startsWith("Chủ TK:")
                            ? acc.accountHolder
                            : `Chủ TK: ${acc.accountHolder}`
                          : acc.note || "—"}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {acc.cardLastDigits && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-slate-800 text-cyan-300 border border-slate-700">
                            •••• {acc.cardLastDigits}
                          </span>
                        )}
                        <span className="text-emerald-300 font-semibold whitespace-nowrap">● Hoạt động</span>
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    {profitSummary ? (
                      <div className="rounded-xl bg-purple-500/[0.07] border border-purple-500/20 px-3 py-2 grid grid-cols-3 divide-x divide-purple-400/15 text-[11px] min-h-[46px]">
                        <div className="pr-2 min-w-0">
                          <div className="text-[10px] text-purple-300/75 truncate">Lãi / ngày</div>
                          <div className="font-mono font-bold text-purple-200 tabular-nums whitespace-nowrap">
                            {formatVND(profitSummary.annualNet / 365)}
                          </div>
                        </div>
                        <div className="px-2.5 min-w-0">
                          <div className="text-[10px] text-purple-300/75 truncate">Tháng BQ</div>
                          <div className="font-mono font-bold text-purple-200 tabular-nums whitespace-nowrap">
                            {formatVND(profitSummary.annualNet / 12)}
                          </div>
                        </div>
                        <div className="pl-2.5 min-w-0">
                          <div className="text-[10px] text-purple-300/75 truncate">Năm (ròng)</div>
                          <div className="font-mono font-bold text-purple-200 tabular-nums whitespace-nowrap">
                            {formatVND(profitSummary.annualNet)}
                          </div>
                        </div>
                      </div>
                    ) : hasAccountNumber ? (
                      <div className="rounded-xl bg-white/[0.025] border border-white/[0.06] px-3 py-2 flex items-center justify-between gap-2 text-[11px] min-h-[46px]">
                        <span className="text-slate-400 shrink-0">Mã sổ / STK</span>
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-mono font-bold text-slate-200 truncate" title={acc.accountNumber}>
                            {acc.accountNumber}
                          </span>
                          <CopyButton text={acc.accountNumber} size="xs" />
                        </div>
                      </div>
                    ) : null}

                    <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between gap-2 text-[11px] text-slate-400">
                      <span className="truncate" title={savingsFooterNote}>
                        {savingsFooterNote}
                      </span>
                      {hasAccountNumber && profitSummary && (
                        <div className="flex items-center gap-1 shrink-0">
                          <span className="font-mono text-[10.5px] text-slate-300">{acc.accountNumber}</span>
                          <CopyButton text={acc.accountNumber} size="xs" />
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            );
          };

          return (
            <div className="space-y-5">
              {shopAccounts.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs px-0.5">
                    <span className="font-bold uppercase tracking-wider text-cyan-300/90 flex items-center gap-2">
                      <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
                      Ví Shop ({shopAccounts.length})
                    </span>
                    <span className="font-mono font-bold text-cyan-300 tabular-nums">
                      {formatVND(shopBalanceTotal)}
                    </span>
                  </div>
                  <div className={gridClassForCount(shopAccounts.length)}>
                    {shopAccounts.map(renderAccountCard)}
                  </div>
                </div>
              )}

              {personalAccounts.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs px-0.5">
                    <span className="font-bold uppercase tracking-wider text-emerald-300/90 flex items-center gap-2">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                      Tài Khoản &amp; Sổ Cá Nhân ({personalAccounts.length})
                    </span>
                    <span className="font-mono font-bold text-emerald-300 tabular-nums">
                      {formatVND(personalSavingsTotal)}
                    </span>
                  </div>
                  <div className={gridClassForCount(personalAccounts.length)}>
                    {personalAccounts.map(renderAccountCard)}
                  </div>
                </div>
              )}
            </div>
          );
        })()}
      </GlassCard>

      {/* 3. Nhật Ký Chốt Tài Chính & Stat Tròn Biến Động */}
      {!hideBalanceLog && (
        <PersonalFinanceBalanceLogSection
          assets={assets}
          shopBalanceTotal={shopBalanceTotal}
          onSyncComplete={onRefresh}
        />
      )}


      {/* Modals */}
      <Suspense fallback={null}>
        <PersonalAssetsModal

        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        onSave={handleSave}
        editingItem={editingItem}
        defaultType={modalDefaultType}
        />
      </Suspense>

      <PersonalBankAccountModal
        isOpen={bankModalOpen}
        onClose={() => {
          setBankModalOpen(false);
          setEditingBankItem(null);
        }}
        onSuccess={() => window.location.reload()}
        editingItem={editingBankItem}
      />
      {vpbankTarget && (
        <VpbankInstrumentConfigModal
          targetKind="PERSONAL_BANK_ACCOUNT"
          targetId={vpbankTarget.id}
          targetName={vpbankTarget.name}
          initialAccountNumber={vpbankTarget.accountNumber}
          initialCardNumber={vpbankTarget.cardNumber}
          onSaved={onRefresh}
          onClose={() => setVpbankTarget(null)}
        />
      )}
    </div>
  );
};
