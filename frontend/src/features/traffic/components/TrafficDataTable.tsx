import React from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Calendar,
  Download,
  ExternalLink,
  FileText,
  Globe,
  MapPin,
  Monitor,
  Search,
  Share2,
  Smartphone,
  Tablet,
  X,
} from "lucide-react";
import { GlassCard } from "@/shared/components/GlassCard";
import { TablePagination } from "@/shared/components/TablePagination";
import { DailyTrafficItem, DeviceItem, LocationItem, SourceItem, TopPageItem, TrafficApiResponse } from "../types";
import { TrafficIpTable } from "./TrafficIpTable";

export type TrafficTab = "daily" | "sources" | "pages" | "devices" | "locations" | "ips";

interface TrafficDataTableProps {
  days: number;
  selectedIp: string | null;
  onSelectIp: (ip: string | null) => void;
  data: TrafficApiResponse | null;
  activeTab: TrafficTab;
  setActiveTab: React.Dispatch<React.SetStateAction<TrafficTab>>;
  searchTerm: string;
  setSearchTerm: React.Dispatch<React.SetStateAction<string>>;
  sortField: string;
  sortDirection: "asc" | "desc";
  handleExportCSV: () => void;
  handleSort: (field: string) => void;
  paginatedData: any[];
  loading: boolean;
  totalPages: number;
  currentPage: number;
  pageSize: number;
  setCurrentPage: React.Dispatch<React.SetStateAction<number>>;
  setPageSize: React.Dispatch<React.SetStateAction<number>>;
  maxVal: number;
}

function SortIndicator({ field, sortField, sortDirection }: { field: string; sortField: string; sortDirection: "asc" | "desc" }) {
  if (sortField !== field) {
    return <ArrowUpDown className="h-3 w-3 text-slate-500" aria-hidden="true" />;
  }
  return sortDirection === "asc" ? (
    <ArrowUp className="h-3 w-3 text-sky-400" aria-hidden="true" />
  ) : (
    <ArrowDown className="h-3 w-3 text-sky-400" aria-hidden="true" />
  );
}

function getAriaSort(field: string, sortField: string, sortDirection: "asc" | "desc"): "ascending" | "descending" | "none" {
  if (sortField !== field) return "none";
  return sortDirection === "asc" ? "ascending" : "descending";
}

