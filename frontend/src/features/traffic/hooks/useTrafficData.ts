import { useCallback, useEffect, useRef, useState } from "react";
import { TrafficApiResponse } from "../types";

export function useTrafficData(days: number) {
  const [data, setData] = useState<TrafficApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const requestSeqRef = useRef(0);

  const refresh = useCallback(async (selectedDays = days, silent = false) => {
    if (silent && abortRef.current) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const seq = ++requestSeqRef.current;

    if (!silent) setLoading(true);
    const timeout = window.setTimeout(() => controller.abort("timeout"), 15_000);
    try {
      const response = await fetch(`/api/traffic/stats?days=${selectedDays}`, {
        signal: controller.signal,
        cache: "no-store",
      });
      const json = await response.json();
      if (!response.ok || !json.success || !json.data) {
        throw new Error(json.message || `Không thể tải dữ liệu traffic (${response.status})`);
      }
      if (!controller.signal.aborted && seq === requestSeqRef.current) {
        const next: TrafficApiResponse = json.data;
        if (next.days !== selectedDays) throw new Error("Dữ liệu không đúng khoảng thời gian đã chọn.");
        setErrorMsg(null);
        setData((previous) => {
          if (previous?.days === selectedDays && previous.available !== false &&
              (next.cacheStatus === "unavailable" || next.cacheStatus === "pending")) {
            const reason = next.cacheStatus === "pending"
              ? "Hệ thống đang chuẩn bị dữ liệu mới."
              : next.reason || "Không đọc được bản cập nhật mới nhất.";
            return { ...previous, stale: true, cacheStatus: "stale", reason };
          }
          if (next.cacheStatus === "ready" && previous?.cacheStatus === "ready" &&
              next.lastUpdated && previous.lastUpdated === next.lastUpdated && previous.days === selectedDays) {
            return previous;
          }
          return next;
        });
      }
    } catch (error) {
      if (seq === requestSeqRef.current && (!controller.signal.aborted || controller.signal.reason === "timeout")) {
        setData((previous) => previous && previous.available !== false
          ? { ...previous, stale: true, cacheStatus: "stale" }
          : previous);
        setErrorMsg(controller.signal.aborted ? "Quá thời gian tải dữ liệu." :
          error instanceof Error ? error.message : "Lỗi kết nối");
      }
    } finally {
      window.clearTimeout(timeout);
      if (seq === requestSeqRef.current) {
        abortRef.current = null;
        setLoading(false);
      }
    }
  }, [days]);

  useEffect(() => {
    setErrorMsg(null);
    setData(null);
    setLoading(true);
    const readVisible = () => {
      if (document.visibilityState === "visible") void refresh(days, true);
    };
    readVisible();
    const timer = window.setInterval(readVisible, 60_000);
    document.addEventListener("visibilitychange", readVisible);
    window.addEventListener("focus", readVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", readVisible);
      window.removeEventListener("focus", readVisible);
      ++requestSeqRef.current;
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, [days, refresh]);

  return { data: data?.days === days ? data : null, loading, errorMsg, refresh };
}
