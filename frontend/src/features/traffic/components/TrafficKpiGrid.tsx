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
        className="grid grid-cols-2 gap-3.5 md:grid-cols-3 lg:grid-cols-6"
      >
        {Array.from({ length: KPI_SKELETON_COUNT }).map((_, idx) => (
          <div
            key={idx}
            className="relative overflow-hidden rounded-2xl border border-slate-800/70 bg-slate-900/80 p-5"
          >
            <div className="shimmer-bg absolute inset-0" />
            <div className="mb-3 flex items-center justify-between">
              <div className="h-3 w-20 rounded bg-slate-800" />
              <div className="h-8 w-8 rounded-xl bg-slate-800" />
            </div>
            <div className="my-2 h-7 w-24 rounded-lg bg-slate-800" />
            <div className="mt-3 flex items-center justify-between border-t border-slate-800/60 pt-3">
              <div className="h-3 w-20 rounded bg-slate-800/80" />
              <div className="h-4 w-12 rounded-full bg-slate-800" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div
      className={`grid grid-cols-2 gap-3.5 transition-opacity duration-200 md:grid-cols-3 lg:grid-cols-6 ${
        loading ? "opacity-70" : "opacity-100"
      }`}
    >
      <StatCard
        title="Tổng Lượt Xem"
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
        title="Khách Truy Cập"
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
        title="Tổng Số Phiên"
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
        title="Thời Lượng TB"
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
        title="Tỷ Lệ Thoát"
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
        title="Khách Quay Lại"
        value={data?.kpi?.returningRate || "0%"}
        subtitle="Returning Rate"
        icon={UserCheck}
        accent="fuchsia"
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
