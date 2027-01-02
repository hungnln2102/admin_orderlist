import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Edit2,
  ExternalLink,
  Eye,
  LayoutGrid,
  List,
  Plus,
  Trash2,
} from "lucide-react";
import {
  SearchInput,
  SegmentedControl,
  SlideOverDrawer,
} from "@/shared/components";
import { useNotification } from "@/shared/context/NotificationContext";
import { formatDate, formatVND } from "@/shared/utils/format";
import type { CategorySummary, PackageItem } from "../types";
import {
  GoogleOne_check,
  isGoogleOnePackage,
  type GoogleOneMemberUsage,
} from "./GoogleOne_check";
import { getCategoryBrandVisual } from "./PackageCategoryCards";

interface PackageCategoryDrawerProps {
  isOpen: boolean;
  categoryName: string;
  summary?: CategorySummary;
  freeSlots?: number;
  items: PackageItem[];
  initialStatusFilter?: string;
  onClose: () => void;
  onAddPackage: (categoryName: string) => void;
  onEditCategory: (categoryName: string) => void;
  onDeleteCategory: (categoryName: string) => void;
  onViewItem: (item: PackageItem) => void;
  onEditItem: (item: PackageItem) => void;
  onDeleteItem: (id: number) => void;
  onOpenChromeDrawer?: () => void;
}

