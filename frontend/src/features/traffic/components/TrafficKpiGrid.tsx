import React from "react";
import { Activity, Clock, Eye, Percent, UserCheck, Users } from "lucide-react";
import { StatCard } from "@/shared/components/StatCard";
import { TrafficApiResponse } from "../types";

interface TrafficKpiGridProps {
  data: TrafficApiResponse | null;
  loading?: boolean;
}

const KPI_SKELETON_COUNT = 6;

export const TrafficKpiGrid: React.FC<TrafficKpiGridProps> = ({ data, loading = false }) => {
  if (loading && !data) {
    return (
      <div
        aria-busy="true"
        aria-label="Đang tải chỉ số KPI lưu lượng"
        className="grid grid-cols-2 gap-3.5 md:grid-cols-3 xl:grid-cols-6"
      >
        {Array.from({ length: KPI_SKELETON_COUNT }).map((_, idx) => (
          <div
            key={idx}
            className="card-3d relative flex items-center gap-3.5 overflow-hidden rounded-[15px] px-4 py-3.5"
          >
            <div className="shimmer-bg absolute inset-0" />
            <div className="h-9 w-9 shrink-0 rounded-[11px] bg-slate-800/90" />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="h-2.5 w-16 rounded bg-slate-800" />
                <div className="h-3.5 w-10 rounded-full bg-slate-800" />
              </div>
              <div className="h-5 w-20 rounded-md bg-slate-800" />
              <div className="h-2.5 w-24 rounded bg-slate-800/70" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div
      className={`grid grid-cols-2 gap-3.5 transition-opacity duration-200 md:grid-cols-3 xl:grid-cols-6 ${
        loading ? "opacity-70" : "opacity-100"
      }`}
    >
      <StatCard
        title="Tổng lượt xem"
        value={data?.kpi?.pageviews || "0"}
        subtitle="Pageviews ghi nhận"
        icon={Eye}
        accent="purple"
        trend={
          data?.kpi
            ? {
                value: data.kpi.pageviewsChange,
                isPositive: !data.kpi.pageviewsChange.startsWith("-"),
              }
            : undefined
        }
      />
      <StatCard
        title="Khách truy cập"
        value={data?.kpi?.visitors || "0"}
        subtitle="Unique Active Users"
        icon={Users}
        accent="cyan"
        trend={
          data?.kpi
            ? {
                value: data.kpi.visitorsChange,
                isPositive: !data.kpi.visitorsChange.startsWith("-"),
              }
            : undefined
        }
      />
      <StatCard
        title="Tổng số phiên"
        value={data?.kpi?.sessions || "0"}
        subtitle="Total Web Sessions"
        icon={Activity}
        accent="emerald"
        trend={
          data?.kpi
            ? {
                value: data.kpi.sessionsChange,
                isPositive: !data.kpi.sessionsChange.startsWith("-"),
              }
            : undefined
        }
      />
      <StatCard
        title="Thời lượng TB"
        value={data?.kpi?.avgDuration || "00m 00s"}
        subtitle="Avg Session Duration"
        icon={Clock}
        accent="amber"
        trend={
          data?.kpi
            ? {
                value: data.kpi.avgDurationChange,
                isPositive: !data.kpi.avgDurationChange.startsWith("-"),
              }
            : undefined
        }
      />
      <StatCard
        title="Tỷ lệ thoát"
        value={data?.kpi?.bounceRate || "0%"}
        subtitle="Bounce Rate phiên"
        icon={Percent}
        accent="rose"
        trend={
          data?.kpi
            ? {
                value: data.kpi.bounceRateChange,
                isPositive: data.kpi.bounceRateChange.startsWith("-"),
              }
            : undefined
        }
      />
      <StatCard
        title="Khách quay lại"
        value={data?.kpi?.returningRate || "0%"}
        subtitle="Returning Rate"
        icon={UserCheck}
        accent="cyan"
        trend={
          data?.kpi
            ? {
                value: data.kpi.returningRateChange,
                isPositive: !data.kpi.returningRateChange.startsWith("-"),
              }
            : undefined
        }
      />
    </div>
  );
};
