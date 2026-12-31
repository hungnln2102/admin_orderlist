import { TriStateSwitchOption } from "@/shared/components";
import {
  WarehouseAccountItem,
  WarehouseServiceSlot,
  WarehouseSlotSessionState,
} from "../types";

export const WAREHOUSE_SESSION_STATE_OPTIONS: readonly [
  TriStateSwitchOption<WarehouseSlotSessionState>,
  TriStateSwitchOption<WarehouseSlotSessionState>,
  TriStateSwitchOption<WarehouseSlotSessionState>
] = [
  {
    value: "VERIFYING",
    label: "Đang verify",
    tone: "amber",
    title: "Trái: Đang verify",
  },
  {
    value: "IDLE",
    label: "Chưa làm gì",
    tone: "slate",
    title: "Giữa: Chưa làm gì",
  },
  {
    value: "AUTHENTICATED",
    label: "Đã đăng nhập",
    tone: "emerald",
    title: "Phải: Đã đăng nhập",
  },
];

export const resolveSlotSessionState = (
  slot: Pick<WarehouseServiceSlot, "session_auth_state" | "is_authenticated">
): WarehouseSlotSessionState => {
  if (
    slot.session_auth_state === "VERIFYING" ||
    slot.session_auth_state === "IDLE" ||
    slot.session_auth_state === "AUTHENTICATED"
  ) {
    return slot.session_auth_state;
  }
  return slot.is_authenticated ? "AUTHENTICATED" : "IDLE";
};

/**
 * Format 2FA secret key into 4-character chunks for readability
 * e.g., "rerebwtpd7mb3ajg" -> "rere bwtp d7mb 3ajg"
 */
export const format2FAChunks = (twoFa?: string | null): string => {
  if (!twoFa) return "—";
  const trimmed = twoFa.trim();
  if (!trimmed) return "—";
  if (trimmed.includes(" ")) return trimmed;
  return trimmed.match(/.{1,4}/g)?.join(" ") || trimmed;
};

const TAG_SPLIT_REGEX = /\s*,\s*/;

export const parseVariantTags = (raw?: string | string[] | null): string[] => {
  if (!raw) return [];
  const items = Array.isArray(raw) ? raw : String(raw).split(TAG_SPLIT_REGEX);
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of items) {
    const cleaned = String(item || "").trim();
    if (!cleaned || cleaned === "Chưa gắn tag") continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(cleaned);
  }
  return result;
};

export const formatVariantTags = (raw?: string | string[] | null): string => {
  return parseVariantTags(raw).join(", ");
};

export const toggleVariantTag = (currentRaw: string, tag: string): string => {
  const target = tag.trim();
  if (!target || target === "Chưa gắn tag") return "";
  const current = parseVariantTags(currentRaw);
  const exists = current.some((t) => t.toLowerCase() === target.toLowerCase());
  const next = exists
    ? current.filter((t) => t.toLowerCase() !== target.toLowerCase())
    : [...current, target];
  return next.join(", ");
};

/**
 * Brand color palette styling for service pills and badges
 */
export interface ServiceBrandStyle {
  badgeClass: string;
  dotClass: string;
  accentColor: string;
}