export const PackageCategoryDrawer: React.FC<PackageCategoryDrawerProps> = ({
  isOpen,
  categoryName,
  summary,
  freeSlots,
  items,
  initialStatusFilter = "all",
  onClose,
  onAddPackage,
  onEditCategory,
  onDeleteCategory,
  onViewItem,
  onEditItem,
  onDeleteItem,
  onOpenChromeDrawer,
}) => {
  const notification = useNotification();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>(initialStatusFilter);
  const [selectedTag, setSelectedTag] = useState<string>("");
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [openingBrowserId, setOpeningBrowserId] = useState<number | null>(null);
  const [slotSearchByPkg, setSlotSearchByPkg] = useState<Record<number, string>>({});
  const [slotViewByPkg, setSlotViewByPkg] = useState<
    Record<number, "auto" | "grid" | "list">
  >({});
  const [googleOneMembersByPkg, setGoogleOneMembersByPkg] = useState<
    Record<number, { byEmail: Record<string, GoogleOneMemberUsage>; list: GoogleOneMemberUsage[] }>
  >({});

  useEffect(() => {
    if (isOpen) {
      setStatusFilter(initialStatusFilter || "all");
      setSelectedTag("");
      setSearch("");
    }
  }, [isOpen, categoryName, initialStatusFilter]);

  const handleLaunchBrowser = useCallback(
    async (item: PackageItem) => {
      if (!item.accountId || !item.warehouseSlotId || openingBrowserId !== null) return;
      setOpeningBrowserId(item.id);
      const viewer = window.open("", "_blank");
      if (viewer) viewer.opener = null;
      try {
        const res = await fetch(
          `/api/warehouse/accounts/${item.accountId}/slots/${item.warehouseSlotId}/browser-session`,
          {
            method: "POST",
            credentials: "include",
          }
        );
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || "Không thể mở trình duyệt máy chủ.");
        const url = new URL(data.viewerUrl, window.location.origin);
        if (
          url.origin !== window.location.origin ||
          !url.pathname.startsWith(`/api/warehouse/browser-viewer/${item.accountId}/`)
        ) {
          throw new Error("Đường dẫn trình duyệt không hợp lệ.");
        }
        if (viewer && !viewer.closed) {
          viewer.location.replace(url.href);
        } else {
          notification.confirm({
            title: "Mở trình duyệt máy chủ",
            message: "Bấm mở trình duyệt để kết nối vào phiên đã chuẩn bị.",
            confirmText: "Mở trình duyệt",
            onConfirm: () => {
              window.open(url.href, "_blank", "noopener,noreferrer");
            },
          });
        }
      } catch (e) {
        viewer?.close();
        notification.error(
          e instanceof Error ? e.message : "Không thể mở trình duyệt."
        );
      } finally {
        setOpeningBrowserId(null);
      }
    },
    [notification, openingBrowserId]
  );

  const handleMembersChange = useCallback(
    (packageId: number, members: GoogleOneMemberUsage[]) => {
      const byEmail: Record<string, GoogleOneMemberUsage> = {};
      for (const m of members) {
        if (m.email) byEmail[m.email.toLowerCase()] = m;
      }
      setGoogleOneMembersByPkg((prev) => ({
        ...prev,
        [packageId]: { byEmail, list: members },
      }));
    },
    []
  );

  const availableTags = useMemo(() => {
    const tagSet = new Set<string>();
    for (const item of items) {
      if (item.category.toLowerCase() !== categoryName.toLowerCase()) continue;
      for (const tag of item.variantTags || []) {
        const clean = tag.trim();
        if (clean) tagSet.add(clean);
      }
    }
    return Array.from(tagSet).sort((a, b) => a.localeCompare(b, "vi"));
  }, [items, categoryName]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (item.category.toLowerCase() !== categoryName.toLowerCase()) return false;
      const avail =
        item.usedSlots == null ? null : Math.max(0, item.totalSlots - item.usedSlots);
      if (statusFilter === "out") {
        const isOut = avail !== null ? avail === 0 : item.status === "expired";
        if (!isOut) return false;
      } else if (statusFilter === "low") {
        const isLow = avail !== null ? avail === 1 : item.status === "warning";
        if (!isLow) return false;
      }
      if (selectedTag) {
        const hasTag = (item.variantTags || []).some(
          (t) => t.trim().toLowerCase() === selectedTag.toLowerCase()
        );
        if (!hasTag) return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        (item.variantTags || []).some((t) => t.toLowerCase().includes(q)) ||
        item.accountInfo.toLowerCase().includes(q) ||
        (item.storageAccountInfo || "").toLowerCase().includes(q) ||
        (item.note || "").toLowerCase().includes(q)
      );
    });
  }, [items, categoryName, search, statusFilter, selectedTag]);

  useEffect(() => {
    if (!isOpen) return;
    setExpandedId(filteredItems.length > 0 ? filteredItems[0].id : null);
    // Chỉ tự mở gói đầu tiên khi mở drawer, đổi loại gói, đổi bộ lọc hoặc từ khóa tìm kiếm
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, categoryName, statusFilter, selectedTag, search]);

  useEffect(() => {
    if (expandedId !== null && !filteredItems.some((i) => i.id === expandedId)) {
      setExpandedId(null);
    }
  }, [filteredItems, expandedId]);

  const visual = getCategoryBrandVisual(categoryName);

  return (
    <SlideOverDrawer
      isOpen={isOpen}
      onClose={onClose}
      size="2xl"
      icon={
        <div
          className={`icon-3d-pedestal ${visual.pedestalClass} w-9 h-9 rounded-xl shrink-0 text-white text-xs font-extrabold`}
        >
          {visual.code}
        </div>
      }
      title={`Gói sản phẩm · ${categoryName}`}
      subtitle={
        summary
          ? `${summary.total} gói • ${summary.low} sắp hết • ${summary.out} hết${
              freeSlots !== undefined ? ` • Còn ${freeSlots} slot trống` : ""
            }`
          : `${filteredItems.length} gói`
      }
      headerActions={
        <div className="inline-flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onEditCategory(categoryName)}
            title={`Sửa loại gói ${categoryName}`}
            className="p-2 rounded-xl text-slate-300 hover:text-amber-300 bg-white/[0.05] hover:bg-amber-500/15 border border-white/10 transition cursor-pointer"
          >
            <Edit2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onDeleteCategory(categoryName)}
            title={`Xóa loại gói ${categoryName}`}
            className="p-2 rounded-xl text-slate-300 hover:text-rose-300 bg-white/[0.05] hover:bg-rose-500/15 border border-white/10 transition cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onAddPackage(categoryName)}
            className="btn-3d-primary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Tạo gói</span>
          </button>
        </div>
      }
    >
      {/* Filter Bar */}
      <div className="space-y-2.5 pb-3 border-b border-sky-400/12">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder={`Tìm tên gói, tag, email tài khoản ${categoryName}...`}
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SegmentedControl
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { value: "all", label: "Tất cả" },
              { value: "low", label: "Sắp hết" },
              { value: "out", label: "Đã hết" },
            ]}
          />
          <span className="text-xs text-slate-400">
            Hiển thị{" "}
            <strong className="text-white tabular-nums">{filteredItems.length}</strong>{" "}
            gói
          </span>
        </div>
        {availableTags.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <button
              type="button"
              onClick={() => setSelectedTag("")}
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer ${
                selectedTag === ""
                  ? "bg-sky-500/20 text-sky-200 border-sky-400/45"
                  : "bg-white/[0.04] text-slate-400 border-white/10 hover:text-slate-200 hover:border-white/20"
              }`}
            >
              Tất cả tag
            </button>
            {availableTags.map((tag) => {
              const active = selectedTag.toLowerCase() === tag.toLowerCase();
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setSelectedTag(active ? "" : tag)}
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer ${
                    active
                      ? "bg-indigo-500/25 text-indigo-200 border-indigo-400/50"
                      : "bg-white/[0.04] text-slate-300 border-white/10 hover:bg-indigo-500/15 hover:text-indigo-200 hover:border-indigo-400/35"
                  }`}
                >
                  {tag}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Package Accordion Cards */}
      <div className="space-y-3">
        {filteredItems.length === 0 ? (
          <div className="sub-block-3d rounded-2xl p-8 text-center text-xs text-slate-400">
            Không có gói nào thuộc loại <strong className="text-white">{categoryName}</strong>{" "}
            khớp bộ lọc hiện tại.
          </div>
        ) : (
          filteredItems.map((item) => {
            const expanded = expandedId === item.id;
            const availSlots =
              item.usedSlots == null
                ? null
                : Math.max(0, item.totalSlots - item.usedSlots);
            const isFull = availSlots === 0;
            const isGoogleOne = isGoogleOnePackage(item);

            const pkgMembers = googleOneMembersByPkg[item.id];
            const extractEmails = (values: Array<string | null | undefined>) =>
              new Set(
                values
                  .filter(Boolean)
                  .flatMap(
                    (s) =>
                      String(s).match(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi) || []
                  )
                  .map((e) => e.toLowerCase())
              );
            const assignedEmails = extractEmails(
              (item.slotAssignments || []).flatMap((a) => [
                a.slotLabel,
                a.informationOrder,
                a.orderSlot,
              ])
            );
            const ignoredSystemEmails = extractEmails([
              item.accountInfo,
              item.storageAccountInfo,
              item.checkAccountEmail,
            ]);
            const unmatchedMembers = (pkgMembers?.list || []).filter((m) => {
              const email = m.email?.toLowerCase();
              return Boolean(
                email &&
                  !assignedEmails.has(email) &&
                  !ignoredSystemEmails.has(email)
              );
            });
            const usedSlotCount =
              item.slotAssignments?.length || (item.usedSlots ?? 0);

            const isManySlots = item.totalSlots > 6;
            const modePref = slotViewByPkg[item.id] || "auto";
            const effectiveMode =
              modePref === "auto" ? (isManySlots ? "list" : "grid") : modePref;
            const slotQuery = (slotSearchByPkg[item.id] || "").trim().toLowerCase();

            const usedAssignments = Array.from(
              { length: Math.min(item.totalSlots, usedSlotCount) },
              (_, idx) => ({
                slotNum: idx + 1,
                assignment: item.slotAssignments?.[idx],
              })
            ).filter(({ assignment }) => {
              if (!slotQuery) return true;
              const hay = [
                assignment?.orderCode,
                assignment?.customerName,
                assignment?.customerContact,
                assignment?.slotLabel,
                assignment?.informationOrder,
                assignment?.orderSlot,
              ]
                .filter(Boolean)
                .join(" ")
                .toLowerCase();
              return hay.includes(slotQuery);
            });

            const freeSlotCount = Math.max(0, item.totalSlots - usedSlotCount);

            return (
              <div
                key={item.id}
                className={`card-3d rounded-2xl overflow-hidden ${
                  expanded ? "border-sky-400/45" : ""
                }`}
              >
                <div
                  className="p-4 cursor-pointer space-y-2.5"
                  onClick={() => setExpandedId(expanded ? null : item.id)}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        {expanded ? (
                          <ChevronDown className="w-4 h-4 text-sky-400 shrink-0" />
                        ) : (
                          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                        )}
                        <span className="text-sm font-bold text-white truncate">
                          {item.name}
                        </span>
                        {item.variantTags && item.variantTags.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1">
                            {item.variantTags.map((tag) => (
                              <span
                                key={tag}
                                className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-500/20 text-indigo-200 border border-indigo-400/35"
                              >
                                {tag}
                              </span>
                            ))}
                          </div>
                        )}
                        {isFull ? (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-500/15 text-rose-300 border border-rose-400/30">
                            Hết slot
                          </span>
                        ) : availSlots !== null && availSlots <= 1 ? (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-400/30">
                            Sắp hết slot
                          </span>
                        ) : null}
                      </div>
                      <div className="text-xs font-mono text-sky-300/90 mt-1 truncate pl-6">
                        {item.accountInfo}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {item.accountId && item.warehouseSlotId && (
                        <button
                          type="button"
                          disabled={openingBrowserId === item.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleLaunchBrowser(item);
                          }}
                          title={
                            item.isAuthenticated
                              ? "Mở profile trình duyệt (Đã đăng nhập)"
                              : "Mở profile trình duyệt (Chưa đăng nhập)"
                          }
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold disabled:opacity-50 cursor-pointer transition-colors ${
                            item.isAuthenticated
                              ? "border-sky-400/55 bg-sky-500/20 hover:bg-sky-500/30 text-sky-100 shadow-[0_0_12px_rgba(56,189,248,0.22)]"
                              : "border-slate-600/45 bg-slate-800/60 hover:bg-slate-700/60 text-slate-400 hover:text-slate-300"
                          }`}
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>
                            {openingBrowserId === item.id ? "Đang mở..." : "Mở profile"}
                          </span>
                        </button>
                      )}
                      <span
                        className={`px-2.5 py-1 rounded-full font-mono text-[11px] font-bold border ${
                          isFull
                            ? "bg-rose-500/15 text-rose-300 border-rose-400/30"
                            : "bg-emerald-500/15 text-emerald-300 border-emerald-400/30"
                        }`}
                      >
                        {item.usedSlots ?? 0} DÙNG / {availSlots ?? 0} TRỐNG
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 pt-1.5 border-t border-white/[0.06] pl-6">
                    <span>
                      Giá vốn:{" "}
                      <strong className="text-slate-200 font-mono">
                        {formatVND(item.costPrice)}
                      </strong>
                    </span>
                    <span>
                      Hết hạn:{" "}
                      <strong className="text-slate-200 tabular-nums">
                        {item.expiredAt ? formatDate(item.expiredAt) : "—"}
                      </strong>
                    </span>
                  </div>
                </div>

                {expanded && (
                  <div className="px-4 pb-4 pt-3 space-y-3 bg-[#091222]/85 border-t border-sky-400/12">
                    {/* GoogleOne Storage Check */}
                    {isGoogleOne && (
                      <div className="sub-block-3d rounded-xl p-3">
                        <GoogleOne_check
                          item={item}
                          availSlots={availSlots}
                          onMembersChange={handleMembersChange}
                          onOpenChromeDrawer={onOpenChromeDrawer}
                        />
                      </div>
                    )}

                    {/* Slot Section Header + View Toggle */}
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                          Chi tiết vị trí ({item.usedSlots ?? 0} dùng /{" "}
                          {availSlots ?? 0} trống)
                        </span>
                        <div className="inline-flex items-center gap-1.5">
                          {isManySlots && (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-500/15 text-purple-200 border border-purple-400/25">
                              Nhiều slot
                            </span>
                          )}
                          <div className="inline-flex rounded-lg bg-[#091120] border border-sky-400/15 p-0.5">
                            <button
                              type="button"
                              onClick={() =>
                                setSlotViewByPkg((p) => ({
                                  ...p,
                                  [item.id]: "grid",
                                }))
                              }
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer ${
                                effectiveMode === "grid"
                                  ? "bg-sky-500/25 text-sky-100"
                                  : "text-slate-400 hover:text-white"
                              }`}
                            >
                              <LayoutGrid className="w-3 h-3" />
                              <span>Thẻ</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setSlotViewByPkg((p) => ({
                                  ...p,
                                  [item.id]: "list",
                                }))
                              }
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer ${
                                effectiveMode === "list"
                                  ? "bg-sky-500/25 text-sky-100"
                                  : "text-slate-400 hover:text-white"
                              }`}
                            >
                              <List className="w-3 h-3" />
                              <span>Gọn</span>
                            </button>
                          </div>
                        </div>
                      </div>

                      {isManySlots && (
                        <SearchInput
                          value={slotSearchByPkg[item.id] || ""}
                          onChange={(val) =>
                            setSlotSearchByPkg((p) => ({ ...p, [item.id]: val }))
                          }
                          placeholder={`Tìm khách hàng, mã đơn, info trong ${item.totalSlots} slot...`}
                        />
                      )}

                      {effectiveMode === "grid" ? (
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-h-[360px] overflow-y-auto pr-1">
                          {usedAssignments.map(({ slotNum, assignment }) => {
                            const orderCode = assignment?.orderCode
                              ? assignment.orderCode.startsWith("#") ||
                                assignment.orderCode.startsWith("ĐƠN")
                                ? assignment.orderCode
                                : `#${assignment.orderCode}`
                              : "ĐÃ DÙNG";
                            const customer =
                              assignment?.customerName ||
                              assignment?.customerContact ||
                              "Khách hàng";
                            const info =
                              assignment?.slotLabel ||
                              assignment?.informationOrder ||
                              "";

                            const memberMap = pkgMembers?.byEmail;
                            const emailMatch = [
                              assignment?.slotLabel,
                              assignment?.informationOrder,
                              assignment?.orderSlot,
                            ]
                              .filter(Boolean)
                              .map(
                                (s) =>
                                  String(s)
                                    .match(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i)?.[0]
                                    ?.toLowerCase()
                              )
                              .find(Boolean);
                            const usage =
                              emailMatch && memberMap
                                ? memberMap[emailMatch]
                                : undefined;
                            const hasCapacity = assignment?.capacity != null;
                            const isOverLimit =
                              hasCapacity &&
                              usage?.usedBytes != null &&
                              assignment!.capacity! > 0 &&
                              usage.usedBytes > assignment!.capacity! * 1e9;
                            const fourthValue = hasCapacity
                              ? usage
                                ? `${usage.sharedStorageText} / ${assignment!.capacity} GB`
                                : `${assignment!.capacity} GB`
                              : assignment?.orderSlot || "";

                            return (
                              <div
                                key={slotNum}
                                className={`rounded-xl p-3 text-center space-y-1 border transition flex flex-col justify-center min-h-[100px] ${
                                  isOverLimit
                                    ? "bg-rose-950/35 border-rose-400/40"
                                    : "bg-amber-950/20 border-amber-400/25 hover:border-amber-300/45"
                                }`}
                              >
                                <div
                                  className={`font-mono text-xs font-extrabold truncate ${
                                    isOverLimit ? "text-rose-300" : "text-amber-300"
                                  }`}
                                >
                                  {orderCode}
                                </div>
                                <div
                                  className="text-xs font-bold text-white truncate"
                                  title={customer}
                                >
                                  {customer}
                                </div>
                                {info && (
                                  <div
                                    className="font-mono text-[11px] text-slate-300/85 truncate"
                                    title={info}
                                  >
                                    {info}
                                  </div>
                                )}
                                {fourthValue && (
                                  <div className="pt-1">
                                    <span
                                      className={`inline-flex items-center px-2 py-0.5 rounded-lg font-mono text-[10.5px] font-bold border ${
                                        isOverLimit
                                          ? "bg-rose-500/20 text-rose-200 border-rose-400/45"
                                          : hasCapacity
                                            ? "bg-purple-500/20 text-purple-200 border-purple-400/35"
                                            : "bg-sky-500/15 text-sky-200 border-sky-400/30"
                                      }`}
                                    >
                                      {fourthValue}
                                    </span>
                                  </div>
                                )}
                                {assignment?.capacityMissing && (
                                  <span className="text-[10px] text-amber-300">
                                    Chưa cấu hình dung lượng
                                  </span>
                                )}
                              </div>
                            );
                          })}

                          {!slotQuery &&
                            unmatchedMembers.map((m, idx) => (
                              <div
                                key={`unmatched-${m.email}-${idx}`}
                                className="rounded-xl p-3 text-center space-y-1 border bg-cyan-950/25 border-cyan-400/30 flex flex-col justify-center min-h-[100px]"
                              >
                                <div className="font-mono text-xs font-bold text-cyan-300">
                                  Slot {usedSlotCount + idx + 1}
                                </div>
                                <div className="text-[10px] font-bold text-amber-300 uppercase">
                                  Chưa thanh toán
                                </div>
                                <div className="font-mono text-[11px] text-cyan-100 truncate">
                                  {m.email}
                                </div>
                                <div className="pt-1">
                                  <span className="inline-flex px-2 py-0.5 rounded-lg font-mono text-[10.5px] font-bold bg-cyan-500/15 text-cyan-200 border border-cyan-400/30">
                                    {m.sharedStorageText}
                                  </span>
                                </div>
                              </div>
                            ))}

                          {!slotQuery &&
                            Array.from(
                              {
                                length: Math.min(
                                  Math.max(0, freeSlotCount - unmatchedMembers.length),
                                  4
                                ),
                              },
                              (_, i) => (
                                <div
                                  key={`free-${i}`}
                                  className="rounded-xl p-3 text-center flex flex-col items-center justify-center gap-1 bg-emerald-950/20 border border-emerald-400/25 border-dashed min-h-[100px]"
                                >
                                  <div className="text-xs font-bold text-emerald-300">
                                    Slot {usedSlotCount + unmatchedMembers.length + i + 1}
                                  </div>
                                  <div className="font-mono text-[10px] font-bold tracking-wider text-emerald-400/90">
                                    AVAILABLE
                                  </div>
                                </div>
                              )
                            )}

                          {!slotQuery &&
                            freeSlotCount - unmatchedMembers.length > 4 && (
                              <div className="rounded-xl p-3 text-center flex flex-col items-center justify-center gap-1 bg-emerald-950/25 border border-emerald-400/30 min-h-[100px]">
                                <div className="text-lg font-extrabold text-emerald-300 tabular-nums">
                                  +{freeSlotCount - unmatchedMembers.length - 4}
                                </div>
                                <div className="text-[11px] font-semibold text-emerald-200">
                                  Slot trống khác
                                </div>
                              </div>
                            )}
                        </div>
                      ) : (
                        <div className="rounded-xl border border-sky-400/15 bg-[#070e1b] overflow-hidden">
                          <div className="max-h-64 overflow-y-auto divide-y divide-white/[0.06]">
                            {usedAssignments.map(({ slotNum, assignment }) => {
                              const orderCode = assignment?.orderCode
                                ? assignment.orderCode.startsWith("#") ||
                                  assignment.orderCode.startsWith("ĐƠN")
                                  ? assignment.orderCode
                                  : `#${assignment.orderCode}`
                                : "ĐÃ DÙNG";
                              const customer =
                                assignment?.customerName ||
                                assignment?.customerContact ||
                                "Khách hàng";
                              const info =
                                assignment?.slotLabel ||
                                assignment?.informationOrder ||
                                "";
                              const memberMap = pkgMembers?.byEmail;
                              const emailMatch = [
                                assignment?.slotLabel,
                                assignment?.informationOrder,
                                assignment?.orderSlot,
                              ]
                                .filter(Boolean)
                                .map(
                                  (s) =>
                                    String(s)
                                      .match(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i)?.[0]
                                      ?.toLowerCase()
                                )
                                .find(Boolean);
                              const usage =
                                emailMatch && memberMap
                                  ? memberMap[emailMatch]
                                  : undefined;
                              const hasCapacity = assignment?.capacity != null;
                              const isOverLimit =
                                hasCapacity &&
                                usage?.usedBytes != null &&
                                assignment!.capacity! > 0 &&
                                usage.usedBytes > assignment!.capacity! * 1e9;
                              const rightValue = hasCapacity
                                ? usage
                                  ? `${usage.sharedStorageText} / ${assignment!.capacity} GB`
                                  : `${assignment!.capacity} GB`
                                : assignment?.orderSlot || "";

                              return (
                                <div
                                  key={slotNum}
                                  className="flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-sky-500/[0.05]"
                                >
                                  <div className="min-w-0 flex items-center gap-2">
                                    <span className="font-mono text-[11px] text-slate-500 w-6 shrink-0">
                                      #{slotNum}
                                    </span>
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-2">
                                        <span className="font-mono text-[11px] font-bold text-amber-300 shrink-0">
                                          {orderCode}
                                        </span>
                                        <span className="font-semibold text-white truncate">
                                          {customer}
                                        </span>
                                      </div>
                                      {info && (
                                        <div className="font-mono text-[10.5px] text-slate-400 truncate">
                                          {info}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                  {rightValue && (
                                    <span
                                      className={`shrink-0 px-2 py-0.5 rounded-md font-mono text-[11px] font-bold border ${
                                        isOverLimit
                                          ? "bg-rose-500/20 text-rose-200 border-rose-400/40"
                                          : hasCapacity
                                            ? "bg-purple-500/20 text-purple-200 border-purple-400/30"
                                            : "bg-sky-500/15 text-sky-200 border-sky-400/30"
                                      }`}
                                    >
                                      {rightValue}
                                    </span>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                          {freeSlotCount > 0 && !slotQuery && (
                            <div className="px-3 py-2 bg-emerald-500/[0.08] border-t border-emerald-400/20 flex items-center justify-between text-xs">
                              <span className="font-semibold text-emerald-300">
                                + {freeSlotCount} slot còn trống (AVAILABLE)
                              </span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Package Action Footer */}
                    <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-white/[0.06]">
                      <button
                        type="button"
                        onClick={() => onViewItem(item)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.05] hover:bg-white/[0.1] px-2.5 py-1.5 text-xs font-semibold text-slate-200 transition cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Chi tiết</span>
                      </button>
                      {item.status !== "unlinked" && (
                        <button
                          type="button"
                          onClick={() => onEditItem(item)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/30 bg-sky-500/15 hover:bg-sky-500/25 px-2.5 py-1.5 text-xs font-semibold text-sky-200 transition cursor-pointer"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                          <span>Sửa gói</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onDeleteItem(item.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/30 bg-rose-500/15 hover:bg-rose-500/25 px-2.5 py-1.5 text-xs font-semibold text-rose-200 transition cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Xóa</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </SlideOverDrawer>
  );
};
