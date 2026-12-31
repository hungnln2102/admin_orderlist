import React, { useState, useEffect, useMemo, useRef } from "react";
import { Search, ChevronDown } from "lucide-react";
import { CatalogSupplierCost, CatalogSupplier } from "../types";

interface SearchableSupplierDropdownProps {
  productSuppliers: CatalogSupplierCost[];
  allSuppliers: CatalogSupplier[];
  selectedSupplierName: string;
  onSelectSupplier: (supplierName: string) => void;
  loadingSuppliers: boolean;
  disabled?: boolean;
}

export const SearchableSupplierDropdown: React.FC<SearchableSupplierDropdownProps> = ({
  productSuppliers,
  allSuppliers,
  selectedSupplierName,
  onSelectSupplier,
  loadingSuppliers,
  disabled = false,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState("");
  const dropdownRef = useRef<HTMLDivElement>(null);

  const isProductSpecific = productSuppliers.length > 0;

  const displayList = useMemo(() => {
    if (isProductSpecific) {
      return productSuppliers.map((s) => ({
        id: s.id,
        name: s.supplier_name || s.ncc_name || "",
        cost: Number(s.price || s.gia_nhap || 0),
        numberBank: s.number_bank || "",
        isSpecific: true,
      }));
    }
    return allSuppliers.map((s) => ({
      id: s.id,
      name: s.supplier_name || s.ncc_name || "",
      cost: 0,
      numberBank: s.number_bank || "",
      isSpecific: false,
    }));
  }, [productSuppliers, allSuppliers, isProductSpecific]);

  const filteredList = useMemo(() => {
    if (!search.trim()) return displayList;
    const term = search.toLowerCase().trim();
    return displayList.filter(
      (s) => s.name.toLowerCase().includes(term) || s.numberBank.includes(term)
    );
  }, [displayList, search]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const selectedItem = displayList.find(
    (s) => s.name === selectedSupplierName || String(s.id) === String(selectedSupplierName)
  );

  return (
    <div className="relative w-full" ref={dropdownRef}>
      {/* Trigger Button */}
      <button
        type="button"
        disabled={disabled}
        onClick={() => !disabled && setIsOpen(!isOpen)}
        className={`input-m2 w-full px-3 py-2 rounded-xl text-left flex items-center justify-between transition-all min-h-[38px] ${
          disabled ? "opacity-60 cursor-not-allowed" : "cursor-pointer hover:border-sky-400/50"
        }`}
      >
        <span className="text-xs font-medium text-white break-words whitespace-normal leading-snug flex-1 pr-2">
          {loadingSuppliers ? (
            <span className="text-sky-300 animate-pulse">Đang tải NCC phù hợp...</span>
          ) : selectedSupplierName ? (
            <span className="flex items-center gap-1.5 flex-wrap">
              <span className="font-bold text-sky-300">{selectedItem ? selectedItem.name : selectedSupplierName}</span>
              {selectedItem && selectedItem.cost > 0 && (
                <span className="text-[11px] text-amber-300 font-mono font-bold tabular-nums bg-amber-500/12 px-1.5 py-0.5 rounded border border-amber-500/25">
                  (Giá nhập: {new Intl.NumberFormat("vi-VN").format(selectedItem.cost)} ₫)
                </span>
              )}
            </span>
          ) : (
            <span className="text-slate-400">
              {isProductSpecific ? "-- Chọn NCC cung cấp sản phẩm này --" : "-- Chọn Nhà cung cấp --"}
            </span>
          )}
        </span>
        <ChevronDown className={`w-4 h-4 text-slate-400 shrink-0 ml-1 transition-transform ${isOpen ? "rotate-180 text-sky-400" : ""}`} />
      </button>

      {/* Downwards Dropdown Menu */}
      {isOpen && (
        <div className="outer-shell-3d dropdown-menu-down absolute top-full right-0 left-auto sm:right-0 w-full sm:w-[480px] max-w-[calc(100vw-3rem)] mt-1.5 z-50 rounded-xl p-2.5 space-y-2 max-h-80 flex flex-col">
          {/* Header Info */}
          <div className="px-1 text-[11px] font-bold text-sky-300 uppercase tracking-wider flex items-center justify-between">
            <span>{isProductSpecific ? "Danh sách nhà cung cấp" : "Tất cả nhà cung cấp"}</span>
            <span className="text-slate-400 font-mono font-normal tabular-nums">{filteredList.length} NCC</span>
          </div>

          {/* Search Box */}
          <div className="relative shrink-0">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              autoFocus
              placeholder="Gõ tìm tên nhà cung cấp..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="input-m2 w-full rounded-lg pl-8 pr-3 py-1.5 text-xs placeholder:text-slate-500"
            />
          </div>

          {/* Supplier Items List */}
          <div className="overflow-y-auto custom-scrollbar divide-y divide-slate-800/40 space-y-1 flex-1 max-h-60">
            {filteredList.length === 0 ? (
              <div className="p-3 text-center text-xs text-slate-500 italic">
                Không tìm thấy NCC nào phù hợp
              </div>
            ) : (
              filteredList.map((s) => {
                const isSelected = s.name === selectedSupplierName;
                return (
                  <button
                    key={`${s.id}-${s.name}`}
                    type="button"
                    onClick={() => {
                      onSelectSupplier(s.name);
                      setIsOpen(false);
                      setSearch("");
                    }}
                    className={`w-full text-left p-2 rounded-lg transition-colors flex items-center justify-between gap-2 group cursor-pointer ${
                      isSelected
                        ? "bg-sky-500/18 text-sky-200 font-bold border border-sky-400/35"
                        : "hover:bg-sky-500/[0.06] text-slate-300 border border-transparent"
                    }`}
                  >
                    <div className="flex-1 min-w-0 pr-2">
                      <div className="text-xs font-bold text-slate-100 group-hover:text-sky-300 truncate">
                        {s.name}
                      </div>
                      {s.numberBank && (
                        <div className="text-[10.5px] font-mono tabular-nums text-slate-400 truncate">STK: {s.numberBank}</div>
                      )}
                    </div>
                    {s.cost > 0 && (
                      <span className="text-[11px] font-mono font-bold tabular-nums text-amber-300 bg-amber-500/12 border border-amber-500/25 px-2 py-0.5 rounded shrink-0">
                        Vốn: {new Intl.NumberFormat("vi-VN").format(s.cost)} ₫
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
