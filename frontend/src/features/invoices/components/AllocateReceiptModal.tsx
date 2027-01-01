import React, { useState, useEffect, useRef } from "react";
import {
  X,
  Link2,
  ShoppingCart,
  Building2,
  CheckCircle2,
  AlertCircle,
  Receipt,
  Gift,
  PackagePlus,
  DollarSign,
  CreditCard,
  Calendar,
  Banknote,
} from "lucide-react";
import {
  allocateInvoiceReceipt,
  getFinanceSummary,
  getFixedCosts,
  getMatchableOrders,
  type MatchableOrder,
} from "../api/invoicesApiClient";
import { StatusBadge } from "@/features/orders/components/StatusBadge";
import { CurrencyInputVN, CustomSelect } from "@/shared/components";
import { apiClient } from "@/shared/api/apiClient";
import type { FinanceSummaryData } from "@/features/finance/types";
import type { SupplierCostLogItem } from "@/features/suppliers/types";
import type { RefundCredit } from '@/features/credits/components/CreditRefundModal';

interface InvoiceReceipt {
  id: number;
  id_order: string | null;
  payment_date: string;
  amount: number;
  unallocated_amount?: string | number;
  status?: string;
  sender: string;
  receiver: string;
  gateway: string;
  reference_code: string;
  sepay_transaction_id: string;
  transfer_type: "in" | "out" | string;
  note: string;
}

export type AllocationType =
  | "REFUND_CREDIT"
  | "ORDER"
  | "SUPPLIER_ORDER"
  | "OPERATIONAL_EXPENSE"
  | "OTHER_INCOME"
  | "EXTERNAL_IMPORT"
  | "FIXED_COST"
  | "PERSONAL_DEBT"
  | "INSTALLMENT"
  | "CASH_WITHDRAWAL";

interface AllocateReceiptModalProps {
  receipt: InvoiceReceipt | null;
  isOpen: boolean;
  initialAllocationType?: AllocationType | null;
  onClose: () => void;
  onSuccess: () => void;
}

const OUT_ALLOCATION_TYPES = new Set<AllocationType>([
  "REFUND_CREDIT",
  "FIXED_COST",
  "PERSONAL_DEBT",
  "INSTALLMENT",
  "EXTERNAL_IMPORT",
  "SUPPLIER_ORDER",
  "OPERATIONAL_EXPENSE",
  "CASH_WITHDRAWAL",
]);

const IN_ALLOCATION_TYPES = new Set<AllocationType>(["ORDER", "OTHER_INCOME"]);

interface AllocationOptionMeta {
  type: AllocationType;
  label: string;
  desc: string;
  activeClass: string;
  badgeClass: string;
  iconClass: string;
  icon: React.ComponentType<{ className?: string }>;
}

const OUT_ALLOCATION_OPTIONS: AllocationOptionMeta[] = [
  {type:'REFUND_CREDIT',label:'Hoàn credit khách hàng',desc:'Gán khoản tiền đã chi để hoàn credit',activeClass:'bg-emerald-500/15 border-emerald-500/50 text-emerald-300',badgeClass:'bg-emerald-500/15 text-emerald-200',iconClass:'text-emerald-400',icon:CreditCard},
  {
    type: "FIXED_COST",
    label: "Chi Phí Cố Định",
    desc: "Server, mặt bằng, tool",
    activeClass: "bg-purple-500/15 border-purple-500/50 text-purple-300 shadow-md shadow-purple-950/40",
    badgeClass: "bg-purple-500/15 border-purple-500/35 text-purple-200",
    iconClass: "text-purple-400",
    icon: Building2,
  },
  {
    type: "PERSONAL_DEBT",
    label: "Trả Nợ Cá Nhân",
    desc: "Thẻ tín dụng, nợ ngoài",
    activeClass: "bg-rose-500/15 border-rose-500/50 text-rose-300 shadow-md shadow-rose-950/40",
    badgeClass: "bg-rose-500/15 border-rose-500/35 text-rose-200",
    iconClass: "text-rose-400",
    icon: CreditCard,
  },
  {
    type: "INSTALLMENT",
    label: "Trả Góp Theo Kỳ",
    desc: "Hợp đồng mua trả góp",
    activeClass: "bg-cyan-500/15 border-cyan-500/50 text-cyan-300 shadow-md shadow-cyan-950/40",
    badgeClass: "bg-cyan-500/15 border-cyan-500/35 text-cyan-200",
    iconClass: "text-cyan-400",
    icon: Calendar,
  },
  {
    type: "EXTERNAL_IMPORT",
    label: "Nhập Ngoài Luồng",
    desc: "Mua nguồn, NCC ngoài",
    activeClass: "bg-amber-500/15 border-amber-500/50 text-amber-300 shadow-md shadow-amber-950/40",
    badgeClass: "bg-amber-500/15 border-amber-500/35 text-amber-200",
    iconClass: "text-amber-400",
    icon: PackagePlus,
  },
  {
    type: "SUPPLIER_ORDER",
    label: "Thanh toán NCC",
    desc: "Gán theo mã đơn",
    activeClass: "bg-cyan-500/10 border-cyan-500/40 text-cyan-200",
    badgeClass: "bg-sky-500/15 border-sky-500/35 text-sky-200",
    iconClass: "text-cyan-400",
    icon: Link2,
  },
  {
    type: "CASH_WITHDRAWAL",
    label: "Rút Tiền Mặt",
    desc: "Cộng thẳng vào Ví Tiền Mặt cá nhân (không trừ Lợi nhuận Shop)",
    activeClass: "bg-amber-500/15 border-amber-500/50 text-amber-300 shadow-md shadow-amber-950/40",
    badgeClass: "bg-amber-500/15 border-amber-500/35 text-amber-200",
    iconClass: "text-amber-400",
    icon: Banknote,
  },
  {
    type: "OPERATIONAL_EXPENSE",
    label: "Chi Phí Đột Xuất",
    desc: "Ăn uống, sửa xe, chi ngoài (không trừ Lợi nhuận ròng)",
    activeClass: "bg-emerald-500/15 border-emerald-500/50 text-emerald-300 shadow-md shadow-emerald-950/40",
    badgeClass: "bg-emerald-500/15 border-emerald-500/35 text-emerald-200",
    iconClass: "text-emerald-400",
    icon: DollarSign,
  },
];

