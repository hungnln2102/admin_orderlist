import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  PackagePlus,
  Plus,
  RefreshCw,
  Calendar,
  Trash2,
  Edit3,
  Coffee,
  Boxes,
  Receipt,
  TrendingDown,
  Loader2,
  Tag,
  Landmark,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  ExternalLink,
} from "lucide-react";
import {
  CustomSelect,
  PageHeader,
  SearchInput,
  StatCard,
  TablePagination,
  TabSwitcher,
  type TabSwitcherItem,
} from "@/shared/components";
import { useNotification } from "@/shared/context/NotificationContext";
import { useUrlPagination } from "@/shared/hooks/useUrlPagination";
import {
  PaymentAccount,
  StoreExpenseItem,
  ExpenseStats,
  ExpenseFormData,
} from "./types";
import { ExternalImportCreateModal } from "./components/ExternalImportCreateModal";
import { ExternalImportEditModal } from "./components/ExternalImportEditModal";
import { ExternalImportDetailModal } from "./components/ExternalImportDetailModal";

type ExpenseTab = "all" | "external_import" | "monthly_expense";

export interface ExternalImportsFeatureProps {
  embedded?: boolean;
  onViewReceipt?: (item: StoreExpenseItem) => void;
}

export const ExternalImportsFeature: React.FC<ExternalImportsFeatureProps> = ({
  embedded = false,
  onViewReceipt,
}) => {
  const notify = useNotification();

  // Filter States
  const now = new Date();
  const currentMonthStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonthStr);
  const [activeTab, setActiveTab] = useState<ExpenseTab>("all");
  const [search, setSearch] = useState<string>("");
  const [selectedAccountId, setSelectedAccountId] = useState<string>("ALL");
  const [hideZeroAmount, setHideZeroAmount] = useState<boolean>(true);

  // Data States
  const [items, setItems] = useState<StoreExpenseItem[]>([]);
  const [accounts, setAccounts] = useState<PaymentAccount[]>([]);
  const [stats, setStats] = useState<ExpenseStats>({
    totalAmount: 0,
    externalImportTotal: 0,
    monthlyExpenseTotal: 0,
    totalCount: 0,
  });
  const [loading, setLoading] = useState<boolean>(true);
  const [pageSize, setPageSize] = useState<number>(20);

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      if (hideZeroAmount && Number(item.amount || 0) === 0) return false;
      if (
        selectedAccountId !== "ALL" &&
        String(item.shopBankAccountId || "") !== selectedAccountId
      ) {
        return false;
      }
      return true;
    });
  }, [items, hideZeroAmount, selectedAccountId]);

  const totalPages = Math.ceil(filteredItems.length / pageSize) || 1;
  const urlPagination = useUrlPagination(totalPages);
  const [localPage, setLocalPage] = useState<number>(1);
  const page = embedded ? Math.min(localPage, totalPages) : urlPagination.page;
  const setPage = useCallback(
    (next: number) => {
      if (embedded) {
        setLocalPage(Math.max(1, Math.min(totalPages, next)));
      } else {
        urlPagination.setPage(next);
      }
    },
    [embedded, totalPages, urlPagination]
  );
  const resetPage = useCallback(() => {
    if (embedded) {
      setLocalPage(1);
    } else {
      urlPagination.resetPage();
    }
  }, [embedded, urlPagination]);
  const pagedItems = filteredItems.slice((page - 1) * pageSize, page * pageSize);

  const handlePrevMonth = () => {
    const [y, m] = selectedMonth.split("-").map(Number);
    const prev = new Date(y, m - 2, 1);
    setSelectedMonth(
      `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, "0")}`
    );
  };

  const handleNextMonth = () => {
    const [y, m] = selectedMonth.split("-").map(Number);
    const next = new Date(y, m, 1);
    setSelectedMonth(
      `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}`
    );
  };

  const accountOptions = useMemo(
    () => [
      { value: "ALL", label: "Tất cả tài khoản chi" },
      ...accounts.map((acc) => ({
        value: String(acc.id),
        label: `${acc.bankShortCode || acc.label} (${acc.accountNumber})`,
      })),
    ],
    [accounts]
  );

  const externalSharePct =
    stats.totalAmount > 0
      ? Math.round((stats.externalImportTotal / stats.totalAmount) * 100)
      : 0;
  const monthlySharePct =
    stats.totalAmount > 0
      ? Math.round((stats.monthlyExpenseTotal / stats.totalAmount) * 100)
      : 0;
  const zeroAmountCount = useMemo(
    () => items.filter((i) => Number(i.amount || 0) === 0).length,
    [items]
  );

  // Modal & Drawer States
  const [createModalOpen, setCreateModalOpen] = useState<boolean>(false);
  const [editModalOpen, setEditModalOpen] = useState<boolean>(false);
  const [detailModalOpen, setDetailModalOpen] = useState<boolean>(false);
  const [activeItem, setActiveItem] = useState<StoreExpenseItem | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  const [formData, setFormData] = useState<ExpenseFormData>({
    amount: "",
    expense_type: "external_import",
    expense_date: new Date().toISOString().split("T")[0],
    reason: "",
    linked_order_code: "",
    shop_bank_account_id: "",
  });

  const fetchAccounts = useCallback(async () => {
    try {
      const res = await fetch("/api/store-profit-expenses/accounts");
      if (!res.ok) return;
      const json = await res.json();
      if (json.success && json.items) {
        setAccounts(json.items);
      }
    } catch (err) {
      console.error("Lỗi khi tải danh sách tài khoản:", err);
    }
  }, []);

  const fetchExpenses = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        month: selectedMonth,
        type: activeTab,
        limit: "100",
      });
      if (search.trim()) params.append("search", search.trim());

      const res = await fetch(`/api/store-profit-expenses?${params.toString()}`);
      if (!res.ok) throw new Error("Không thể tải danh sách chi phí");
      const json = await res.json();
      if (json.success) {
        const rows: StoreExpenseItem[] = json.data || [];
        setItems(rows);
        resetPage();
        if (json.stats) setStats(json.stats);
        setActiveItem((prev) => {
          if (!prev) return prev;
          return rows.find((r) => r.id === prev.id) || prev;
        });
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Lỗi khi tải dữ liệu chi phí";
      notify.error(msg, "Thất Bại");
    } finally {
      setLoading(false);
    }
  }, [selectedMonth, activeTab, search]);

  useEffect(() => {
    fetchAccounts();
  }, [fetchAccounts]);

  useEffect(() => {
    fetchExpenses();
  }, [fetchExpenses]);

  const handleRefresh = () => {
    fetchAccounts();
    fetchExpenses();
    notify.success(
      "Đã làm mới dữ liệu chi phí và tài khoản nguồn!",
      "Thành Công"
    );
  };

  const openCreateModal = () => {
    const defaultAcc = accounts.find((a) => a.isDefault);
    setFormData({
      amount: "",
      expense_type:
        activeTab === "monthly_expense" ? "monthly_expense" : "external_import",
      expense_date: new Date().toISOString().split("T")[0],
      reason: "",
      linked_order_code: "",
      shop_bank_account_id: defaultAcc ? String(defaultAcc.id) : "",
    });
    setCreateModalOpen(true);
  };

  const openEditModal = (item: StoreExpenseItem) => {
    setActiveItem(item);
    setFormData({
      amount: item.amount.toLocaleString("vi-VN"),
      expense_type: ["external_import", "mavn_import"].includes(item.expenseType)
        ? "external_import"
        : "monthly_expense",
      expense_date: item.expenseDate,
      reason: item.reason || "",
      linked_order_code: item.linkedOrderCode || "",
      shop_bank_account_id: item.shopBankAccountId
        ? String(item.shopBankAccountId)
        : "",
    });
    setEditModalOpen(true);
  };

  const openDetailModal = (item: StoreExpenseItem) => {
    setActiveItem(item);
    setDetailModalOpen(true);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amountNum = Number(formData.amount.replace(/\D/g, "")) || 0;
    if (amountNum <= 0) {
      notify.error("Vui lòng nhập số tiền hợp lệ (> 0 ₫)", "Lỗi Form");
      return;
    }
    if (!formData.reason.trim()) {
      notify.error("Vui lòng nhập lý do / diễn giải chi phí", "Lỗi Form");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/store-profit-expenses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: amountNum,
          expense_type: formData.expense_type,
          expense_date: formData.expense_date,
          reason: formData.reason.trim(),
          linked_order_code: formData.linked_order_code.trim() || null,
          shop_bank_account_id: formData.shop_bank_account_id
            ? Number(formData.shop_bank_account_id)
            : null,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Tạo bản ghi thất bại");
      }

      const acc = accounts.find(
        (a) => String(a.id) === formData.shop_bank_account_id
      );
      const accText = acc
        ? ` (Đã trừ ví ${acc.bankShortCode || acc.label})`
        : " (Tiền mặt)";

      notify.success(
        `Đã ghi nhận ${
          formData.expense_type === "external_import"
            ? "nhập ngoài luồng"
            : "chi phí tháng"
        }: ${amountNum.toLocaleString("vi-VN")} ₫${accText}`,
        "Ghi Nhận Thành Công"
      );
      setCreateModalOpen(false);
      fetchAccounts();
      fetchExpenses();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Lỗi khi tạo chi phí";
      notify.error(msg, "Thất Bại");
    } finally {
      setSubmitting(false);
    }
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeItem) return;
    const amountNum = Number(formData.amount.replace(/\D/g, "")) || 0;
    if (amountNum <= 0) {
      notify.error("Số tiền phải lớn hơn 0 ₫", "Lỗi Form");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`/api/store-profit-expenses/${activeItem.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: amountNum,
          expense_type: formData.expense_type,
          expense_date: formData.expense_date,
          reason: formData.reason.trim(),
          linked_order_code: formData.linked_order_code.trim() || null,
          shop_bank_account_id: formData.shop_bank_account_id
            ? Number(formData.shop_bank_account_id)
            : null,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Cập nhật thất bại");
      }

      notify.success("Đã cập nhật bản ghi thành công!", "Thành Công");
      setEditModalOpen(false);
      fetchExpenses();
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Lỗi khi cập nhật chi phí";
      notify.error(msg, "Thất Bại");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = (item: StoreExpenseItem) => {
    notify.confirm({
      title: "Xác Nhận Xóa Chi Phí",
      message: `Xác nhận xóa bản ghi chi phí "${item.reason}" (${item.amount.toLocaleString("vi-VN")} ₫)?`,
      confirmText: "Xóa Bản Ghi",
      danger: true,
      onConfirm: async () => {
        try {
          const res = await fetch(`/api/store-profit-expenses/${item.id}`, {
            method: "DELETE",
          });
          const json = await res.json();
          if (!res.ok || !json.success) {
            throw new Error(json.error || "Xóa thất bại");
          }

          notify.success("Đã xóa bản ghi chi phí thành công!", "Đã Xóa");
          if (activeItem?.id === item.id) {
            setDetailModalOpen(false);
          }
          fetchExpenses();
        } catch (err: unknown) {
          const msg =
            err instanceof Error ? err.message : "Lỗi khi xóa chi phí";
          notify.error(msg, "Thất Bại");
        }
      },
    });
  };

  const formatVND = (val: number) =>
    new Intl.NumberFormat("vi-VN", {
      style: "currency",
      currency: "VND",
    }).format(val);

  const tabs: ReadonlyArray<TabSwitcherItem<ExpenseTab>> = [
    {
      key: "all",
      label: "Tất cả khoản chi",
      shortLabel: "Tất cả",
      count: stats.totalCount,
      accent: "sky",
    },
    {
      key: "external_import",
      label: "Nhập ngoài luồng",
      shortLabel: "Ngoài luồng",
      icon: Boxes,
      accent: "sky",
    },
    {
      key: "monthly_expense",
      label: "Chi phí biến đổi tháng",
      shortLabel: "Chi phí tháng",
      icon: Coffee,
      accent: "amber",
    },
  ];

  const monthDisplay = `${selectedMonth.slice(5)}/${selectedMonth.slice(0, 4)}`;
  const personalExternalTotal = Math.max(
    0,
    stats.externalImportTotal - (stats.externalImportShopTotal || 0)
  );

  const headerActions = (
    <>
      <div className="inline-flex items-center gap-1 rounded-xl border border-sky-400/15 bg-[#0D1628] p-1 text-xs">
        <button
          type="button"
          onClick={handlePrevMonth}
          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-[#152440] hover:text-white cursor-pointer"
          title="Tháng trước"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
        </button>
        <div className="flex items-center gap-1.5 px-1.5">
          <Calendar className="h-3.5 w-3.5 text-sky-400" />
          <input
            type="month"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="bg-transparent font-mono text-xs font-semibold text-white focus:outline-none cursor-pointer"
          />
        </div>
        <button
          type="button"
          onClick={handleNextMonth}
          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-[#152440] hover:text-white cursor-pointer"
          title="Tháng sau"
        >
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>

      <button
        type="button"
        onClick={handleRefresh}
        disabled={loading}
        className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/15 bg-[#0D1628] px-3 py-2 text-xs font-medium text-slate-200 shadow-[inset_0_1px_0_rgba(148,184,242,0.10)] transition hover:border-sky-400/30 hover:bg-[#13203A] active:scale-95 disabled:opacity-50 cursor-pointer"
        title="Làm mới"
      >
        <RefreshCw
          className={`h-3.5 w-3.5 text-sky-400 ${loading ? "animate-spin" : ""}`}
        />
        <span className="hidden sm:inline">Làm mới</span>
      </button>

      <button
        type="button"
        onClick={openCreateModal}
        className="btn-3d-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
      >
        <Plus className="h-4 w-4" />
        <span>{embedded ? "Ghi nhận chi thủ công" : "Thêm bản ghi mới"}</span>
      </button>
    </>
  );

  return (
    <div className={embedded ? "space-y-4" : "space-y-4 sm:space-y-5 pb-8"}>
      {/* 1. Header (PageHeader khi độc lập, hoặc thanh công cụ gọn khi nhúng trong Biên lai) */}
      {embedded ? (
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between rounded-2xl border border-sky-400/[0.12] bg-[#0B1324] px-4 py-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-amber-400/25 bg-amber-500/12 text-amber-300">
              <PackagePlus className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <div className="text-xs font-bold text-white truncate">
                Sổ chi phí &amp; Nhập ngoài luồng — Tháng {monthDisplay}
              </div>
              <div className="text-[11px] text-slate-400 truncate">
                Tổng hợp chi phí trừ lợi nhuận Shop và ghi nhận chi thủ công ngoài ngân hàng
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">{headerActions}</div>
        </div>
      ) : (
        <PageHeader
          title="Chi Phí & Nhập Ngoài Luồng"
          subtitle="Ghi nhận chi phí ôm lô hàng, chi tiêu tháng và đối chiếu trừ số dư tài khoản ngân hàng Shop"
          badge={`Tháng ${monthDisplay} · ${stats.totalCount} khoản`}
          icon={PackagePlus}
          iconAccent="amber"
          actions={headerActions}
        />
      )}

      {/* 2. 3 Static StatCards (dùng chung) */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
        <StatCard
          title={`Tổng chi phí tháng ${monthDisplay}`}
          value={formatVND(stats.totalAmount)}
          subtitle={`Đã ghi nhận ${stats.totalCount} khoản chi trong tháng`}
          accent="rose"
          icon={TrendingDown}
        />
        <StatCard
          title={`Nhập ngoài luồng (${externalSharePct}%)`}
          value={formatVND(stats.externalImportTotal)}
          subtitle={`TK Shop: ${formatVND(stats.externalImportShopTotal || 0)} · Ví CN: ${formatVND(personalExternalTotal)}`}
          accent="cyan"
          icon={Boxes}
        />
        <StatCard
          title={`Chi phí biến đổi & sinh hoạt (${monthlySharePct}%)`}
          value={formatVND(stats.monthlyExpenseTotal)}
          subtitle="Ăn uống, cafe, sinh hoạt, vận hành phát sinh"
          accent="amber"
          icon={Coffee}
        />
      </div>

      {/* 3. Main Workspace Panel (TabSwitcher + Filter + 3D Floating Table) */}
      <div className="panel-3d overflow-hidden">
        <div className="border-b border-sky-400/[0.10] bg-[#0B1324] p-3 sm:p-4 space-y-3">
          <TabSwitcher
            tabs={tabs}
            activeTab={activeTab}
            onChange={(tab) => {
              setActiveTab(tab);
              resetPage();
            }}
          />

          <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Tìm lý do, mã trace, tài khoản chi..."
              className="w-full lg:max-w-md"
            />

            <div className="flex flex-wrap items-center gap-2 lg:justify-end">
              <div className="min-w-[205px] flex-1 sm:flex-none">
                <CustomSelect
                  value={selectedAccountId}
                  onChange={(val) => {
                    setSelectedAccountId(val);
                    resetPage();
                  }}
                  options={accountOptions}
                  size="sm"
                  accent="cyan"
                  leadingIcon={<Landmark className="w-3.5 h-3.5 text-sky-400" />}
                  ariaLabel="Lọc theo tài khoản chi"
                />
              </div>

              {zeroAmountCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setHideZeroAmount((prev) => !prev);
                    resetPage();
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                    hideZeroAmount
                      ? "border-amber-400/40 bg-amber-500/18 text-amber-200"
                      : "border-sky-400/15 bg-[#0D1628] text-slate-300 hover:bg-[#13203A]"
                  }`}
                  title={
                    hideZeroAmount
                      ? "Đang ẩn các dòng giữ chỗ đã phân bổ hết (0 đ) — bấm để hiện lại"
                      : "Ẩn các giao dịch giữ chỗ có số tiền bằng 0 đ"
                  }
                >
                  {hideZeroAmount ? (
                    <Eye className="h-3.5 w-3.5 text-amber-300" />
                  ) : (
                    <EyeOff className="h-3.5 w-3.5 text-amber-400" />
                  )}
                  <span>
                    {hideZeroAmount
                      ? `Hiện dòng 0 đ (${zeroAmountCount})`
                      : `Ẩn dòng 0 đ (${zeroAmountCount})`}
                  </span>
                </button>
              )}

              <span className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/[0.12] bg-[#070C17] px-3 py-2 font-mono text-[11px] text-slate-400 tabular-nums">
                <span>Hiển thị:</span>
                <strong className="font-bold text-sky-300">
                  {filteredItems.length}
                </strong>
                <span>/ {items.length}</span>
              </span>
            </div>
          </div>
        </div>

        {/* Mobile 3D Card List (< 640px) */}
        <div className="block sm:hidden bg-[#070C17] p-2.5 space-y-2.5">
          {loading ? (
            <div className="py-12 text-center text-slate-400 flex flex-col items-center justify-center gap-2.5">
              <Loader2 className="w-6 h-6 text-sky-400 animate-spin" />
              <span className="text-xs">Đang tải dữ liệu chi phí...</span>
            </div>
          ) : pagedItems.length === 0 ? (
            <div className="py-12 px-4 text-center space-y-2">
              <PackagePlus className="w-9 h-9 text-slate-600 mx-auto" />
              <div className="text-xs font-semibold text-slate-300">
                Chưa có khoản chi phí nào trong tháng {monthDisplay}
              </div>
              <button
                type="button"
                onClick={openCreateModal}
                className="btn-3d-primary mt-2 inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Ghi nhận khoản chi đầu tiên</span>
              </button>
            </div>
          ) : (
            pagedItems.map((item) => {
              const isExternal = ["external_import", "mavn_import"].includes(
                item.expenseType
              );
              const isZero = Number(item.amount || 0) === 0;
              const isSelected = detailModalOpen && activeItem?.id === item.id;

              return (
                <div
                  key={`mobile-exp-${item.id}`}
                  onClick={() => openDetailModal(item)}
                  className={`rounded-2xl border p-3.5 transition-all active:scale-[0.99] cursor-pointer space-y-2 ${
                    isSelected
                      ? "bg-[#152746] border-sky-400/50"
                      : "bg-[#111C31] border-sky-400/[0.14]"
                  } ${isZero ? "opacity-60" : ""}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    {isExternal ? (
                      <span className="inline-flex items-center gap-1 rounded-lg border border-sky-400/25 bg-sky-500/12 px-2 py-0.5 text-[10.5px] font-bold text-sky-200">
                        <Boxes className="h-3 w-3" /> Nhập ngoài luồng
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-lg border border-amber-400/25 bg-amber-500/12 px-2 py-0.5 text-[10.5px] font-bold text-amber-200">
                        <Coffee className="h-3 w-3" /> Chi phí tháng
                      </span>
                    )}
                    <span
                      className={`font-mono text-xs font-extrabold tabular-nums ${
                        isZero ? "text-slate-500" : "text-rose-400"
                      }`}
                    >
                      {isZero ? formatVND(0) : `-${formatVND(item.amount)}`}
                    </span>
                  </div>

                  <div className="text-xs font-semibold text-white line-clamp-2">
                    {item.reason || "—"}
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t border-sky-400/[0.10] pt-2 text-[11px] text-slate-400">
                    <span className="font-mono tabular-nums">
                      {item.expenseDate}
                      {item.linkedOrderCode ? ` · ${item.linkedOrderCode}` : ""}
                    </span>
                    <div
                      className="inline-flex items-center gap-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {item.paymentReceiptId ? (
                        onViewReceipt ? (
                          <button
                            type="button"
                            onClick={() => onViewReceipt(item)}
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/25 bg-emerald-500/10 px-2 py-1 text-[10.5px] font-semibold text-emerald-300 hover:bg-emerald-500/20 cursor-pointer"
                            title={`Xem biên lai #${item.paymentReceiptId}`}
                          >
                            <Receipt className="h-3 w-3" />
                            <span>#{item.paymentReceiptId}</span>
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/20 bg-emerald-500/10 px-2 py-1 font-mono text-[10.5px] text-emerald-300">
                            <Receipt className="h-3 w-3" />#{item.paymentReceiptId}
                          </span>
                        )
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            className="rounded-lg border border-sky-400/15 bg-[#070C17] p-1.5 text-slate-400 hover:text-amber-300 cursor-pointer"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(item)}
                            className="rounded-lg border border-sky-400/15 bg-[#070C17] p-1.5 text-slate-400 hover:text-rose-400 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Desktop 6-Column 3D Floating Row Cards Table (>= 640px, T2) */}
        <div className="hidden sm:block bg-[#070C17] px-3 py-2 overflow-x-auto custom-scrollbar min-h-[380px]">
          {loading ? (
            <div className="py-20 flex flex-col items-center justify-center gap-3 text-slate-400">
              <Loader2 className="w-7 h-7 text-sky-400 animate-spin" />
              <span className="text-xs">Đang tải dữ liệu chi phí...</span>
            </div>
          ) : pagedItems.length === 0 ? (
            <div className="py-16 px-4 text-center">
              <div className="w-14 h-14 mx-auto mb-4 rounded-2xl bg-[#111C31] border border-sky-400/15 flex items-center justify-center text-slate-500">
                <PackagePlus className="w-7 h-7" />
              </div>
              <h3 className="text-sm font-bold text-white mb-1">
                Chưa có khoản chi phí nào trong tháng {monthDisplay}
              </h3>
              <p className="text-xs text-slate-400 max-w-md mx-auto mb-5">
                Bạn có thể ghi nhận đợt nhập hàng ngoài luồng mới hoặc chi phí ăn uống, vận hành phát sinh trong tháng.
              </p>
              <button
                type="button"
                onClick={openCreateModal}
                className="btn-3d-primary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Ghi nhận khoản chi đầu tiên</span>
              </button>
            </div>
          ) : (
            <table className="w-full min-w-[920px] table-fixed text-left border-separate border-spacing-y-2 text-xs">
              <colgroup>
                <col style={{ width: "12%" }} />
                <col style={{ width: "15%" }} />
                <col style={{ width: "13%" }} />
                <col style={{ width: "26%" }} />
                <col style={{ width: "24%" }} />
                <col style={{ width: "10%" }} />
              </colgroup>
              <thead>
                <tr className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-slate-400 select-none whitespace-nowrap">
                  <th className="bg-[#0B1324] py-3 px-4 rounded-l-xl border-y border-l border-sky-400/[0.08]">
                    NGÀY CHI
                  </th>
                  <th className="bg-[#0B1324] py-3 px-3 border-y border-sky-400/[0.08]">
                    PHÂN LOẠI
                  </th>
                  <th className="bg-[#0B1324] py-3 px-3 border-y border-sky-400/[0.08] text-right">
                    SỐ TIỀN
                  </th>
                  <th className="bg-[#0B1324] py-3 px-3 border-y border-sky-400/[0.08]">
                    LÝ DO / DIỄN GIẢI
                  </th>
                  <th className="bg-[#0B1324] py-3 px-3 border-y border-sky-400/[0.08]">
                    MÃ TRACE &amp; NGUỒN TIỀN
                  </th>
                  <th className="bg-[#0B1324] py-3 px-3 rounded-r-xl border-y border-r border-sky-400/[0.08] text-center">
                    THAO TÁC
                  </th>
                </tr>
              </thead>
              <tbody>
                {pagedItems.map((item) => {
                  const isExternal = ["external_import", "mavn_import"].includes(
                    item.expenseType
                  );
                  const isZero = Number(item.amount || 0) === 0;
                  const isSelected = detailModalOpen && activeItem?.id === item.id;
                  const cellBase = isSelected
                    ? "bg-[#152746] border-sky-400/50 shadow-[inset_0_1px_0_rgba(148,184,242,0.18)]"
                    : "bg-[#111C31] border-sky-400/[0.14] shadow-[inset_0_1px_0_rgba(148,184,242,0.12)] group-hover:bg-[#162440] group-hover:border-sky-400/35";

                  return (
                    <tr
                      key={item.id}
                      onClick={() => openDetailModal(item)}
                      className={`group cursor-pointer transition-colors ${
                        isZero ? "opacity-60" : ""
                      }`}
                    >
                      {/* Col 1: Date */}
                      <td
                        className={`py-3.5 px-4 rounded-l-xl border-y font-mono font-semibold text-slate-200 whitespace-nowrap tabular-nums transition-colors ${cellBase} ${
                          isSelected ? "border-l-[3px] border-l-sky-400" : "border-l"
                        }`}
                      >
                        {item.expenseDate}
                      </td>

                      {/* Col 2: Category */}
                      <td
                        className={`py-3.5 px-3 border-y whitespace-nowrap transition-colors ${cellBase}`}
                      >
                        {isExternal ? (
                          <span className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/25 bg-sky-500/12 px-2.5 py-1 text-[11px] font-bold text-sky-200">
                            <Boxes className="h-3 w-3" />
                            <span>Nhập ngoài luồng</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/25 bg-amber-500/12 px-2.5 py-1 text-[11px] font-bold text-amber-200">
                            <Coffee className="h-3 w-3" />
                            <span>Chi phí tháng</span>
                          </span>
                        )}
                      </td>

                      {/* Col 3: Amount */}
                      <td
                        className={`py-3.5 px-3 border-y text-right font-mono font-extrabold whitespace-nowrap tabular-nums transition-colors ${cellBase} ${
                          isZero ? "text-slate-500" : "text-rose-400"
                        }`}
                      >
                        {isZero ? formatVND(0) : `-${formatVND(item.amount)}`}
                      </td>

                      {/* Col 4: Reason */}
                      <td
                        className={`py-3.5 px-3 border-y max-w-0 transition-colors ${cellBase}`}
                      >
                        <div
                          className="truncate font-semibold text-slate-100"
                          title={item.reason}
                        >
                          {item.reason || "—"}
                        </div>
                      </td>

                      {/* Col 5: Trace Code & Payment Source */}
                      <td
                        className={`py-3.5 px-3 border-y max-w-0 transition-colors ${cellBase}`}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          {item.linkedOrderCode && (
                            <span className="shrink-0 inline-flex items-center gap-1 rounded-md border border-sky-400/20 bg-[#070C17] px-1.5 py-0.5 font-mono text-[10.5px] font-bold text-sky-300">
                              <Tag className="h-2.5 w-2.5" />
                              {item.linkedOrderCode}
                            </span>
                          )}

                          {item.shopBankAccountId && item.bankAccountNumber ? (
                            <span
                              className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${
                                item.bankAccountScope === "SHOP"
                                  ? "border-indigo-400/30 bg-indigo-500/15 text-indigo-200"
                                  : "border-slate-700/80 bg-[#0B1324] text-slate-300"
                              }`}
                            >
                              {item.bankAccountScope === "SHOP"
                                ? "TK Shop"
                                : "Ví CN"}
                            </span>
                          ) : item.paymentReceiptId ? (
                            <span className="inline-flex items-center gap-1 font-mono text-[10.5px] text-emerald-300">
                              <Receipt className="h-3 w-3" />#
                              {item.paymentReceiptId}
                            </span>
                          ) : (
                            <span className="rounded-md border border-slate-700/60 bg-[#0B1324] px-1.5 py-0.5 text-[10px] text-slate-400">
                              Tiền mặt / Ví CN
                            </span>
                          )}
                        </div>
                        {item.shopBankAccountId && item.bankAccountNumber && (
                          <div className="mt-0.5 truncate font-mono text-[10.5px] text-slate-400">
                            {item.bankShortCode ||
                              item.bankAccountLabel ||
                              "Ngân hàng"}{" "}
                            ({item.bankAccountNumber})
                          </div>
                        )}
                      </td>

                      {/* Col 6: Actions */}
                      <td
                        className={`py-3.5 px-3 rounded-r-xl border-y border-r text-center whitespace-nowrap transition-colors ${cellBase}`}
                      >
                        <div className="inline-flex items-center gap-1">
                          {item.paymentReceiptId ? (
                            onViewReceipt ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onViewReceipt(item);
                                }}
                                title={`Xem biên lai gốc #${item.paymentReceiptId}`}
                                className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/25 bg-emerald-500/10 px-2 py-1 text-[10.5px] font-semibold text-emerald-300 transition hover:border-emerald-400/50 hover:bg-emerald-500/20 cursor-pointer"
                              >
                                <ExternalLink className="h-3 w-3" />
                                <span>#{item.paymentReceiptId}</span>
                              </button>
                            ) : (
                              <span
                                title={`Đồng bộ từ Biên lai #${item.paymentReceiptId}`}
                                className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/20 bg-emerald-500/10 px-2 py-1 font-mono text-[10.5px] text-emerald-300"
                              >
                                <Receipt className="h-3 w-3" />#{item.paymentReceiptId}
                              </span>
                            )
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openEditModal(item);
                                }}
                                title="Chỉnh sửa"
                                className="rounded-lg border border-sky-400/15 bg-[#070C17] p-1.5 text-slate-400 transition hover:border-amber-400/40 hover:text-amber-300 cursor-pointer"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDelete(item);
                                }}
                                title="Xóa bản ghi"
                                className="rounded-lg border border-sky-400/15 bg-[#070C17] p-1.5 text-slate-400 transition hover:border-rose-400/40 hover:text-rose-400 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Pagination Footer */}
        {!loading && filteredItems.length > 0 && (
          <div className="px-4 py-3 bg-[#0B1324] border-t border-sky-400/[0.10]">
            <TablePagination
              currentPage={page}
              totalPages={Math.ceil(filteredItems.length / pageSize) || 1}
              pageSize={pageSize}
              onPageChange={setPage}
              onPageSizeChange={(newSize) => {
                setPageSize(newSize);
                resetPage();
              }}
              className="pt-0 border-t-0"
            />
          </div>
        )}
      </div>

      {/* Modal Tạo Mới */}
      <ExternalImportCreateModal
        isOpen={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        onSubmit={handleCreateSubmit}
        formData={formData}
        setFormData={setFormData}
        accounts={accounts}
        submitting={submitting}
        formatVND={formatVND}
      />

      {/* Modal Chỉnh Sửa */}
      <ExternalImportEditModal
        isOpen={editModalOpen}
        onClose={() => setEditModalOpen(false)}
        onSubmit={handleEditSubmit}
        activeItem={activeItem}
        formData={formData}
        setFormData={setFormData}
        accounts={accounts}
        submitting={submitting}
        formatVND={formatVND}
      />

      {/* Slide-Over Drawer Chi Tiết */}
      <ExternalImportDetailModal
        isOpen={detailModalOpen}
        onClose={() => setDetailModalOpen(false)}
        activeItem={activeItem}
        formatVND={formatVND}
        onEdit={openEditModal}
        onDelete={handleDelete}
        onViewReceipt={onViewReceipt}
      />
    </div>
  );
};