export const TrafficDataTable: React.FC<TrafficDataTableProps> = ({
  days,
  selectedIp,
  onSelectIp,
  data,
  activeTab,
  setActiveTab,
  searchTerm,
  setSearchTerm,
  sortField,
  sortDirection,
  handleExportCSV,
  handleSort,
  paginatedData,
  loading,
  totalPages,
  currentPage,
  pageSize,
  setCurrentPage,
  setPageSize,
  maxVal,
}) => {
  const canExport = Boolean(data && data.available !== false && paginatedData.length > 0);

  return (
    <GlassCard className="space-y-5 !p-6 hover:!transform-none">
      {/* Header Tabs & Công Cụ (Search, Export) */}
      <div className="flex flex-col justify-between gap-4 border-b border-slate-800 pb-5 lg:flex-row lg:items-center">
        <div role="tablist" aria-label="Bảng phân tích lưu lượng chi tiết" className="flex flex-wrap items-center gap-2">
          {[
            { id: "daily", label: "Theo Ngày", icon: Calendar, count: data?.trafficData?.length ?? 0 },
            { id: "sources", label: "Nguồn & Kênh", icon: Share2, count: data?.sourceData?.length ?? 0 },
            { id: "pages", label: "Trang Phổ Biến", icon: FileText, count: data?.topPages?.length ?? 0 },
            { id: "devices", label: "Thiết Bị & Nền Tảng", icon: Monitor, count: data?.deviceData?.length ?? 0 },
            { id: "locations", label: "Vị Trí & Khu Vực", icon: MapPin, count: data?.locationData?.length ?? 0 },
            { id: "ips", label: "Chi tiết IP", icon: Globe, count: null },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.id as TrafficTab)}
                className={`flex cursor-pointer items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition-all duration-200 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 sm:text-sm ${
                  isActive
                    ? "border border-sky-500/40 bg-gradient-to-r from-sky-500/20 to-blue-500/20 text-sky-300 shadow-lg shadow-sky-500/10"
                    : "border border-slate-800/80 bg-slate-900/60 text-slate-400 hover:bg-slate-800/80 hover:text-slate-200"
                }`}
              >
                <Icon className={`h-4 w-4 ${isActive ? "text-sky-400" : "text-slate-400"}`} aria-hidden="true" />
                <span>{tab.label}</span>
                {tab.count !== null && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                      isActive ? "bg-sky-500/30 text-white" : "bg-slate-800 text-slate-400"
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {activeTab !== "ips" && (
          <div className="flex items-center gap-2.5">
            <div className="relative flex-1 sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" aria-hidden="true" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                aria-label="Tìm kiếm trong bảng"
                placeholder="Tìm kiếm trong bảng..."
                className="w-full rounded-xl border border-slate-800 bg-slate-950/80 py-2 pl-9 pr-8 text-xs text-white placeholder-slate-500 transition-colors focus:border-sky-500 focus:outline-none"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm("")}
                  aria-label="Xóa từ khóa tìm kiếm"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer text-slate-500 hover:text-slate-200"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={handleExportCSV}
              disabled={!canExport}
              title="Xuất bảng ra file CSV"
              className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-300 shadow-md transition-all duration-200 hover:border-slate-700 hover:bg-slate-800 hover:text-white active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Download className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
              <span className="hidden sm:inline">Xuất CSV</span>
            </button>
          </div>
        )}
      </div>

      {activeTab === "ips" ? (
        <TrafficIpTable key={days} days={days} selectedIp={selectedIp} onSelectIp={onSelectIp} />
      ) : (
        <>
          <div className="min-h-[320px] overflow-x-auto">
            {loading && paginatedData.length === 0 ? (
              <div className="space-y-2.5 py-2" aria-busy="true" aria-label="Đang tải bảng dữ liệu">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div key={idx} className="h-10 w-full animate-pulse rounded-lg bg-slate-900/80" />
                ))}
              </div>
            ) : (
              <>
                {activeTab === "daily" && (
                  <table className="w-full border-collapse text-left">
                    <thead>
                      <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                        <th
                          scope="col"
                          aria-sort={getAriaSort("date", sortField, sortDirection)}
                          className="cursor-pointer px-4 py-3 font-bold hover:text-white"
                          onClick={() => handleSort("date")}
                        >
                          <div className="flex items-center gap-1">
                            <span>Ngày</span>
                            <SortIndicator field="date" sortField={sortField} sortDirection={sortDirection} />
                          </div>
                        </th>
                        <th
                          scope="col"
                          aria-sort={getAriaSort("pageviews", sortField, sortDirection)}
                          className="cursor-pointer px-4 py-3 text-right font-bold hover:text-white"
                          onClick={() => handleSort("pageviews")}
                        >
                          <div className="flex items-center justify-end gap-1">
                            <span>Lượt Xem (Views)</span>
                            <SortIndicator field="pageviews" sortField={sortField} sortDirection={sortDirection} />
                          </div>
                        </th>
                        <th
                          scope="col"
                          aria-sort={getAriaSort("visitors", sortField, sortDirection)}
                          className="cursor-pointer px-4 py-3 text-right font-bold hover:text-white"
                          onClick={() => handleSort("visitors")}
                        >
                          <div className="flex items-center justify-end gap-1">
                            <span>Khách (Users)</span>
                            <SortIndicator field="visitors" sortField={sortField} sortDirection={sortDirection} />
                          </div>
                        </th>
                        <th
                          scope="col"
                          aria-sort={getAriaSort("sessions", sortField, sortDirection)}
                          className="cursor-pointer px-4 py-3 text-right font-bold hover:text-white"
                          onClick={() => handleSort("sessions")}
                        >
                          <div className="flex items-center justify-end gap-1">
                            <span>Số Phiên (Sessions)</span>
                            <SortIndicator field="sessions" sortField={sortField} sortDirection={sortDirection} />
                          </div>
                        </th>
                        <th
                          scope="col"
                          aria-sort={getAriaSort("bounceRate", sortField, sortDirection)}
                          className="cursor-pointer px-4 py-3 text-right font-bold hover:text-white"
                          onClick={() => handleSort("bounceRate")}
                        >
                          <div className="flex items-center justify-end gap-1">
                            <span>Tỷ Lệ Thoát</span>
                            <SortIndicator field="bounceRate" sortField={sortField} sortDirection={sortDirection} />
                          </div>
                        </th>
                        <th scope="col" className="px-4 py-3 text-right font-bold">Thời Lượng TB</th>
                        <th scope="col" className="px-4 py-3 text-center font-bold">Tỷ Trọng Ngày</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60 font-mono text-xs tabular-nums">
                      {paginatedData.map((row: DailyTrafficItem, i) => (
                        <tr key={`${row.date}-${i}`} className="transition-colors hover:bg-slate-800/30">
                          <td className="px-4 py-3 font-bold text-slate-200">{row.date}</td>
                          <td className="px-4 py-3 text-right font-bold text-indigo-300">{row.pageviews.toLocaleString("vi-VN")}</td>
                          <td className="px-4 py-3 text-right font-bold text-sky-300">{row.visitors.toLocaleString("vi-VN")}</td>
                          <td className="px-4 py-3 text-right text-slate-300">{row.sessions.toLocaleString("vi-VN")}</td>
                          <td className="px-4 py-3 text-right">
                            <span
                              className={`rounded-full px-2 py-0.5 text-[11px] ${
                                row.bounceRate > 45 ? "bg-rose-500/10 text-rose-400" : "bg-emerald-500/10 text-emerald-400"
                              }`}
                            >
                              {row.bounceRate}%
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right font-sans text-slate-400">{row.avgDuration}</td>
                          <td className="px-4 py-3 text-center">
                            <div className="mx-auto h-1.5 w-20 overflow-hidden rounded-full bg-slate-800">
                              <div
                                className="h-full rounded-full bg-gradient-to-r from-sky-500 to-indigo-500"
                                style={{ width: `${Math.min(100, Math.max(8, (row.pageviews / (maxVal || 1)) * 100))}%` }}
                              />
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}

                {activeTab === "sources" && (
                  <table className="w-full border-collapse text-left">
                    <thead>
                      <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                        <th scope="col" className="px-4 py-3 font-bold">Kênh / Nguồn Lưu Lượng</th>
                        <th scope="col" className="px-4 py-3 font-bold">Phân Loại (Channel)</th>
                        <th
                          scope="col"
                          aria-sort={getAriaSort("sessions", sortField, sortDirection)}
                          className="cursor-pointer px-4 py-3 text-right font-bold hover:text-white"
                          onClick={() => handleSort("sessions")}
                        >
                          <div className="flex items-center justify-end gap-1">
                            <span>Số Phiên (Sessions)</span>
                            <SortIndicator field="sessions" sortField={sortField} sortDirection={sortDirection} />
                          </div>
                        </th>
                        <th
                          scope="col"
                          aria-sort={getAriaSort("users", sortField, sortDirection)}
                          className="cursor-pointer px-4 py-3 text-right font-bold hover:text-white"
                          onClick={() => handleSort("users")}
                        >
                          <div className="flex items-center justify-end gap-1">
                            <span>Người Dùng</span>
                            <SortIndicator field="users" sortField={sortField} sortDirection={sortDirection} />
                          </div>
                        </th>
                        <th scope="col" className="px-4 py-3 text-right font-bold">Khách Mới</th>
                        <th scope="col" className="px-4 py-3 text-right font-bold">Tỷ Lệ Thoát</th>
                        <th
                          scope="col"
                          aria-sort={getAriaSort("share", sortField, sortDirection)}
                          className="cursor-pointer px-4 py-3 text-right font-bold hover:text-white"
                          onClick={() => handleSort("share")}
                        >
                          <div className="flex items-center justify-end gap-1">
                            <span>Tỷ Trọng (%)</span>
                            <SortIndicator field="share" sortField={sortField} sortDirection={sortDirection} />
                          </div>
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60 text-xs">
                      {paginatedData.map((row: SourceItem, i) => (
                        <tr key={`${row.name}-${i}`} className="transition-colors hover:bg-slate-800/30">
                          <td className="flex items-center gap-2 px-4 py-3 font-bold text-white">
                            <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-sky-400" />
                            <span>{row.name}</span>
                          </td>
                          <td className="px-4 py-3 font-mono text-[11px] text-slate-400">{row.channel || "Organic"}</td>
                          <td className="px-4 py-3 text-right font-mono font-bold tabular-nums text-slate-200">
                            {row.sessions.toLocaleString("vi-VN")}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-sky-300">
                            {row.users.toLocaleString("vi-VN")}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-400">
                            {(row.newUsers || 0).toLocaleString("vi-VN")}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-300">{row.bounceRate}</td>
                          <td className="px-4 py-3 text-right">
                            <span className="rounded-md border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 font-mono font-bold tabular-nums text-sky-400">
                              {row.share}%
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}

                {activeTab === "pages" && (
                  <table className="w-full border-collapse text-left">
                    <thead>
                      <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                        <th scope="col" className="px-4 py-3 font-bold">Đường Dẫn (URL Path)</th>
                        <th scope="col" className="px-4 py-3 font-bold">Tiêu Đề Trang</th>
                        <th
                          scope="col"
                          aria-sort={getAriaSort("views", sortField, sortDirection)}
                          className="cursor-pointer px-4 py-3 text-right font-bold hover:text-white"
                          onClick={() => handleSort("views")}
                        >
                          <div className="flex items-center justify-end gap-1">
                            <span>Lượt Xem (Views)</span>
                            <SortIndicator field="views" sortField={sortField} sortDirection={sortDirection} />
                          </div>
                        </th>
                        <th
                          scope="col"
                          aria-sort={getAriaSort("users", sortField, sortDirection)}
                          className="cursor-pointer px-4 py-3 text-right font-bold hover:text-white"
                          onClick={() => handleSort("users")}
                        >
                          <div className="flex items-center justify-end gap-1">
                            <span>Khách Xem</span>
                            <SortIndicator field="users" sortField={sortField} sortDirection={sortDirection} />
                          </div>
                        </th>
                        <th scope="col" className="px-4 py-3 text-right font-bold">Thời Lượng Trên Trang</th>
                        <th scope="col" className="px-4 py-3 text-right font-bold">Tỷ Lệ Thoát</th>
                        <th scope="col" className="px-4 py-3 text-center font-bold">Xem Web</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60 text-xs">
                      {paginatedData.map((row: TopPageItem, i) => (
                        <tr key={`${row.path}-${i}`} className="transition-colors hover:bg-slate-800/30">
                          <td className="max-w-[200px] truncate px-4 py-3 font-mono font-medium text-sky-400" title={row.path}>
                            {row.path}
                          </td>
                          <td className="max-w-[260px] truncate px-4 py-3 font-medium text-slate-300" title={row.title}>
                            {row.title}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-bold tabular-nums text-white">
                            {row.views.toLocaleString("vi-VN")}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-300">
                            {row.users.toLocaleString("vi-VN")}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-amber-300">{row.time}</td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-400">{row.bounceRate}</td>
                          <td className="px-4 py-3 text-center">
                            <a
                              href={`https://mavrykpremium.com${row.path}`}
                              target="_blank"
                              rel="noreferrer"
                              aria-label={`Mở trang ${row.path}`}
                              className="inline-flex rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-sky-300"
                              title="Mở trang trên web"
                            >
                              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                            </a>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}

                {activeTab === "devices" && (
                  <table className="w-full border-collapse text-left">
                    <thead>
                      <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                        <th scope="col" className="px-4 py-3 font-bold">Loại Thiết Bị</th>
                        <th scope="col" className="px-4 py-3 font-bold">Hệ Điều Hành (OS)</th>
                        <th scope="col" className="px-4 py-3 font-bold">Trình Duyệt Chính</th>
                        <th
                          scope="col"
                          aria-sort={getAriaSort("sessions", sortField, sortDirection)}
                          className="cursor-pointer px-4 py-3 text-right font-bold hover:text-white"
                          onClick={() => handleSort("sessions")}
                        >
                          <div className="flex items-center justify-end gap-1">
                            <span>Số Phiên (Sessions)</span>
                            <SortIndicator field="sessions" sortField={sortField} sortDirection={sortDirection} />
                          </div>
                        </th>
                        <th
                          scope="col"
                          aria-sort={getAriaSort("users", sortField, sortDirection)}
                          className="cursor-pointer px-4 py-3 text-right font-bold hover:text-white"
                          onClick={() => handleSort("users")}
                        >
                          <div className="flex items-center justify-end gap-1">
                            <span>Người Dùng</span>
                            <SortIndicator field="users" sortField={sortField} sortDirection={sortDirection} />
                          </div>
                        </th>
                        <th
                          scope="col"
                          aria-sort={getAriaSort("share", sortField, sortDirection)}
                          className="cursor-pointer px-4 py-3 text-right font-bold hover:text-white"
                          onClick={() => handleSort("share")}
                        >
                          <div className="flex items-center justify-end gap-1">
                            <span>Tỷ Trọng (%)</span>
                            <SortIndicator field="share" sortField={sortField} sortDirection={sortDirection} />
                          </div>
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60 text-xs">
                      {paginatedData.map((row: DeviceItem, i) => {
                        const Icon = row.device.toLowerCase().includes("mobile")
                          ? Smartphone
                          : row.device.toLowerCase().includes("tablet")
                          ? Tablet
                          : Monitor;
                        return (
                          <tr key={`${row.device}-${i}`} className="transition-colors hover:bg-slate-800/30">
                            <td className="flex items-center gap-2 px-4 py-3 font-bold text-white">
                              <Icon className="h-4 w-4 text-sky-400" aria-hidden="true" />
                              <span>{row.device}</span>
                            </td>
                            <td className="px-4 py-3 font-mono text-slate-300">{row.os}</td>
                            <td className="px-4 py-3 text-slate-400">{row.browser}</td>
                            <td className="px-4 py-3 text-right font-mono font-bold tabular-nums text-slate-200">
                              {row.sessions.toLocaleString("vi-VN")}
                            </td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums text-sky-300">
                              {row.users.toLocaleString("vi-VN")}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <span className="rounded-md border border-purple-500/30 bg-purple-500/10 px-2 py-0.5 font-mono font-bold tabular-nums text-purple-400">
                                {row.share}%
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}

                {activeTab === "locations" && (
                  <table className="w-full border-collapse text-left">
                    <thead>
                      <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                        <th scope="col" className="px-4 py-3 font-bold">Tỉnh / Thành Phố</th>
                        <th scope="col" className="px-4 py-3 font-bold">Quốc Gia</th>
                        <th
                          scope="col"
                          aria-sort={getAriaSort("sessions", sortField, sortDirection)}
                          className="cursor-pointer px-4 py-3 text-right font-bold hover:text-white"
                          onClick={() => handleSort("sessions")}
                        >
                          <div className="flex items-center justify-end gap-1">
                            <span>Số Phiên (Sessions)</span>
                            <SortIndicator field="sessions" sortField={sortField} sortDirection={sortDirection} />
                          </div>
                        </th>
                        <th
                          scope="col"
                          aria-sort={getAriaSort("users", sortField, sortDirection)}
                          className="cursor-pointer px-4 py-3 text-right font-bold hover:text-white"
                          onClick={() => handleSort("users")}
                        >
                          <div className="flex items-center justify-end gap-1">
                            <span>Người Dùng</span>
                            <SortIndicator field="users" sortField={sortField} sortDirection={sortDirection} />
                          </div>
                        </th>
                        <th
                          scope="col"
                          aria-sort={getAriaSort("share", sortField, sortDirection)}
                          className="cursor-pointer px-4 py-3 text-right font-bold hover:text-white"
                          onClick={() => handleSort("share")}
                        >
                          <div className="flex items-center justify-end gap-1">
                            <span>Tỷ Trọng (%)</span>
                            <SortIndicator field="share" sortField={sortField} sortDirection={sortDirection} />
                          </div>
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60 text-xs">
                      {paginatedData.map((row: LocationItem, i) => (
                        <tr key={`${row.city}-${row.countryCode}-${i}`} className="transition-colors hover:bg-slate-800/30">
                          <td className="flex items-center gap-2 px-4 py-3 font-bold text-white">
                            <MapPin className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
                            <span>{row.city}</span>
                          </td>
                          <td className="px-4 py-3 text-slate-300">{row.country}</td>
                          <td className="px-4 py-3 text-right font-mono font-bold tabular-nums text-slate-200">
                            {row.sessions.toLocaleString("vi-VN")}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-sky-300">
                            {row.users.toLocaleString("vi-VN")}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono font-bold tabular-nums text-emerald-400">
                              {row.share}%
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}

                {paginatedData.length === 0 && !loading && (
                  <div className="py-12 text-center text-sm text-slate-500">
                    Không tìm thấy bản ghi nào phù hợp với bộ lọc tìm kiếm.
                  </div>
                )}
              </>
            )}
          </div>

          {totalPages > 1 && (
            <div className="pt-2">
              <TablePagination
                currentPage={currentPage}
                totalPages={totalPages}
                pageSize={pageSize}
                onPageChange={setCurrentPage}
                onPageSizeChange={(newSize) => {
                  setPageSize(newSize);
                  setCurrentPage(1);
                }}
                className="border-t border-slate-800 pt-4"
              />
            </div>
          )}
        </>
      )}
    </GlassCard>
  );
};
