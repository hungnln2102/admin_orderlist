import React, { useEffect, useMemo, useState } from "react";
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  Loader2,
  LogIn,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { CopyButton, SlideOverDrawer, TriStateSwitch } from "@/shared/components";
import {
  WarehouseAccountItem,
  WarehouseServiceSlot,
  WarehouseSlotSessionState,
} from "../types";
import { getProviderDetails } from "../providerConstants";
import { useWarehouseProviderNames } from "./WarehouseProviderCatalog";
import { WarehouseBrowserState } from "./WarehouseBrowserState";
import {
  format2FAChunks,
  formatWarehouseAccountForCopy,
  formatWarehouseSlotForCopy,
  getExpiryStatus,
  getServiceBrandStyle,
  getSlotStatusMeta,
  parseVariantTags,
  resolveSlotSessionState,
  WAREHOUSE_SESSION_STATE_OPTIONS,
} from "./warehouseRowUtils";

export interface WarehouseAccountDetailDrawerProps {
  isOpen: boolean;
  account: WarehouseAccountItem | null;
  showPasswordMap: Record<number, boolean>;
  copiedKeyMap: Record<string, boolean>;
  onClose: () => void;
  onToggleShowPassword: (serviceId: number) => void;
  onCopy: (text: string, label: string, keyId: string) => void;
  onAddService?: (acc: WarehouseAccountItem) => void;
  onEditAccount: (acc: WarehouseAccountItem) => void;
  onDeleteAccount: (acc: WarehouseAccountItem) => void;
  onEditSlot?: (account: WarehouseAccountItem, slot: WarehouseServiceSlot) => void;
  onDeleteSlot?: (account: WarehouseAccountItem, slot: WarehouseServiceSlot) => void;
  onOpenBrowser?: (account: WarehouseAccountItem, service: WarehouseServiceSlot) => void;
  openingSlotId?: number | null;
  onUpdateSlotSessionState?: (
    account: WarehouseAccountItem,
    slot: WarehouseServiceSlot,
    state: WarehouseSlotSessionState
  ) => void;
  updatingSessionSlotIds?: Record<number, boolean>;
}

export const WarehouseAccountDetailDrawer: React.FC<
  WarehouseAccountDetailDrawerProps