export const getServiceBrandStyle = (
  serviceName?: string,
  isAvailable: boolean = true
): ServiceBrandStyle => {
  const name = (serviceName || "").toLowerCase();

  let dotClass = "bg-sky-400";
  let accentColor = "#38bdf8";

  if (name.includes("youtube")) {
    dotClass = "bg-red-400";
    accentColor = "#ef4444";
  } else if (name.includes("mail") || name.includes("gmail") || name.includes("outlook")) {
    dotClass = "bg-sky-400";
    accentColor = "#0ea5e9";
  } else if (name.includes("adobe")) {
    dotClass = "bg-amber-400";
    accentColor = "#f59e0b";
  } else if (name.includes("canva")) {
    dotClass = "bg-purple-400";
    accentColor = "#a855f7";
  } else if (name.includes("netflix")) {
    dotClass = "bg-rose-500";
    accentColor = "#e11d48";
  } else if (name.includes("spotify")) {
    dotClass = "bg-emerald-400";
    accentColor = "#10b981";
  } else if (name.includes("google") || name.includes("gemini") || name.includes("one")) {
    dotClass = "bg-teal-400";
    accentColor = "#14b8a6";
  } else if (name.includes("office") || name.includes("microsoft")) {
    dotClass = "bg-blue-400";
    accentColor = "#3b82f6";
  } else if (name.includes("chatgpt") || name.includes("openai")) {
    dotClass = "bg-emerald-400";
    accentColor = "#10b981";
  }

  if (!isAvailable) {
    return {
      badgeClass: "bg-sky-500/10 text-slate-200 border-sky-400/25",
      dotClass,
      accentColor,
    };
  }

  return {
    badgeClass: "bg-emerald-500/10 text-emerald-100 border-emerald-400/28",
    dotClass,
    accentColor,
  };
};

export interface SlotStatusMeta {
  chipClass: string;
  badgeClass: string;
  shortStat: string;
  shortStatClass: string;
  fullLabel: string;
  isExpiredOrWarning: boolean;
}

export const getSlotStatusMeta = (srv: WarehouseServiceSlot): SlotStatusMeta => {
  const expiry = getExpiryStatus(srv.expires_at);
  const isExpired = srv.status === "EXPIRED" || expiry.status === "expired";
  const isWarning = expiry.status === "warning";

  if (isExpired) {
    return {
      chipClass: "bg-amber-500/12 border-amber-400/35 text-amber-100",
      badgeClass: "bg-amber-500/15 text-amber-300 border-amber-400/35",
      shortStat: "Hết",
      shortStatClass: "text-amber-300",
      fullLabel: expiry.status === "expired" ? expiry.badgeText : "Hết hạn",
      isExpiredOrWarning: true,
    };
  }

  if (srv.status === "AVAILABLE") {
    return {
      chipClass: isWarning
        ? "bg-amber-500/10 border-amber-400/30 text-amber-100"
        : "bg-emerald-500/10 border-emerald-400/28 text-emerald-50",
      badgeClass: "bg-emerald-500/15 text-emerald-300 border-emerald-400/30",
      shortStat: "Tồn",
      shortStatClass: "text-emerald-300",
      fullLabel: "Tồn kho",
      isExpiredOrWarning: isWarning,
    };
  }

  const usage = srv.package_usage;
  const hasUsage = usage && usage.total > 0;
  const ratio = hasUsage ? `${usage.used}/${usage.total}` : "Dùng";

  return {
    chipClass: isWarning
      ? "bg-amber-500/10 border-amber-400/30 text-slate-100"
      : "bg-sky-500/10 border-sky-400/25 text-slate-100",
    badgeClass: "bg-sky-500/15 text-sky-200 border-sky-400/30",
    shortStat: ratio,
    shortStatClass: hasUsage ? "font-mono text-sky-300 tabular-nums" : "text-slate-400",
    fullLabel: hasUsage ? `Đang dùng · ${ratio}` : "Đang sử dụng",
    isExpiredOrWarning: isWarning,
  };
};

export const formatWarehouseSlotForCopy = (
  accountName: string,
  srv: WarehouseServiceSlot
): string => {
  const lines: string[] = [
    `TÀI KHOẢN: ${accountName}`,
    `DỊCH VỤ: ${(srv.display_name || srv.category || "Dịch vụ").toUpperCase()}`,
  ];
  if (srv.password) lines.push(`Mật khẩu: ${srv.password}`);
  if (srv.backup_email) lines.push(`Mail backup: ${srv.backup_email}`);
  if (srv.two_fa) lines.push(`2FA: ${format2FAChunks(srv.two_fa)}`);
  if (srv.expires_at) lines.push(`Hạn dùng: ${srv.expires_at}`);
  if (srv.note) lines.push(`Ghi chú: ${srv.note}`);
  return lines.join("\n");
};

