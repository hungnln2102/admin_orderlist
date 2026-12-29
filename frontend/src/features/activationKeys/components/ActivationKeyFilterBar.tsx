import React from "react";
import { Plus, RefreshCw, Filter } from "lucide-react";
import { CustomSelect, SearchInput } from "@/shared/components";
import { CatalogProductOption } from "../types";

interface Props {
  search: string;
  onSearchChange: (value: string) => void;
  selectedProductId: string;
  onProductChange: (id: string) => void;
  products: CatalogProductOption[];
  onOpenCreateModal: () => void;
  onRefresh: () => void;
  loading: boolean;
}

export const ActivationKeyFilterBar: React.FC<Props> = ({
  search,
  onSearchChange,
  selectedProductId,
  onProductChange,
  products,
  onOpenCreateModal,
  onRefresh,
  loading,
}) => {
  return (
    <div className="sub-block-3d flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 p-3 rounded-2xl">
      <div className="flex flex-1 flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
        <div className="flex-1 max-w-md">
          <SearchInput
            value={search}
            onChange={onSearchChange}
            placeholder="Tìm theo Mã Key, Đơn hàng, Tài khoản đã cấp, Khách hàng..."
          />
        </div>

        <div className="min-w-[200px]">
          <CustomSelect
            value={selectedProductId}
            onChange={onProductChange}
            size="sm"
            accent="cyan"
            ariaLabel="Lọc theo sản phẩm"
            leadingIcon={<Filter className="w-3.5 h-3.5 text-slate-400" />}
            options={[
              { value: "", label: "Tất cả Sản phẩm" },
              ...products.map((p) => ({
                value: String(p.id),
                label: p.name,
              })),
            ]}
          />
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="p-2.5 rounded-xl bg-white/[0.04] border border-sky-400/20 text-slate-300 hover:text-white hover:bg-white/[0.09] transition cursor-pointer disabled:opacity-50"
          title="Tải lại danh sách"
        >
          <RefreshCw
            className={`w-4 h-4 ${loading ? "animate-spin text-sky-400" : ""}`}
          />
        </button>

        <button
          type="button"
          onClick={onOpenCreateModal}
          className="btn-3d-primary flex items-center gap-2 px-4 py-2 rounded-xl text-xs cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Tạo Mã Key</span>
        </button>
      </div>
    </div>
  );
};
