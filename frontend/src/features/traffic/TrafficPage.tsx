import React, { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Info, RefreshCw } from "lucide-react";
import { useTrafficData } from "./hooks/useTrafficData";
import { TrafficHeader } from "./components/TrafficHeader";
import { TrafficKpiGrid } from "./components/TrafficKpiGrid";
import { TrafficChart } from "./components/TrafficChart";
import { preloadTrafficMap, TrafficGeography } from "./components/TrafficGeography";
import { TrafficDataTable, type TrafficTab } from "./components/TrafficDataTable";

export const TrafficPage: React.FC = () => {
  const [days, setDays] = useState<number>(30);
  const [selectedIp, setSelectedIp] = useState<string | null>(null);
  useEffect(() => {
    setSelectedIp(null);
    setCurrentPage(1);
  }, [days]);

  const { data, loading, errorMsg, refresh: fetchTrafficData } = useTrafficData(days);
  const pending = data?.cacheStatus === "pending";
  useEffect(() => {
    void preloadTrafficMap().catch((error) => console.warn("Không thể tải trước bản đồ Traffic", error));
  }, []);

  const [activeTab, setActiveTab] = useState<TrafficTab>("daily");
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [sortField, setSortField] = useState<string>("date");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc");
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(10);

  // Reset trang và trường sort mặc định khi đổi tab
  useEffect(() => {
    setCurrentPage(1);
    setSearchTerm("");
    if (activeTab === "daily") setSortField("date");
    else if (activeTab === "sources" || activeTab === "devices" || activeTab === "locations") setSortField("sessions");
    else if (activeTab === "pages") setSortField("views");
  }, [activeTab]);

  // Reset về trang 1 khi thay đổi từ khóa tìm kiếm
  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm]);

  const processedTableData = useMemo(() => {
    if (!data) return [];

    let list: any[] = [];
    const term = searchTerm.trim().toLowerCase();

    if (activeTab === "daily") {
      list = [...(data.trafficData || [])];
      if (term) {
        list = list.filter((item) => item.date.toLowerCase().includes(term));
      }
      list.sort((a, b) => {
        let valA = a[sortField];
        let valB = b[sortField];
        if (typeof valA === "string") valA = valA.toLowerCase();
        if (typeof valB === "string") valB = valB.toLowerCase();
        if (valA < valB) return sortDirection === "asc" ? -1 : 1;
        if (valA > valB) return sortDirection === "asc" ? 1 : -1;
        return 0;
      });
    } else if (activeTab === "sources") {
      list = [...(data.sourceData || [])];
      if (term) {
        list = list.filter(
          (item) => item.name.toLowerCase().includes(term) || (item.channel && item.channel.toLowerCase().includes(term))
        );
      }
      list.sort((a, b) => {
        const valA = a[sortField] ?? 0;
        const valB = b[sortField] ?? 0;
        return sortDirection === "asc" ? valA - valB : valB - valA;
      });
    } else if (activeTab === "pages") {
      list = [...(data.topPages || [])];
      if (term) {
        list = list.filter((item) => item.path.toLowerCase().includes(term) || item.title.toLowerCase().includes(term));
      }
      list.sort((a, b) => {
        const valA = a[sortField] ?? 0;
        const valB = b[sortField] ?? 0;
        return sortDirection === "asc" ? valA - valB : valB - valA;
      });
    } else if (activeTab === "devices") {
      list = [...(data.deviceData || [])];
      if (term) {
        list = list.filter(
          (item) =>
            item.device.toLowerCase().includes(term) ||
            item.os.toLowerCase().includes(term) ||
            item.browser.toLowerCase().includes(term)
        );
      }
      list.sort((a, b) => {
        const valA = a[sortField] ?? 0;
        const valB = b[sortField] ?? 0;
        return sortDirection === "asc" ? valA - valB : valB - valA;
      });
    } else if (activeTab === "locations") {
      list = [...(data.locationData || [])];
      if (term) {
        list = list.filter((item) => item.city.toLowerCase().includes(term) || item.country.toLowerCase().includes(term));
      }
      list.sort((a, b) => {
        const valA = a[sortField] ?? 0;
        const valB = b[sortField] ?? 0;
        return sortDirection === "asc" ? valA - valB : valB - valA;
      });
    }

    return list;
  }, [data, activeTab, searchTerm, sortField, sortDirection]);

  const totalPages = Math.max(1, Math.ceil(processedTableData.length / pageSize));

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const paginatedData = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return processedTableData.slice(start, start + pageSize);
  }, [processedTableData, currentPage, pageSize]);

  const handleSort = (field: string) => {
    if (sortField === field) {
      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDirection("desc");
    }
    setCurrentPage(1);
  };

  const handleExportCSV = () => {
    if (data?.available === false || !processedTableData.length) return;
    let headers: string[] = [];
    let rows: string[][] = [];

    if (activeTab === "daily") {
      headers = ["Ngày", "Lượt xem (Views)", "Khách (Users)", "Số phiên (Sessions)", "Tỷ lệ thoát (%)", "Thời lượng TB"];
      rows = processedTableData.map((d) => [d.date, d.pageviews, d.visitors, d.sessions, `${d.bounceRate}%`, d.avgDuration]);
    } else if (activeTab === "sources") {
      headers = ["Kênh / Nguồn", "Phân loại", "Số phiên", "Người dùng", "Khách mới", "Tỷ lệ thoát", "Tỷ trọng (%)"];
      rows = processedTableData.map((d) => [d.name, d.channel || "", d.sessions, d.users, d.newUsers || 0, d.bounceRate, `${d.share}%`]);
    } else if (activeTab === "pages") {
      headers = ["Đường dẫn URL", "Tiêu đề trang", "Lượt xem", "Khách xem", "Thời gian trên trang", "Tỷ lệ thoát"];
      rows = processedTableData.map((d) => [d.path, `"${d.title.replace(/"/g, '""')}"`, d.views, d.users, d.time, d.bounceRate]);
    } else if (activeTab === "devices") {
      headers = ["Thiết bị", "Hệ điều hành", "Trình duyệt", "Số phiên", "Người dùng", "Tỷ trọng (%)"];
      rows = processedTableData.map((d) => [d.device, d.os, d.browser, d.sessions, d.users, `${d.share}%`]);
    } else if (activeTab === "locations") {
      headers = ["Tỉnh / Thành phố", "Quốc gia", "Số phiên", "Người dùng", "Tỷ trọng (%)"];
      rows = processedTableData.map((d) => [d.city, d.country, d.sessions, d.users, `${d.share}%`]);
    }

    const csvContent = "data:text/csv;charset=utf-8,\uFEFF" + [headers.join(","), ...rows.map((e) => e.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `traffic_report_${activeTab}_${days}days.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const dailyMaxPageviews = useMemo(() => {
    const list = data?.trafficData || [];
    if (!list.length) return 1;
    return Math.max(1, ...list.map((d) => d.pageviews));
  }, [data?.trafficData]);

  return (
    <div className="space-y-5 pb-12 font-sans text-slate-100">
      <TrafficHeader
        days={days}
        setDays={setDays}
        fetchTrafficData={fetchTrafficData}
        loading={loading}
        domain={data?.domain}
        lastUpdated={data?.lastUpdated ?? undefined}
        available={data?.available ?? Boolean(data)}
        stale={data?.stale || data?.cacheStatus === "stale"}
        pending={pending}
      />

      {!errorMsg && data?.stale && data.reason && (
        <div
          role="status"
          className="sub-block-3d flex items-center gap-2.5 rounded-xl border-amber-500/30 px-4 py-2.5 text-xs font-medium text-amber-200"
        >
          <Info className="h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
          <span>{data.reason}</span>
        </div>
      )}

      {errorMsg && (
        <div role="alert" className="panel-3d rounded-2xl border-rose-500/35 p-4 text-rose-100">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-bold text-white">Không thể tải dữ liệu Traffic</h2>
                <p className="mt-0.5 text-xs text-rose-200/80">{errorMsg}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => fetchTrafficData(days)}
              disabled={loading}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-rose-400/35 bg-rose-500/15 px-3 py-2 text-xs font-semibold text-rose-100 transition-colors hover:bg-rose-500/25 active:scale-[0.97] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
              <span>{loading ? "Đang tải..." : "Thử lại"}</span>
            </button>
          </div>
        </div>
      )}

      {data && (pending || data.available === false) ? (
        <div role="status" className="panel-3d rounded-2xl border-amber-500/35 p-5 text-amber-100">
          <div className="flex items-start gap-3">
            <Info className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" aria-hidden="true" />
            <div>
              <h2 className="text-sm font-bold text-white">
                {pending ? "Đang chuẩn bị dữ liệu Traffic" : "Dữ liệu Traffic chưa khả dụng"}
              </h2>
              <p className="mt-1 text-xs text-amber-100/80">
                {pending ? "Trang sẽ tự cập nhật khi có dữ liệu." : data.reason || "Vui lòng thử lại sau."}
              </p>
              <button
                type="button"
                onClick={() => fetchTrafficData(days)}
                disabled={loading}
                className="sub-block-3d mt-3.5 inline-flex cursor-pointer items-center gap-1.5 rounded-xl border-amber-400/35 px-3.5 py-2 text-xs font-semibold text-amber-200 transition-colors hover:text-white active:scale-[0.97] disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
                <span>{loading ? "Đang tải..." : "Thử lại"}</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <>
          <TrafficKpiGrid data={data} loading={loading} />
          {data && (
            <TrafficGeography
              data={data}
              days={days}
              selectedIp={selectedIp}
              onSelectIp={setSelectedIp}
              loading={loading}
            />
          )}
          <TrafficChart
            data={data}
            days={days}
            loading={loading}
            onOpenSourcesTab={() => setActiveTab("sources")}
          />
        </>
      )}

      <TrafficDataTable
        days={days}
        selectedIp={selectedIp}
        onSelectIp={setSelectedIp}
        data={data}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        searchTerm={searchTerm}
        setSearchTerm={setSearchTerm}
        sortField={sortField}
        sortDirection={sortDirection}
        handleExportCSV={handleExportCSV}
        handleSort={handleSort}
        paginatedData={paginatedData}
        loading={loading}
        totalPages={totalPages}
        currentPage={currentPage}
        pageSize={pageSize}
        setCurrentPage={setCurrentPage}
        setPageSize={setPageSize}
        maxVal={dailyMaxPageviews}
      />
    </div>
  );
};