/**
 * Detailed expiry analysis with days countdown calculation
 */
export interface ExpiryStatusResult {
  formattedDate: string;
  status: "expired" | "warning" | "valid" | "none";
  daysLeft?: number;
  badgeText: string;
  badgeClass: string;
}

export const getExpiryStatus = (expiryStr?: string | null): ExpiryStatusResult => {
  if (!expiryStr || expiryStr.trim() === "" || expiryStr === "—") {
    return {
      formattedDate: "—",
      status: "none",
      badgeText: "Vĩnh viễn / Không hạn",
      badgeClass: "text-slate-500",
    };
  }

  const clean = expiryStr.trim();
  let expiryDate: Date | null = null;

  // Pattern 1: DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = clean.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmyMatch) {
    const day = parseInt(dmyMatch[1], 10);
    const month = parseInt(dmyMatch[2], 10) - 1;
    const year = parseInt(dmyMatch[3], 10);
    expiryDate = new Date(year, month, day, 23, 59, 59);
  } else {
    // Pattern 2: Standard ISO or YYYY-MM-DD
    const parsed = new Date(clean);
    if (!isNaN(parsed.getTime())) {
      expiryDate = parsed;
    }
  }

  if (!expiryDate || isNaN(expiryDate.getTime())) {
    return {
      formattedDate: clean,
      status: "none",
      badgeText: clean,
      badgeClass: "text-slate-400",
    };
  }

  const now = new Date();
  const diffMs = expiryDate.getTime() - now.getTime();
  const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

  const pad = (n: number) => n.toString().padStart(2, "0");
  const formattedDisplay = `${pad(expiryDate.getDate())}/${pad(
    expiryDate.getMonth() + 1
  )}/${expiryDate.getFullYear()}`;

  if (diffDays < 0) {
    return {
      formattedDate: formattedDisplay,
      status: "expired",
      daysLeft: diffDays,
      badgeText: `Hết hạn (${Math.abs(diffDays)} ngày trước)`,
      badgeClass: "bg-rose-500/10 text-rose-400 border border-rose-500/25",
    };
  }

  if (diffDays <= 7) {
    return {
      formattedDate: formattedDisplay,
      status: "warning",
      daysLeft: diffDays,
      badgeText: `Sắp hết (còn ${diffDays} ngày)`,
      badgeClass: "bg-amber-500/10 text-amber-300 border border-amber-500/25",
    };
  }

  return {
    formattedDate: formattedDisplay,
    status: "valid",
    daysLeft: diffDays,
    badgeText: `Còn ${diffDays} ngày`,
    badgeClass: "bg-slate-800/80 text-slate-300 border border-white/5",
  };
};

/**
 * Formats an entire warehouse account and its child services for clipboard copying
 * Exactly matching the format needed for customer handover & chat pasting
 */
export const formatWarehouseAccountForCopy = (account: WarehouseAccountItem): string => {
  const lines: string[] = [];
  lines.push(`TÀI KHOẢN: ${account.account}`);

  if (account.services && account.services.length > 0) {
    account.services.forEach((srv, idx) => {
      lines.push(`\n[DỊCH VỤ ${idx + 1}: ${(srv.display_name || srv.category).toUpperCase()}]`);
      if (srv.password) lines.push(`Mật khẩu: ${srv.password}`);
      if (srv.backup_email) lines.push(`Mail backup: ${srv.backup_email}`);
      if (srv.two_fa) lines.push(`2FA: ${format2FAChunks(srv.two_fa)}`);
      if (srv.expires_at) lines.push(`Hạn sử dụng: ${srv.expires_at}`);
      lines.push(
        `Trạng thái: ${
          srv.status === "AVAILABLE"
            ? "TỒN KHO"
            : srv.status === "IN_USE"
            ? "ĐANG SỬ DỤNG"
            : srv.status
        }`
      );
      if (srv.note) lines.push(`Ghi chú: ${srv.note}`);
    });
  }

  return lines.join("\n");
};
