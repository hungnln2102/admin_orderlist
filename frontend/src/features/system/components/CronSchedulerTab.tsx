import React, { useState, useEffect, useCallback } from "react";
import { BaseModal, CustomSelect, SearchInput, ToggleSwitch } from "@/shared/components";
import {
  AlarmClock,
  Clock,
  Save,
  FileText,
  Plus,
  Zap,
  Power,
  X,
  Terminal,
  RefreshCw,
  CheckCircle2,
  ShieldCheck,
} from "lucide-react";

export interface CronJobItem {
  id: string;
  name: string;
  description: string;
  group: "orders" | "notifications" | "finance" | "summary" | "backup";
  groupLabel: string;
  time: string; // HH:mm dạng 24h
  frequency: "daily" | "weekdays" | "hourly" | "custom";
  frequencyLabel: string;
  selectedDays?: number[]; // 1 = T2, 2 = T3, ..., 7 = CN
  enabled: boolean;
  lastRunTime?: string;
  lastRunStatus?: "success" | "failed" | "running";
  lastRunMessage?: string;
  nextRunTime?: string;
  cronExpressionPreview?: string;
}

export interface CronExecutionLog {
  id: string;
  jobId: string;
  jobName: string;
  startedAt: string;
  durationMs: number;
  status: "success" | "failed";
  output: string;
  triggeredBy: "cron_schedule" | "manual_ui";
}

const CATEGORY_ACCENTS = [
  { border: "border-cyan-500/30", glow: "bg-cyan-500/20", text: "text-cyan-400" },
  { border: "border-indigo-500/30", glow: "bg-indigo-500/20", text: "text-indigo-400" },
  { border: "border-emerald-500/30", glow: "bg-emerald-500/20", text: "text-emerald-400" },
  { border: "border-purple-500/30", glow: "bg-purple-500/20", text: "text-purple-400" },
  { border: "border-amber-500/30", glow: "bg-amber-500/20", text: "text-amber-400" },
];

interface CronSchedulerTabProps {
  onShowToast: (type: "success" | "error", message: string) => void;
}

