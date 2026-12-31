import React from "react";
import { Pencil, Trash2, ChevronRight, LogIn, Loader2 } from "lucide-react";
import { CopyButton, TriStateSwitch } from "@/shared/components";
import {
  WarehouseAccountItem,
  WarehouseServiceSlot,
  WarehouseSlotSessionState,
} from "../types";
import { WarehouseBrowserState } from "./WarehouseBrowserState";
import {
  getServiceBrandStyle,
  getSlotStatusMeta,
  parseVariantTags,
  resolveSlotSessionState,
  WAREHOUSE_SESSION_STATE_OPTIONS,
} from "./warehouseRowUtils";

export interface WarehouseMobileAccountCardProps {
  account: WarehouseAccountItem;
  isSelected: boolean;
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

const MAX_VISIBLE_MOBILE_CHIPS = 3;

export const WarehouseMobileAccountCard: React.FC<
  WarehouseMobileAccountCardProps
> = ({
  account,
  isSelected,
  onSelectAccount,
  onCopy,
  onEditAccount,
  onDeleteAccount,
  onOpenBrowser,
  openingSlotId,
  onUpdateSlotSessionState,
  updatingSessionSlotIds,
}) => {
  const services = account.services || [];
  const visibleServices = services.slice(0, MAX_VISIBLE_MOBILE_CHIPS);
  const extraCount = services.length - visibleServices.length;
  const authCount = services.filter(
    (s) => resolveSlotSessionState(s) === "AUTHENTICATED"
  ).length;
  const availCount = services.filter((s) => s.status === "AVAILABLE").length;

  return (
    <article
      onClick={() => onSelectAccount(account)}
      className={`sub-block-3d rounded-2xl p-3.5 space-y-3 cursor-pointer transition-colors ${
        isSelected
          ? "border-sky-400/50 bg-sky-500/[0.08]"
          : "hover:border-sky-400/30"
      }`}
    >
      {/* Top: Email + Copy + Chevron */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="font-mono text-[13px] font-semibold text-white truncate">
              {account.account}
            </span>
            <span onClick={(e) => e.stopPropagation()}>
              <CopyButton
                text={account.account}
                copiedLabel=""
                itemKey={`m_acc_${account.id}`}
                size="xs"
                variant="ghost"
                title="Sao chép email"
                onCopied={() =>
                  onCopy(
                    account.account,
                    "Email tài khoản",
                    `m_acc_${account.id}`
                  )
                }
              />
            </span>
          </div>
          <div className="flex items-center gap-2 mt-1 text-[11px] text-slate-400 flex-wrap">
            {account.browser_state && (
              <WarehouseBrowserState state={account.browser_state} inline />
            )}
            {services.length > 1 && (
              <span className="tabular-nums">
                {services.length} dịch vụ ({availCount} tồn)
              </span>
            )}
          </div>
        </div>
        <ChevronRight className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
      </div>

      {/* Middle: Compact 1-line Service Chips (Kiểu A) */}
      <div className="flex items-center gap-1.5 overflow-hidden flex-wrap">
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
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg border text-[11px] font-semibold whitespace-nowrap ${meta.chipClass}`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${brand.dotClass}`} />
                  <span>{srv.display_name || srv.category}</span>
                  <span className="text-slate-600">·</span>
                  <span className={meta.shortStatClass}>{meta.shortStat}</span>
                </span>
              );
            })}
            {extraCount > 0 && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-lg text-[11px] font-mono font-bold tabular-nums bg-sky-500/15 text-sky-200 border border-sky-400/30">
                +{extraCount}
              </span>
            )}
          </>
        ) : (
          <span className="text-xs text-slate-500">Chưa có dịch vụ</span>
        )}
      </div>

      {/* Bottom: Login state & Quick Actions */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="pt-2.5 border-t border-white/[0.07] flex items-center justify-between gap-2"
      >
        {services.length === 1 && onUpdateSlotSessionState ? (
          <div className="flex items-center gap-2">
            <TriStateSwitch
              size="sm"
              value={resolveSlotSessionState(services[0])}
              options={WAREHOUSE_SESSION_STATE_OPTIONS}
              disabled={Boolean(updatingSessionSlotIds?.[services[0].id])}
              onChange={(nextState) =>
                onUpdateSlotSessionState(account, services[0], nextState)
              }
              ariaLabel={`Trạng thái đăng nhập ${account.account}`}
            />
            <span className="text-[11px] font-medium text-slate-400">
              {resolveSlotSessionState(services[0]) === "AUTHENTICATED"
                ? "Đã login"
                : resolveSlotSessionState(services[0]) === "VERIFYING"
                  ? "Verify"
                  : "Chưa login"}
            </span>
          </div>
        ) : services.length > 1 ? (
          <span className="text-[11px] font-semibold text-emerald-300 tabular-nums">
            {authCount}/{services.length} đã login
          </span>
        ) : (
          <span />
        )}

        <div className="flex items-center gap-1">
          {services.length === 1 && onOpenBrowser && (
            <button
              type="button"
              onClick={() => onOpenBrowser(account, services[0])}
              disabled={openingSlotId === services[0].id}
              className="p-1.5 rounded-lg bg-sky-500/15 text-sky-300 border border-sky-400/25 disabled:opacity-50"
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
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.08]"
            title="Sửa tài khoản"
            aria-label="Sửa tài khoản"
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onDeleteAccount(account)}
            className="p-1.5 rounded-lg text-rose-300/80 hover:text-rose-200 hover:bg-rose-500/12"
            title="Xóa tài khoản"
            aria-label="Xóa tài khoản"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </article>
  );
};
