import React, { useEffect, useMemo, useState } from "react";
import { ArrowUpDown, Loader2, LogIn, Pencil, Trash2 } from "lucide-react";
import { CopyButton, TablePagination, TriStateSwitch } from "@/shared/components";
import {
  WarehouseAccountItem,
  WarehouseServiceSlot,
  WarehouseSlotSessionState,
} from "../types";
import {
  getServiceBrandStyle,
  getSlotStatusMeta,
  parseVariantTags,
  resolveSlotSessionState,
  WAREHOUSE_SESSION_STATE_OPTIONS,
} from "./warehouseRowUtils";
import { WarehouseMobileAccountCard } from "./WarehouseMobileAccountCard";
import { WarehouseBrowserState } from "./WarehouseBrowserState";

export interface WarehouseAccountsTableProps {
  accounts: WarehouseAccountItem[];
  selectedAccountId: number | null;
  onSelectAccount: (acc: WarehouseAccountItem) => void;
  onCopy: (text: string, label: string, keyId: string) => void;
  onEditAccount: (acc: WarehouseAccountItem) => void;
  onDeleteAccount: (acc: WarehouseAccountItem) => void;
  onOpenBrowser?: (account: WarehouseAccountItem, service: WarehouseServiceSlot) => void;
  openingSlotId?: number | null;
  onUpdateSlotSessionState?: (
    account: WarehouseAccountItem,
    slot: WarehouseServiceSlot,
    state: WarehouseSlotSessionState
  ) => void;
  updatingSessionSlotIds?: Record<number, boolean>;
}

const MAX_VISIBLE_DESKTOP_CHIPS = 3;