export const CronSchedulerTab: React.FC<CronSchedulerTabProps> = ({ onShowToast }) => {
  const [jobs, setJobs] = useState<CronJobItem[]>([]);
  const [loadingJobs, setLoadingJobs] = useState<boolean>(true);
  const [runningJobId, setRunningJobId] = useState<string | null>(null);
  const [savingJobId, setSavingJobId] = useState<string | null>(null);

  // Live Digital Clock state
  const [currentTime, setCurrentTime] = useState<Date>(new Date());
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Filter & Search
  const [searchQuery, setSearchQuery] = useState("");
  const [filterGroup, setFilterGroup] = useState<string>("all");

  // Modal State for Logs
  const [selectedJobLogs, setSelectedJobLogs] = useState<CronJobItem | null>(null);
  const [jobLogs, setJobLogs] = useState<CronExecutionLog[]>([]);
  const [loadingLogs, setLoadingLogs] = useState<boolean>(false);
  const [showCreateModal, setShowCreateModal] = useState(false);

  // New Job Form State
  const [newJobName, setNewJobName] = useState("");
  const [newJobDesc, setNewJobDesc] = useState("");
  const [newJobTime, setNewJobTime] = useState("08:00");
  const [newJobFrequency, setNewJobFrequency] = useState<"daily" | "weekdays" | "hourly" | "custom">("daily");
  const [newJobGroup, setNewJobGroup] = useState<"orders" | "notifications" | "finance" | "summary" | "backup">("orders");

  // 1. Fetch live cron jobs from PostgreSQL backend
  const fetchJobs = useCallback(async () => {
    try {
      setLoadingJobs(true);
      const res = await fetch("/api/system/cron-jobs");
      if (res.ok) {
        const data = await res.json();
        setJobs(Array.isArray(data) ? data : []);
      } else {
        onShowToast("error", "Không thể tải lịch tác vụ từ máy chủ.");
      }
    } catch (err) {
      console.error("Lỗi tải cron jobs:", err);
      onShowToast("error", "Lỗi kết nối máy chủ khi tải tác vụ.");
    } finally {
      setLoadingJobs(false);
    }
  }, [onShowToast]);

  useEffect(() => {
    fetchJobs();
  }, [fetchJobs]);

  // 2. Fetch live logs for a specific job
  const handleOpenLogs = async (job: CronJobItem) => {
    setSelectedJobLogs(job);
    setLoadingLogs(true);
    setJobLogs([]);
    try {
      const res = await fetch(`/api/system/cron-jobs/${job.id}/logs`);
      if (res.ok) {
        const data = await res.json();
        setJobLogs(Array.isArray(data) ? data : []);
      }
    } catch (err) {
      console.error("Lỗi tải lịch sử tác vụ:", err);
    } finally {
      setLoadingLogs(false);
    }
  };

  // Toggle Alarm Status (On / Off) via Backend API
  const handleToggleJob = async (id: string) => {
    const current = jobs.find((j) => j.id === id);
    if (!current) return;
    const nextState = !current.enabled;

    try {
      const res = await fetch(`/api/system/cron-jobs/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: nextState }),
      });
      if (res.ok) {
        const updated = await res.json();
        setJobs((prev) =>
          prev.map((j) => (j.id === id ? { ...j, ...updated, enabled: nextState } : j))
        );
        onShowToast("success", `${nextState ? "Đã BẬT" : "Đã TẮT"} tác vụ: [${current.name}]`);
      } else {
        const errData = await res.json().catch(() => ({}));
        onShowToast("error", errData.error || "Không thể cập nhật trạng thái tác vụ.");
      }
    } catch (err: any) {
      onShowToast("error", err.message || "Lỗi kết nối máy chủ");
    }
  };

  // Change Time for a job locally
  const handleTimeChange = (id: string, newTime: string) => {
    setJobs((prev) =>
      prev.map((job) => {
        if (job.id === id) {
          const [hour, min] = newTime.split(":");
          return {
            ...job,
            time: newTime,
            cronExpressionPreview: `${min || "0"} ${hour || "0"} * * *`,
            nextRunTime: `${newTime} ${job.frequency === "daily" ? "mai" : ""}`,
          };
        }
        return job;
      })
    );
  };

  // Change Frequency locally
  const handleFrequencyChange = (id: string, freq: "daily" | "weekdays" | "hourly" | "custom") => {
    setJobs((prev) =>
      prev.map((job) => {
        if (job.id === id) {
          let label = "Hàng ngày";
          if (freq === "weekdays") label = "Thứ 2 - Thứ 6";
          if (freq === "hourly") label = "Mỗi giờ";
          if (freq === "custom") label = "Tùy chọn";
          return { ...job, frequency: freq, frequencyLabel: label };
        }
        return job;
      })
    );
  };

  // Run Job Immediately via Backend API
  const handleRunNow = async (job: CronJobItem) => {
    setRunningJobId(job.id);
    onShowToast("success", `⚡ Đang kích hoạt: ${job.name}...`);
    try {
      const res = await fetch(`/api/system/cron-jobs/${job.id}/run-now`, {
        method: "POST",
      });
      if (res.ok) {
        onShowToast("success", `✅ Tác vụ [${job.name}] đã chạy thành công!`);
        await fetchJobs();
      } else {
        const errData = await res.json().catch(() => ({}));
        onShowToast("error", errData.error || "Không thể kích hoạt chạy tác vụ.");
      }
    } catch (err: any) {
      onShowToast("error", err.message || "Lỗi kết nối khi chạy tác vụ");
    } finally {
      setRunningJobId(null);
    }
  };

  // Save Job Settings via Backend API
  const handleSaveJob = async (job: CronJobItem) => {
    setSavingJobId(job.id);
    try {
      const res = await fetch(`/api/system/cron-jobs/${job.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          time: job.time,
          frequency: job.frequency,
          selectedDays: job.selectedDays,
        }),
      });
      if (res.ok) {
        const updated = await res.json();
        setJobs((prev) => prev.map((j) => (j.id === job.id ? { ...j, ...updated } : j)));
        onShowToast("success", `Đã lưu lịch tác vụ [${job.name}] (${job.time})!`);
      } else {
        const errData = await res.json().catch(() => ({}));
        onShowToast("error", errData.error || "Không thể lưu cấu hình tác vụ.");
      }
    } catch (err: any) {
      onShowToast("error", err.message || "Lỗi kết nối khi lưu");
    } finally {
      setSavingJobId(null);
    }
  };

  // Handle Add New Job via Backend API
  const handleCreateJob = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newJobName.trim()) {
      onShowToast("error", "Vui lòng nhập tên tác vụ!");
      return;
    }

    try {
      const res = await fetch("/api/system/cron-jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newJobName,
          description: newJobDesc || "Tác vụ tự động hóa quản trị hệ thống.",
          group: newJobGroup,
          time: newJobTime,
          frequency: newJobFrequency,
        }),
      });
      if (res.ok) {
        const created = await res.json();
        setJobs((prev) => [created, ...prev]);
        onShowToast("success", `Đã tạo tác vụ mới: [${newJobName}]!`);
        setShowCreateModal(false);
        setNewJobName("");
        setNewJobDesc("");
      } else {
        const errData = await res.json().catch(() => ({}));
        onShowToast("error", errData.error || "Không thể tạo tác vụ.");
      }
    } catch (err: any) {
      onShowToast("error", err.message || "Lỗi kết nối máy chủ");
    }
  };

  // Filtered List
  const filteredJobs = jobs.filter((job) => {
    const matchSearch =
      job.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      job.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
      job.time.includes(searchQuery);
    const matchGroup = filterGroup === "all" || job.group === filterGroup;
    return matchSearch && matchGroup;
  });

  const activeCount = jobs.filter((j) => j.enabled).length;
  const pausedCount = jobs.length - activeCount;

  return (
    <section className="outer-shell-3d rounded-3xl p-4 sm:p-6 space-y-4 font-sans text-slate-100">
      {/* 1. Compact Toolbar & Live Server Clock */}
      <div className="sub-block-3d rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="icon-3d-pedestal w-9 h-9 rounded-xl bg-gradient-to-br from-sky-400 via-sky-600 to-blue-700 text-white shrink-0">
            <AlarmClock className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm sm:text-base font-bold text-white tracking-tight">
                Lịch Trình Tác Vụ &amp; Báo Thức Hệ Thống
              </h2>
              <span className="px-2 py-0.5 text-[10px] font-mono font-bold rounded-full bg-sky-500/15 text-sky-200 border border-sky-400/30 tabular-nums">
                {activeCount}/{jobs.length} đang bật
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Tác vụ chạy ngầm 00:00 tách biệt hoàn toàn với kênh cảnh báo Telegram 07:00 sáng.
            </p>
          </div>
        </div>

        {/* Right side: Live Digital Clock & Button */}
        <div className="flex items-center gap-2.5 shrink-0 self-start sm:self-auto">
          <div className="bg-[#091120] border border-sky-400/20 rounded-xl px-3 py-1.5 text-right font-mono tabular-nums">
            <div className="text-[9px] font-bold text-slate-400 uppercase tracking-wider flex items-center justify-end gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              SERVER GMT+7
            </div>
            <div className="text-sm font-bold text-sky-300">
              {currentTime.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="btn-3d-primary flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Tạo lịch mới</span>
          </button>
        </div>
      </div>

      {/* 2. Compact Filter Bar */}
      <div className="sub-block-3d rounded-2xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
          {[
            { id: "all", label: "Tất cả" },
            { id: "orders", label: "Đơn hàng" },
            { id: "notifications", label: "Thông báo" },
            { id: "finance", label: "Tài chính" },
            { id: "summary", label: "Báo cáo" },
            { id: "backup", label: "Sao lưu" },
          ].map((tab) => (
            <button
              type="button"
              key={tab.id}
              onClick={() => setFilterGroup(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap border ${
                filterGroup === tab.id
                  ? "bg-sky-500/20 text-sky-200 border-sky-400/35"
                  : "border-transparent text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="w-full sm:w-64">
          <SearchInput
            value={searchQuery}
            onChange={setSearchQuery}
            placeholder="Tìm tác vụ, giờ..."
          />
        </div>
      </div>

      {/* 3. T2 Floating Row Cards Table */}
      <div className="rounded-2xl bg-[#070C17] border border-sky-400/[0.10] px-3 py-2 overflow-x-auto custom-scrollbar">
        <table className="w-full min-w-[820px] text-left border-separate border-spacing-y-2 text-xs">
          <thead>
            <tr className="text-[10.5px] font-bold text-slate-400 uppercase tracking-[0.08em] select-none whitespace-nowrap">
              <th className="bg-[#0B1324] py-3 px-4 rounded-l-xl border-y border-l border-sky-400/[0.08] w-[32%]">
                TÁC VỤ TỰ ĐỘNG
              </th>
              <th className="bg-[#0B1324] py-3 px-4 border-y border-sky-400/[0.08] w-[14%]">
                GIỜ CHẠY
              </th>
              <th className="bg-[#0B1324] py-3 px-4 border-y border-sky-400/[0.08] w-[16%]">
                TẦN SUẤT
              </th>
              <th className="bg-[#0B1324] py-3 px-4 border-y border-sky-400/[0.08] w-[14%]">
                LẦN CHẠY CUỐI
              </th>
              <th className="bg-[#0B1324] py-3 px-4 border-y border-sky-400/[0.08] w-[10%] text-center">
                BẬT / TẮT
              </th>
              <th className="bg-[#0B1324] py-3 px-4 rounded-r-xl border-y border-r border-sky-400/[0.08] w-[14%] text-right">
                THAO TÁC
              </th>
            </tr>
          </thead>
          <tbody>
            {loadingJobs ? (
              <tr>
                <td colSpan={6} className="py-12 text-center text-slate-400">
                  Đang tải danh sách lịch trình tác vụ...
                </td>
              </tr>
            ) : filteredJobs.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-12 text-center text-slate-400">
                  Không có tác vụ nào phù hợp với bộ lọc.
                </td>
              </tr>
            ) : (
              filteredJobs.map((job) => {
                const isRunning = runningJobId === job.id;
                const isSaving = savingJobId === job.id;
                const cellBase = job.enabled
                  ? "bg-[#111C31] border-sky-400/[0.14] shadow-[inset_0_1px_0_rgba(148,184,242,0.12)] group-hover:bg-[#162440] group-hover:border-sky-400/35"
                  : "bg-[#0d1525] border-white/[0.06] opacity-70 group-hover:opacity-95";

                return (
                  <tr key={job.id} className="group transition-colors">
                    <td
                      className={`py-3.5 px-4 rounded-l-xl border-y border-l align-middle transition-colors ${cellBase}`}
                    >
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-white text-[13px]">
                          {job.name}
                        </span>
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-[#0B1324] border border-sky-400/15 text-slate-300">
                          {job.groupLabel}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5 line-clamp-1" title={job.description}>
                        {job.description}
                      </p>
                    </td>

                    <td
                      className={`py-3.5 px-4 border-y align-middle transition-colors ${cellBase}`}
                    >
                      <input
                        type="time"
                        value={job.time}
                        disabled={!job.enabled}
                        onChange={(e) => handleTimeChange(job.id, e.target.value)}
                        className="input-m2 w-24 px-2.5 py-1.5 rounded-lg font-mono text-xs font-bold text-sky-300 tabular-nums disabled:opacity-50"
                      />
                    </td>

                    <td
                      className={`py-3.5 px-4 border-y align-middle transition-colors ${cellBase}`}
                    >
                      <div className="w-28">
                        <CustomSelect
                          value={job.frequency}
                          disabled={!job.enabled}
                          onChange={(val) => handleFrequencyChange(job.id, val as any)}
                          size="sm"
                          accent="cyan"
                          searchable={false}
                          options={[
                            { value: "daily", label: "Hàng ngày" },
                            { value: "weekdays", label: "T2 - T6" },
                            { value: "hourly", label: "Mỗi giờ" },
                            { value: "custom", label: "Tùy chọn" },
                          ]}
                        />
                      </div>
                    </td>

                    <td
                      className={`py-3.5 px-4 border-y align-middle transition-colors ${cellBase}`}
                    >
                      <span
                        title={job.lastRunMessage}
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border whitespace-nowrap ${
                          job.lastRunStatus === "success"
                            ? "bg-emerald-500/12 text-emerald-300 border-emerald-400/30"
                            : job.lastRunStatus === "failed"
                              ? "bg-rose-500/12 text-rose-300 border-rose-400/30"
                              : "bg-slate-500/12 text-slate-400 border-slate-500/25"
                        }`}
                      >
                        {job.lastRunStatus === "success"
                          ? "Thành công"
                          : job.lastRunStatus === "failed"
                            ? "Thất bại"
                            : "Chờ chạy"}
                      </span>
                    </td>

                    <td
                      className={`py-3.5 px-4 border-y align-middle text-center transition-colors ${cellBase}`}
                    >
                      <div className="inline-flex justify-center">
                        <ToggleSwitch
                          checked={job.enabled}
                          onChange={() => handleToggleJob(job.id)}
                          variant="emerald"
                          size="sm"
                        />
                      </div>
                    </td>

                    <td
                      className={`py-3.5 px-4 rounded-r-xl border-y border-r align-middle text-right transition-colors ${cellBase}`}
                    >
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleRunNow(job)}
                          disabled={isRunning}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-500/12 hover:bg-sky-500/22 border border-sky-400/30 text-sky-200 text-xs font-semibold transition cursor-pointer disabled:opacity-50"
                          title="Chạy thử ngay"
                        >
                          <Zap className={`w-3.5 h-3.5 ${isRunning ? "animate-spin text-amber-300" : ""}`} />
                          <span>Chạy</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSaveJob(job)}
                          disabled={isSaving}
                          className="h-8 w-8 inline-flex items-center justify-center rounded-lg bg-[#0B1324] border border-sky-400/15 text-emerald-300 hover:border-emerald-400/40 hover:bg-emerald-500/12 transition cursor-pointer disabled:opacity-50"
                          title="Lưu giờ & tần suất"
                        >
                          <Save className={`w-3.5 h-3.5 ${isSaving ? "animate-spin" : ""}`} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenLogs(job)}
                          className="h-8 w-8 inline-flex items-center justify-center rounded-lg bg-[#0B1324] border border-sky-400/15 text-slate-300 hover:text-white hover:border-sky-400/40 transition cursor-pointer"
                          title="Xem nhật ký chạy"
                        >
                          <FileText className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* 4. Modal: Xem Nhật Ký Chạy Tác Vụ (BaseModal G1) */}
      <BaseModal
        isOpen={Boolean(selectedJobLogs)}
        onClose={() => setSelectedJobLogs(null)}
        size="lg"
        title={selectedJobLogs?.name || "Nhật ký tác vụ"}
        subtitle={
          selectedJobLogs
            ? `Lịch chạy: ${selectedJobLogs.time} • ID: ${selectedJobLogs.id}`
            : undefined
        }
        footer={
          <button
            type="button"
            onClick={() => setSelectedJobLogs(null)}
            className="px-4 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-slate-200 text-xs font-semibold cursor-pointer"
          >
            Đóng
          </button>
        }
      >
        <div className="space-y-2 max-h-80 overflow-y-auto custom-scrollbar pr-1">
          {loadingLogs ? (
            <div className="p-8 text-center text-slate-400 text-xs flex items-center justify-center gap-2">
              <RefreshCw className="w-4 h-4 animate-spin text-sky-400" />
              <span>Đang tải nhật ký từ máy chủ...</span>
            </div>
          ) : jobLogs.length > 0 ? (
            jobLogs.map((log) => (
              <div
                key={log.id}
                className="p-3 bg-[#091120] border border-sky-400/15 rounded-xl space-y-1 font-mono text-[11px]"
              >
                <div className="flex items-center justify-between text-slate-400 text-[10px]">
                  <span>
                    {log.startedAt
                      ? new Date(log.startedAt).toLocaleString("vi-VN")
                      : "--"}
                  </span>
                  <span
                    className={
                      log.status === "success"
                        ? "text-emerald-400 font-bold"
                        : "text-rose-400 font-bold"
                    }
                  >
                    {log.durationMs || 0}ms • {log.status || "done"}
                  </span>
                </div>
                <div className="text-slate-300 break-words whitespace-pre-wrap">
                  {log.output || "Không có chi tiết"}
                </div>
              </div>
            ))
          ) : (
            <div className="p-6 text-center text-slate-500 text-xs font-mono">
              Chưa có nhật ký ghi nhận cho tác vụ này trên hệ thống.
            </div>
          )}
        </div>
      </BaseModal>

      {/* 5. Modal: Tạo Báo Thức Mới */}
      {showCreateModal && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-200">
          <form
            onSubmit={handleCreateJob}
            className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-cyan-500/10 text-cyan-400">
                  <AlarmClock className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Thêm Báo Thức Tác Vụ Mới</h3>
                  <p className="text-[11px] text-slate-400">Tạo lịch kích hoạt tự động theo giờ</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-300 font-bold mb-1">Tên tác vụ (*)</label>
                <input
                  type="text"
                  required
                  value={newJobName}
                  onChange={(e) => setNewJobName(e.target.value)}
                  placeholder="Ví dụ: Tự động đồng bộ tồn kho Shopee"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-bold mb-1">Mô tả tóm tắt</label>
                <textarea
                  rows={2}
                  value={newJobDesc}
                  onChange={(e) => setNewJobDesc(e.target.value)}
                  placeholder="Mô tả công việc tác vụ sẽ chạy..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-slate-300 font-bold mb-1">Giờ kích hoạt</label>
                  <input
                    type="time"
                    required
                    value={newJobTime}
                    onChange={(e) => setNewJobTime(e.target.value)}
                    className="w-full font-mono text-sm font-bold bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-cyan-400 focus:outline-none focus:border-cyan-500"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 font-bold mb-1">Tần suất</label>
                  <CustomSelect
                    value={newJobFrequency}
                    onChange={(val) => setNewJobFrequency(val as any)}
                    size="sm"
                    accent="cyan"
                    searchable={false}
                    className="bg-slate-950"
                    options={[
                      { value: "daily", label: "Hàng ngày" },
                      { value: "weekdays", label: "Thứ 2 - Thứ 6" },
                      { value: "hourly", label: "Mỗi giờ" },
                      { value: "custom", label: "Tùy chọn" },
                    ]}
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-300 font-bold mb-1">Nhóm nghiệp vụ</label>
                <CustomSelect
                  value={newJobGroup}
                  onChange={(val) => setNewJobGroup(val as any)}
                  size="sm"
                  accent="cyan"
                  searchable={false}
                  className="bg-slate-950"
                  options={[
                    { value: "orders", label: "ĐƠN HÀNG & VẬN HÀNH" },
                    { value: "notifications", label: "THÔNG BÁO KHÁCH HÀNG" },
                    { value: "finance", label: "TÀI CHÍNH & TÍN DỤNG" },
                    { value: "summary", label: "BÁO CÁO & KẾ TOÁN" },
                    { value: "backup", label: "SAO LƯU HỆ THỐNG" },
                  ]}
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-slate-800 text-slate-300 hover:bg-slate-700 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-xl text-xs font-bold bg-gradient-to-r from-cyan-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 text-white shadow-md shadow-cyan-500/20 cursor-pointer"
              >
                Lưu Báo Thức
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
};
