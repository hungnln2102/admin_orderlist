import React from "react";
import { KeyRound, CheckCircle2, Clock, Ban } from "lucide-react";
import { IconPedestal, type IconPedestalAccent } from "@/shared/components";
import { ActivationKeyCounts } from "../types";

interface Props {
  counts: ActivationKeyCounts;
  activeStatus: string;
  onSelectStatus: (status: string) => void;
}

export const ActivationKeyStatsCards: React.FC<Props> = ({
  counts,
  activeStatus,
  onSelectStatus,
}) => {
  const cards: Array<{
    id: string;
    label: string;
    count: number;
    icon: React.ElementType;
    accent: IconPedestalAccent;
    valueClass: string;
    activeClass: string;
  }> = [
    {
      id: "all",
      label: "Tổng Số Mã Key",
      count: counts.total,
      icon: KeyRound,
      accent: "sky",
      valueClass: "text-white",
      activeClass: "border-sky-400/55 ring-1 ring-sky-400/35",
    },
    {
      id: "inactive",
      label: "Chưa kích hoạt",
      count: counts.inactive,
      icon: Clock,
      accent: "emerald",
      valueClass: "text-emerald-300",
      activeClass: "border-emerald-400/55 ring-1 ring-emerald-400/35",
    },
    {
      id: "activated",
      label: "Đã kích hoạt",
      count: counts.activated,
      icon: CheckCircle2,
      accent: "purple",
      valueClass: "text-purple-200",
      activeClass: "border-purple-400/55 ring-1 ring-purple-400/35",
    },
    {
      id: "revoked",
      label: "Đã Thu Hồi / Hủy",
      count: counts.revoked,
      icon: Ban,
      accent: "rose",
      valueClass: "text-rose-300",
      activeClass: "border-rose-400/55 ring-1 ring-rose-400/35",
    },
  ];

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-3.5">
      {cards.map((card) => {
        const isActive = activeStatus === card.id;
        return (
          <button
            key={card.id}
            type="button"
            onClick={() => onSelectStatus(card.id)}
            className={`card-3d text-left p-4 rounded-2xl flex items-center justify-between gap-3 cursor-pointer ${
              isActive ? card.activeClass : ""
            }`}
          >
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 truncate">
                {card.label}
              </div>
              <div
                className={`mt-1.5 text-2xl sm:text-3xl font-extrabold tracking-tight tabular-nums ${card.valueClass}`}
              >
                {card.count.toLocaleString("vi-VN")}
              </div>
            </div>
            <IconPedestal icon={card.icon} accent={card.accent} size="sm" />
          </button>
        );
      })}
    </div>
  );
};
