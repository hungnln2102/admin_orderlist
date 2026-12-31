import React, { useState, useEffect, useCallback } from "react";
import {
  Settings,
  Bell,
  Save,
  KeyRound,
  Database,
  AlarmClock,
  Zap,
  CreditCard,
  Loader2,
} from "lucide-react";
import {
  CurrencyInputVN,
  PageHeader,
  TabSwitcher,
  ToggleSwitch,
  type TabSwitcherItem,
} from "@/shared/components";
import { useNotification } from "@/shared/context/NotificationContext";
import { CronSchedulerTab } from "@/features/system/components/CronSchedulerTab";
import { VpbankMailboxTab } from "@/features/system/components/VpbankMailboxTab";
import { BinanceProviderTab } from "@/features/system/components/BinanceProviderTab";
import { TotpGeneratorTab } from "@/features/system/components/TotpGeneratorTab";
import { SepayBrowserControl } from "@/features/sepay-browser";

interface SystemConfig {
  id: number;
  config_key: string;
  config_value: any;
  raw_value: string;
  data_type: "NUMBER" | "BOOLEAN" | "JSON" | "STRING";
  description: string;
  group_name: string;
  updated_at: string;
  updated_by: string;
}

type SystemTab = "cron" | "telegram" | "finance" | "backup" | "totp";

const SYSTEM_TABS: ReadonlyArray<TabSwitcherItem<SystemTab>> = [
  {
    key: "cron",
    label: "Lịch trình Cron",
    shortLabel: "Cron",
    icon: AlarmClock,
    accent: "sky",
  },
  {
    key: "telegram",
    label: "Thông báo Telegram",
    shortLabel: "Telegram",
    icon: Bell,
    accent: "sky",
  },
  {
    key: "finance",
    label: "Tài chính & Thanh toán",
    shortLabel: "Tài chính",
    icon: CreditCard,
    accent: "emerald",
  },
  {
    key: "backup",
    label: "Backup & Google Drive",
    shortLabel: "Backup",
    icon: Database,
    accent: "purple",
  },
  {
    key: "totp",
    label: "Sinh mã TOTP",
    shortLabel: "TOTP",
    icon: KeyRound,
    accent: "amber",
  },
];

const REALTIME_TELEGRAM_CHANNELS = [
  {
    key: "TELEGRAM_ORDER_TOPIC_ID",
    label: "Đơn hàng mới",
    desc: "Báo ngay khi có đơn hàng mới tạo từ khách hàng",
  },
  {
    key: "TELEGRAM_RENEWAL_TOPIC_ID",
    label: "Gia hạn thành công",
    desc: "Báo khi đơn hàng được gia hạn hoàn tất",
  },
  {
    key: "TELEGRAM_FINANCE_TOPIC_ID",
    label: "Biến động số dư",
    desc: "Báo giao dịch tiền vào / ra tài khoản ngân hàng",
  },
  {
    key: "TELEGRAM_SYSTEM_ALERT_TOPIC_ID",
    label: "Cảnh báo lỗi khẩn cấp",
    desc: "Báo sự cố nghiêm trọng từ hệ thống",
  },
  {
    key: "TELEGRAM_ADOBE_MISSING_SUBSCRIPTION_TOPIC_ID",
    label: "Adobe mất gói đăng ký",
    desc: "Cảnh báo tài khoản Adobe trong kho không còn gói đăng ký",
  },
] as const;

const DRIVE_BACKUP_FIELDS = [
  {
    key: "GOOGLE_DRIVE_FOLDER_ID",
    label: "Google Drive Folder ID",
    desc: "ID thư mục Google Drive lưu trữ các bản sao lưu",
    secret: false,
    type: "text",
  },
  {
    key: "BACKUP_RETENTION_DAYS",
    label: "Số ngày giữ bản sao lưu (Retention Days)",
    desc: "Tự động xóa file backup cũ hơn số ngày này",
    secret: false,
    type: "number",
  },
  {
    key: "GOOGLE_DRIVE_OAUTH_CLIENT_ID",
    label: "OAuth Client ID",
    desc: "Google OAuth Client ID cho Google Drive API",
    secret: false,
    type: "text",
  },
  {
    key: "GOOGLE_DRIVE_OAUTH_CLIENT_SECRET",
    label: "OAuth Client Secret",
    desc: "Google OAuth Client Secret",
    secret: true,
    type: "password",
  },
  {
    key: "GOOGLE_DRIVE_OAUTH_REFRESH_TOKEN",
    label: "OAuth Refresh Token",
    desc: "Google OAuth Refresh Token vĩnh viễn",
    secret: true,
    type: "password",
  },
] as const;

