import React, { useEffect, useState } from "react";
import { useWarehouseData, INITIAL_CATALOG_FORM } from "../hooks/useWarehouseData";
import { ServiceNameCategoryItem } from "../types";
import { CatalogCreateModal } from "./CatalogCreateModal";
import { CatalogEditModal } from "./CatalogEditModal";
import { CatalogDeleteModal } from "./CatalogDeleteModal";
import { WarehousePackageRules } from "./WarehousePackageRules";
import { BaseModal, ToggleSwitch } from "@/shared/components";
import { Plus, Save, Tag, Trash2 } from "lucide-react";
import { useNotification } from "@/shared/context/NotificationContext";
import { warehouseRequest, WarehouseTag } from "../api/warehouseResources";

export function WarehouseConfigTab() {
  const data = useWarehouseData();
  const notification = useNotification();
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState(INITIAL_CATALOG_FORM);
  const [editing, setEditing] = useState<ServiceNameCategoryItem | null>(null);
  const [deleting, setDeleting] = useState<ServiceNameCategoryItem | null>(null);
  const [tagProduct, setTagProduct] = useState<ServiceNameCategoryItem | null>(null);
  const [tags, setTags] = useState<WarehouseTag[]>([]);
  const [busy, setBusy] = useState(false);
  const [tagDrafts, setTagDrafts] = useState<
    Record<string, { name: string; hasCapacity: boolean; value: string }>
  >({});
  const [newTag, setNewTag] = useState({ name: "", hasCapacity: false, value: "" });
  const [tagRefreshTick, setTagRefreshTick] = useState(0);

  useEffect(() => {
    void data.ensureSystemProducts();
  }, [data.ensureSystemProducts]);

  const reloadTags = async () => {
    try {
      const next = await warehouseRequest<WarehouseTag[]>("/tags");
      setTags(next);
      const drafts: Record<string, { name: string; hasCapacity: boolean; value: string }> = {};
      for (const t of next) {
        drafts[String(t.id)] = {
          name: t.name,
          hasCapacity: t.kind === "resource",
          value: t.value != null ? String(Number(t.value)) : "",
        };
      }
      setTagDrafts(drafts);
      setTagRefreshTick((v) => v + 1);
    } catch (e) {
      notification.error((e as Error).message);
    }
  };

  useEffect(() => {
    if (tagProduct) {
      void reloadTags();
    }
  }, [tagProduct]);

  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await work();
    } catch (e) {
      notification.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <WarehousePackageRules
        catalog={data.catalog}
        refreshSignal={tagRefreshTick}
        onCreateService={() => {
          setForm(INITIAL_CATALOG_FORM);
          setCreating(true);
        }}
        onEditService={(item) => setEditing(item)}
        onManageTags={(item) => setTagProduct(item)}
        onDeleteService={(item) => setDeleting(item)}
      />

      <CatalogCreateModal
        open={creating}
        formData={form}
        systemProducts={data.systemProducts}
        onClose={() => setCreating(false)}
        onFormChange={setForm}
        onSubmit={() =>
          void run(async () => {
            await data.createCatalogItem(form);
            setCreating(false);
          })
        }
      />

      <CatalogEditModal
        open={!!editing}
        item={editing}
        systemProducts={data.systemProducts}
        isSubmitting={busy}
        onClose={() => setEditing(null)}
        onSubmit={(input) =>
          run(async () => {
            await data.updateCatalogItem(input);
            setEditing(null);
          })
        }
        onTagChanged={data.invalidateAndReload}
      />

      <CatalogDeleteModal
        item={deleting}
        submitting={busy}
        onClose={() => setDeleting(null)}
        onConfirmDelete={() =>
          void run(async () => {
            await data.deleteCatalogItem(deleting!);
            setDeleting(null);
          })
        }
      />

      <BaseModal
        isOpen={!!tagProduct}
        onClose={() => setTagProduct(null)}
        size="3xl"
        icon={<Tag className="w-5 h-5 text-cyan-400" />}
        title={`Quản lý Tag · ${tagProduct?.name || ""}`}
        subtitle="Bật dung lượng (GB) cho tag để tự động điền tài nguyên khi gắn vào gói bán và tính toán trên đơn hàng."
      >
        {tagProduct && (
          <div className="space-y-4">
            {/* Form tạo tag mới gọn 1 hàng */}
            <div className="rounded-xl border border-cyan-500/20 bg-slate-900/70 p-3.5">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-cyan-300">
                  Thêm tag mới
                </span>
                <span className="text-[11px] text-slate-400">
                  Gắn tag vào tài khoản ở mục Kho Hàng
                </span>
              </div>
              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                <input
                  aria-label="Tên tag mới"
                  placeholder="Tên tag (VD: 100gb, Gemini Pro...)"
                  value={newTag.name}
                  onChange={(e) => setNewTag((prev) => ({ ...prev, name: e.target.value }))}
                  className="flex-1 rounded-lg border border-slate-700/80 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-cyan-500/60 focus:outline-none"
                />
                <div className="flex items-center gap-3 shrink-0">
                  <ToggleSwitch
                    size="sm"
                    variant="cyan"
                    checked={newTag.hasCapacity}
                    onChange={(hasCapacity) => setNewTag((prev) => ({ ...prev, hasCapacity }))}
                    label={<span className="text-xs font-medium text-slate-200">Dung lượng</span>}
                  />
                  {newTag.hasCapacity && (
                    <div className="flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-950 px-2.5 py-1.5">
                      <input
                        type="number"
                        min="0.001"
                        step="0.001"
                        placeholder="100"
                        aria-label="Dung lượng tag mới"
                        value={newTag.value}
                        onChange={(e) => setNewTag((prev) => ({ ...prev, value: e.target.value }))}
                        className="w-20 bg-transparent text-right text-sm text-white tabular-nums focus:outline-none"
                      />
                      <span className="text-xs font-medium text-slate-400">GB</span>
                    </div>
                  )}
                  <button
                    type="button"
                    disabled={busy || !newTag.name.trim()}
                    onClick={() =>
                      void run(async () => {
                        await warehouseRequest("/tags", "POST", {
                          name: newTag.name,
                          kind: newTag.hasCapacity ? "resource" : "service",
                          productId: tagProduct.productId,
                          resourceKey: newTag.hasCapacity ? "storage" : "",
                          unit: newTag.hasCapacity ? "GB" : "",
                          value: newTag.hasCapacity ? newTag.value : "",
                        });
                        setNewTag({ name: "", hasCapacity: false, value: "" });
                        await reloadTags();
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-40 cursor-pointer transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Tạo tag</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Danh sách tag thẳng cột */}
            <div className="rounded-xl border border-slate-800/90 bg-slate-950/50 overflow-hidden">
              <div className="hidden sm:grid sm:grid-cols-[1fr_130px_150px_110px] items-center gap-3 border-b border-slate-800/90 bg-slate-900/70 px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                <span>Tên tag</span>
                <span className="text-center">Dung lượng</span>
                <span className="text-center">Mức tài nguyên</span>
                <span className="text-right">Thao tác</span>
              </div>

              <div className="divide-y divide-slate-800/70 max-h-[420px] overflow-y-auto">
                {tags
                  .filter(
                    (t) =>
                      t.product_id == null || String(t.product_id) === String(tagProduct.productId)
                  )
                  .map((tag) => {
                    const draft = tagDrafts[String(tag.id)] || {
                      name: tag.name,
                      hasCapacity: tag.kind === "resource",
                      value: tag.value != null ? String(Number(tag.value)) : "",
                    };
                    const setDraft = (patch: Partial<typeof draft>) =>
                      setTagDrafts((prev) => ({
                        ...prev,
                        [String(tag.id)]: { ...draft, ...patch },
                      }));
                    const isDirty =
                      draft.name.trim() !== tag.name ||
                      draft.hasCapacity !== (tag.kind === "resource") ||
                      (draft.hasCapacity &&
                        Number(draft.value || 0) !== Number(tag.value || 0));

                    return (
                      <div
                        key={tag.id}
                        className="grid grid-cols-1 sm:grid-cols-[1fr_130px_150px_110px] items-center gap-3 px-4 py-2.5 hover:bg-slate-900/40 transition-colors"
                      >
                        <input
                          aria-label={`Tên tag ${tag.name}`}
                          value={draft.name}
                          onChange={(e) => setDraft({ name: e.target.value })}
                          className="w-full rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-1.5 text-sm text-white focus:border-cyan-500/50 focus:outline-none"
                        />

                        <div className="flex items-center sm:justify-center">
                          <ToggleSwitch
                            size="sm"
                            variant="cyan"
                            checked={draft.hasCapacity}
                            onChange={(hasCapacity) => setDraft({ hasCapacity })}
                            title={draft.hasCapacity ? "Đang bật tính dung lượng" : "Đang tắt tính dung lượng"}
                          />
                        </div>

                        <div className="flex items-center sm:justify-center">
                          {draft.hasCapacity ? (
                            <div className="flex items-center gap-1.5 rounded-lg border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-1">
                              <input
                                type="number"
                                min="0.001"
                                step="0.001"
                                placeholder="0"
                                aria-label={`Dung lượng tag ${tag.name}`}
                                value={draft.value}
                                onChange={(e) => setDraft({ value: e.target.value })}
                                className="w-20 bg-transparent text-right text-xs font-semibold text-indigo-100 tabular-nums focus:outline-none"
                              />
                              <span className="text-[11px] font-semibold text-indigo-300">GB</span>
                            </div>
                          ) : (
                            <span className="inline-flex rounded-full border border-slate-700/80 bg-slate-800/70 px-2.5 py-0.5 text-[11px] font-medium text-slate-400">
                              Dịch vụ
                            </span>
                          )}
                        </div>

                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            disabled={busy || !isDirty}
                            onClick={() =>
                              void run(async () => {
                                await warehouseRequest(`/tags/${tag.id}`, "PUT", {
                                  name: draft.name,
                                  kind: draft.hasCapacity ? "resource" : "service",
                                  productId: tag.product_id,
                                  resourceKey: draft.hasCapacity ? (tag.resource_key || "storage") : "",
                                  unit: draft.hasCapacity ? (tag.unit || "GB") : "",
                                  value: draft.hasCapacity ? draft.value : "",
                                });
                                await reloadTags();
                              })
                            }
                            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                              isDirty
                                ? "bg-cyan-600 text-white hover:bg-cyan-500"
                                : "border border-slate-800 bg-slate-900 text-slate-500 opacity-50 cursor-not-allowed"
                            }`}
                          >
                            <Save className="w-3.5 h-3.5" />
                            <span>Lưu</span>
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            aria-label={`Xóa tag ${tag.name}`}
                            title="Xóa tag"
                            onClick={() =>
                              notification.confirm({
                                title: "Xóa tag",
                                message: `Xóa tag ${tag.name}? Tag đang sử dụng sẽ được giữ lại.`,
                                danger: true,
                                onConfirm: () =>
                                  void run(async () => {
                                    await warehouseRequest(`/tags/${tag.id}`, "DELETE");
                                    await reloadTags();
                                  }),
                              })
                            }
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-300 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>
          </div>
        )}
      </BaseModal>
    </div>
  );
}

export default WarehouseConfigTab;
