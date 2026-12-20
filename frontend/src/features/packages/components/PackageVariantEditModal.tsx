import React, { useEffect, useMemo, useState } from "react";
import { AlertTriangle, HardDrive, Layers, Package, Save } from "lucide-react";
import { BaseModal } from "@/shared/components";
import { getServiceBrandStyle } from "../../warehouse/components/warehouseRowUtils";

export interface PackageVariantConfigRow {
  id: string;
  productNameId: string;
  variantId: string;
  capacityGb: string | number | null;
  productName: string;
  displayName: string;
  variantName: string;
  product: string;
  requiresStorage: boolean;
  affectedOrders: number;
}

export type PackageVariantEditTarget =
  | { scope: "item"; row: PackageVariantConfigRow }
  | {
      scope: "group";
      title: string;
      subtitle: string;
      categories: string[];
      rows: PackageVariantConfigRow[];
    }
  | {
      scope: "product";
      title: string;
      variantGroupCount: number;
      categories: string[];
      rows: PackageVariantConfigRow[];
    };

interface PackageVariantEditModalProps {
  target: PackageVariantEditTarget | null;
  saving: boolean;
  onClose: () => void;
  onSubmit: (target: PackageVariantEditTarget, capacityValue: string) => void;
}

const CAPACITY_PRESETS = ["0", "100", "500", "1000", "2000"] as const;

