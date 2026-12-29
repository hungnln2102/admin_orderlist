import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, HardDrive, RefreshCw, Zap } from "lucide-react";
import type { PackageItem } from "../types";

export interface GoogleOneMemberUsage {
  email: string;
  sharedStorageText: string;
  usedBytes?: number;
}

interface GoogleOneSnapshot {
  account_id: number;
  status: string;
  last_attempt_at?: string | null;
  last_success_at?: string | null;
  last_error?: string | null;
  data?: {
    checkedAt?: string;
    accountEmail?: string;
    totalText?: string | null;
    members?: GoogleOneMemberUsage[];
  } | null;
}

const ERROR_MESSAGES: Record<string, string> = {
  login_required: "Phiên đăng nhập Google đã hết hạn. Vui lòng mở trình duyệt ở Kho Hàng để đăng nhập lại.",
  account_mismatch: "Tài khoản đang đăng nhập trong Chrome Profile không khớp với email gốc của gói.",
  profile_busy: "Chrome Profile của tài khoản này đang bận hoặc đang mở. Vui lòng đóng rồi thử lại.",
  identity_unavailable: "Không đọc được email tài khoản trên trang Google One.",
  capacity_reached: "Hệ thống trình duyệt đang bận. Vui lòng thử lại sau ít phút.",
  check_failed: "Không thể đọc dữ liệu từ trang Google One. Vui lòng thử lại.",
};

export function isGoogleOnePackage(item: PackageItem): boolean {
  const normalized = String(item.productName || item.category || "")
    .replace(/[\s_-]/g, "")
    .toLowerCase();
  return normalized === "googleone";
}

function formatCheckedTime(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

interface GoogleOneCheckProps {
  item: PackageItem;
  availSlots: number | null;
  onMembersChange?: (packageId: number, members: GoogleOneMemberUsage[]) => void;
  onOpenChromeDrawer?: () => void;
}

export const GoogleOne_check: React.FC<GoogleOneCheckProps> = ({
  item,
  availSlots,
  onMembersChange,
  onOpenChromeDrawer,
}) => {
  const [snapshot, setSnapshot] = useState<GoogleOneSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");

  const accountId = item.checkAccountId ?? item.accountId;

  const loadSnapshot = useCallback(async () => {
    if (!accountId) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/warehouse/accounts/${accountId}/google-one-storage`);
      if (!res.ok) return;
      const json = (await res.json()) as GoogleOneSnapshot | null;
      if (json) setSnapshot(json);
    } catch {
      // Ignore silent preload failures; user can trigger manual check.
    } finally {
      setLoading(false);
    }
  }, [accountId]);

  useEffect(() => {
    void loadSnapshot();
  }, [loadSnapshot]);

  const handleCheck = async () => {
    if (!accountId || checking) return;
    setChecking(true);
    setError("");
    try {
      const res = await fetch(`/api/warehouse/accounts/${accountId}/google-one-storage/check`, {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error || json?.message || "Không thể kiểm tra Google One.");
      }
      if (json?.snapshot) {
        setSnapshot(json.snapshot);
      } else {
        await loadSnapshot();
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setChecking(false);
    }
  };

  const members = useMemo(() => snapshot?.data?.members || [], [snapshot?.data?.members]);
  useEffect(() => {
    onMembersChange?.(item.id, members);
  }, [item.id, members, onMembersChange]);
  const snapshotError =
    error ||
    (snapshot && snapshot.status !== "success"
      ? ERROR_MESSAGES[snapshot.last_error || snapshot.status] || `Lỗi kiểm tra: ${snapshot.status}`
      : "");

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
        <div>
          <h4 className="text-base font-extrabold text-white flex items-center gap-2">
            <Zap className="w-4 h-4 text-amber-400 fill-amber-400/20" />
            Chi Tiết Các Vị Trí ({item.name})
          </h4>
          <p className="text-xs font-mono text-slate-400 mt-0.5">
            {item.accountInfo}
            {item.checkAccountSource === "storage" && item.checkAccountEmail && (
              <span className="ml-2 text-[11px] text-cyan-300/90">
                (Kiểm tra qua Storage: {item.checkAccountEmail})
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!accountId || !item.isAuthenticated || checking}
            onClick={() => void handleCheck()}
            title={
              !item.isAuthenticated
                ? "Cần đăng nhập và bật trạng thái Đã đăng nhập trong Kho Hàng trước khi kiểm tra"
                : "Kiểm tra dung lượng thực tế trên Google One qua Chrome Profile"
            }
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[11px] font-bold tracking-wide transition-all border ${
              !accountId || !item.isAuthenticated
                ? "border-slate-700/80 bg-slate-900/70 text-slate-500 cursor-not-allowed"
                : checking
                ? "border-cyan-500/40 bg-cyan-500/15 text-cyan-200 cursor-wait"
                : "border-cyan-500/40 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 cursor-pointer shadow-sm"
            }`}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checking ? "animate-spin" : ""}`} />
            <span>{checking ? "Đang kiểm tra..." : "Kiểm tra"}</span>
          </button>

          <div className="px-3.5 py-1.5 rounded-full bg-slate-950 border border-slate-800 text-[11px] font-extrabold tracking-wider uppercase text-cyan-300">
            {item.usedSlots ?? 0} DÙNG / {availSlots ?? 0} TRỐNG
          </div>
        </div>
      </div>

      {!item.isAuthenticated && (
        <p className="text-[11px] text-amber-300/90 flex items-center gap-1.5">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>Tài khoản chưa bật trạng thái Đã đăng nhập trong Kho Hàng — hãy đăng nhập và bật nút Đã đăng nhập để kiểm tra Google One.</span>
        </p>
      )}

      {snapshotError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200 flex flex-wrap items-center justify-between gap-2"
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{snapshotError}</span>
          </div>
          {onOpenChromeDrawer &&
            (snapshot?.last_error === "capacity_reached" ||
              snapshot?.status === "capacity_reached" ||
              snapshot?.last_error === "profile_busy" ||
              snapshot?.status === "profile_busy") && (
              <button
                type="button"
                onClick={onOpenChromeDrawer}
                className="shrink-0 rounded-lg border border-rose-400/40 bg-rose-500/20 hover:bg-rose-500/30 px-2.5 py-1 text-[11px] font-semibold text-rose-100 transition cursor-pointer"
              >
                Mở Profile Chrome →
              </button>
            )}
        </div>
      )}

      {!loading && snapshot?.data && (
        <div className="rounded-xl border border-cyan-500/25 bg-slate-950/75 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs">
            <HardDrive className="w-4 h-4 text-cyan-400" />
            <span className="text-slate-400">Thực tế Google One:</span>
            <span className="font-mono font-bold text-cyan-200">
              {snapshot.data.totalText || "Đã đồng bộ"}
            </span>
          </div>
          {(snapshot.last_success_at || snapshot.data.checkedAt) && (
            <span className="text-[11px] text-slate-400">
              Cập nhật: {formatCheckedTime(snapshot.last_success_at || snapshot.data.checkedAt)}
            </span>
          )}
        </div>
      )}
    </div>
  );
};

export default GoogleOne_check;
