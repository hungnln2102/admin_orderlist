import React, { useEffect, useMemo, useState } from "react";
import { Plus, Clock, AlertCircle } from "lucide-react";
import { BaseModal, CurrencyInputVN, CustomSelect } from "@/shared/components";
import { PricingGroup, QuickAddVariantPayload } from "../types";


interface QuickAddVariantModalProps {
  group: PricingGroup | null;
  onClose: () => void;
  onSubmit: (payload: QuickAddVariantPayload) => void;
  submitting: boolean;
}

const FORM_ID = "pricing-quick-add-variant-form";
const SUGGESTED_MONTHS = [1, 3, 6, 12, 24];

export const QuickAddVariantModal: React.FC<QuickAddVariantModalProps> = ({
  group,
  onClose,
  onSubmit,
  submitting,
}) => {
  const [monthsInput, setMonthsInput] = useState<string>("1");
  const [unit, setUnit] = useState<"day" | "month">("month");
  const [basePrice, setBasePrice] = useState<number>(0);
  const [ctvPrice, setCtvPrice] = useState<number>(0);
  const [retailPrice, setRetailPrice] = useState<number>(0);
  const [studentPrice, setStudentPrice] = useState<number>(0);
  const [promoPrice, setPromoPrice] = useState<number>(0);

  useEffect(() => {
    if (!group) return;
    const nextMonth = SUGGESTED_MONTHS.find((m) => !group.existingMonths.includes(m)) ?? 1;
    setMonthsInput(String(nextMonth));
    setUnit("month");
    setBasePrice(0);
    setCtvPrice(0);
    setRetailPrice(0);
    setStudentPrice(0);
    setPromoPrice(0);
  }, [group?.groupKey]);

  const parsedMonths = useMemo(() => {
    const n = Number(monthsInput);
    return /^[1-9]\d*$/.test(monthsInput) && Number.isSafeInteger(n) && n <= 2147483647 ? n : 0;
  }, [monthsInput]);

  const isDuplicateMonth = Boolean(
    group && parsedMonths > 0 && group.variants.some((v) => v.duration_unit === unit && v.duration_value === parsedMonths)
  );

  const composed = useMemo(() => {
    if (!group || parsedMonths <= 0) return null;
    return { variant_name: group.groupLabel, display_name: `${group.groupLabel} · ${parsedMonths} ${unit === "month" ? "tháng" : "ngày"}` };
  }, [group, parsedMonths, unit]);

  const hasAnyPrice = retailPrice > 0 || ctvPrice > 0 || basePrice > 0;
  const canSubmit = Boolean(group && !submitting && parsedMonths > 0 && !isDuplicateMonth && hasAnyPrice);

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!group || !composed || parsedMonths <= 0) return;
    onSubmit({
      group,
      duration_value: parsedMonths,
      duration_unit: unit,
      base_price: basePrice,
      ctv_price: ctvPrice,
      retail_price: retailPrice,
      student_price: studentPrice,
      promo_price: promoPrice,
    });
  };

  return (
    <BaseModal
      isOpen={Boolean(group)}
      onClose={onClose}
      size="xl"
      borderClassName="border-cyan-500/30"
      bodyClassName="p-4 sm:p-5"
      icon={
        <div className="p-2.5 rounded-xl border bg-cyan-500/10 text-cyan-400 border-cyan-500/30 shadow-inner">
          <Plus className="w-5 h-5" />
        </div>
      }
      title={group ? `Thêm Mốc Thời Hạn · ${group.groupLabel}` : "Thêm Mốc Thời Hạn"}
      subtitle={
        group
          ? `Nhập thời hạn và giá tiền cho gói ${group.groupPrefix}`
          : undefined
      }
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-bold transition-colors cursor-pointer"
          >
            Hủy
          </button>
          <button
            type="submit"
            form={FORM_ID}
            disabled={!canSubmit}
            className="px-5 py-2.5 bg-cyan-400 hover:bg-cyan-300 text-slate-950 rounded-xl text-xs font-bold transition-all shadow-lg shadow-cyan-500/20 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {submitting ? "Đang lưu..." : "Thêm Mốc Mới"}
          </button>
        </>
      }
    >
      <form id={FORM_ID} onSubmit={handleFormSubmit} className="space-y-4 text-xs">
        {/* Số tháng */}
        <div className="bg-slate-950/60 border border-slate-800/90 rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-slate-200 font-bold flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-cyan-400" />
              <span>Thời hạn *</span>
            </label>
            <div className="flex flex-wrap items-center gap-1.5">
              {(unit === "month" ? SUGGESTED_MONTHS : [7, 15, 30, 60, 90]).map((m) => {
                const exists = group?.variants.some((v) => v.duration_unit === unit && v.duration_value === m);
                const selected = parsedMonths === m;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMonthsInput(String(m))}
                    className={`px-2 py-0.5 rounded-md text-xs font-bold border transition-all cursor-pointer ${
                      selected
                        ? "bg-cyan-500/20 text-cyan-300 border-cyan-500/50"
                        : exists
                        ? "bg-slate-900/70 text-slate-500 border-slate-800 hover:text-slate-300"
                        : "bg-slate-900 text-slate-300 border-slate-700/80 hover:border-cyan-500/40"
                    }`}
                    title={exists ? `Mốc ${m} tháng đã có trong nhóm` : `Chọn nhanh ${m} tháng`}
                  >
                    {m}{unit === "month" ? "T" : "N"}{exists ? " ✓" : ""}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-3">
            <input
              type="number"
              min={1}
              max={2147483647}
              step={1}
              required
              value={monthsInput}
              onChange={(e) => setMonthsInput(e.target.value)}
              placeholder="VD: 1, 3, 6, 12, 24..."
              className="w-36 bg-slate-900 border border-slate-700/80 rounded-xl px-3 py-2 text-slate-100 font-mono font-bold focus:outline-none focus:border-cyan-500"
            />
            <CustomSelect value={unit} onChange={(value) => setUnit(value as "day" | "month")}
              options={[{ value: "month", label: "Tháng" }, { value: "day", label: "Ngày" }]} size="sm" />
          </div>

          {isDuplicateMonth && (
            <div className="flex items-center gap-1.5 text-amber-300 text-xs">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>Nhóm này đã có mốc {parsedMonths} {unit === "month" ? "tháng" : "ngày"}. Hãy sửa giá tại dòng hiện có.</span>
            </div>
          )}

          {composed && (
            <div className="pt-2 border-t border-slate-800/80 text-xs text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>Thời hạn mới:</span>
              <code className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-cyan-300 font-mono">
                {composed.display_name}
              </code>
              {composed.variant_name !== composed.display_name && (
                <span className="text-slate-500">· {composed.variant_name}</span>
              )}
            </div>
          )}
        </div>

        {/* Các bậc giá */}
        <div className="bg-slate-950/60 border border-slate-800/90 rounded-2xl p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-slate-300 font-semibold flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
                Giá Bán Lẻ *
              </label>
              <CurrencyInputVN
                value={retailPrice}
                onChange={setRetailPrice}
                accentColor="cyan"
                placeholder="VD: 150.000"
              />
            </div>

            <div className="space-y-1">
              <label className="text-slate-300 font-semibold flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                Giá CTV / Sỉ
              </label>
              <CurrencyInputVN
                value={ctvPrice}
                onChange={setCtvPrice}
                accentColor="emerald"
                placeholder="VD: 100.000"
              />
            </div>

            <div className="space-y-1">
              <label className="text-slate-300 font-semibold flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-purple-400" />
                Giá Gốc (Giá niêm yết gốc)
              </label>
              <CurrencyInputVN
                value={basePrice}
                onChange={setBasePrice}
                accentColor="purple"
                placeholder="VD: 1.276.000 (Nếu có)"
              />
            </div>

            <div className="space-y-1">
              <label className="text-slate-300 font-semibold flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                Giá Sinh Viên
              </label>
              <CurrencyInputVN
                value={studentPrice}
                onChange={setStudentPrice}
                accentColor="amber"
                placeholder="VD: 130.000 (Nếu có)"
              />
            </div>

            <div className="space-y-1 sm:col-span-2">
              <label className="text-slate-300 font-semibold flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />
                Giá Khuyến Mãi
              </label>
              <CurrencyInputVN
                value={promoPrice}
                onChange={setPromoPrice}
                accentColor="rose"
                placeholder="VD: 139.000 (Nếu có)"
              />
            </div>
          </div>
        </div>
      </form>
    </BaseModal>
  );
};