export const WarehouseAccountsTable: React.FC<WarehouseAccountsTableProps> = ({
  accounts,
  selectedAccountId,
  onSelectAccount,
  onCopy,
  onEditAccount,
  onDeleteAccount,
  onOpenBrowser,
  openingSlotId,
  onUpdateSlotSessionState,
  updatingSessionSlotIds,
}) => {
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("asc");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const sortedAccounts = useMemo(() => {
    return [...accounts].sort((a, b) => {
      const getServiceInfo = (item: WarehouseAccountItem) => {
        if (!item.services || item.services.length === 0) return { name: "", tag: "" };
        const srvNames = item.services
          .map((s) => s.display_name || s.category)
          .filter(Boolean)
          .join(", ")
          .trim()
          .toLowerCase();
        const srvTags = item.services
          .map((s) => s.variant_tag)
          .filter(Boolean)
          .join(", ")
          .trim()
          .toLowerCase();
        return { name: srvNames, tag: srvTags };
      };

      const srvA = getServiceInfo(a);
      const srvB = getServiceInfo(b);

      const cmpName = srvA.name.localeCompare(srvB.name);
      if (cmpName !== 0) {
        return sortOrder === "asc" ? cmpName : -cmpName;
      }

      const cmpTag = srvA.tag.localeCompare(srvB.tag, undefined, { numeric: true });
      if (cmpTag !== 0) {
        return sortOrder === "asc" ? cmpTag : -cmpTag;
      }

      const emailA = (a.account || "").toLowerCase();
      const emailB = (b.account || "").toLowerCase();
      return emailA.localeCompare(emailB);
    });
  }, [accounts, sortOrder]);

  const totalPages = Math.max(1, Math.ceil(sortedAccounts.length / pageSize));

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(1);
    }
  }, [sortedAccounts.length, totalPages, currentPage]);

  const startIndex = (currentPage - 1) * pageSize;
  const displayedAccounts = sortedAccounts.slice(startIndex, startIndex + pageSize);

  if (accounts.length === 0) {
    return (
      <div className="sub-block-3d rounded-2xl p-12 text-center text-slate-400">
        Không có tài khoản kho nào phù hợp với bộ lọc hiện tại.
      </div>
    );
  }

  return (
    <div className="w-full min-w-0 space-y-4">
      {/* 1. Desktop & Tablet 3D Floating Row Cards Table (>= 640px, T2) */}
      <div className="hidden sm:block rounded-2xl bg-[#070C17] border border-sky-400/[0.10] px-3 py-2 overflow-x-auto custom-scrollbar">
        <table className="w-full min-w-[820px] text-left border-separate border-spacing-y-2 text-xs">
          <thead>
            <tr className="text-[10.5px] font-bold text-slate-400 uppercase tracking-[0.08em] select-none whitespace-nowrap">
              <th className="bg-[#0B1324] py-3 px-4 rounded-l-xl border-y border-l border-sky-400/[0.08] w-[32%]">
                TÀI KHOẢN EMAIL
              </th>
              <th className="bg-[#0B1324] py-3 px-4 border-y border-sky-400/[0.08] w-[38%]">
                <button
                  type="button"
                  onClick={() =>
                    setSortOrder((prev) => (prev === "asc" ? "desc" : "asc"))
                  }
                  className="inline-flex items-center gap-1.5 uppercase hover:text-white transition-colors cursor-pointer select-none"
                  title={`Sắp xếp theo tên dịch vụ: ${
                    sortOrder === "asc" ? "A → Z" : "Z → A"
                  }`}
                >
                  <span>DỊCH VỤ & TRẠNG THÁI SLOT</span>
                  <ArrowUpDown className="w-3.5 h-3.5 text-sky-400" />
                  <span className="text-[9px] px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 font-mono">
                    {sortOrder === "asc" ? "A-Z" : "Z-A"}
                  </span>
                </button>
              </th>
              <th className="bg-[#0B1324] py-3 px-4 border-y border-sky-400/[0.08] w-[16%]">
                ĐĂNG NHẬP
              </th>
              <th className="bg-[#0B1324] py-3 px-4 rounded-r-xl border-y border-r border-sky-400/[0.08] w-[14%] text-right">
                THAO TÁC
              </th>
            </tr>
          </thead>

          <tbody>
            {displayedAccounts.map((account) => {
              const isSelected = Number(selectedAccountId) === Number(account.id);
              const services = account.services || [];
              const visibleServices = services.slice(0, MAX_VISIBLE_DESKTOP_CHIPS);
              const extraServices = services.slice(MAX_VISIBLE_DESKTOP_CHIPS);
              const availCount = services.filter((s) => s.status === "AVAILABLE").length;
              const authCount = services.filter(
                (s) => resolveSlotSessionState(s) === "AUTHENTICATED"
              ).length;
              const verifyingCount = services.filter(
                (s) => resolveSlotSessionState(s) === "VERIFYING"
              ).length;

              const cellBase = isSelected
                ? "bg-[#162440] border-sky-400/45 shadow-[inset_0_1px_0_rgba(148,184,242,0.18)]"
                : "bg-[#111C31] border-sky-400/[0.14] shadow-[inset_0_1px_0_rgba(148,184,242,0.12)] group-hover:bg-[#162440] group-hover:border-sky-400/35";

              return (
                <tr
                  key={account.id}
                  onClick={() => onSelectAccount(account)}
                  className="group cursor-pointer transition-colors"
                >
                  {/* COL 1: ACCOUNT EMAIL + BROWSER STATE */}
                  <td
                    className={`py-3.5 px-4 rounded-l-xl border-y border-l align-middle transition-colors ${cellBase}`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-mono text-[13px] font-semibold text-slate-100 group-hover:text-white truncate">
                        {account.account}
                      </span>
                      <span onClick={(e) => e.stopPropagation()} className="shrink-0">
                        <CopyButton
                          text={account.account}
                          copiedLabel=""
                          itemKey={`acc_${account.id}`}
                          size="xs"
                          variant="ghost"
                          title="Sao chép email"
                          onCopied={() =>
                            onCopy(
                              account.account,
                              "Email tài khoản",
                              `acc_${account.id}`
                            )
                          }
                        />
                      </span>
                    </div>
                    <div className="flex items-center gap-2 mt-1 text-[11px] text-slate-400">
                      {account.browser_state && (
                        <WarehouseBrowserState state={account.browser_state} inline />
                      )}
                      {account.browser_state && services.length > 1 && (
                        <span className="text-slate-600">•</span>
                      )}
                      {services.length > 1 && (
                        <span className="tabular-nums text-slate-400">
                          {services.length} dịch vụ ({availCount} tồn)
                        </span>
                      )}
                    </div>
                  </td>

                  {/* COL 2: COMPACT 1-LINE SERVICE CHIPS (KIỂU A: MAX 3 + "+N") */}
                  <td
                    className={`py-3.5 px-4 border-y align-middle transition-colors ${cellBase}`}
                  >
                    <div className="flex items-center gap-1.5 flex-nowrap overflow-hidden">
                      {visibleServices.length > 0 ? (
                        <>
                          {visibleServices.map((srv) => {
                            const brand = getServiceBrandStyle(
                              srv.display_name || srv.category,
                              srv.status === "AVAILABLE"
                            );
                            const meta = getSlotStatusMeta(srv);
                            const tags = parseVariantTags(srv.variant_tag);
                            const tooltip = `${srv.display_name || srv.category}${
                              tags.length ? ` [${tags.join(", ")}]` : ""
                            } · ${meta.fullLabel}`;

                            return (
                              <span
                                key={srv.id}
                                title={tooltip}
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 ${meta.chipClass}`}
                              >
                                <span
                                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${brand.dotClass}`}
                                />
                                <span>{srv.display_name || srv.category}</span>
                                <span className="text-slate-600">·</span>
                                <span className={`text-[11px] font-bold ${meta.shortStatClass}`}>
                                  {meta.shortStat}
                                </span>
                              </span>
                            );
                          })}
                          {extraServices.length > 0 && (
                            <span
                              title={extraServices
                                .map((s) => s.display_name || s.category)
                                .join(", ")}
                              className="inline-flex items-center px-2 py-1 rounded-lg text-[11px] font-mono font-bold tabular-nums bg-sky-500/15 text-sky-200 border border-sky-400/30 whitespace-nowrap shrink-0"
                            >
                              +{extraServices.length}
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="text-xs text-slate-500">Chưa có dịch vụ</span>
                      )}
                    </div>
                  </td>

                  {/* COL 3: LOGIN STATE (SINGLE SWITCH OR MULTI PROGRESS) */}
                  <td
                    className={`py-3.5 px-4 border-y align-middle transition-colors ${cellBase}`}
                    onClick={(e) => e.stopPropagation()}
                  >
                    {services.length === 1 && onUpdateSlotSessionState ? (
                      (() => {
                        const state = resolveSlotSessionState(services[0]);
                        const label =
                          state === "AUTHENTICATED"
                            ? "Đã login"
                            : state === "VERIFYING"
                              ? "Verify"
                              : "Chưa login";
                        const textCls =
                          state === "AUTHENTICATED"
                            ? "text-emerald-300"
                            : state === "VERIFYING"
                              ? "text-amber-300"
                              : "text-slate-400";
                        return (
                          <div className="flex items-center gap-2">
                            <TriStateSwitch
                              size="sm"
                              value={state}
                              options={WAREHOUSE_SESSION_STATE_OPTIONS}
                              disabled={Boolean(updatingSessionSlotIds?.[services[0].id])}
                              onChange={(nextState) =>
                                onUpdateSlotSessionState(account, services[0], nextState)
                              }
                              ariaLabel={`Trạng thái đăng nhập ${account.account}`}
                            />
                            <span className={`text-[11px] font-semibold whitespace-nowrap ${textCls}`}>
                              {label}
                            </span>
                          </div>
                        );
                      })()
                    ) : services.length > 1 ? (
                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-center gap-1.5 text-xs font-semibold tabular-nums">
                          <span
                            className={
                              authCount > 0 ? "text-emerald-300" : "text-slate-400"
                            }
                          >
                            {authCount}/{services.length} đã login
                          </span>
                          {verifyingCount > 0 && (
                            <span className="text-[10px] text-amber-300">
                              ({verifyingCount} verify)
                            </span>
                          )}
                        </div>
                        <div className="w-24 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-emerald-400 transition-all"
                            style={{
                              width: `${Math.round((authCount / services.length) * 100)}%`,
                            }}
                          />
                        </div>
                      </div>
                    ) : (
                      <span className="text-xs text-slate-500">—</span>
                    )}
                  </td>

                  {/* COL 4: RESTRAINED FRAMED ACTIONS */}
                  <td
                    className={`py-3.5 px-4 rounded-r-xl border-y border-r align-middle text-right transition-colors ${cellBase}`}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="inline-flex items-center justify-end gap-1.5">
                      {services.length === 1 && onOpenBrowser && (
                        <button
                          type="button"
                          onClick={() => onOpenBrowser(account, services[0])}
                          disabled={openingSlotId === services[0].id}
                          className="h-8 w-8 inline-flex items-center justify-center rounded-lg bg-[#0B1324] border border-sky-400/20 text-sky-300 hover:bg-sky-500/15 hover:border-sky-400/40 transition cursor-pointer disabled:opacity-50"
                          title="Mở Chrome Profile"
                          aria-label="Mở Chrome Profile"
                        >
                          {openingSlotId === services[0].id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <LogIn className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => onEditAccount(account)}
                        className="h-8 w-8 inline-flex items-center justify-center rounded-lg bg-[#0B1324] border border-sky-400/15 text-slate-300 hover:text-white hover:border-sky-400/40 hover:bg-sky-500/10 transition cursor-pointer"
                        title="Sửa tài khoản gốc"
                        aria-label="Sửa tài khoản gốc"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => onDeleteAccount(account)}
                        className="h-8 w-8 inline-flex items-center justify-center rounded-lg bg-[#0B1324] border border-sky-400/15 text-slate-400 hover:text-rose-300 hover:border-rose-400/35 hover:bg-rose-500/12 transition cursor-pointer"
                        title="Xóa tài khoản gốc"
                        aria-label="Xóa tài khoản gốc"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* 2. Mobile Responsive Card View (< 640px) */}
      <div className="block sm:hidden space-y-3">
        <div className="flex items-center justify-between px-1 pb-1">
          <span className="text-[11px] text-slate-400">Thứ tự dịch vụ:</span>
          <button
            type="button"
            onClick={() =>
              setSortOrder((prev) => (prev === "asc" ? "desc" : "asc"))
            }
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 border border-white/10 text-xs font-semibold text-sky-300 hover:text-white"
          >
            <ArrowUpDown className="w-3 h-3" />
            <span>{sortOrder === "asc" ? "Tên A → Z" : "Tên Z → A"}</span>
          </button>
        </div>

        {displayedAccounts.map((account) => (
          <WarehouseMobileAccountCard
            key={account.id}
            account={account}
            isSelected={Number(selectedAccountId) === Number(account.id)}
            onSelectAccount={onSelectAccount}
            onCopy={onCopy}
            onEditAccount={onEditAccount}
            onDeleteAccount={onDeleteAccount}
            onOpenBrowser={onOpenBrowser}
            openingSlotId={openingSlotId}
            onUpdateSlotSessionState={onUpdateSlotSessionState}
            updatingSessionSlotIds={updatingSessionSlotIds}
          />
        ))}
      </div>

      {/* 3. PAGINATION */}
      {accounts.length > 0 && (
        <div className="pt-1">
          <TablePagination
            currentPage={currentPage}
            totalPages={totalPages}
            pageSize={pageSize}
            onPageChange={setCurrentPage}
            onPageSizeChange={(newSize: number) => {
              setPageSize(newSize);
              setCurrentPage(1);
            }}
          />
        </div>
      )}
    </div>
  );
};