export const SystemPage: React.FC = () => {
  const notify = useNotification();
  const [activeTab, setActiveTab] = useState<SystemTab>("cron");
  const [savingGroup, setSavingGroup] = useState<string | null>(null);
  const [runningJobId, setRunningJobId] = useState<string | null>(null);
  const [formData, setFormData] = useState<Record<string, any>>({});

  const showToast = useCallback(
    (type: "success" | "error", text: string) => {
      if (type === "success") notify.success(text);
      else notify.error(text);
    },
    [notify]
  );

  const fetchConfigs = useCallback(async () => {
    try {
      const res = await fetch("/api/system/configs");
      if (!res.ok) throw new Error("Không thể tải danh sách cấu hình hệ thống.");
      const data: SystemConfig[] = await res.json();
      const initialData: Record<string, any> = {};
      data.forEach((c) => {
        initialData[c.config_key] = c.config_value;
      });
      setFormData(initialData);
    } catch (err: any) {
      notify.error(err.message || "Lỗi khi tải cấu hình hệ thống.");
    }
  }, [notify]);

  useEffect(() => {
    void fetchConfigs();
  }, [fetchConfigs]);

  const handleChange = (key: string, value: any) => {
    setFormData((prev) => ({ ...prev, [key]: value }));
  };

  const persistConfigKey = async (
    key: string,
    rawVal: any,
    linkedJobId?: string,
    linkedJobField?: "time" | "enabled"
  ) => {
    const res = await fetch(`/api/system/configs/${key}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ value: String(rawVal ?? "") }),
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || `Không thể lưu cấu hình [${key}]`);
    }
    if (linkedJobId && linkedJobField) {
      await fetch(`/api/system/cron-jobs/${linkedJobId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [linkedJobField]: rawVal }),
      }).catch(() => null);
    }
  };

  const handleSaveSingle = async (
    key: string,
    overrideVal?: any,
    linkedJobId?: string,
    linkedJobField?: "time" | "enabled",
    successMsg?: string
  ) => {
    try {
      setSavingGroup(key);
      const val = overrideVal !== undefined ? overrideVal : formData[key];
      await persistConfigKey(key, val, linkedJobId, linkedJobField);
      notify.success(successMsg || `Đã cập nhật cấu hình [${key}] thành công!`);
      await fetchConfigs();
    } catch (err: any) {
      notify.error(err.message || "Lưu cấu hình thất bại.");
    } finally {
      setSavingGroup(null);
    }
  };

  const handleSaveBatch = async (
    groupKey: string,
    keys: string[],
    successMsg: string
  ) => {
    try {
      setSavingGroup(groupKey);
      await Promise.all(keys.map((k) => persistConfigKey(k, formData[k] ?? "")));
      notify.success(successMsg);
      await fetchConfigs();
    } catch (err: any) {
      notify.error(err.message || "Lưu cấu hình thất bại.");
    } finally {
      setSavingGroup(null);
    }
  };

  const handleRunTaskNow = async (jobId: string, label: string) => {
    try {
      setRunningJobId(jobId);
      notify.info(`Đang kích hoạt tác vụ [${label}]...`);
      const res = await fetch(`/api/system/cron-jobs/${jobId}/run-now`, {
        method: "POST",
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || "Không thể kích hoạt tác vụ");
      }
      notify.success(`Tác vụ [${label}] đã chạy hoàn tất!`);
    } catch (err: any) {
      notify.error(err.message || "Lỗi khi kích hoạt chạy tác vụ.");
    } finally {
      setRunningJobId(null);
    }
  };

  const telegramEnabled = Boolean(formData["TELEGRAM_ENABLED"]);
  const zeroDaysEnabled = formData["ZERO_DAYS_NOTIFICATION_ENABLED"] ?? true;
  const sepayAutoMatch = Boolean(formData["SEPAY_AUTO_MATCH"]);
  const dbBackupEnabled = Boolean(formData["ENABLE_DB_BACKUP"]);

  return (
    <div className="p-3 sm:p-6 lg:p-8 max-w-[1600px] mx-auto space-y-5 pb-12 text-slate-100 animate-fadeIn">
      <PageHeader
        title="Cấu Hình Hệ Thống"
        badge={
          <span className="rounded-full bg-sky-500/12 border border-sky-400/25 px-2.5 py-0.5 font-mono text-[11px] font-bold text-sky-200 tabular-nums">
            5 phân hệ
          </span>
        }
        subtitle="Quản lý tập trung lịch trình tự động hóa Cron, thông báo Telegram, cổng thanh toán tài chính, sao lưu Drive và sinh mã TOTP"
        icon={Settings}
        iconAccent="sky"
        actions={<SepayBrowserControl onToast={showToast} />}
      />

      <TabSwitcher tabs={SYSTEM_TABS} activeTab={activeTab} onChange={setActiveTab} />

      {/* ── TAB 1: CRON SCHEDULER ── */}
      {activeTab === "cron" && <CronSchedulerTab onShowToast={showToast} />}

      {/* ── TAB 2: TELEGRAM NOTIFICATIONS (CLEAN 2-SECTION LAYOUT) ── */}
      {activeTab === "telegram" && (
        <section className="outer-shell-3d rounded-3xl p-4 sm:p-6 space-y-5">
          {/* Khối 1: Kết nối Bot Telegram (1 nút Lưu chung) */}
          <div className="sub-block-3d rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-white/[0.07]">
              <div>
                <h3 className="text-sm font-bold text-white">Kết nối Bot Telegram</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Cấu hình Bot Token và nhóm quản trị nhận toàn bộ thông báo tự động
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2">
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                      telegramEnabled
                        ? "bg-emerald-500/12 text-emerald-300 border-emerald-400/30"
                        : "bg-slate-500/12 text-slate-400 border-slate-500/25"
                    }`}
                  >
                    {telegramEnabled ? "Đang bật" : "Đang tắt"}
                  </span>
                  <ToggleSwitch
                    checked={telegramEnabled}
                    onChange={(nextVal) => {
                      handleChange("TELEGRAM_ENABLED", nextVal);
                      void handleSaveSingle(
                        "TELEGRAM_ENABLED",
                        nextVal,
                        undefined,
                        undefined,
                        nextVal
                          ? "Đã bật dịch vụ thông báo Telegram"
                          : "Đã tắt dịch vụ thông báo Telegram"
                      );
                    }}
                    variant="emerald"
                    size="md"
                  />
                </div>
                <button
                  type="button"
                  disabled={savingGroup === "tg_bot"}
                  onClick={() =>
                    void handleSaveBatch(
                      "tg_bot",
                      ["TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID"],
                      "Đã lưu Bot Token và Group Chat ID!"
                    )
                  }
                  className="btn-3d-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs cursor-pointer disabled:opacity-50"
                >
                  {savingGroup === "tg_bot" ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  <span>Lưu kết nối</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-300 mb-1.5">
                  Bot Token{" "}
                  <span className="font-mono font-normal text-slate-500">
                    (TELEGRAM_BOT_TOKEN · từ @BotFather)
                  </span>
                </label>
                <input
                  type="password"
                  placeholder="123456789:ABCdefGhIJKlmNoPQRsTUVwxyZ"
                  value={formData["TELEGRAM_BOT_TOKEN"] ?? ""}
                  onChange={(e) => handleChange("TELEGRAM_BOT_TOKEN", e.target.value)}
                  className="input-m2 w-full px-3.5 py-2.5 rounded-xl font-mono text-xs"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-300 mb-1.5">
                  Group / Supergroup Chat ID{" "}
                  <span className="font-mono font-normal text-slate-500">
                    (TELEGRAM_CHAT_ID)
                  </span>
                </label>
                <input
                  type="text"
                  placeholder="-100123456789"
                  value={formData["TELEGRAM_CHAT_ID"] ?? ""}
                  onChange={(e) => handleChange("TELEGRAM_CHAT_ID", e.target.value)}
                  className="input-m2 w-full px-3.5 py-2.5 rounded-xl font-mono text-xs"
                />
              </div>
            </div>
          </div>

          {/* Khối 2: Bảng danh sách 7 kênh & Topic (T2 Floating Row Cards — 1 nút Lưu tất cả) */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3 px-1">
              <div>
                <h3 className="text-sm font-bold text-white">
                  Danh sách kênh &amp; Topic nhận thông báo
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Chỉnh Topic ID hoặc mốc ngày trực tiếp trên từng dòng rồi bấm Lưu thay đổi
                </p>
              </div>
              <button
                type="button"
                disabled={savingGroup === "tg_topics"}
                onClick={() =>
                  void handleSaveBatch(
                    "tg_topics",
                    [
                      "ZERO_DAYS_TOPIC_ID",
                      "RENEWAL_WARN_DAYS",
                      "FOUR_DAYS_TOPIC_ID",
                      ...REALTIME_TELEGRAM_CHANNELS.map((c) => c.key),
                    ],
                    "Đã lưu toàn bộ cấu hình kênh & Topic Telegram!"
                  )
                }
                className="btn-3d-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs cursor-pointer disabled:opacity-50"
              >
                {savingGroup === "tg_topics" ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>Lưu thay đổi (7 kênh)</span>
              </button>
            </div>

            <div className="rounded-2xl bg-[#070C17] border border-sky-400/[0.10] px-3 py-2 overflow-x-auto custom-scrollbar">
              <table className="w-full min-w-[780px] text-left border-separate border-spacing-y-2 text-xs">
                <thead>
                  <tr className="text-[10.5px] font-bold text-slate-400 uppercase tracking-[0.08em] select-none whitespace-nowrap">
                    <th className="bg-[#0B1324] py-3 px-4 rounded-l-xl border-y border-l border-sky-400/[0.08] w-[36%]">
                      KÊNH THÔNG BÁO
                    </th>
                    <th className="bg-[#0B1324] py-3 px-4 border-y border-sky-400/[0.08] w-[24%]">
                      LỊCH / ĐIỀU KIỆN
                    </th>
                    <th className="bg-[#0B1324] py-3 px-4 border-y border-sky-400/[0.08] w-[18%]">
                      TOPIC ID
                    </th>
                    <th className="bg-[#0B1324] py-3 px-4 rounded-r-xl border-y border-r border-sky-400/[0.08] w-[22%] text-right">
                      TRẠNG THÁI &amp; THỬ NGHIỆM
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {/* Row 1: Đơn 0 ngày */}
                  <tr className="group transition-colors">
                    <td className="py-3.5 px-4 rounded-l-xl border-y border-l bg-[#111C31] border-sky-400/[0.14] shadow-[inset_0_1px_0_rgba(148,184,242,0.12)] group-hover:bg-[#162440]">
                      <div className="font-bold text-white text-[13px]">
                        Đơn hết hạn hôm nay (0 ngày)
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        Gửi danh sách đơn hết hạn đúng trong ngày
                      </div>
                    </td>
                    <td className="py-3.5 px-4 border-y bg-[#111C31] border-sky-400/[0.14] shadow-[inset_0_1px_0_rgba(148,184,242,0.12)] group-hover:bg-[#162440]">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/12 text-amber-300 border border-amber-400/30 whitespace-nowrap">
                        07:00 hàng ngày
                      </span>
                    </td>
                    <td className="py-3.5 px-4 border-y bg-[#111C31] border-sky-400/[0.14] shadow-[inset_0_1px_0_rgba(148,184,242,0.12)] group-hover:bg-[#162440]">
                      <input
                        type="text"
                        placeholder="2563"
                        value={formData["ZERO_DAYS_TOPIC_ID"] ?? "2563"}
                        onChange={(e) =>
                          handleChange("ZERO_DAYS_TOPIC_ID", e.target.value)
                        }
                        className="input-m2 w-28 px-2.5 py-1.5 rounded-lg font-mono text-xs tabular-nums"
                      />
                    </td>
                    <td className="py-3.5 px-4 rounded-r-xl border-y border-r text-right bg-[#111C31] border-sky-400/[0.14] shadow-[inset_0_1px_0_rgba(148,184,242,0.12)] group-hover:bg-[#162440]">
                      <div className="inline-flex items-center justify-end gap-2.5">
                        <ToggleSwitch
                          checked={Boolean(zeroDaysEnabled)}
                          onChange={(nextVal) => {
                            handleChange("ZERO_DAYS_NOTIFICATION_ENABLED", nextVal);
                            void handleSaveSingle(
                              "ZERO_DAYS_NOTIFICATION_ENABLED",
                              nextVal,
                              "task_notify_zero_days_7h",
                              "enabled",
                              nextVal
                                ? "Đã bật thông báo đơn 0 ngày"
                                : "Đã tắt thông báo đơn 0 ngày"
                            );
                          }}
                          variant="emerald"
                          size="sm"
                        />
                        <button
                          type="button"
                          disabled={runningJobId === "task_notify_zero_days_7h"}
                          onClick={() =>
                            void handleRunTaskNow(
                              "task_notify_zero_days_7h",
                              "Thông báo đơn 0 ngày"
                            )
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-500/12 hover:bg-sky-500/22 border border-sky-400/30 text-sky-200 text-xs font-semibold transition cursor-pointer disabled:opacity-50"
                        >
                          <Zap className="w-3.5 h-3.5" />
                          <span>
                            {runningJobId === "task_notify_zero_days_7h"
                              ? "Đang gửi..."
                              : "Gửi thử"}
                          </span>
                        </button>
                      </div>
                    </td>
                  </tr>

                  {/* Row 2: Đơn cận hạn N ngày */}
                  <tr className="group transition-colors">
                    <td className="py-3.5 px-4 rounded-l-xl border-y border-l bg-[#111C31] border-sky-400/[0.14] shadow-[inset_0_1px_0_rgba(148,184,242,0.12)] group-hover:bg-[#162440]">
                      <div className="font-bold text-white text-[13px]">
                        Đơn cận hạn cần gia hạn
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        Nhắc khách gia hạn trước hạn kèm mã QR thanh toán
                      </div>
                    </td>
                    <td className="py-3.5 px-4 border-y bg-[#111C31] border-sky-400/[0.14] shadow-[inset_0_1px_0_rgba(148,184,242,0.12)] group-hover:bg-[#162440]">
                      <div className="inline-flex items-center gap-1.5 text-slate-300">
                        <span>Trước</span>
                        <input
                          type="number"
                          min={1}
                          max={30}
                          value={formData["RENEWAL_WARN_DAYS"] ?? 4}
                          onChange={(e) =>
                            handleChange("RENEWAL_WARN_DAYS", e.target.value)
                          }
                          className="input-m2 w-14 px-2 py-1 rounded-lg font-mono text-xs text-center tabular-nums"
                        />
                        <span>ngày · 07:00</span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 border-y bg-[#111C31] border-sky-400/[0.14] shadow-[inset_0_1px_0_rgba(148,184,242,0.12)] group-hover:bg-[#162440]">
                      <input
                        type="text"
                        placeholder="12"
                        value={formData["FOUR_DAYS_TOPIC_ID"] ?? "12"}
                        onChange={(e) =>
                          handleChange("FOUR_DAYS_TOPIC_ID", e.target.value)
                        }
                        className="input-m2 w-28 px-2.5 py-1.5 rounded-lg font-mono text-xs tabular-nums"
                      />
                    </td>
                    <td className="py-3.5 px-4 rounded-r-xl border-y border-r text-right bg-[#111C31] border-sky-400/[0.14] shadow-[inset_0_1px_0_rgba(148,184,242,0.12)] group-hover:bg-[#162440]">
                      <button
                        type="button"
                        disabled={runningJobId === "task_notify_four_days_7h"}
                        onClick={() =>
                          void handleRunTaskNow(
                            "task_notify_four_days_7h",
                            "Nhắc gia hạn đơn"
                          )
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-500/12 hover:bg-sky-500/22 border border-sky-400/30 text-sky-200 text-xs font-semibold transition cursor-pointer disabled:opacity-50"
                      >
                        <Zap className="w-3.5 h-3.5" />
                        <span>
                          {runningJobId === "task_notify_four_days_7h"
                            ? "Đang gửi..."
                            : "Gửi thử"}
                        </span>
                      </button>
                    </td>
                  </tr>

                  {/* Rows 3-7: Realtime channels */}
                  {REALTIME_TELEGRAM_CHANNELS.map((ch) => (
                    <tr key={ch.key} className="group transition-colors">
                      <td className="py-3.5 px-4 rounded-l-xl border-y border-l bg-[#111C31] border-sky-400/[0.14] shadow-[inset_0_1px_0_rgba(148,184,242,0.12)] group-hover:bg-[#162440]">
                        <div className="font-bold text-white text-[13px]">
                          {ch.label}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          {ch.desc}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 border-y bg-[#111C31] border-sky-400/[0.14] shadow-[inset_0_1px_0_rgba(148,184,242,0.12)] group-hover:bg-[#162440]">
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-500/12 text-sky-200 border border-sky-400/25">
                          Realtime
                        </span>
                      </td>
                      <td className="py-3.5 px-4 border-y bg-[#111C31] border-sky-400/[0.14] shadow-[inset_0_1px_0_rgba(148,184,242,0.12)] group-hover:bg-[#162440]">
                        <input
                          type="text"
                          placeholder="VD: 7009"
                          value={formData[ch.key] ?? ""}
                          onChange={(e) => handleChange(ch.key, e.target.value)}
                          className="input-m2 w-28 px-2.5 py-1.5 rounded-lg font-mono text-xs tabular-nums"
                        />
                      </td>
                      <td className="py-3.5 px-4 rounded-r-xl border-y border-r text-right text-[11px] text-slate-500 bg-[#111C31] border-sky-400/[0.14] shadow-[inset_0_1px_0_rgba(148,184,242,0.12)] group-hover:bg-[#162440]">
                        Tự động theo Bot
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {/* ── TAB 3: TÀI CHÍNH & CỔNG THANH TOÁN ── */}
      {activeTab === "finance" && (
        <section className="outer-shell-3d rounded-3xl p-4 sm:p-5 space-y-4">
          {/* Hàng 1: Cài đặt nhanh (2 khối ngang gọn) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="sub-block-3d rounded-2xl px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-white">
                  Tỷ giá quy đổi nạp ví (USDT / VND)
                </h3>
                <p className="text-[11.5px] text-slate-400 mt-0.5">
                  Áp dụng khi khách nạp Credit từ USDT sang VNĐ (Mặc định: 25.400 ₫)
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <CurrencyInputVN
                  value={Number(formData["USDT_EXCHANGE_RATE"] ?? 25400) || 0}
                  onChange={(val) => handleChange("USDT_EXCHANGE_RATE", val)}
                  accentColor="cyan"
                  suffix="VNĐ"
                  placeholder="25.400"
                  containerClassName="w-36"
                  className="pr-11"
                />
                <button
                  type="button"
                  disabled={savingGroup === "USDT_EXCHANGE_RATE"}
                  onClick={() =>
                    void handleSaveSingle(
                      "USDT_EXCHANGE_RATE",
                      undefined,
                      undefined,
                      undefined,
                      "Đã lưu tỷ giá USDT!"
                    )
                  }
                  className="btn-3d-primary inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs whitespace-nowrap cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Lưu tỷ giá</span>
                </button>
              </div>
            </div>

            <div className="sub-block-3d rounded-2xl px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-white">
                  Cổng khớp biên lai SePay tự động
                </h3>
                <p className="text-[11.5px] text-slate-400 mt-0.5">
                  Tự động đối soát chuyển khoản SePay với mã đơn / Slot Suffix
                </p>
              </div>
              <div className="flex items-center gap-2.5 shrink-0">
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                    sepayAutoMatch
                      ? "bg-emerald-500/15 text-emerald-300 border-emerald-400/30"
                      : "bg-slate-800/80 text-slate-400 border-slate-700"
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      sepayAutoMatch ? "bg-emerald-400" : "bg-slate-500"
                    }`}
                  />
                  {sepayAutoMatch ? "Đang bật" : "Đang tắt"}
                </span>
                <ToggleSwitch
                  checked={sepayAutoMatch}
                  onChange={(nextVal) => {
                    handleChange("SEPAY_AUTO_MATCH", nextVal);
                    void handleSaveSingle(
                      "SEPAY_AUTO_MATCH",
                      nextVal,
                      undefined,
                      undefined,
                      nextVal
                        ? "Đã bật SePay Auto Match"
                        : "Đã tắt SePay Auto Match"
                    );
                  }}
                  variant="emerald"
                  size="md"
                />
              </div>
            </div>
          </div>

          {/* Hàng 2: 2 Cổng đồng bộ tự động đặt song song 2 cột */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-stretch">
            <VpbankMailboxTab onShowToast={showToast} />
            <BinanceProviderTab onShowToast={showToast} />
          </div>
        </section>
      )}

      {/* ── TAB 4: BACKUP & GOOGLE DRIVE ── */}
      {activeTab === "backup" && (
        <section className="outer-shell-3d rounded-3xl p-4 sm:p-6 space-y-5">
          <div className="sub-block-3d rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-white">
                Tự động sao lưu cơ sở dữ liệu (DB Backup)
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Định kỳ dump PostgreSQL và tải lên thư mục Google Drive
              </p>
            </div>
            <div className="flex items-center gap-3">
              <ToggleSwitch
                checked={dbBackupEnabled}
                onChange={(nextVal) => {
                  handleChange("ENABLE_DB_BACKUP", nextVal);
                  void handleSaveSingle(
                    "ENABLE_DB_BACKUP",
                    nextVal,
                    undefined,
                    undefined,
                    nextVal ? "Đã bật DB Backup tự động" : "Đã tắt DB Backup tự động"
                  );
                }}
                variant="emerald"
                size="md"
              />
              <button
                type="button"
                disabled={savingGroup === "drive_backup"}
                onClick={() =>
                  void handleSaveBatch(
                    "drive_backup",
                    DRIVE_BACKUP_FIELDS.map((f) => f.key),
                    "Đã lưu toàn bộ cấu hình Google Drive Backup!"
                  )
                }
                className="btn-3d-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs cursor-pointer disabled:opacity-50"
              >
                {savingGroup === "drive_backup" ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>Lưu cấu hình Drive</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            {DRIVE_BACKUP_FIELDS.map((item) => (
              <div key={item.key} className="sub-block-3d rounded-2xl p-4 space-y-2">
                <label className="font-bold text-white block">
                  {item.label}{" "}
                  <span className="font-mono font-normal text-slate-500">
                    ({item.key})
                  </span>
                </label>
                <p className="text-[11px] text-slate-400">{item.desc}</p>
                <input
                  type={item.type}
                  value={formData[item.key] ?? ""}
                  onChange={(e) => handleChange(item.key, e.target.value)}
                  className="input-m2 w-full px-3.5 py-2.5 rounded-xl font-mono text-xs"
                />
              </div>
            ))}
          </div>
        </section>
      )}

      {/* ── TAB 5: TOTP GENERATOR ── */}
      {activeTab === "totp" && (
        <section className="outer-shell-3d rounded-3xl p-4 sm:p-6">
          <TotpGeneratorTab onShowToast={showToast} />
        </section>
      )}
    </div>
  );
};

export default SystemPage;
