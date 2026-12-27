import React, { useState } from "react";
import { Pencil, Check, X, AlertCircle, ExternalLink } from "lucide-react";
import { CopyButton, ToggleSwitch } from "@/shared/components";
import { normalizeSlugInput } from "../hooks/usePortalUrlsConfig";
import type { PortalRouteItem, PortalRouteKey } from "../types";

interface PortalUrlTableProps {
  basePath: string;
  defaultRouteKey: PortalRouteKey;
  items: PortalRouteItem[];
  saving: boolean;
  validateRowSlug: (key: PortalRouteKey, slug: string) => string | null;
  onSaveRow: (
    key: PortalRouteKey,
    slug: string,
    setAsDefault: boolean
  ) => Promise<boolean>;
}

export const PortalUrlTable: React.FC<PortalUrlTableProps> = ({
  basePath,
  defaultRouteKey,
  items,
  saving,
  validateRowSlug,
  onSaveRow,
}) => {
  const cleanBase = basePath.replace(/\/+$/, "");
  const isAbsoluteBase = /^https?:\/\//i.test(cleanBase);
  const [editingKey, setEditingKey] = useState<PortalRouteKey | null>(null);
  const [draftSlug, setDraftSlug] = useState("");
  const [draftDefault, setDraftDefault] = useState(false);

  const startEdit = (item: PortalRouteItem) => {
    setEditingKey(item.key);
    setDraftSlug(item.slug);
    setDraftDefault(defaultRouteKey === item.key);
  };

  const cancelEdit = () => {
    setEditingKey(null);
    setDraftSlug("");
    setDraftDefault(false);
  };

  const submitEdit = async (key: PortalRouteKey) => {
    const ok = await onSaveRow(key, draftSlug, draftDefault);
    if (ok) {
      cancelEdit();
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {items.map((item) => {
        const isEditing = editingKey === item.key;
        const isDefault = defaultRouteKey === item.key;
        const rowError = isEditing ? validateRowSlug(item.key, draftSlug) : null;
        const fullUrl = `${cleanBase}/${item.slug}`;

        return (
          <article
            key={item.key}
            className={`group rounded-2xl border p-4 backdrop-blur-md transition-all ${
              isEditing
                ? "border-cyan-500/60 bg-slate-800/80 shadow-lg shadow-cyan-500/10"
                : isDefault
                ? "border-emerald-500/40 bg-slate-900/80 hover:border-emerald-400/60"
                : "border-slate-700/70 bg-slate-900/75 hover:border-slate-600 hover:bg-slate-800/60"
            }`}
          >
            {/* Hàng trên: Tên phân hệ + Key + Nút thao tác */}
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-bold text-white truncate">
                    {item.label}
                  </h2>
                  {isDefault && (
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                      Mặc định
                    </span>
                  )}
                </div>
                <div className="mt-0.5 font-mono text-[11.5px] text-slate-400">
                  {item.key}
                </div>
              </div>

              {isEditing ? (
                <div className="inline-flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={saving || Boolean(rowError)}
                    onClick={() => void submitEdit(item.key)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-semibold text-xs shadow-sm transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                    <span>Lưu</span>
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={cancelEdit}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-600 bg-slate-800 text-slate-200 hover:text-white hover:bg-slate-700 font-medium text-xs transition-colors cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Hủy</span>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => startEdit(item)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700/80 bg-slate-800/70 text-xs font-medium text-slate-200 hover:text-cyan-300 hover:border-cyan-500/50 hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Sửa</span>
                </button>
              )}
            </div>

            {/* Hàng dưới: Thanh địa chỉ URL hoặc form sửa trực tiếp */}
            <div className="mt-3">
              {isEditing ? (
                <div className="space-y-2.5">
                  <div className="flex items-center rounded-xl border border-cyan-500/60 bg-slate-900 focus-within:border-cyan-400 overflow-hidden transition-colors">
                    <span className="px-3 py-2 text-xs font-mono text-slate-400 bg-slate-800/90 border-r border-slate-700 select-none shrink-0">
                      {cleanBase}/
                    </span>
                    <input
                      type="text"
                      autoFocus
                      value={draftSlug}
                      disabled={saving}
                      onChange={(e) => setDraftSlug(normalizeSlugInput(e.target.value))}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !rowError && !saving) {
                          void submitEdit(item.key);
                        } else if (e.key === "Escape") {
                          cancelEdit();
                        }
                      }}
                      placeholder="nhap-slug"
                      spellCheck={false}
                      className="w-full min-w-[140px] bg-transparent px-3 py-2 font-mono text-xs font-semibold text-cyan-300 placeholder-slate-500 focus:outline-none"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {!isDefault ? (
                      <ToggleSwitch
                        checked={draftDefault}
                        onChange={setDraftDefault}
                        label="Đặt làm trang mặc định"
                        variant="cyan"
                        size="sm"
                      />
                    ) : (
                      <span className="text-[11px] text-slate-400">
                        Đang là trang đích mặc định
                      </span>
                    )}
                    <span className="text-[11px] text-slate-400">
                      Enter lưu · Esc hủy
                    </span>
                  </div>

                  {rowError && (
                    <div className="flex items-center gap-1.5 text-[11px] text-rose-300">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 text-rose-400" />
                      <span>{rowError}</span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-700/70 bg-slate-800/60 px-3 py-2">
                  <div className="font-mono text-xs truncate min-w-0">
                    <span className="text-slate-400">{cleanBase}/</span>
                    <span className="text-cyan-300 font-semibold">{item.slug}</span>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <CopyButton
                      text={fullUrl}
                      itemKey={`portal-url-${item.key}`}
                      copiedLabel=""
                      size="xs"
                      variant="subtle"
                      title="Sao chép đường dẫn"
                    />
                    {isAbsoluteBase && (
                      <a
                        href={fullUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Mở đường dẫn"
                        className="p-1 rounded-md text-slate-300 hover:text-cyan-300 hover:bg-slate-700/80 transition-colors"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                </div>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
};
