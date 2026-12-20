import React, { useEffect, useState } from "react";
import { useWarehouseData, INITIAL_CATALOG_FORM } from "../hooks/useWarehouseData";
import { ServiceNameCategoryItem } from "../types";
import { CatalogCreateModal } from "./CatalogCreateModal";
import { CatalogEditModal } from "./CatalogEditModal";
import { CatalogDeleteModal } from "./CatalogDeleteModal";
import { WarehousePackageRules } from "./WarehousePackageRules";
import { WarehouseTagEditor } from "./WarehouseTagEditor";
import { BaseModal } from "@/shared/components";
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
  const [renaming, setRenaming] = useState<WarehouseTag | null>(null);
  const [tagName, setTagName] = useState("");
  const [tagRefreshTick, setTagRefreshTick] = useState(0);

  useEffect(() => {
    void data.ensureSystemProducts();
  }, [data.ensureSystemProducts]);

  const reloadTags = async () => {
    try {
      setTags(await warehouseRequest<WarehouseTag[]>("/tags"));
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
        title={`Tag · ${tagProduct?.name || ""}`}
      >
        {tagProduct && (
          <div className="space-y-4">
            <WarehouseTagEditor
              key={tagProduct.id}
              productId={tagProduct.productId}
              value={[]}
              onChange={() => void reloadTags()}
            />
            <p className="text-xs text-slate-400">
              Tạo tag tại đây; gắn tag vào dịch vụ trong Kho Hàng.
            </p>
            {tags
              .filter(
                (t) =>
                  t.product_id == null || String(t.product_id) === String(tagProduct.productId)
              )
              .map((tag) => (
                <div
                  key={tag.id}
                  className="flex flex-wrap justify-between gap-2 border-b border-slate-800 py-2 text-sm text-slate-200"
                >
                  <span>
                    {tag.name} ·{" "}
                    {tag.kind === "resource"
                      ? `${tag.resource_key}: ${tag.value} ${tag.unit}`
                      : "Dịch vụ"}
                  </span>
                  <div className="flex gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setRenaming(tag);
                        setTagName(tag.name);
                      }}
                      className="text-cyan-300 cursor-pointer"
                    >
                      Đổi tên
                    </button>
                    <button
                      type="button"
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
                      className="text-rose-300 cursor-pointer"
                    >
                      Xóa
                    </button>
                  </div>
                </div>
              ))}
          </div>
        )}
      </BaseModal>

      <BaseModal
        isOpen={!!renaming}
        onClose={() => setRenaming(null)}
        title="Đổi tên tag"
        footer={
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                if (!renaming) return;
                await warehouseRequest(`/tags/${renaming.id}`, "PUT", {
                  name: tagName,
                  kind: renaming.kind,
                  productId: renaming.product_id,
                  resourceKey: renaming.resource_key,
                  unit: renaming.unit,
                  value: renaming.value,
                });
                setRenaming(null);
                await reloadTags();
              })
            }
            className="rounded-lg bg-cyan-600 px-3 py-2 text-white cursor-pointer"
          >
            Lưu
          </button>
        }
      >
        <input
          aria-label="Tên tag"
          value={tagName}
          onChange={(e) => setTagName(e.target.value)}
          className="w-full rounded-lg border border-slate-700 bg-slate-950 p-2 text-white"
        />
      </BaseModal>
    </div>
  );
}

export default WarehouseConfigTab;