> = ({
  isOpen,
  account,
  showPasswordMap,
  copiedKeyMap,
  onClose,
  onToggleShowPassword,
  onCopy,
  onAddService,
  onEditAccount,
  onDeleteAccount,
  onEditSlot,
  onDeleteSlot,
  onOpenBrowser,
  openingSlotId,
  onUpdateSlotSessionState,
  updatingSessionSlotIds,
}) => {
  const providerNames = useWarehouseProviderNames();
  const [selectedSlotFilter, setSelectedSlotFilter] = useState<string>("all");

  useEffect(() => {
    setSelectedSlotFilter("all");
  }, [account?.id]);

  const services = account?.services || [];

  const summary = useMemo(() => {
    const availableCount = services.filter((s) => s.status === "AVAILABLE").length;
    const authCount = services.filter(
      (s) => resolveSlotSessionState(s) === "AUTHENTICATED"
    ).length;
    return { availableCount, authCount, total: services.length };
  }, [services]);

  const visibleServices = useMemo(() => {
    if (selectedSlotFilter === "all") return services;
    return services.filter((s) => String(s.id) === selectedSlotFilter);
  }, [services, selectedSlotFilter]);

  if (!account) {
    return (
      <SlideOverDrawer isOpen={false} onClose={onClose} size="xl">
        <div />
      </SlideOverDrawer>
    );
  }

  return (
    <SlideOverDrawer
      isOpen={isOpen}
      onClose={onClose}
      size="xl"
      bodyClassName="p-0 flex flex-col min-h-0"
      title={
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="font-mono text-sm sm:text-[15px] font-bold text-white truncate">
            {account.account}
          </span>
          <CopyButton
            text={account.account}
            copiedLabel=""
            itemKey={`drawer_acc_${account.id}`}
            size="xs"
            variant="ghost"
            title="Sao chép email tài khoản"
            onCopied={() =>
              onCopy(account.account, "Email tài khoản", `drawer_acc_${account.id}`)
            }
          />
        </div>
      }
      subtitle={
        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-400">
          {account.browser_state && (
            <>
              <WarehouseBrowserState state={account.browser_state} inline />
              <span className="text-slate-600">•</span>
            </>
          )}
          <span className="tabular-nums">{summary.total} dịch vụ</span>
          <span className="text-slate-600">•</span>
          <span className="text-emerald-300 tabular-nums">
            {summary.availableCount} tồn kho
          </span>
          <span className="text-slate-600">•</span>
          <span className="text-sky-300 tabular-nums">
            {summary.authCount}/{summary.total} đã login
          </span>
        </span>
      }
    >
      {/* QUICK ACTION TOOLBAR */}
      <div className="px-4 sm:px-5 py-2.5 border-b border-white/[0.06] bg-[#0a1222]/85 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 flex-wrap">
          {onAddService && (
            <button
              type="button"
              onClick={() => onAddService(account)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/30 text-sky-200 text-xs font-semibold transition cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Thêm dịch vụ</span>
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              onCopy(
                formatWarehouseAccountForCopy(account),
                "Toàn bộ thông tin tài khoản",
                `all_${account.id}`
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.045] hover:bg-white/[0.09] border border-white/10 text-slate-200 text-xs font-semibold transition cursor-pointer"
          >
            {copiedKeyMap[`all_${account.id}`] ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span className="text-emerald-300">Đã sao chép</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 text-emerald-400" />
                <span>Sao chép tất cả</span>
              </>
            )}
          </button>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onEditAccount(account)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-slate-300 hover:text-white hover:bg-white/[0.07] text-xs font-medium transition cursor-pointer"
            title="Chỉnh sửa email tài khoản gốc"
          >
            <Pencil className="w-3.5 h-3.5" />
            <span>Sửa TK</span>
          </button>
          <button
            type="button"
            onClick={() => onDeleteAccount(account)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-rose-300/80 hover:text-rose-200 hover:bg-rose-500/12 text-xs font-medium transition cursor-pointer"
            title="Xóa tài khoản gốc"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Xóa</span>
          </button>
        </div>
      </div>

      {/* MULTI-SERVICE QUICK FILTER TABS */}
      {services.length > 1 && (
        <div className="px-4 sm:px-5 pt-3 pb-1 flex items-center gap-1.5 overflow-x-auto custom-scrollbar shrink-0">
          <button
            type="button"
            onClick={() => setSelectedSlotFilter("all")}
            className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition cursor-pointer shrink-0 border ${
              selectedSlotFilter === "all"
                ? "bg-sky-500/20 text-sky-200 border-sky-400/35"
                : "bg-white/[0.04] text-slate-400 hover:text-slate-200 border-transparent"
            }`}
          >
            Tất cả ({services.length})
          </button>
          {services.map((srv) => {
            const brand = getServiceBrandStyle(
              srv.display_name || srv.category,
              srv.status === "AVAILABLE"
            );
            const active = selectedSlotFilter === String(srv.id);
            return (
              <button
                key={srv.id}
                type="button"
                onClick={() => setSelectedSlotFilter(String(srv.id))}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition cursor-pointer shrink-0 border ${
                  active
                    ? "bg-sky-500/20 text-sky-200 border-sky-400/35"
                    : "bg-white/[0.04] text-slate-400 hover:text-slate-200 border-transparent"
                }`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${brand.dotClass}`} />
                <span>{srv.display_name || srv.category}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* SLOT CARDS LIST */}
      <div className="flex-1 overflow-y-auto custom-scrollbar p-4 sm:p-5 space-y-3.5">
        {visibleServices.length === 0 ? (
          <div className="sub-block-3d rounded-2xl p-8 text-center space-y-3">
            <p className="text-sm font-semibold text-slate-200">
              Tài khoản này chưa có slot dịch vụ nào
            </p>
            <p className="text-xs text-slate-400">
              Thêm dịch vụ mới để quản lý mật khẩu, 2FA, hạn dùng và phiên Chrome cho tài khoản này.
            </p>
            {onAddService && (
              <button
                type="button"
                onClick={() => onAddService(account)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/30 text-sky-200 text-xs font-semibold transition cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Thêm dịch vụ ngay</span>
              </button>
            )}
          </div>
        ) : (
          visibleServices.map((srv) => {
            const brand = getServiceBrandStyle(
              srv.display_name || srv.category,
              srv.status === "AVAILABLE"
            );
            const statusMeta = getSlotStatusMeta(srv);
            const expiry = getExpiryStatus(srv.expires_at);
            const tags = parseVariantTags(srv.variant_tag);
            const isPassVisible = !!showPasswordMap[srv.id];
            const sessionState = resolveSlotSessionState(srv);
            const sessionLabel =
              sessionState === "AUTHENTICATED"
                ? "Đã đăng nhập"
                : sessionState === "VERIFYING"
                  ? "Đang verify"
                  : "Chưa làm gì";
            const sessionTextClass =
              sessionState === "AUTHENTICATED"
                ? "text-emerald-300"
                : sessionState === "VERIFYING"
                  ? "text-amber-300"
                  : "text-slate-400";

            const providerKey = srv.provider_key || srv.otp_type || "";
            const providerName = providerKey
              ? providerNames[providerKey] || providerKey
              : "";
            const providerInfo = providerKey ? getProviderDetails(providerKey) : null;

            const hasPassword = Boolean(srv.password && srv.password.trim());
            const hasBackup = Boolean(srv.backup_email && srv.backup_email.trim());
            const hasTwoFa = Boolean(srv.two_fa && srv.two_fa.trim());
            const hasExpiry = expiry.status !== "none";
            const hasNote = Boolean(srv.note && srv.note.trim());
            const hasAnyField =
              hasPassword || hasBackup || hasTwoFa || hasExpiry || hasNote;

            return (
              <article
                key={srv.id}
                className="sub-block-3d rounded-2xl p-4 space-y-3"
              >
                {/* CARD HEADER */}
                <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-white/[0.07]">
                  <div className="flex items-center gap-2 flex-wrap min-w-0">
                    <span
                      className={`w-2.5 h-2.5 rounded-full shrink-0 ${brand.dotClass}`}
                    />
                    <h4 className="text-sm font-bold text-white tracking-tight">
                      {srv.display_name || srv.category}
                    </h4>
                    {tags.map((tag) => (
                      <span
                        key={tag}
                        className="px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-white/[0.08] text-slate-200 border border-white/10"
                      >
                        {tag}
                      </span>
                    ))}
                    {providerName && (
                      <span
                        className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold border inline-flex items-center gap-1 ${
                          providerInfo
                            ? providerInfo.badgeClass
                            : "bg-sky-500/12 text-sky-300 border-sky-400/25"
                        }`}
                        title={`Cổng OTP: ${providerName}`}
                      >
                        <Sparkles className="w-2.5 h-2.5" />
                        {providerName}
                      </span>
                    )}
                  </div>

                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border tabular-nums shrink-0 ${statusMeta.badgeClass}`}
                  >
                    {statusMeta.fullLabel}
                  </span>
                </div>

                {/* SMART POPULATED FIELDS GRID (Hides empty fields) */}
                {hasAnyField ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {hasPassword && (
                      <div className="rounded-xl bg-[#091120]/85 border border-white/[0.065] px-3 py-2 flex items-center justify-between gap-2 min-w-0">
                        <div className="min-w-0">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                            Mật khẩu
                          </p>
                          <p className="font-mono text-xs text-slate-100 mt-0.5 truncate">
                            {isPassVisible ? srv.password : "••••••••••"}
                          </p>
                        </div>
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => onToggleShowPassword(srv.id)}
                            title={isPassVisible ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                            aria-label={isPassVisible ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.08] transition cursor-pointer"
                          >
                            {isPassVisible ? (
                              <EyeOff className="w-3.5 h-3.5" />
                            ) : (
                              <Eye className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <CopyButton
                            text={srv.password || ""}
                            copiedLabel=""
                            itemKey={`pass_${srv.id}`}
                            size="xs"
                            variant="ghost"
                            title="Sao chép mật khẩu"
                            onCopied={() =>
                              onCopy(
                                srv.password || "",
                                `Mật khẩu ${srv.display_name || srv.category}`,
                                `pass_${srv.id}`
                              )
                            }
                          />
                        </div>
                      </div>
                    )}

                    {hasBackup && (
                      <div className="rounded-xl bg-[#091120]/85 border border-white/[0.065] px-3 py-2 flex items-center justify-between gap-2 min-w-0">
                        <div className="min-w-0">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                            Mail Backup
                          </p>
                          <p className="font-mono text-xs text-slate-200 mt-0.5 truncate">
                            {srv.backup_email}
                          </p>
                        </div>
                        <CopyButton
                          text={srv.backup_email || ""}
                          copiedLabel=""
                          itemKey={`mail_${srv.id}`}
                          size="xs"
                          variant="ghost"
                          title="Sao chép Mail Backup"
                          onCopied={() =>
                            onCopy(
                              srv.backup_email || "",
                              "Mail Backup",
                              `mail_${srv.id}`
                            )
                          }
                        />
                      </div>
                    )}

                    {hasTwoFa && (
                      <div className="sm:col-span-2 rounded-xl bg-[#091120]/85 border border-white/[0.065] px-3 py-2 flex items-center justify-between gap-2 min-w-0">
                        <div className="min-w-0">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                            2FA Secret
                          </p>
                          <p className="font-mono text-xs text-sky-200 mt-0.5 tracking-wide break-all">
                            {format2FAChunks(srv.two_fa)}
                          </p>
                        </div>
                        <CopyButton
                          text={srv.two_fa || ""}
                          copiedLabel=""
                          itemKey={`2fa_${srv.id}`}
                          size="xs"
                          variant="ghost"
                          title="Sao chép 2FA Secret"
                          onCopied={() =>
                            onCopy(
                              srv.two_fa || "",
                              "Mã 2FA Secret",
                              `2fa_${srv.id}`
                            )
                          }
                        />
                      </div>
                    )}

                    {hasExpiry && (
                      <div className="rounded-xl bg-[#091120]/85 border border-white/[0.065] px-3 py-2 min-w-0">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          Hạn sử dụng
                        </p>
                        <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                          <span
                            className={`font-mono text-xs tabular-nums ${
                              expiry.status === "expired"
                                ? "text-rose-300 font-semibold"
                                : expiry.status === "warning"
                                  ? "text-amber-300 font-semibold"
                                  : "text-slate-200"
                            }`}
                          >
                            {expiry.formattedDate}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            · {expiry.badgeText}
                          </span>
                        </div>
                      </div>
                    )}

                    {hasNote && (
                      <div
                        className={`${
                          hasExpiry ? "" : "sm:col-span-2"
                        } rounded-xl bg-[#091120]/85 border border-white/[0.065] px-3 py-2 min-w-0`}
                      >
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          Ghi chú
                        </p>
                        <p className="text-xs text-slate-300 mt-0.5 break-words">
                          {srv.note}
                        </p>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 italic py-0.5">
                    Chưa cấu hình mật khẩu / 2FA riêng — bấm Sửa để bổ sung.
                  </p>
                )}

                {/* CARD FOOTER: TRI-STATE SWITCH + ACTIONS */}
                <div className="pt-2.5 border-t border-white/[0.07] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {onUpdateSlotSessionState && (
                      <TriStateSwitch
                        size="sm"
                        value={sessionState}
                        options={WAREHOUSE_SESSION_STATE_OPTIONS}
                        disabled={Boolean(updatingSessionSlotIds?.[srv.id])}
                        onChange={(nextState) =>
                          onUpdateSlotSessionState(account, srv, nextState)
                        }
                        ariaLabel={`Trạng thái đăng nhập ${srv.display_name || srv.category}`}
                      />
                    )}
                    <span className={`text-xs font-medium ${sessionTextClass}`}>
                      {sessionLabel}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap">
                    {onOpenBrowser && (
                      <button
                        type="button"
                        onClick={() => onOpenBrowser(account, srv)}
                        disabled={openingSlotId === srv.id}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/30 text-sky-200 text-xs font-semibold transition cursor-pointer disabled:opacity-50"
                        title="Mở Chrome Profile cho dịch vụ này"
                      >
                        {openingSlotId === srv.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <LogIn className="w-3.5 h-3.5" />
                        )}
                        <span>Mở Chrome</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        onCopy(
                          formatWarehouseSlotForCopy(account.account, srv),
                          `Thông tin ${srv.display_name || srv.category}`,
                          `slot_${srv.id}`
                        )
                      }
                      className="p-1.5 rounded-lg bg-white/[0.045] hover:bg-white/[0.09] border border-white/10 text-slate-300 hover:text-white transition cursor-pointer"
                      title="Sao chép thông tin dịch vụ này"
                      aria-label="Sao chép dịch vụ"
                    >
                      {copiedKeyMap[`slot_${srv.id}`] ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>

                    {onEditSlot && (
                      <button
                        type="button"
                        onClick={() => onEditSlot(account, srv)}
                        className="px-2.5 py-1.5 rounded-lg bg-white/[0.045] hover:bg-white/[0.09] border border-white/10 text-slate-200 text-xs font-medium transition cursor-pointer"
                      >
                        Sửa
                      </button>
                    )}

                    {onDeleteSlot && (
                      <button
                        type="button"
                        onClick={() => onDeleteSlot(account, srv)}
                        className="px-2 py-1.5 rounded-lg text-rose-300/80 hover:text-rose-200 hover:bg-rose-500/12 text-xs font-medium transition cursor-pointer"
                      >
                        Xóa
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })
        )}
      </div>
    </SlideOverDrawer>
  );
};
