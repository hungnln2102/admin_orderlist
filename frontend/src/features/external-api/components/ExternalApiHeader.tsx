import React from "react";
import { Server, CheckCircle2, AlertTriangle, Layers, RefreshCw, Cpu } from "lucide-react";
import { PageHeader, StatCard } from "@/shared/components";

interface ExternalApiHeaderProps {
  totalProviders: number;
  configuredCount: number;
  unconfiguredCount: number;
  totalSlots: number;
  refreshing: boolean;
  onRefresh: () => void;
}

export const ExternalApiHeader: React.FC<ExternalApiHeaderProps> = ({
  totalProviders,
  configuredCount,
  unconfiguredCount,
  totalSlots,
  refreshing,
  onRefresh,
}) => {
  return (
    <div className="space-y-5">
      {/* Flush PageHeader (G1) */}
      <PageHeader
        icon={Cpu}
        iconAccent="sky"
        title="Cấu Hình API Bên Thứ 3"
        subtitle="Hạ tầng kết nối dịch vụ OTP, xác thực tự động và điều hướng cổng phân phối mã theo từng sản phẩm."
        actions={
          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#111C31] hover:bg-[#162440] border border-sky-400/20 hover:border-sky-400/40 text-slate-200 hover:text-white font-semibold text-xs transition-all cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-sky-400 ${refreshing ? "animate-spin" : ""}`} />
            <span>{refreshing ? "Đang đồng bộ..." : "Làm mới"}</span>
          </button>
        }
      />

      {/* 4 Stat Cards (C3) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard
          title="Tổng Provider"
          value={totalProviders}
          subtitle="Dịch vụ tích hợp"
          icon={Server}
          accent="cyan"
        />
        <StatCard
          title="Sẵn Sàng"
          value={configuredCount}
          subtitle="Đã nạp secret môi trường"
          icon={CheckCircle2}
          accent="emerald"
        />
        <StatCard
          title="Chưa Cấu Hình"
          value={unconfiguredCount}
          subtitle="Chờ thiết lập env"
          icon={AlertTriangle}
          accent="amber"
        />
        <StatCard
          title="Cổng Input OTP"
          value={totalSlots}
          subtitle="Slots đang điều hướng"
          icon={Layers}
          accent="purple"
        />
      </div>
    </div>
  );
};

