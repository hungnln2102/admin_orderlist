import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Clock,
  ExternalLink,
  Globe,
  Power,
  RefreshCw,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import {
  IconPedestal,
  SearchInput,
  SegmentedControl,
  SlideOverDrawer,
} from "@/shared/components";
import { useNotification } from "@/shared/context/NotificationContext";

export interface BrowserSessionItem {
  accountId: number;
  accountUsername: string;
  services: string[];
  state: "starting" | "running" | "closing" | "closed" | "checking";
  purpose: "interactive" | "check" | null;
  sessionId: string | null;
  viewerUrl: string | null;
  startedAt: string | null;
  lastActivityAt: string | null;
  vncClients: number;
  hasProfileData: boolean;
  lastModifiedAt: string | null;
}

export interface BrowserSessionsOverview {
  limit: number;
  activeCount: number;
  idleTimeoutMinutes: number;
  items: BrowserSessionItem[];
  unavailable?: boolean;
}

function formatDurationSince(iso?: string | null): string {
  if (!iso) return "";
  const diffMs = Date.now() - Date.parse(iso);
  if (!Number.isFinite(diffMs) || diffMs < 0) return "< 1 phút";
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "< 1 phút";
  if (mins < 60) return `${mins} phút`;
  const hours = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${hours}g ${rem}p` : `${hours} giờ`;
}

function formatShortTime(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
  });
}

export function useBrowserSessionsOverview(pollFast: boolean) {
  const [overview, setOverview] = useState<BrowserSessionsOverview>({
    limit: 1,
    activeCount: 0,
    idleTimeoutMinutes: 30,
    items: [],
  });
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetch("/api/warehouse/browser-sessions", {
        credentials: "include",
      });
      if (!res.ok) {
        setOverview((prev) => ({ ...prev, unavailable: true }));
        return;
      }
      const data = await res.json();
      setOverview({
        limit: Number(data.limit || 1),
        activeCount: Number(data.activeCount || 0),
        idleTimeoutMinutes: Number(data.idleTimeoutMinutes ?? 30),
        items: Array.isArray(data.items) ? data.items : [],
        unavailable: Boolean(data.unavailable),
      });
    } catch {
      setOverview((prev) => ({ ...prev, unavailable: true }));
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh(true);
    const interval = window.setInterval(
      () => void refresh(true),
      pollFast ? 5000 : 15000
    );
    return () => window.clearInterval(interval);
  }, [pollFast, refresh]);

  return { overview, loading, refresh };
}

interface WarehouseBrowserProfilesDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  overview: BrowserSessionsOverview;
  loading: boolean;
  onRefresh: () => Promise<void>;
}

const IDLE_PRESETS = [
  { label: "15p", value: 15 },
  { label: "30p", value: 30 },
  { label: "60p", value: 60 },
  { label: "Tắt", value: 0 },
];

export const WarehouseBrowserProfilesDrawer: React.FC<
  WarehouseBrowserProfilesDrawerProps
> = ({ isOpen, onClose, overview, loading, onRefresh }) => {
  const notify = useNotification();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "active" | "closed">("all");
  const [idleDraft, setIdleDraft] = useState<string>(
    String(overview.idleTimeoutMinutes)
  );
  const [savingIdle, setSavingIdle] = useState(false);
  const [closingId, setClosingId] = useState<number | null>(null);
  const [closingAll, setClosingAll] = useState(false);

  useEffect(() => {
    setIdleDraft(String(overview.idleTimeoutMinutes));
  }, [overview.idleTimeoutMinutes]);

  const isFull = overview.activeCount >= overview.limit;

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return overview.items.filter((item) => {
      if (filter === "active" && item.state === "closed") return false;
      if (filter === "closed" && item.state !== "closed") return false;
      if (!q) return true;
      return (
        item.accountUsername.toLowerCase().includes(q) ||
        String(item.accountId).includes(q) ||
        item.services.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [overview.items, search, filter]);

  const handleSaveIdle = async (minutesValue: number) => {
    if (!Number.isInteger(minutesValue) || minutesValue < 0 || minutesValue > 1440) {
      notify.error("Thời gian tự đóng phải là số nguyên từ 0 đến 1440 phút.");
      return;
    }
    setSavingIdle(true);
    try {
      const res = await fetch("/api/warehouse/browser-sessions/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ idleTimeoutMinutes: minutesValue }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "Không thể lưu cấu hình.");
      notify.success(
        minutesValue === 0
          ? "Đã tắt tự động đóng phiên khi rảnh."
          : `Phiên không có người xem VNC sẽ tự đóng sau ${minutesValue} phút.`
      );
      await onRefresh();
    } catch (e) {
      notify.error((e as Error).message);
    } finally {
      setSavingIdle(false);
    }
  };

  const handleCloseOne = async (item: BrowserSessionItem) => {
    setClosingId(item.accountId);
    try {
      const res = await fetch(
        `/api/warehouse/accounts/${item.accountId}/browser-session`,
        { method: "DELETE", credentials: "include" }
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "Không thể đóng phiên.");
      notify.success(`Đã đóng phiên Chrome #${item.accountId} (${item.accountUsername}).`);
      await onRefresh();
    } catch (e) {
      notify.error((e as Error).message);
    } finally {
      setClosingId(null);
    }
  };

  const handleCloseAll = () => {
    const interactiveCount = overview.items.filter(
      (i) => i.state === "running" && i.purpose === "interactive"
    ).length;
    if (interactiveCount === 0) {
      notify.info("Hiện không có phiên Chrome tương tác nào đang mở.");
      return;
    }
    notify.confirm({
      title: "Đóng tất cả phiên Chrome?",
      message: `Hệ thống sẽ đóng ${interactiveCount} phiên Chrome tương tác đang chạy trên VPS để giải phóng slot ngay lập tức.`,
      confirmText: "Đóng tất cả",
      danger: true,
      onConfirm: async () => {
        setClosingAll(true);
        try {
          const res = await fetch("/api/warehouse/browser-sessions", {
            method: "DELETE",
            credentials: "include",
          });
          const json = await res.json();
          if (!res.ok) throw new Error(json?.error || "Không thể đóng các phiên.");
          notify.success("Đã đóng toàn bộ phiên Chrome tương tác.");
          await onRefresh();
        } catch (e) {
          notify.error((e as Error).message);
        } finally {
          setClosingAll(false);
        }
      },
    });
  };

  const handleReopenVnc = (item: BrowserSessionItem) => {
    if (!item.viewerUrl) return;
    const url = new URL(item.viewerUrl, window.location.origin);
    if (
      url.origin !== window.location.origin ||
      !url.pathname.startsWith(`/api/warehouse/browser-viewer/${item.accountId}/`)
    ) {
      notify.error("Đường dẫn viewer không hợp lệ.");
      return;
    }
    window.open(url.href, "_blank", "noopener,noreferrer");
  };

  return (
    <SlideOverDrawer
      isOpen={isOpen}
      onClose={onClose}
      size="lg"
      zIndexClassName="z-[60]"
      icon={
        <IconPedestal
          icon={Globe}
          accent={overview.unavailable ? "amber" : isFull ? "rose" : "emerald"}
          size="sm"
        />
      }
      title="Quản Lý Profile Chrome"
      subtitle={`Sức chứa: ${overview.activeCount} / ${overview.limit} phiên • Tự đóng: ${
        overview.idleTimeoutMinutes === 0 ? "Đã tắt" : `${overview.idleTimeoutMinutes} phút`
      }`}
      headerActions={
        <button
          type="button"
          onClick={() => void onRefresh()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/20 bg-white/[0.04] px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/[0.09] transition cursor-pointer disabled:opacity-50"
          title="Làm mới trạng thái"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          <span className="hidden sm:inline">Làm mới</span>
        </button>
      }
    >
      {overview.unavailable && (
        <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0 text-amber-300" />
          <span>Không kết nối được dịch vụ trình duyệt máy chủ (`warehouse-browser`).</span>
        </div>
      )}

      {/* KPI summary */}
      <div className="grid grid-cols-2 gap-3">
        <div
          className={`card-3d rounded-xl p-3.5 ${
            isFull ? "border-rose-400/40" : "border-emerald-400/30"
          }`}
        >
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Sức chứa slot
          </div>
          <div className="mt-1 flex items-center gap-2">
            <span
              className={`text-xl font-extrabold tabular-nums ${
                isFull ? "text-rose-300" : "text-emerald-300"
              }`}
            >
              {overview.activeCount} / {overview.limit}
            </span>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                isFull
                  ? "bg-rose-500/20 text-rose-200 border border-rose-400/30"
                  : "bg-emerald-500/20 text-emerald-200 border border-emerald-400/30"
              }`}
            >
              {isFull ? "Đang đầy" : "Sẵn sàng"}
            </span>
          </div>
        </div>

        <div className="card-3d rounded-xl p-3.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1">
            <Clock className="w-3 h-3 text-sky-400" />
            Tự đóng (Idle)
          </div>
          <div className="mt-1 text-xl font-extrabold text-sky-300 tabular-nums">
            {overview.idleTimeoutMinutes === 0
              ? "Đã tắt"
              : `${overview.idleTimeoutMinutes} phút`}
          </div>
        </div>
      </div>

      {/* Idle Timeout Configuration */}
      <div className="sub-block-3d rounded-xl p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-white">
            Thời gian tự đóng khi không có người xem VNC
          </span>
          <span className="text-[10px] font-semibold text-emerald-300">
            Áp dụng ngay
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg bg-[#091120] border border-sky-400/15 p-0.5 gap-0.5">
            {IDLE_PRESETS.map((p) => (
              <button
                key={p.value}
                type="button"
                disabled={savingIdle}
                onClick={() => void handleSaveIdle(p.value)}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition cursor-pointer ${
                  overview.idleTimeoutMinutes === p.value
                    ? "bg-sky-500/25 text-sky-100 border border-sky-400/40"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            <input
              type="number"
              min={0}
              max={1440}
              value={idleDraft}
              onChange={(e) => setIdleDraft(e.target.value)}
              className="input-m2 w-16 rounded-lg px-2 py-1 text-xs font-mono text-center tabular-nums"
              aria-label="Số phút tự đóng phiên Chrome"
            />
            <span className="text-xs text-slate-400">phút</span>
            <button
              type="button"
              disabled={savingIdle}
              onClick={() => void handleSaveIdle(Number(idleDraft))}
              className="btn-3d-primary px-3 py-1 rounded-lg text-xs cursor-pointer disabled:opacity-50"
            >
              Lưu
            </button>
          </div>
        </div>
      </div>

      {/* Search + Filter + Close All */}
      <div className="space-y-2.5">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Tìm theo email, ID tài khoản hoặc dịch vụ..."
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SegmentedControl
            value={filter}
            onChange={(v) => setFilter(v as "all" | "active" | "closed")}
            options={[
              { value: "all", label: `Tất cả (${overview.items.length})` },
              { value: "active", label: `Đang chạy (${overview.activeCount})` },
              {
                value: "closed",
                label: `Đã đóng (${Math.max(0, overview.items.length - overview.activeCount)})`,
              },
            ]}
          />
          <button
            type="button"
            disabled={closingAll || overview.activeCount === 0}
            onClick={handleCloseAll}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-400/35 bg-rose-500/15 hover:bg-rose-500/25 px-3 py-1.5 text-xs font-semibold text-rose-200 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Power className="w-3.5 h-3.5" />
            <span>Đóng tất cả</span>
          </button>
        </div>
      </div>

      {/* Sessions & Profiles list */}
      <div className="space-y-2.5">
        {filteredItems.length === 0 ? (
          <div className="sub-block-3d rounded-xl p-6 text-center text-xs text-slate-400">
            Không có profile Chrome nào khớp bộ lọc.
          </div>
        ) : (
          filteredItems.map((item) => {
            const isRunning = item.state === "running" && item.purpose === "interactive";
            const isChecking = item.state === "checking" || item.purpose === "check";
            const isClosing = closingId === item.accountId;

            return (
              <div
                key={item.accountId}
                className={`card-3d rounded-xl p-3.5 space-y-2.5 ${
                  isRunning
                    ? "border-emerald-400/35"
                    : isChecking
                      ? "border-amber-400/35"
                      : ""
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-sky-300 shrink-0">
                        #{item.accountId}
                      </span>
                      <span className="font-semibold text-xs text-white truncate">
                        {item.accountUsername}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {isRunning ? (
                        <>
                          Mở lúc {formatShortTime(item.startedAt)} (
                          {formatDurationSince(item.startedAt)}) •{" "}
                          <span
                            className={
                              item.vncClients === 0
                                ? "text-amber-300"
                                : "text-emerald-300"
                            }
                          >
                            {item.vncClients} người xem VNC
                          </span>
                        </>
                      ) : isChecking ? (
                        "Đang chạy kiểm tra dung lượng GoogleOne tự động..."
                      ) : (
                        <>
                          Cập nhật: {formatShortTime(item.lastModifiedAt)} •{" "}
                          {item.hasProfileData
                            ? "Đã lưu phiên đăng nhập"
                            : "Chưa có dữ liệu đăng nhập"}
                        </>
                      )}
                    </div>
                  </div>

                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold border ${
                      isRunning
                        ? "bg-emerald-500/15 text-emerald-300 border-emerald-400/30"
                        : isChecking
                          ? "bg-amber-500/15 text-amber-300 border-amber-400/30"
                          : "bg-slate-800/80 text-slate-400 border-slate-700"
                    }`}
                  >
                    {isRunning
                      ? "● Đang mở"
                      : isChecking
                        ? "Đang kiểm tra"
                        : "Đã đóng"}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
                  <div className="flex flex-wrap gap-1">
                    {item.services.length > 0 ? (
                      item.services.map((sv) => (
                        <span
                          key={sv}
                          className="px-1.5 py-0.5 rounded bg-sky-500/10 border border-sky-400/20 text-sky-200 text-[10px] font-medium"
                        >
                          {sv}
                        </span>
                      ))
                    ) : (
                      <span className="text-[10px] text-slate-500">
                        /profiles/account_{item.accountId}
                      </span>
                    )}
                  </div>

                  {isRunning && (
                    <div className="inline-flex items-center gap-1.5 shrink-0">
                      {item.viewerUrl && (
                        <button
                          type="button"
                          onClick={() => handleReopenVnc(item)}
                          className="inline-flex items-center gap-1 rounded-lg border border-sky-400/30 bg-sky-500/15 hover:bg-sky-500/25 px-2.5 py-1 text-[11px] font-semibold text-sky-200 transition cursor-pointer"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>VNC</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isClosing}
                        onClick={() => void handleCloseOne(item)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-400/35 bg-rose-500/20 hover:bg-rose-500/30 px-2.5 py-1 text-[11px] font-semibold text-rose-200 transition cursor-pointer disabled:opacity-50"
                      >
                        <XCircle className="w-3 h-3" />
                        <span>{isClosing ? "Đang đóng..." : "Đóng"}</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </SlideOverDrawer>
  );
};