const IN_ALLOCATION_OPTIONS: AllocationOptionMeta[] = [
  {
    type: "ORDER",
    label: "Đơn Khách Hàng",
    desc: "Gán mã #MAVC, #MAVL",
    activeClass: "bg-cyan-500/10 border-cyan-500/40 text-cyan-300 shadow-md shadow-cyan-950/40",
    badgeClass: "bg-cyan-500/15 border-cyan-500/35 text-cyan-200",
    iconClass: "text-cyan-400",
    icon: ShoppingCart,
  },
  {
    type: "OTHER_INCOME",
    label: "Khách Tip / Tặng Thêm",
    desc: "Thu ngoài luồng đơn",
    activeClass: "bg-pink-500/10 border-pink-500/40 text-pink-300 shadow-md shadow-pink-950/40",
    badgeClass: "bg-pink-500/15 border-pink-500/35 text-pink-200",
    iconClass: "text-pink-400",
    icon: Gift,
  },
];

export const AllocateReceiptModal: React.FC<AllocateReceiptModalProps> = ({
  receipt,
  isOpen,
  initialAllocationType = null,
  onClose,
  onSuccess,
}) => {
  const [allocationType, setAllocationType] = useState<AllocationType>("ORDER");
  const [showTypePicker, setShowTypePicker] = useState<boolean>(!initialAllocationType);
  const [targetCode, setTargetCode] = useState<string>("");
  const [refundCredits,setRefundCredits]=useState<RefundCredit[]>([]);
  const [refundSearch,setRefundSearch]=useState('');
  const [refundLoading,setRefundLoading]=useState(false);
  const selectedRefund=refundCredits.find(c=>c.credit_code===targetCode);
  useEffect(()=>{
    if(!isOpen||allocationType!=='REFUND_CREDIT')return;
    const abort=new AbortController();setRefundLoading(true);
    fetch(`/api/credits/refund-options?search=${encodeURIComponent(refundSearch)}`,{signal:abort.signal,credentials:'include'}).then(async r=>{if(!r.ok)throw new Error('Không thể tải credit.');return r.json();})
      .then(data=>{if(!abort.signal.aborted)setRefundCredits(data.credits||[]);}).catch(e=>{if(!abort.signal.aborted)setError(e.message);}).finally(()=>{if(!abort.signal.aborted)setRefundLoading(false);});
    return()=>abort.abort();
  },[isOpen,allocationType,refundSearch]);
  const [amount, setAmount] = useState<string>("");
  const [note, setNote] = useState<string>("");
  const [importId, setImportId] = useState<string>("");
  const [supplierName, setSupplierName] = useState<string>("");
  const [fixedCosts, setFixedCosts] = useState<any[]>([]);
  const [selectedFixedCostId, setSelectedFixedCostId] = useState<string>("");
  const [loadingFixedCosts, setLoadingFixedCosts] = useState<boolean>(false);
  const [debts, setDebts] = useState<FinanceSummaryData["personalAssets"]>([]);
  const [selectedDebtId, setSelectedDebtId] = useState<string>("");
  const [cashAccounts, setCashAccounts] = useState<FinanceSummaryData["personalAssets"]>([]);
  const [selectedCashAccountId, setSelectedCashAccountId] = useState<string>("");
  const [installments, setInstallments] = useState<FinanceSummaryData["installments"]>([]);
  const [selectedInstallmentId, setSelectedInstallmentId] = useState<string>("");
  const [loadingSummary, setLoadingSummary] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const paymentKeys = useRef(new Map<string, string>());
  const [error, setError] = useState<string | null>(null);
  const [matchedOrder, setMatchedOrder] = useState<MatchableOrder | null>(null);
  const [orderLookup, setOrderLookup] = useState<"idle" | "loading" | "loaded" | "error">("idle");
  const [supplierCosts, setSupplierCosts] = useState<SupplierCostLogItem[]>([]);
  const [supplierCostId, setSupplierCostId] = useState("");
  const [supplierLookup, setSupplierLookup] = useState<"idle" | "loading" | "loaded" | "error">("idle");

  const availableAmount = receipt
    ? Number(receipt.unallocated_amount !== undefined ? receipt.unallocated_amount : receipt.amount)
    : 0;

  const generateRandomImportId = () => `IMP-${Math.floor(100 + Math.random() * 900)}`;
  const supplierCost = supplierCosts.find((cost) => String(cost.id) === supplierCostId);
  const orderCode = targetCode.trim().replace(/^#/, "").toUpperCase();
  const exactOrder = allocationType === "ORDER" && matchedOrder?.orderCode.toUpperCase() === orderCode
    ? matchedOrder : null;
  const allocationLimit = Math.min(availableAmount,
    allocationType === "ORDER" ? exactOrder?.remaining_amount ?? 0
      : allocationType === "SUPPLIER_ORDER" ? supplierCost?.remaining_debt ?? 0
      : allocationType === 'REFUND_CREDIT' ? selectedRefund?.available_amount ?? 0
      : availableAmount);

  useEffect(() => {
    setSupplierCosts([]);
    setSupplierCostId("");
    const code = targetCode.trim();
    if (!isOpen || allocationType !== "SUPPLIER_ORDER" || !code) {
      setSupplierLookup("idle");
      return;
    }

    setSupplierLookup("loading");
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await apiClient(
          `/api/suppliers/cost-logs?outstandingOnly=true&limit=100&orderCodeSearch=${encodeURIComponent(code)}`,
          { signal: controller.signal },
        );
        if (!response.ok) throw new Error();
        const result = await response.json();
        if (controller.signal.aborted) return;
        const costs: SupplierCostLogItem[] = result.data;
        setSupplierCosts(costs);
        setSupplierLookup("loaded");
        if (costs.length === 1) {
          setSupplierCostId(String(costs[0].id));
          setAmount(String(Math.min(availableAmount, costs[0].remaining_debt)));
        }
      } catch {
        if (!controller.signal.aborted) setSupplierLookup("error");
      }
    }, 350);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [allocationType, availableAmount, isOpen, targetCode]);

  useEffect(() => {
    setMatchedOrder(null);
    if (!isOpen || allocationType !== "ORDER" || !orderCode) {
      setOrderLookup("idle");
      return;
    }

    setOrderLookup("loading");
    const controller = new AbortController();
    const { signal } = controller;
    const timer = setTimeout(async () => {
      try {
        const res = await getMatchableOrders({ query: orderCode, limit: 5, signal });
        const json = await res.json();
        if (signal.aborted) return;
        if (!res.ok || !json.success || !Array.isArray(json.data)) throw new Error();
        const orders: MatchableOrder[] = json.data;
        const exact = orders.find((order) => order.orderCode.toUpperCase() === orderCode);
        if (exact && !Number.isFinite(exact.remaining_amount)) throw new Error();
        if (exact && exact.remaining_amount > 0) {
          setMatchedOrder(exact);
          setAmount(String(Math.min(availableAmount, exact.remaining_amount)));
        }
        setOrderLookup("loaded");
      } catch {
        if (!signal.aborted) setOrderLookup("error");
      }
    }, 400);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [orderCode, allocationType, availableAmount, isOpen, receipt?.id]);

  useEffect(() => {
    let cancelled = false;
    if (receipt) {
      paymentKeys.current.clear();
      setDebts([]);
      setInstallments([]);
      setSelectedDebtId("");
      setSelectedInstallmentId("");
      setSummaryError(null);
      setLoadingSummary(receipt.transfer_type === "out");
      const avail = Number(receipt.unallocated_amount !== undefined ? receipt.unallocated_amount : receipt.amount);
      setAmount(String(avail));
      const isOut = receipt.transfer_type === "out";

      if (isOut) {
        const hasValidInitial = Boolean(
          initialAllocationType && OUT_ALLOCATION_TYPES.has(initialAllocationType)
        );
        const resolvedType: AllocationType = hasValidInitial
          ? (initialAllocationType as AllocationType)
          : "FIXED_COST";
        setAllocationType(resolvedType);
        setShowTypePicker(!hasValidInitial);
        setImportId(generateRandomImportId());
        setSupplierName("");
        setTargetCode("");

        // Tự động nạp danh sách chi phí cố định để gợi ý khớp
        setLoadingFixedCosts(true);
        getFixedCosts()
          .then((res) => (res.ok ? res.json() : { items: [] }))
          .then((data) => {
            if (cancelled) return;
            const items = (data.items || []).filter((i: any) => i.isActive);
            setFixedCosts(items);
            const matched = items.find((i: any) => Number(i.amount) === avail);
            if (matched) {
              setSelectedFixedCostId(String(matched.id));
            } else if (items.length > 0) {
              setSelectedFixedCostId(String(items[0].id));
            } else if (!hasValidInitial) {
              setAllocationType((current) => current === "FIXED_COST" ? "OPERATIONAL_EXPENSE" : current);
            }
          })
          .catch((err) => console.error("Lỗi nạp chi phí cố định:", err))
          .finally(() => {
            if (!cancelled) setLoadingFixedCosts(false);
          });

        getFinanceSummary()
          .then(async (response) => {
            if (!response.ok) throw new Error("Finance summary request failed");
            const { success, data } = await response.json() as { success?: boolean; data?: FinanceSummaryData };
            if (cancelled) return;
            if (!success || !Array.isArray(data?.personalAssets) || !Array.isArray(data?.installments)) {
              throw new Error("Invalid finance summary response");
            }
            const activeDebts = data.personalAssets.filter(
              (asset) => asset.type === "DEBT_PAYABLE" && Number(asset.amount) > 0
            );
            const activeCashAccounts = data.personalAssets.filter(
              (asset: any) => asset.type === "CASH_BANK" && (asset.accountType === "cash" || asset.bankShortCode === "CASH")
            );
            const activeInstallments = data.installments.filter((installment) => installment.isEffective !== false);
            setDebts(activeDebts);
            setCashAccounts(activeCashAccounts);
            setInstallments(activeInstallments);
            setSelectedDebtId(activeDebts[0] ? String(activeDebts[0].id) : "");
            setSelectedCashAccountId(activeCashAccounts[0] ? String((activeCashAccounts[0] as any).bankAccountId || activeCashAccounts[0].id) : "");
            setSelectedInstallmentId(activeInstallments[0] ? String(activeInstallments[0].id) : "");
            if (resolvedType === "PERSONAL_DEBT" && activeDebts[0] && Number(activeDebts[0].amount) > 0) {
              setAmount(String(Math.min(avail, Number(activeDebts[0].amount))));
            } else if (resolvedType === "INSTALLMENT" && activeInstallments[0] && Number(activeInstallments[0].monthlyAmount) > 0) {
              setAmount(String(Math.min(avail, Number(activeInstallments[0].monthlyAmount))));
            }
          })
          .catch(() => {
            if (!cancelled) setSummaryError("Không thể tải dữ liệu nợ và trả góp. Hãy mở lại màn hình phân bổ để thử lại.");
          })
          .finally(() => {
            if (!cancelled) setLoadingSummary(false);
          });
      } else {
        const hasValidInitial = Boolean(
          initialAllocationType && IN_ALLOCATION_TYPES.has(initialAllocationType)
        );
        setAllocationType(hasValidInitial ? (initialAllocationType as AllocationType) : "ORDER");
        setShowTypePicker(!hasValidInitial);
        setImportId("");
        setSupplierName("");
        if (receipt.note) {
          const match = receipt.note.match(/MAV[CLKS]\w+/i);
          if (match) {
            setTargetCode(match[0].toUpperCase());
          } else {
            setTargetCode("");
            if (!hasValidInitial && /tip|tang|cho thêm|cho them/i.test(receipt.note)) {
              setAllocationType("OTHER_INCOME");
            }
          }
        } else {
          setTargetCode("");
        }
      }

      setNote("");
      setError(null);
    }
    return () => {
      cancelled = true;
    };
  }, [receipt, initialAllocationType]);

  if (!isOpen || !receipt) return null;

  const formatCurrency = (val: number) =>
    new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(val);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setError(null);

    const allocAmount = Number(amount);
    if (isNaN(allocAmount) || allocAmount <= 0) {
      setError("Số tiền phân bổ phải lớn hơn 0 ₫.");
      return;
    }

    if (allocAmount > availableAmount) {
      setError(`Số tiền vượt quá số dư khả dụng (${formatCurrency(availableAmount)}).`);
      return;
    }

    if(allocationType==='REFUND_CREDIT' && (!selectedRefund||allocAmount>allocationLimit||!Number.isSafeInteger(allocAmount))) {setError('Chọn credit và số tiền nguyên đồng không vượt mức khả dụng.');return;}
    if (allocationType === "FIXED_COST" && !selectedFixedCostId) {
      setError("Vui lòng chọn Khoản chi phí cố định cần khớp.");
      return;
    }

    if (allocationType === "PERSONAL_DEBT" && !selectedDebtId) {
      setError("Vui lòng chọn Khoản nợ cá nhân cần trả bớt.");
      return;
    }

    if (allocationType === "INSTALLMENT" && !selectedInstallmentId) {
      setError("Vui lòng chọn Khoản trả góp cần thanh toán kỳ.");
      return;
    }

    if (allocationType === "ORDER" && !exactOrder) {
      setError("Vui lòng nhập đúng mã đơn còn thiếu tiền.");
      return;
    }
    if (allocationType === "SUPPLIER_ORDER" &&
        (!supplierCost || supplierCost.id_order.toUpperCase() !== targetCode.trim().toUpperCase() ||
          allocAmount > allocationLimit)) {
      setError("Chọn khoản công nợ NCC và nhập số tiền trong giới hạn khả dụng.");
      return;
    }

    if (allocationType === "ORDER" && allocAmount > allocationLimit) {
      setError(`Số tiền phân bổ vượt số còn thiếu (${formatCurrency(allocationLimit)}).`);
      return;
    }

    if (allocationType === "EXTERNAL_IMPORT" && !supplierName.trim()) {
      setError("Vui lòng nhập Thông tin nhập hàng.");
      return;
    }

    if (allocationType === "CASH_WITHDRAWAL" && cashAccounts.length === 0) {
      setError("Chưa có Ví Tiền Mặt cá nhân. Vui lòng tạo Ví Tiền Mặt trong Danh mục Tài khoản trước.");
      return;
    }

    setLoading(true);

    try {
      const selectedDebtObj = debts.find((d) => String(d.id) === selectedDebtId);
      const selectedInstObj = installments.find((i) => String(i.id) === selectedInstallmentId);

      const finalNote = allocationType === "EXTERNAL_IMPORT"
        ? supplierName.trim()
        : allocationType === "PERSONAL_DEBT"
        ? (note.trim() || `Trả bớt nợ "${selectedDebtObj?.name || selectedDebtId}"`)
        : allocationType === "INSTALLMENT"
        ? (note.trim() || `Thanh toán trả góp "${selectedInstObj?.name || selectedInstallmentId}"`)
        : allocationType === "CASH_WITHDRAWAL"
        ? (note.trim() || "Rút tiền mặt về ví")
        : (note.trim() || (allocationType === "OTHER_INCOME" ? "Khách tip / tặng thêm" : ""));

      const finalTargetCode = allocationType === "FIXED_COST"
        ? `FIXED_COST_${selectedFixedCostId}`
        : allocationType === "PERSONAL_DEBT"
        ? `PERSONAL_DEBT_${selectedDebtId}`
        : allocationType === "INSTALLMENT"
        ? `INSTALLMENT_${selectedInstallmentId}`
        : allocationType === "CASH_WITHDRAWAL"
        ? (selectedCashAccountId ? `CASH_ACCOUNT_${selectedCashAccountId}` : null)
        : allocationType === "EXTERNAL_IMPORT"
        ? (importId.trim() || generateRandomImportId())
        : allocationType === "SUPPLIER_ORDER"
        ? supplierCostId
        : allocationType === 'REFUND_CREDIT' ? selectedRefund?.credit_code ?? null
        : (exactOrder?.orderCode ?? null);

      const allocation = {
        allocation_type: allocationType,
        target_code: finalTargetCode,
        amount: allocAmount,
        note: finalNote,
      };
      let idempotencyKey: string | undefined;
      if (allocationType === "PERSONAL_DEBT" || allocationType === "ORDER" || allocationType === 'REFUND_CREDIT') {
        const request = JSON.stringify([receipt.id, allocation]);
        idempotencyKey = paymentKeys.current.get(request) ?? crypto.randomUUID();
        paymentKeys.current.set(request, idempotencyKey);
      }
      const res = await allocateInvoiceReceipt(receipt.id, { ...allocation, idempotencyKey });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Phân bổ biên lai thất bại.");
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err.message || "Đã xảy ra lỗi khi phân bổ biên lai.");
    } finally {
      setLoading(false);
    }
  };

  const handleSetFullAmount = () => {
    setAmount(String(allocationLimit));
  };

  const handleSetHalfAmount = () => {
    setAmount(String(Math.floor(allocationLimit / 2)));
  };

  const isOut = receipt.transfer_type === "out";

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-fadeIn">
      <div className="relative w-full max-w-xl bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-5 border-b border-slate-800/80 bg-slate-900/90">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
              <Link2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white tracking-wide">PHÂN BỔ BẢN GHI & GÁN MÃ ĐƠN</h2>
              <p className="text-xs text-slate-400">
                {isOut ? "Phân bổ biên lai tiền ra (Chi phí / Nhập ngoài luồng)" : "Gán biên lai tiền vào (Đơn hàng / Tip khách)"}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-white bg-slate-800/50 hover:bg-slate-800 rounded-xl transition-all"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto custom-scrollbar space-y-5">
          {/* Info Card - Original Receipt */}
          <div className="p-4 rounded-2xl bg-slate-950/60 border border-slate-800/80 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400 flex items-center gap-1.5 font-medium">
                <Receipt className="w-4 h-4 text-cyan-400" />
                Mã Giao Dịch Ngân Hàng:
              </span>
              <span className="font-mono font-bold text-cyan-300 bg-cyan-500/10 px-2.5 py-0.5 rounded-lg border border-cyan-500/20">
                {receipt.sepay_transaction_id || receipt.reference_code || `#REC-${receipt.id}`}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1 border-t border-slate-800/60">
              <div>
                <span className="text-[11px] text-slate-500 block">Số tiền gốc</span>
                <span className="font-mono font-bold text-slate-200">{formatCurrency(receipt.amount)}</span>
              </div>
              <div>
                <span className="text-[11px] text-slate-500 block">Số dư khả dụng</span>
                <span className="font-mono font-bold text-emerald-400">{formatCurrency(availableAmount)}</span>
              </div>
            </div>

            {receipt.note && (
              <div className="text-[11px] text-slate-400 font-mono bg-slate-900/80 p-2.5 rounded-xl border border-slate-800/60 truncate">
                <span className="text-slate-500 block text-[10px] uppercase font-sans font-semibold mb-0.5">
                  Nội dung chuyển khoản gốc:
                </span>
                {receipt.note}
              </div>
            )}
          </div>

          {error && (
            <div className="flex items-center gap-2 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs font-medium">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          {/* Allocation Type Selector (Direct banner when pre-selected, full grid on demand) */}
          {(() => {
            const options = isOut ? OUT_ALLOCATION_OPTIONS : IN_ALLOCATION_OPTIONS;
            const currentOption = options.find((o) => o.type === allocationType) || options[0];
            const CurrentIcon = currentOption.icon;

            const handlePickType = (nextType: AllocationType) => {
              setAllocationType(nextType);
              if (nextType === "PERSONAL_DEBT" && debts.length > 0 && !selectedDebtId) {
                setSelectedDebtId(String(debts[0].id));
                if (Number(debts[0].amount) > 0) {
                  setAmount(String(Math.min(availableAmount, Number(debts[0].amount))));
                }
              } else if (nextType === "INSTALLMENT" && installments.length > 0 && !selectedInstallmentId) {
                setSelectedInstallmentId(String(installments[0].id));
                if (Number(installments[0].monthlyAmount) > 0) {
                  setAmount(String(Math.min(availableAmount, Number(installments[0].monthlyAmount))));
                }
              } else if (nextType === "EXTERNAL_IMPORT" && !importId) {
                setImportId(generateRandomImportId());
              }
              if (initialAllocationType) {
                setShowTypePicker(false);
              }
            };

            return (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-300">LOẠI MỤC ĐÍCH PHÂN BỔ</label>
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-lg ${isOut ? "bg-amber-500/10 text-amber-300 border border-amber-500/20" : "bg-emerald-500/10 text-emerald-300 border border-emerald-500/20"}`}>
                    {isOut ? "TIỀN RA NGÂN HÀNG" : "TIỀN VÀO NGÂN HÀNG"}
                  </span>
                </div>

                {!showTypePicker && (
                  <div className={`p-3 rounded-2xl border flex items-center justify-between gap-3 ${currentOption.badgeClass}`}>
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="p-2 rounded-xl bg-slate-900/90 border border-slate-800 shrink-0">
                        <CurrentIcon className={`w-4 h-4 ${currentOption.iconClass}`} />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white truncate">{currentOption.label}</div>
                        <div className="text-[10.5px] text-slate-300/80 truncate">{currentOption.desc}</div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowTypePicker(true)}
                      className="px-2.5 py-1 rounded-lg bg-slate-900/80 hover:bg-slate-800 border border-slate-700/80 text-[11px] font-semibold text-slate-200 transition-colors cursor-pointer shrink-0"
                    >
                      Đổi loại
                    </button>
                  </div>
                )}

                {showTypePicker && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {options.map((opt) => {
                      const OptIcon = opt.icon;
                      const isActive = allocationType === opt.type;
                      return (
                        <button
                          key={opt.type}
                          type="button"
                          aria-pressed={isActive}
                          onClick={() => handlePickType(opt.type)}
                          className={`p-3 rounded-2xl border text-left flex items-center gap-2.5 transition-all cursor-pointer ${
                            isActive
                              ? opt.activeClass
                              : "bg-slate-950/40 border-slate-800 text-slate-400 hover:border-slate-700"
                          }`}
                        >
                          <div className="p-2 rounded-xl bg-slate-900 border border-slate-800 shrink-0">
                            <OptIcon className={`w-4 h-4 ${opt.iconClass}`} />
                          </div>
                          <div>
                            <div className="text-xs font-bold text-slate-200">{opt.label}</div>
                            <div className="text-[10px] text-slate-400">{opt.desc}</div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()}

          {/* FIXED_COST Fields (For Chi Phí Cố Định) */}
          {allocationType==='REFUND_CREDIT'&&<div className="space-y-2"><label className="text-xs font-semibold text-slate-300">Credit cần hoàn tiền</label><CustomSelect value={targetCode} onChange={code=>{setTargetCode(code);const credit=refundCredits.find(c=>c.credit_code===code);if(credit)setAmount(String(Math.min(availableAmount,credit.available_amount)));}} options={refundCredits.map(c=>({value:c.credit_code,label:`${c.credit_code} · ${c.customer_name} · còn ${formatCurrency(c.available_amount)}`}))} searchable onSearchChange={setRefundSearch} ariaLabel="Credit cần hoàn tiền" disabled={refundLoading||loading}/><p className="text-xs text-slate-400">Gán khoản tiền đã chi, không trừ STK lần nữa. Credit còn khả dụng: {formatCurrency(selectedRefund?.available_amount||0)}.</p></div>}
          {allocationType === "FIXED_COST" && (
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-300">
                CHỌN KHOẢN CHI PHÍ CỐ ĐỊNH CẦN KHỚP *
              </label>
              {loadingFixedCosts ? (
                <div className="p-3 bg-slate-950/60 rounded-xl text-xs text-slate-400">Đang tải danh sách chi phí...</div>
              ) : fixedCosts.length === 0 ? (
                <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl text-xs text-amber-300">
                  Chưa có khoản chi phí cố định nào đang kích hoạt trong Trung Tâm Tài Chính.
                </div>
              ) : (
                <CustomSelect
                  value={selectedFixedCostId}
                  onChange={setSelectedFixedCostId}
                  size="sm"
                  accent="purple"
                  placeholder="-- Chọn khoản chi phí (Server, Mặt bằng, Tool...) --"
                  className="bg-slate-950/80 border-slate-800 font-semibold"
                  options={fixedCosts.map((f: any) => ({
                    value: String(f.id),
                    label: `${f.name} • ${formatCurrency(f.amount)} ${f.isPaidThisMonth ? "✓ (Đã trả tháng này)" : "⚠️ (Chưa thanh toán)"}`,
                  }))}
                />
              )}
              <div className="p-2.5 rounded-xl bg-purple-500/10 border border-purple-500/20 text-[11px] text-purple-300">
                💡 Khớp với Chi phí cố định sẽ bảo toàn 100% Tài Sản Ròng và không bị trừ double vào Lợi Nhuận P&L.
              </div>
            </div>
          )}

          {/* PERSONAL_DEBT Fields (For Trả Nợ Cá Nhân / Thẻ Tín Dụng) */}
          {allocationType === "PERSONAL_DEBT" && (
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-300">
                CHỌN KHOẢN NỢ CẦN TRẢ BỚT *
              </label>
              {loadingSummary ? (
                <div className="p-3 bg-slate-950/60 rounded-xl text-xs text-slate-400">Đang tải danh sách khoản nợ...</div>
              ) : summaryError ? (
                <div role="alert" className="p-3 bg-rose-500/10 border border-rose-500/20 rounded-xl text-xs text-rose-300">
                  {summaryError}
                </div>
              ) : debts.length === 0 ? (
                <div className="p-3 bg-rose-500/10 border border-rose-500/20 rounded-xl text-xs text-rose-300">
                  Không có khoản nợ cá nhân nào còn dư nợ trong Trung Tâm Tài Chính.
                </div>
              ) : (
                <CustomSelect
                  value={selectedDebtId}
                  onChange={(dId) => {
                    setSelectedDebtId(dId);
                    const found = debts.find((d) => String(d.id) === dId);
                    if (found && Number(found.amount) > 0) {
                      setAmount(String(Math.min(availableAmount, Number(found.amount))));
                    }
                  }}
                  size="sm"
                  accent="rose"
                  placeholder="-- Chọn khoản nợ cá nhân / thẻ tín dụng --"
                  className="bg-slate-950/80 border-slate-800 font-semibold"
                  options={debts.map((d) => ({
                    value: String(d.id),
                    label: `${d.name} • Dư nợ: ${formatCurrency(d.amount)} ${d.debtDueDay ? `(Hạn ngày ${d.debtDueDay})` : ""}`,
                  }))}
                />
              )}
              <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-[11px] text-rose-300">
                💡 Trả bớt nợ sẽ tự động làm giảm Dư nợ trong Tài Sản Ròng (Net Worth), không tính vào chi phí Shop P&L.
              </div>
            </div>
          )}

          {/* INSTALLMENT Fields (For Trả Góp Theo Kỳ) */}
          {allocationType === "INSTALLMENT" && (
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-300">
                CHỌN HỢP ĐỒNG TRẢ GÓP CẦN THANH TOÁN *
              </label>
              {loadingSummary ? (
                <div className="p-3 bg-slate-950/60 rounded-xl text-xs text-slate-400">Đang tải danh sách trả góp...</div>
              ) : summaryError ? (
                <div role="alert" className="p-3 bg-rose-500/10 border border-rose-500/20 rounded-xl text-xs text-rose-300">
                  {summaryError}
                </div>
              ) : installments.length === 0 ? (
                <div className="p-3 bg-cyan-500/10 border border-cyan-500/20 rounded-xl text-xs text-cyan-300">
                  Không có hợp đồng trả góp nào đang kích hoạt trong Trung Tâm Tài Chính.
                </div>
              ) : (
                <CustomSelect
                  value={selectedInstallmentId}
                  onChange={(instId) => {
                    setSelectedInstallmentId(instId);
                    const found = installments.find((i) => String(i.id) === instId);
                    if (found && Number(found.monthlyAmount) > 0) {
                      setAmount(String(Math.min(availableAmount, Number(found.monthlyAmount))));
                    }
                  }}
                  size="sm"
                  accent="cyan"
                  placeholder="-- Chọn hợp đồng trả góp --"
                  className="bg-slate-950/80 border-slate-800 font-semibold"
                  options={installments.map((inst) => ({
                    value: String(inst.id),
                    label: `${inst.name} • Đóng tháng: ${formatCurrency(inst.monthlyAmount)} (Kỳ ${inst.currentPeriod || 1}/${inst.totalPeriods})`,
                  }))}
                />
              )}
              <div className="p-2.5 rounded-xl bg-cyan-500/10 border border-cyan-500/20 text-[11px] text-cyan-300">
                💡 Ghi nhận kỳ thanh toán tháng và bảo toàn tính toàn vẹn của báo cáo Net Worth.
              </div>
            </div>
          )}

          {(allocationType === "ORDER" || allocationType === "SUPPLIER_ORDER") && (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="allocate-receipt-order-code" className="text-xs font-semibold text-slate-300">
                  MÃ ĐƠN HÀNG *
                </label>
                {(orderLookup === "loading" || supplierLookup === "loading") && (
                  <span className="text-[10px] text-cyan-400 animate-pulse">
                    Đang tra cứu đơn hàng...
                  </span>
                )}
              </div>
              <input
                id="allocate-receipt-order-code"
                type="text"
                value={targetCode}
                onChange={(e) => {
                  setTargetCode(e.target.value.toUpperCase());
                  setError(null);
                }}
                placeholder="Nhập mã đơn (VD: MAVK4HX3Z)"
                className="w-full px-4 py-3 rounded-2xl bg-slate-950/80 border border-slate-800 text-cyan-300 font-mono font-bold placeholder-slate-600 focus:outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 text-sm uppercase transition-all"
              />

              {allocationType === "SUPPLIER_ORDER" && supplierCosts.length > 0 && (
                <div className="mt-2.5">
                  <CustomSelect
                    ariaLabel="Khoản công nợ NCC"
                    placeholder="Chọn khoản công nợ NCC"
                    value={supplierCostId}
                    onChange={(id) => {
                      setSupplierCostId(id);
                      const cost = supplierCosts.find((item) => String(item.id) === id);
                      if (cost) setAmount(String(Math.min(availableAmount, cost.remaining_debt)));
                    }}
                    options={supplierCosts.map((cost) => ({
                      value: String(cost.id),
                      label: `${cost.supplier_name} · ${formatCurrency(cost.remaining_debt)} · #${cost.id}`,
                    }))}
                  />
                </div>
              )}
              {allocationType === "SUPPLIER_ORDER" && supplierLookup === "loaded" && !supplierCosts.length && (
                <p role="status" className="mt-2 text-xs text-slate-400">Mã đơn này không có công nợ NCC cần thanh toán.</p>
              )}
              {allocationType === "SUPPLIER_ORDER" && supplierLookup === "error" && (
                <p role="alert" className="mt-2 text-xs text-rose-400">Không thể tải công nợ NCC.</p>
              )}
              {orderLookup === "error" && (
                <p role="alert" className="mt-2 text-xs text-rose-400">Không thể tra cứu số tiền còn thiếu. Vui lòng nhập lại mã đơn.</p>
              )}
              {orderLookup === "loaded" && !exactOrder && (
                <p role="status" className="mt-2 text-xs text-slate-400">Không tìm thấy đơn còn thiếu tiền với mã này.</p>
              )}
              {exactOrder && (
                <div role="status" className="mt-2.5 p-3 rounded-xl bg-cyan-950/40 border border-cyan-500/30 text-xs space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="font-bold text-cyan-300 break-words">
                      {exactOrder.displayName || exactOrder.variantName || exactOrder.productId || "Sản phẩm"}
                    </span>
                    <StatusBadge status={exactOrder.status} partial={exactOrder.has_partial_payment} />
                  </div>
                  <p className="text-slate-400">Khách: <b className="text-slate-200">{exactOrder.customer || "Khách lẻ"}</b></p>
                  <dl className="grid gap-1 text-slate-300">
                    <div className="flex justify-between gap-2"><dt>Giá đơn</dt><dd className="font-mono">{formatCurrency(exactOrder.payment_price)}</dd></div>
                    <div className="flex justify-between gap-2"><dt>Đã thanh toán</dt><dd className="font-mono text-emerald-300">{formatCurrency(exactOrder.paid_amount)}</dd></div>
                    <div className="flex justify-between gap-2"><dt>Còn thiếu</dt><dd className="font-mono font-bold text-amber-300">{formatCurrency(exactOrder.remaining_amount)}</dd></div>
                  </dl>
                  {exactOrder.base_remaining_amount != null && exactOrder.base_remaining_amount > 0 && (
                    <p className="text-[11px] text-cyan-200">
                      Có thể tất toán với {formatCurrency(exactOrder.base_remaining_amount)} nếu miễn hậu tố slot.
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {/* CASH_WITHDRAWAL Fields */}
          {allocationType === "CASH_WITHDRAWAL" && (
            <div className="p-4 rounded-2xl bg-slate-950/50 border border-amber-500/25 space-y-2.5">
              <div className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                <Banknote className="w-4 h-4" />
                Ví Tiền Mặt Nhận Tiền
              </div>
              {loadingSummary ? (
                <div className="text-xs text-slate-400">Đang tải Ví Tiền Mặt...</div>
              ) : cashAccounts.length === 0 ? (
                <div className="text-xs text-amber-300/90 bg-amber-500/10 border border-amber-500/20 rounded-xl p-2.5">
                  Chưa có Ví Tiền Mặt nào. Hãy vào Tài chính → <b>+ TK Cá Nhân</b> → chọn <b>Tiền Mặt (CASH)</b> để tạo trước.
                </div>
              ) : (
                <CustomSelect
                  value={selectedCashAccountId}
                  onChange={setSelectedCashAccountId}
                  size="sm"
                  accent="amber"
                  className="bg-slate-950 border-slate-800 font-semibold"
                  options={cashAccounts.map((acc: any) => ({
                    value: String(acc.bankAccountId || acc.id),
                    label: `💵 ${acc.label || acc.name || "Ví Tiền Mặt"} (${formatCurrency(Number(acc.amount || 0))})`,
                  }))}
                />
              )}
              <p className="text-[11px] text-slate-400">
                Số tiền rút sẽ được cộng thẳng vào Ví Tiền Mặt cá nhân và không tính là chi phí trừ Lợi nhuận ròng Shop.
              </p>
            </div>
          )}

          {/* EXTERNAL_IMPORT Fields (For Nhập Ngoài Luồng) */}
          {allocationType === "EXTERNAL_IMPORT" && (
            <div className="p-4 rounded-2xl bg-slate-950/50 border border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <div className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                  <PackagePlus className="w-4 h-4" />
                  Thông Tin Nhập Nguồn Ngoài Luồng
                </div>
                <span className="text-[10px] font-mono font-bold text-amber-400 bg-amber-500/10 px-2.5 py-0.5 rounded-lg border border-amber-500/20">
                  Mã tự động: {importId || "Tự tạo"}
                </span>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">THÔNG TIN NHẬP HÀNG *</label>
                <input
                  type="text"
                  value={supplierName}
                  onChange={(e) => setSupplierName(e.target.value)}
                  placeholder="VD: 10 key Adobe, Canva Pro 1 năm, gói nguồn..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 placeholder-slate-600 text-xs focus:outline-none focus:border-amber-500 transition-all"
                />
              </div>
            </div>
          )}

          {/* Amount Field */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <label htmlFor="receipt-allocation-amount" className="text-xs font-semibold text-slate-300">
                {allocationType === "EXTERNAL_IMPORT" ? "GIÁ TIỀN (VND) *" : "SỐ TIỀN PHÂN BỔ (VND) *"}
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={allocationLimit < 2}
                  onClick={handleSetHalfAmount}
                  className="px-2 py-0.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px] font-semibold border border-slate-700 transition-all"
                >
                  50%
                </button>
                <button
                  type="button"
                  disabled={allocationLimit <= 0}
                  onClick={handleSetFullAmount}
                  className="px-2 py-0.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 text-[10px] font-semibold border border-cyan-500/30 transition-all"
                >
                  {allocationType === "SUPPLIER_ORDER" || allocationType === "ORDER" ? "Tối đa" : "100% Số Dư"}
                </button>
              </div>
            </div>
            <CurrencyInputVN
              id="receipt-allocation-amount"
              disabled={allocationType === "ORDER" && !exactOrder}
              value={allocationType === "ORDER" && !exactOrder ? 0 : Number(amount) || 0}
              onChange={(val) => {
                setAmount(val > 0 ? String(val) : "");
                setError(null);
              }}
              accentColor="emerald"
              suffix="₫"
              placeholder="Nhập số tiền..."
              className="px-4 py-3 rounded-2xl text-sm"
            />
            {exactOrder && Number(amount) > allocationLimit && (
              <p role="alert" className="mt-2 text-xs text-rose-400">Chỉ có thể phân bổ tối đa {formatCurrency(allocationLimit)}.</p>
            )}
          </div>

          {/* Note Field (Ẩn khi Nhập Ngoài Luồng) */}
          {allocationType !== "EXTERNAL_IMPORT" && (
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">GHI CHÚ LOG PHÂN BỔ</label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Nhập ghi chú chi tiết nếu có..."
              className="w-full px-4 py-3 rounded-2xl bg-slate-950/80 border border-slate-800 text-slate-200 placeholder-slate-600 focus:outline-none focus:border-slate-700 text-xs transition-all"
            />
          </div>

          )}

          {/* Submit Actions */}
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-800/80">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition-all"
            >
              Hủy Bỏ
            </button>
            <button
              type="submit"
              disabled={loading || (allocationType === "ORDER" && (!exactOrder || Number(amount) <= 0 || Number(amount) > allocationLimit))
                || (allocationType==='REFUND_CREDIT'&&(!selectedRefund||refundLoading||Number(amount)<=0||Number(amount)>allocationLimit))
                || ((allocationType === "PERSONAL_DEBT" || allocationType === "INSTALLMENT") && (loadingSummary || !!summaryError))}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-2xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white text-xs font-bold shadow-lg shadow-cyan-950/50 transition-all active:scale-95 disabled:opacity-50"
            >
              {loading ? (
                <>
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  <span>Đang Phân Bổ...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Xác Nhận Phân Bổ</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