export const PackageVariantEditModal: React.FC<PackageVariantEditModalProps> = ({
  target,
  saving,
  onClose,
  onSubmit,
}) => {
  const [capacity, setCapacity] = useState("");

  const targetMeta = useMemo(() => {
    if (!target) return null;
    const rows = target.scope === "item" ? [target.row] : target.rows;
    const distinctCaps = new Set(
      rows.map((r) => (r.capacityGb == null ? "__null__" : String(Number(r.capacityGb))))
    );
    const hasMixedValues = distinctCaps.size > 1;
    const uniformValue =
      distinctCaps.size === 1 && rows[0]?.capacityGb != null ? String(rows[0].capacityGb) : "";
    const requiresStorage = rows.some((r) => r.requiresStorage);
    const totalAffectedOrders = rows.reduce((sum, r) => sum + Number(r.affectedOrders || 0), 0);
    const categories =
      target.scope === "item" ? [target.row.productName] : target.categories;

    return {
      rows,
      hasMixedValues,
      uniformValue,
      requiresStorage,
      totalAffectedOrders,
      categories,
    };
  }, [target]);

  useEffect(() => {
    if (!targetMeta) return;
    setCapacity(targetMeta.uniformValue);
  }, [targetMeta]);

  const modalTitle =
    target?.scope === "product"
      ? "Cấu hình dung lượng theo Product"
      : target?.scope === "group"
      ? "Cấu hình dung lượng theo Thời hạn"
      : "Cập nhật dung lượng thời hạn";

  const modalSubtitle =
    target?.scope === "product"
      ? "Áp dụng cho toàn bộ thời hạn & mốc tháng của Product; vẫn có thể sửa lẻ từng mục con"
      : target?.scope === "group"
      ? "Áp dụng cho toàn bộ mốc tháng thuộc thời hạn; vẫn có thể sửa lẻ từng mốc con"
      : "Điều chỉnh định mức GB/đơn cho liên kết đã cấu hình";

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!target) return;
    onSubmit(target, capacity);
  };

  return (
    <BaseModal
      isOpen={Boolean(target)}
      onClose={saving ? () => {} : onClose}
      size="lg"
      title={modalTitle}
      subtitle={modalSubtitle}
      icon={
        <div className="p-2.5 rounded-xl bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
          {target?.scope === "product" ? (
            <Package className="w-5 h-5" />
          ) : target?.scope === "group" ? (
            <Layers className="w-5 h-5" />
          ) : (
            <HardDrive className="w-5 h-5" />
          )}
        </div>
      }
      footer={
        <div className="flex items-center justify-end gap-3">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-700 bg-slate-800/80 hover:bg-slate-800 text-slate-300 text-xs sm:text-sm font-semibold transition-all cursor-pointer disabled:opacity-50"
          >
            Hủy
          </button>
          <button
            type="submit"
            form="package-variant-edit-form"
            disabled={saving}
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white text-xs sm:text-sm font-bold flex items-center gap-2 shadow-lg shadow-cyan-500/20 transition-all cursor-pointer active:scale-[0.98] disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>
              {saving
                ? "Đang lưu…"
                : target?.scope === "item"
                ? "Lưu dung lượng"
                : `Áp dụng cho ${targetMeta?.rows.length || 0} mốc`}
            </span>
          </button>
        </div>
      }
    >
      {target && targetMeta && (
        <form id="package-variant-edit-form" onSubmit={handleFormSubmit} className="space-y-4">
          {/* Context summary */}
          <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {targetMeta.categories.map((catName) => {
                  const brand = getServiceBrandStyle(catName);
                  return (
                    <span
                      key={catName}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider ${brand.badgeClass}`}
                    >
                      <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${brand.dotClass}`} />
                      {catName}
                    </span>
                  );
                })}
              </div>

              {target.scope === "item" ? (
                <span className="font-mono text-xs text-slate-400 bg-slate-900 border border-slate-800 px-2 py-0.5 rounded-md">
                  Thời hạn #{target.row.variantId}
                </span>
              ) : (
                <span className="text-xs font-semibold text-cyan-300 bg-cyan-500/10 border border-cyan-500/25 px-2.5 py-0.5 rounded-md tabular-nums">
                  {target.scope === "product"
                    ? `${target.variantGroupCount} thời hạn · ${target.rows.length} mốc`
                    : `${target.rows.length} mốc tháng`}
                </span>
              )}
            </div>

            {target.scope === "item" ? (
              <div>
                <p className="text-sm font-bold text-white break-words">
                  {target.row.displayName || target.row.variantName}
                </p>
                {target.row.displayName &&
                  target.row.variantName &&
                  target.row.displayName !== target.row.variantName && (
                    <p className="text-xs text-slate-400 mt-0.5">
                      Tên gốc: {target.row.variantName}
                    </p>
                  )}
                <p className="text-xs text-slate-400 mt-1">
                  Sản phẩm: <span className="text-slate-200 font-medium">{target.row.product}</span>
                  {" · "}
                  Đang sử dụng:{" "}
                  <span className="text-slate-200 font-semibold tabular-nums">
                    {target.row.affectedOrders} đơn
                  </span>
                </p>
              </div>
            ) : (
              <div>
                <p className="text-sm font-bold text-white break-words">{target.title}</p>
                {target.scope === "group" && (
                  <p className="text-xs font-mono text-slate-400 mt-0.5">{target.subtitle}</p>
                )}
                <p className="text-xs text-slate-400 mt-1">
                  Tổng đơn ảnh hưởng:{" "}
                  <span className="text-slate-200 font-semibold tabular-nums">
                    {targetMeta.totalAffectedOrders} đơn
                  </span>
                </p>
              </div>
            )}
          </div>

          {target.scope !== "item" && targetMeta.hasMixedValues && (
            <div className="flex items-start gap-2.5 rounded-xl border border-cyan-500/25 bg-cyan-500/10 p-3 text-xs text-cyan-200">
              <Layers className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
              <span>
                Các mục con hiện đang có mức dung lượng khác nhau. Nếu lưu ở cấp cha này, toàn bộ{" "}
                <strong className="tabular-nums">{targetMeta.rows.length} mốc</strong> sẽ được đồng bộ theo giá trị mới.
              </span>
            </div>
          )}

          {/* Capacity Input */}
          <div className="space-y-2">
            <label
              htmlFor="modal-variant-capacity"
              className="block text-xs sm:text-sm font-medium text-slate-300"
            >
              Dung lượng mỗi đơn (GB){targetMeta.requiresStorage ? " *" : ""}
            </label>
            <div className="relative">
              <input
                id="modal-variant-capacity"
                aria-label="Dung lượng mỗi đơn GB"
                type="number"
                min="0"
                max="99999999999.999"
                step="0.001"
                required={targetMeta.requiresStorage}
                disabled={saving}
                value={capacity}
                onChange={(e) => setCapacity(e.target.value)}
                placeholder="Ví dụ: 2000"
                className="w-full rounded-xl border border-slate-700/80 bg-slate-950/80 px-3.5 py-2.5 pr-12 text-sm text-white tabular-nums placeholder:text-slate-500 focus:outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500/25 transition-all"
              />
              <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400 pointer-events-none">
                GB
              </span>
            </div>

            {/* Quick Presets */}
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-[11px] text-slate-500 mr-1">Chọn nhanh:</span>
              {CAPACITY_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  disabled={saving}
                  onClick={() => setCapacity(preset)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer tabular-nums ${
                    capacity === preset
                      ? "bg-cyan-500/20 text-cyan-300 border-cyan-500/40"
                      : "bg-slate-800/70 text-slate-300 border-slate-700/70 hover:bg-slate-800 hover:border-slate-600"
                  }`}
                >
                  {Number(preset).toLocaleString("vi-VN")} GB
                </button>
              ))}
              {!targetMeta.requiresStorage && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setCapacity("")}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer ${
                    capacity === ""
                      ? "bg-slate-700 text-white border-slate-500"
                      : "bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200"
                  }`}
                >
                  Không quản lý
                </button>
              )}
            </div>
            <p className="text-xs text-slate-400">
              Nhập <span className="font-mono text-slate-300">0</span> nếu thời hạn không tiêu tốn dung lượng.
            </p>
          </div>

          {targetMeta.totalAffectedOrders > 0 && (
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/25 bg-amber-500/10 p-3 text-xs text-amber-200">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>
                Hiện có <strong className="tabular-nums">{targetMeta.totalAffectedOrders} đơn</strong> đang sử dụng{" "}
                {target.scope === "item" ? "liên kết này" : "các liên kết thuộc phạm vi này"}. Dung lượng mới sẽ áp dụng cho các đơn đó; liên kết key đã cấp được giữ nguyên.
              </span>
            </div>
          )}
        </form>
      )}
    </BaseModal>
  );
};
