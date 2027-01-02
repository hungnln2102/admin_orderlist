import React, { useEffect, useState } from "react";
import { Package, Pencil, Plus, Trash2, Check, Loader2 } from "lucide-react";
import { BaseModal, CustomSelect, ToggleSwitch } from "@/shared/components";
import { apiClient } from "@/shared/api/apiClient";
import { useNotification } from "@/shared/context/NotificationContext";
import { CatalogProductOption } from "../types";

interface CatalogPackage {
  id: number;
  product_id: number;
  name: string;
  is_active: boolean;
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  products: CatalogProductOption[];
  lockedProductId?: number | null;
  onChanged: () => void;
}

export function CatalogPackageModal({
  isOpen,
  onClose,
  products,
  lockedProductId = null,
  onChanged,
}: Props) {
  const notify = useNotification();
  const [rows, setRows] = useState<CatalogPackage[]>([]);
  const [productId, setProductId] = useState("");
  const [editing, setEditing] = useState<CatalogPackage | null>(null);
  const [name, setName] = useState("");
  const [active, setActive] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [deleting, setDeleting] = useState<CatalogPackage | null>(null);
  const [productForm, setProductForm] = useState<{
    id?: number;
    name: string;
    category: string;
    is_active: boolean;
  } | null>(null);
  const [deleteProduct, setDeleteProduct] = useState(false);

  const load = async () => {
    setError("");
    try {
      const response = await apiClient("/api/products/catalog-packages");
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Không tải được gói sản phẩm.");
      setRows(
        (body.data || []).map((row: CatalogPackage) => ({
          ...row,
          id: Number(row.id),
          product_id: Number(row.product_id),
        }))
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tải được gói.");
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    setEditing(null);
    setName("");
    setActive(true);
    setDeleting(null);
    setProductId(
      lockedProductId
        ? String(lockedProductId)
        : products[0]
          ? String(products[0].id)
          : ""
    );
    void load();
  }, [isOpen, lockedProductId]);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!productId || !name.trim() || busy) return;
    setBusy(true);
    try {
      const response = await apiClient(
        `/api/products/catalog-packages${editing ? `/${editing.id}` : ""}`,
        {
          method: editing ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            product_id: Number(productId),
            name: name.trim(),
            is_active: active,
          }),
        }
      );
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Không lưu được gói.");
      setEditing(null);
      setName("");
      setActive(true);
      await load();
      onChanged();
      notify.success("Đã lưu gói sản phẩm.", "Thành công");
    } catch (e) {
      notify.error(e instanceof Error ? e.message : "Không lưu được gói.", "Lỗi");
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!deleting || busy) return;
    setBusy(true);
    try {
      const response = await apiClient(`/api/products/catalog-packages/${deleting.id}`, {
        method: "DELETE",
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Không xóa được gói.");
      setDeleting(null);
      setEditing(null);
      setName("");
      await load();
      onChanged();
      notify.success("Đã xóa gói sản phẩm.", "Thành công");
    } catch (e) {
      notify.error(e instanceof Error ? e.message : "Không xóa được gói.", "Lỗi");
    } finally {
      setBusy(false);
    }
  };

  const saveProduct = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!productForm || busy || !productForm.name.trim()) return;
    setBusy(true);
    try {
      const response = await apiClient(
        `/api/products/catalog-products${productForm.id ? `/${productForm.id}` : ""}`,
        {
          method: deleteProduct ? "DELETE" : productForm.id ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          ...(!deleteProduct ? { body: JSON.stringify(productForm) } : {}),
        }
      );
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Không lưu được sản phẩm.");
      setProductForm(null);
      setDeleteProduct(false);
      onChanged();
      notify.success(deleteProduct ? "Đã xóa sản phẩm." : "Đã lưu sản phẩm.", "Thành công");
    } catch (e) {
      notify.error(e instanceof Error ? e.message : "Không lưu được sản phẩm.", "Lỗi");
    } finally {
      setBusy(false);
    }
  };

  const lockedProduct = lockedProductId
    ? products.find((p) => Number(p.id) === Number(lockedProductId)) || null
    : null;
  const visibleRows = rows.filter((row) => String(row.product_id) === productId);

  return (
    <>
      <BaseModal
        isOpen={isOpen}
        onClose={() => {
          if (!busy) onClose();
        }}
        title={lockedProduct ? `Quản lý gói · ${lockedProduct.name}` : "Quản lý gói sản phẩm"}
        size="xl"
        icon={
          <div className="p-2 rounded-xl bg-sky-500/15 border border-sky-400/30 text-sky-300">
            <Package className="w-4 h-4" />
          </div>
        }
        subtitle={
          lockedProduct
            ? `Chỉnh sửa tên, trạng thái hoặc thêm/xóa các gói thuộc ${lockedProduct.name}`
            : "Mỗi gói thuộc một sản phẩm và được liên kết bằng ID"
        }
        bodyClassName="p-4 sm:p-5 space-y-4"
        footer={
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-semibold text-xs transition-colors cursor-pointer disabled:opacity-50"
          >
            Đóng
          </button>
        }
      >
        {/* Form Tạo / Sửa gói */}
        <form
          onSubmit={save}
          className={`rounded-2xl border p-3.5 sm:p-4 space-y-3 transition-colors ${
            editing
              ? "bg-amber-500/[0.06] border-amber-400/40"
              : "bg-[#0E182D] border-sky-400/20"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className={`text-[11px] font-bold uppercase tracking-wider ${
                editing ? "text-amber-300" : "text-cyan-300"
              }`}
            >
              {editing ? `Đang sửa gói #${editing.id}` : "Thêm gói mới"}
            </span>
            {editing && (
              <button
                type="button"
                onClick={() => {
                  setEditing(null);
                  setName("");
                  setActive(true);
                }}
                className="text-[11px] font-semibold text-slate-400 hover:text-white cursor-pointer"
              >
                Hủy sửa
              </button>
            )}
          </div>

          {!lockedProductId && (
            <div className="space-y-2 pb-2 border-b border-white/[0.07]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-300">Sản phẩm</label>
                <div className="flex items-center gap-2 text-[11px]">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setDeleteProduct(false);
                      setProductForm({ name: "", category: "Khác", is_active: true });
                    }}
                    className="px-2 py-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/30 text-sky-200 font-semibold cursor-pointer"
                  >
                    + Tạo sản phẩm
                  </button>
                  <button
                    type="button"
                    disabled={busy || !productId}
                    onClick={() => {
                      const product = products.find((p) => String(p.id) === productId);
                      if (product) {
                        setDeleteProduct(false);
                        setProductForm({
                          id: Number(product.id),
                          name: product.name,
                          category: product.category || "Khác",
                          is_active: product.is_active !== false,
                        });
                      }
                    }}
                    className="px-2 py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-slate-200 font-semibold cursor-pointer disabled:opacity-40"
                  >
                    Sửa sản phẩm
                  </button>
                </div>
              </div>
              <CustomSelect
                value={productId}
                onChange={(value) => {
                  setProductId(value);
                  setEditing(null);
                  setName("");
                  setActive(true);
                }}
                options={products.map((p) => ({ value: String(p.id), label: `${p.name} (#${p.id})` }))}
                size="sm"
                accent="cyan"
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto] gap-2 items-center">
            <input
              id="catalog-package-name"
              aria-label="Tên gói"
              required
              placeholder="Nhập tên gói (VD: Adobe Renew, Adobe 1PC)..."
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full min-w-0 rounded-xl border border-slate-700 focus:border-cyan-400 focus:outline-none bg-slate-950 px-3 py-2 text-xs text-white placeholder:text-slate-500"
            />
            <button
              type="submit"
              disabled={busy || !productId || !name.trim()}
              className={`inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl font-bold text-xs shadow-md transition cursor-pointer shrink-0 disabled:opacity-50 disabled:cursor-not-allowed ${
                editing
                  ? "bg-amber-400 hover:bg-amber-300 text-slate-950 shadow-amber-500/20"
                  : "bg-cyan-400 hover:bg-cyan-300 text-slate-950 shadow-cyan-500/20"
              }`}
            >
              {busy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : editing ? (
                <Check className="w-3.5 h-3.5" />
              ) : (
                <Plus className="w-3.5 h-3.5" />
              )}
              <span>{busy ? "Đang lưu..." : editing ? "Lưu thay đổi" : "Tạo gói"}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <ToggleSwitch checked={active} onChange={setActive} label="Đang hoạt động" />
            {editing && (
              <span className="text-[11px] text-amber-300/90">
                Đổi tên áp dụng cho mọi thời hạn thuộc gói này
              </span>
            )}
          </div>
        </form>

        {error && (
          <div
            role="alert"
            className="flex items-center justify-between gap-2 rounded-xl bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-300"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={load}
              className="underline font-semibold hover:text-rose-200 cursor-pointer"
            >
              Thử lại
            </button>
          </div>
        )}

        {/* Danh sách các gói */}
        <div className="space-y-2">
          <div className="flex items-center justify-between px-0.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Danh sách gói hiện có
            </span>
            <span className="px-2 py-0.5 rounded-full bg-sky-500/12 border border-sky-400/25 font-mono text-[10.5px] font-bold text-sky-200 tabular-nums">
              {visibleRows.length} gói
            </span>
          </div>

          {visibleRows.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-700/80 bg-slate-950/40 py-6 text-center text-xs text-slate-400">
              Chưa có gói nào thuộc sản phẩm này.
            </div>
          ) : (
            <div className="space-y-1.5">
              {visibleRows.map((row) => {
                const isRowEditing = editing?.id === row.id;
                return (
                  <div
                    key={row.id}
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 transition-colors ${
                      isRowEditing
                        ? "bg-amber-500/10 border-amber-400/45"
                        : "bg-[#0D1629] border-sky-400/12 hover:border-sky-400/30"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-bold text-xs text-white truncate">{row.name}</span>
                      <span className="font-mono text-[10px] text-slate-400 bg-black/40 border border-white/10 px-1.5 py-0.5 rounded shrink-0">
                        #{row.id}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${
                          row.is_active
                            ? "bg-emerald-500/12 text-emerald-300 border-emerald-400/30"
                            : "bg-slate-800 text-slate-400 border-slate-700"
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            row.is_active ? "bg-emerald-400" : "bg-slate-500"
                          }`}
                        />
                        {row.is_active ? "Hoạt động" : "Ẩn"}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setEditing(row);
                          setName(row.name);
                          setActive(row.is_active);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.05] hover:bg-amber-500/15 border border-white/10 hover:border-amber-400/35 text-slate-200 hover:text-amber-200 font-semibold text-[11px] transition-colors cursor-pointer disabled:opacity-40"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Sửa</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setDeleting(row)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 text-rose-300 font-semibold text-[11px] transition-colors cursor-pointer disabled:opacity-40"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Xóa</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </BaseModal>

      {/* Modal con: Tạo / Sửa / Xóa Product chính */}
      <BaseModal
        isOpen={Boolean(productForm)}
        onClose={() => {
          if (!busy) setProductForm(null);
        }}
        size="md"
        zIndexClassName="z-[80]"
        title={
          deleteProduct
            ? "Xác nhận xóa sản phẩm"
            : productForm?.id
              ? "Sửa sản phẩm"
              : "Tạo sản phẩm"
        }
        footer={
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() => setProductForm(null)}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              form="catalog-product-form"
              disabled={busy || !productForm?.name.trim()}
              className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50 ${
                deleteProduct
                  ? "bg-rose-500 hover:bg-rose-400 text-white"
                  : "bg-cyan-400 hover:bg-cyan-300 text-slate-950"
              }`}
            >
              {deleteProduct ? "Xóa sản phẩm" : "Lưu sản phẩm"}
            </button>
          </>
        }
      >
        <form id="catalog-product-form" onSubmit={saveProduct} className="space-y-3 text-xs">
          {deleteProduct ? (
            <p className="text-slate-300">
              Chỉ xóa được sản phẩm chưa có gói hoặc dữ liệu liên kết. Xóa “{productForm?.name}”?
            </p>
          ) : (
            <>
              <div>
                <label htmlFor="catalog-product-name" className="block text-slate-300 font-semibold mb-1">
                  Tên sản phẩm
                </label>
                <input
                  id="catalog-product-name"
                  required
                  value={productForm?.name || ""}
                  onChange={(e) =>
                    setProductForm((p) => p && { ...p, name: e.target.value })
                  }
                  className="w-full rounded-xl bg-slate-900 border border-slate-700 px-3 py-2 text-white"
                />
              </div>
              <div>
                <label htmlFor="catalog-product-category" className="block text-slate-300 font-semibold mb-1">
                  Danh mục
                </label>
                <input
                  id="catalog-product-category"
                  value={productForm?.category || ""}
                  onChange={(e) =>
                    setProductForm((p) => p && { ...p, category: e.target.value })
                  }
                  className="w-full rounded-xl bg-slate-900 border border-slate-700 px-3 py-2 text-white"
                />
              </div>
              <ToggleSwitch
                checked={productForm?.is_active ?? true}
                onChange={(is_active) =>
                  setProductForm((p) => p && { ...p, is_active })
                }
                label="Đang hoạt động"
              />
              {productForm?.id && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setDeleteProduct(true)}
                  className="text-rose-300 hover:text-rose-200 text-xs font-semibold cursor-pointer"
                >
                  Xóa sản phẩm này
                </button>
              )}
            </>
          )}
        </form>
      </BaseModal>

      {/* Modal con: Xác nhận xóa gói */}
      <BaseModal
        isOpen={Boolean(deleting)}
        onClose={() => {
          if (!busy) setDeleting(null);
        }}
        title="Xóa gói sản phẩm"
        size="md"
        zIndexClassName="z-[80]"
        footer={
          <>
            <button
              type="button"
              onClick={() => setDeleting(null)}
              disabled={busy}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={remove}
              disabled={busy}
              className="px-4 py-2 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              Xóa gói
            </button>
          </>
        }
      >
        <p className="text-xs text-slate-300 leading-relaxed">
          Bạn có chắc muốn xóa gói <strong className="text-white">“{deleting?.name}”</strong>? Chỉ
          xóa được gói chưa có thời hạn nào.
        </p>
      </BaseModal>
    </>
  );
}
