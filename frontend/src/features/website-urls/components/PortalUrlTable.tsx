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
    <div className="w-full min-w-0">
      {/* Desktop & Tablet T2 Floating Row Cards Table */}
      <div className="hidden sm:block rounded-2xl bg-[#070C17] border border-sky-400/[0.10] px-3 py-2 overflow-x-auto custom-scrollbar">
        <table className="w-full min-w-[780px] text-left border-separate border-spacing-y-2 text-xs">
          <thead>
            <tr className="text-[10.5px] font-bold text-slate-400 uppercase tracking-[0.08em] select-none whitespace-nowrap">
              <th className="bg-[#0B1324] py-3 px-4 rounded-l-xl border-y border-l border-sky-400/[0.08] w-[26%]">
                PHÂN HỆ / ROUTE KEY
              </th>
              <th className="bg-[#0B1324] py-3 px-4 border-y border-sky-400/[0.08] w-[44%]">
                ĐƯỜNG DẪN LIVE
              </th>
              <th className="bg-[#0B1324] py-3 px-4 border-y border-sky-400/[0.08] w-[15%]">
                TRẠNG THÁI
              </th>
              <th className="bg-[#0B1324] py-3 px-4 rounded-r-xl border-y border-r border-sky-400/[0.08] w-[15%] text-right">
                THAO TÁC
              </th>
            </tr>
          </thead>

          <tbody>
            {items.map((item) => {
              const isEditing = editingKey === item.key;
              const isDefault = defaultRouteKey === item.key;
              const rowError = isEditing ? validateRowSlug(item.key, draftSlug) : null;
              const fullUrl = `${cleanBase}/${item.slug}`;

              const cellBase = isEditing
                ? "bg-[#162440] border-sky-400/50 shadow-[inset_0_1px_0_rgba(148,184,242,0.20)]"
                : "bg-[#111C31] border-sky-400/[0.14] shadow-[inset_0_1px_0_rgba(148,184,242,0.12)] group-hover:bg-[#162440] group-hover:border-sky-400/35";

              return (
                <tr key={item.key} className="group transition-colors">
                  {/* COL 1: ROUTE NAME + KEY */}
                  <td
                    className={`py-3.5 px-4 rounded-l-xl border-y border-l align-middle transition-colors ${cellBase}`}
                  >
                    <div className="font-bold text-white text-[13px] truncate">
                      {item.label}
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] text-slate-400 truncate">
                      {item.key}
                    </div>
                  </td>

                  {/* COL 2: LIVE URL OR INLINE EDITOR */}
                  <td
                    className={`py-3.5 px-4 border-y align-middle transition-colors ${cellBase}`}
                  >
                    {isEditing ? (
                      <div className="space-y-2">
                        <div className="flex items-center rounded-xl border border-sky-400/55 bg-[#091120] overflow-hidden">
                          <span className="px-2.5 py-1.5 text-xs font-mono text-slate-400 bg-[#0B1324] border-r border-sky-400/15 select-none shrink-0">
                            {cleanBase}/
                          </span>
                          <input
                            type="text"
                            autoFocus
                            value={draftSlug}
                            disabled={saving}
                            onChange={(e) =>
                              setDraftSlug(normalizeSlugInput(e.target.value))
                            }
                            onKeyDown={(e) => {
                              if (e.key === "Enter" && !rowError && !saving) {
                                void submitEdit(item.key);
                              } else if (e.key === "Escape") {
                                cancelEdit();
                              }
                            }}
                            placeholder="nhap-slug"
                            spellCheck={false}
                            className="w-full min-w-[140px] bg-transparent px-2.5 py-1.5 font-mono text-xs font-semibold text-sky-300 placeholder-slate-500 focus:outline-none"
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
                            <span className="text-[11px] text-emerald-300/90">
                              Đang là trang đích mặc định
                            </span>
                          )}
                          <span className="text-[10.5px] text-slate-400">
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
                      <div className="inline-flex items-center gap-2 max-w-full rounded-xl border border-sky-400/15 bg-[#0B1324] px-3 py-1.5">
                        <div className="font-mono text-xs truncate min-w-0">
                          <span className="text-slate-500">{cleanBase}/</span>
                          <span className="text-sky-300 font-semibold">{item.slug}</span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <CopyButton
                            text={fullUrl}
                            itemKey={`portal-url-${item.key}`}
                            copiedLabel=""
                            size="xs"
                            variant="ghost"
                            title="Sao chép đường dẫn"
                          />
                          {isAbsoluteBase && (
                            <a
                              href={fullUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Mở đường dẫn"
                              className="p-1 rounded-md text-slate-400 hover:text-sky-300 hover:bg-sky-500/12 transition"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                        </div>
                      </div>
                    )}
                  </td>

                  {/* COL 3: STATUS */}
                  <td
                    className={`py-3.5 px-4 border-y align-middle transition-colors ${cellBase}`}
                  >
                    {isDefault ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-500/12 text-emerald-300 border border-emerald-400/30 whitespace-nowrap">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                        Mặc định
                      </span>
                    ) : (
                      <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-500/10 text-slate-400 border border-slate-400/20 whitespace-nowrap">
                        Phân hệ phụ
                      </span>
                    )}
                  </td>

                  {/* COL 4: ACTIONS */}
                  <td
                    className={`py-3.5 px-4 rounded-r-xl border-y border-r align-middle text-right transition-colors ${cellBase}`}
                  >
                    {isEditing ? (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={saving || Boolean(rowError)}
                          onClick={() => void submitEdit(item.key)}
                          className="btn-3d-primary inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                          <span>Lưu</span>
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={cancelEdit}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0B1324] border border-sky-400/20 text-slate-300 hover:text-white text-xs font-semibold transition cursor-pointer"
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
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B1324] border border-sky-400/20 text-xs font-semibold text-slate-200 hover:text-sky-200 hover:border-sky-400/45 hover:bg-sky-500/12 transition cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Sửa slug</span>
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile Cards (< 640px) */}
      <div className="block sm:hidden space-y-3">
        {items.map((item) => {
          const isEditing = editingKey === item.key;
          const isDefault = defaultRouteKey === item.key;
          const rowError = isEditing ? validateRowSlug(item.key, draftSlug) : null;
          const fullUrl = `${cleanBase}/${item.slug}`;

          return (
            <article key={item.key} className="sub-block-3d rounded-2xl p-3.5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-sm font-bold text-white">{item.label}</h2>
                    {isDefault && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/12 text-emerald-300 border border-emerald-400/30">
                        Mặc định
                      </span>
                    )}
                  </div>
                  <div className="font-mono text-[11px] text-slate-400 mt-0.5">
                    {item.key}
                  </div>
                </div>
                {!isEditing && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => startEdit(item)}
                    className="px-2.5 py-1.5 rounded-lg bg-[#0B1324] border border-sky-400/20 text-xs font-semibold text-slate-200"
                  >
                    Sửa
                  </button>
                )}
              </div>

              {isEditing ? (
                <div className="space-y-2.5">
                  <input
                    type="text"
                    autoFocus
                    value={draftSlug}
                    disabled={saving}
                    onChange={(e) => setDraftSlug(normalizeSlugInput(e.target.value))}
                    className="input-m2 w-full px-3 py-2 rounded-xl font-mono text-xs text-sky-300"
                  />
                  {!isDefault && (
                    <ToggleSwitch
                      checked={draftDefault}
                      onChange={setDraftDefault}
                      label="Đặt làm trang mặc định"
                      variant="cyan"
                      size="sm"
                    />
                  )}
                  {rowError && (
                    <p className="text-[11px] text-rose-300">{rowError}</p>
                  )}
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={cancelEdit}
                      className="px-3 py-1.5 rounded-lg bg-white/[0.05] text-xs text-slate-300"
                    >
                      Hủy
                    </button>
                    <button
                      type="button"
                      disabled={saving || Boolean(rowError)}
                      onClick={() => void submitEdit(item.key)}
                      className="btn-3d-primary px-3.5 py-1.5 rounded-lg text-xs disabled:opacity-40"
                    >
                      Lưu
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2 rounded-xl bg-[#0B1324] border border-sky-400/15 px-3 py-2">
                  <span className="font-mono text-xs truncate">
                    <span className="text-slate-500">{cleanBase}/</span>
                    <span className="text-sky-300 font-semibold">{item.slug}</span>
                  </span>
                  <CopyButton
                    text={fullUrl}
                    itemKey={`m-portal-url-${item.key}`}
                    copiedLabel=""
                    size="xs"
                    variant="ghost"
                  />
                </div>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
};
