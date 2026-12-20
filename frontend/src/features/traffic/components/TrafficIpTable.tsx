import { useEffect, useState } from "react";
import { AlertTriangle, Globe, MapPin, RefreshCw, Search, ShieldAlert, X } from "lucide-react";
import { CopyButton, TablePagination } from "@/shared/components";

interface IpReport {
  available: boolean;
  items?: { ip: string; hits: number; lastSeen: string; city: string | null; country: string | null }[];
  total?: number;
  pageSize?: number;
  geoAvailable?: boolean;
}

interface TrafficIpTableProps {
  days: number;
  selectedIp: string | null;
  onSelectIp: (ip: string | null) => void;
}

export function TrafficIpTable({ days, selectedIp, onSelectIp }: TrafficIpTableProps) {
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [report, setReport] = useState<IpReport>();
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [revision, setRevision] = useState(0);
  const windowDays = Math.min(days, 30);

  useEffect(() => {
    const controller = new AbortController();
    setStatus("loading");
    fetch("/api/traffic/ips", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ days: windowDays, search: query, page }),
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error(String(response.status));
        const { data } = await response.json();
        if (!controller.signal.aborted) {
          setReport(data);
          setStatus("ready");
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setStatus("error");
      });
    return () => controller.abort();
  }, [windowDays, query, page, revision]);

  const handleClearSearch = () => {
    setInput("");
    setQuery("");
    setPage(1);
    setRevision((value) => value + 1);
  };

  const totalItems = report?.total ?? 0;
  const pageSize = report?.pageSize ?? 20;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));

  return (
    <section aria-label="Chi tiết truy cập theo IP" className="space-y-4">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h3 className="flex items-center gap-2 text-base font-bold text-white">
            <Globe className="h-4 w-4 text-sky-400" aria-hidden="true" />
            <span>Chi tiết truy cập theo IP</span>
            {status === "ready" && report?.available && (
              <span className="rounded-full border border-slate-700/80 bg-slate-900 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-sky-300">
                {totalItems.toLocaleString("vi-VN")} IP
              </span>
            )}
          </h3>
          <p className="mt-0.5 text-xs text-slate-400">
            Lượt tải trang website trong {windowDays} ngày gần nhất · Bấm vào IP để ghim vị trí ước lượng lên bản đồ
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selectedIp && (
            <button
              type="button"
              onClick={() => onSelectIp(null)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-2 text-xs font-semibold text-emerald-300 transition-colors hover:bg-emerald-500/20"
            >
              <span>Bỏ ghim {selectedIp}</span>
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}

          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              setPage(1);
              setQuery(input.trim());
              setRevision((value) => value + 1);
            }}
          >
            <div className="relative w-52 sm:w-60">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" aria-hidden="true" />
              <input
                value={input}
                onChange={(event) => setInput(event.target.value)}
                aria-label="Địa chỉ IPv4 hoặc IPv6"
                placeholder="Tìm IPv4 / IPv6..."
                pattern="[a-fA-F0-9:.]*"
                maxLength={45}
                className="w-full rounded-xl border border-slate-800 bg-slate-950/85 py-2 pl-8 pr-7 font-mono text-xs text-white placeholder-slate-500 transition-colors focus:border-sky-500 focus:outline-none"
              />
              {(input || query) && (
                <button
                  type="button"
                  onClick={handleClearSearch}
                  aria-label="Xóa tìm kiếm IP"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer text-slate-500 hover:text-slate-200"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
            <button
              type="submit"
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-sky-500/35 bg-sky-500/15 px-3 py-2 text-xs font-semibold text-sky-200 transition-all hover:bg-sky-500/25 active:scale-[0.98]"
            >
              Tìm IP
            </button>
          </form>
        </div>
      </div>

      {status === "loading" && (
        <div role="status" aria-label="Đang tải dữ liệu IP" className="space-y-2 py-2">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="h-10 w-full animate-pulse rounded-lg bg-slate-900/80" />
          ))}
        </div>
      )}

      {status === "error" && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs text-amber-200"
        >
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
            Không thể tải dữ liệu IP từ máy chủ.
          </span>
          <button
            type="button"
            onClick={() => setRevision((v) => v + 1)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-500/15 px-3 py-1.5 font-semibold text-amber-100 hover:bg-amber-500/25"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Thử lại
          </button>
        </div>
      )}

      {status === "ready" && !report?.available && (
        <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-800/80 bg-slate-950/30 py-10 text-center text-xs text-slate-400">
          <ShieldAlert className="h-6 w-6 text-slate-500" aria-hidden="true" />
          <p>Chưa có nhật ký truy cập IP được kết nối.</p>
        </div>
      )}

      {status === "ready" && report?.available && (
        <>
          {!report.geoAvailable && (
            <p className="rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-2 text-xs text-slate-400">
              Nguồn tra vị trí IP (MaxMind GeoIP) chưa khả dụng trên máy chủ.
            </p>
          )}
          <div className="min-h-[280px] overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                  <th scope="col" className="px-4 py-3 font-bold">Địa chỉ IP</th>
                  <th scope="col" className="px-4 py-3 font-bold">Khu vực ước lượng</th>
                  <th scope="col" className="px-4 py-3 text-right font-bold">Lượt truy cập</th>
                  <th scope="col" className="px-4 py-3 text-right font-bold">Lần cuối</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-xs">
                {report.items?.map((row) => {
                  const isSelected = row.ip === selectedIp;
                  const locationText = [row.city, row.country].filter(Boolean).join(", ");
                  return (
                    <tr
                      key={row.ip}
                      className={`transition-colors ${
                        isSelected ? "bg-emerald-500/10" : "hover:bg-slate-800/30"
                      }`}
                    >
                      <td className="whitespace-nowrap px-4 py-3">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            aria-pressed={isSelected}
                            onClick={() => onSelectIp(isSelected ? null : row.ip)}
                            title={isSelected ? "Bấm để bỏ ghim trên bản đồ" : "Bấm để xem vị trí trên bản đồ"}
                            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1 font-mono font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
                              isSelected
                                ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40"
                                : "text-sky-300 underline decoration-sky-700/70 underline-offset-2 hover:bg-slate-800/80 hover:text-white"
                            }`}
                          >
                            <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                            <span>{row.ip}</span>
                          </button>
                          <CopyButton text={row.ip} itemKey={`ip-${row.ip}`} size="xs" copiedLabel="" />
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-300">
                        {locationText || <span className="text-slate-500">Chưa xác định</span>}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold tabular-nums text-white">
                        {row.hits.toLocaleString("vi-VN")}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-mono tabular-nums text-slate-400">
                        {new Date(row.lastSeen).toLocaleString("vi-VN", { timeZone: "Asia/Bangkok" })}
                      </td>
                    </tr>
                  );
                })}
                {!report.items?.length && (
                  <tr>
                    <td colSpan={4} className="px-4 py-12 text-center text-sm text-slate-500">
                      Không có IP phù hợp trong kỳ.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <TablePagination
              currentPage={page}
              totalPages={totalPages}
              pageSize={pageSize}
              onPageChange={setPage}
              className="border-t border-slate-800 pt-4"
            />
          )}
        </>
      )}
    </section>
  );
}
