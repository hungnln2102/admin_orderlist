import React, { useCallback, useState } from "react";
import { GoogleOne_check, GoogleOneMemberUsage, isGoogleOnePackage } from "./GoogleOne_check";
import {
  Package,
  ChevronDown,
  ChevronRight,
  Edit2,
  Eye,
  Trash2,
  Zap,
  HardDrive,
} from "lucide-react";
import { PackageItem, UNLINKED_PACKAGE_LABEL } from "../types";
import { getServiceBrandStyle } from "../../warehouse/components/warehouseRowUtils";

function PackageNameBadge({ item }: { item: PackageItem }) {
  const brand = item.status === "unlinked"
    ? { badgeClass: "border-slate-700 bg-slate-800 text-slate-200", dotClass: "bg-slate-400" }
    : getServiceBrandStyle(item.name, item.status !== "expired" && item.usedSlots < item.totalSlots);

  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider ${brand.badgeClass}`}>
      <span aria-hidden="true" className={`h-1.5 w-1.5 shrink-0 rounded-full ${brand.dotClass}`} />
      <span>{item.name}</span>
      {item.variantTags?.map((tag) => (
        <span key={tag} className="rounded border border-white/15 bg-white/15 px-1.5 py-0.2 text-[9px] font-semibold tracking-normal text-white">
          {tag}
        </span>
      ))}
    </span>
  );
}

interface PackageTableProps {
  loading: boolean;
  filteredItems: PackageItem[];
  selectedCategory: string;
  expandedRowId: number | null;
  onToggleExpandRow: (id: number) => void;
  onEditItem: (item: PackageItem) => void;
  onViewItem: (item: PackageItem) => void;
  onDeleteItem: (id: number) => void;
}

const fmt = (v: number) => new Intl.NumberFormat("vi-VN").format(v);

export const PackageTable: React.FC<PackageTableProps> = ({
  loading,
  filteredItems,
  selectedCategory,
  expandedRowId,
  onToggleExpandRow,
  onEditItem,
  onViewItem,
  onDeleteItem,
}) => {
  const [googleOneMembersByPkg, setGoogleOneMembersByPkg] = useState<
    Record<number, { byEmail: Record<string, GoogleOneMemberUsage>; list: GoogleOneMemberUsage[] }>
  >({});

  const handleGoogleOneMembersChange = useCallback(
    (packageId: number, members: GoogleOneMemberUsage[]) => {
      const byEmail: Record<string, GoogleOneMemberUsage> = {};
      for (const m of members) {
        if (m.email) byEmail[m.email.toLowerCase()] = m;
      }
      setGoogleOneMembersByPkg((prev) => ({ ...prev, [packageId]: { byEmail, list: members } }));
    },
    []
  );
  return (
    <div className="bg-slate-900/60 rounded-2xl border border-slate-800/80 backdrop-blur-xl shadow-xl overflow-hidden">
      {/* Desktop Table */}
      <div className="hidden sm:block overflow-x-auto custom-scrollbar">
        <table className="w-full min-w-[850px] border-collapse text-left">
          <thead>
            <tr className="bg-slate-950/80 border-b border-slate-800 text-[11px] font-bold text-slate-400 uppercase tracking-wider select-none">
              <th className="py-3.5 px-4 min-w-48">TÊN GÓI</th>
              <th className="py-3.5 px-4 w-80">THÔNG TIN GÓI</th>
              <th className="py-3.5 px-4 w-44">SỐ LƯỢNG</th>
              <th className="py-3.5 px-4 w-28">NCC</th>
              <th className="py-3.5 px-4 w-32 text-right">GIÁ NHẬP</th>
              <th className="py-3.5 px-4 w-36 text-center">NGÀY HẾT HẠN</th>
              <th className="py-3.5 px-4 min-w-[120px]">GHI CHÚ</th>
              <th className="py-3.5 px-4 w-28 text-right">THAO TÁC</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60 text-xs">
            {loading ? (
              <tr>
                <td colSpan={8} className="py-16 text-center text-slate-400">
                  <div className="flex flex-col items-center justify-center gap-2">
                    <div className="w-7 h-7 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin" />
                    <span>Đang tải danh sách kho gói...</span>
                  </div>
                </td>
              </tr>
            ) : filteredItems.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-16 text-center text-slate-500">
                  <div className="flex flex-col items-center justify-center gap-2">
                    <Package className="w-9 h-9 text-slate-600 stroke-[1.5]" />
                    <span className="text-sm font-medium">
                      {selectedCategory
                        ? `Không tìm thấy gói nào thuộc loại "${selectedCategory}"`
                        : "Không tìm thấy gói nào phù hợp với bộ lọc"}
                    </span>
                  </div>
                </td>
              </tr>
            ) : (
              filteredItems.map((item) => {
                const availSlots = item.usedSlots == null ? null : Math.max(0, item.totalSlots - item.usedSlots);
                const isUnlinked = item.status === "unlinked";
                const percentUsed = isUnlinked ? null : Math.min(100, Math.round((item.usedSlots / item.totalSlots) * 100));
                const isExpanded = !isUnlinked && expandedRowId === item.id;

                return (
                  <React.Fragment key={item.id}>
                    <tr
                      onClick={isUnlinked ? undefined : () => onToggleExpandRow(item.id)}
                      className={`hover:bg-slate-800/60 transition-colors group select-none ${isUnlinked ? "" : "cursor-pointer"} ${
                        isExpanded ? "bg-slate-800/50" : ""
                      }`}
                    >
                      {/* Tên gói */}
                      <td className="py-3.5 px-4 font-bold text-white group-hover:text-cyan-300 transition-colors">
                        <div className="flex items-center gap-2">
                          {!isUnlinked && (isExpanded ? (
                            <ChevronDown className="w-4 h-4 text-cyan-400 shrink-0" />
                          ) : (
                            <ChevronRight className="w-4 h-4 text-slate-500 group-hover:text-cyan-400 shrink-0" />
                          ))}
                          <PackageNameBadge item={item} />
                          {item.resources?.map((resource) => <p key={`${resource.key}:${resource.unit}`} className="mt-1 text-[11px] text-cyan-200">
                            {resource.key}: {resource.used.toLocaleString("vi-VN")} / {resource.total.toLocaleString("vi-VN")} {resource.unit}
                          </p>)}
                        </div>
                      </td>

                      {/* Thông tin gói / Email */}
                      <td className="py-3.5 px-4 font-mono text-slate-300">
                        <div className="max-w-72 space-y-1">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[9px] px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-400 border border-blue-500/20 font-sans font-bold tracking-wider">
                              GỐC
                            </span>
                            <span className="min-w-0 truncate" title={`Tài khoản đối chiếu slot: ${item.accountInfo}`}>{item.accountInfo}</span>
                          </div>
                          {item.storageAccountInfo && (
                            <div className="flex items-center gap-1.5 text-xs text-amber-300/90">
                              <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20 font-sans font-bold tracking-wider">
                                LIÊN KẾT
                              </span>
                              <span className="truncate max-w-[200px]">{item.storageAccountInfo}</span>
                              {item.storageTotal && (
                                <span className="text-[10px] text-cyan-300 font-bold bg-cyan-500/10 px-1.5 py-0.5 rounded border border-cyan-500/20 font-sans">
                                  {item.storageTotal}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </td>

                      {/* Số lượng + Slot Progress bar */}
                      <td className="py-3.5 px-4 min-w-[170px]">
                        {percentUsed === null ? (
                          <span className="text-amber-300">{UNLINKED_PACKAGE_LABEL}</span>
                        ) : (
                          <div className="space-y-1.5">
                            {/* Slot progress */}
                            <div className="space-y-0.5">
                              <div className="flex items-center justify-between text-[11px] font-bold">
                                <span className="text-white font-mono">
                                  {item.usedSlots} / {item.totalSlots} Vị trí
                                </span>
                              </div>
                              <div className="w-full bg-slate-950 h-1.5 rounded-full overflow-hidden border border-slate-800">
                                <div
                                  className={`h-full rounded-full transition-all duration-300 ${
                                  percentUsed >= 100
                                    ? "bg-rose-500"
                                    : percentUsed >= 50
                                    ? "bg-amber-400"
                                      : "bg-emerald-400"
                                  }`}
                                  style={{ width: `${percentUsed}%` }}
                                />
                              </div>
                            </div>

                            {/* Dung lượng progress (nếu có giới hạn dung lượng) */}
                            {item.capacityLimit && item.capacityLimit > 0 && (() => {
                              const capPercent = Math.min(100, Math.round(((item.capacityUsed || 0) / item.capacityLimit) * 100));
                              return (
                                <div className="space-y-0.5 pt-0.5">
                                  <div className="flex items-center justify-between text-[10px] font-mono">
                                    <span className="text-purple-300 font-bold">
                                      {item.capacityIncomplete ? "Chưa đủ cấu hình" : (item.capacityUsed || 0)} / {item.capacityLimit} GB
                                    </span>
                                    <span className="text-slate-400 text-[9px]">
                                      Trống: {item.capacityIncomplete ? "Chưa xác định" : (item.remainingCapacity || 0)} GB
                                    </span>
                                  </div>
                                  <div className="w-full bg-slate-950 h-1.5 rounded-full overflow-hidden border border-slate-800">
                                    <div
                                      className="h-full rounded-full transition-all duration-300 bg-purple-500 shadow-[0_0_6px_rgba(168,85,247,0.4)]"
                                      style={{ width: `${capPercent}%` }}
                                    />
                                  </div>
                                </div>
                              );
                            })()}
                          </div>
                        )}
                      </td>

                      {/* NCC */}
                      <td className="py-3.5 px-4 font-semibold text-purple-300">
                        {item.supplier}
                      </td>

                      {/* Giá nhập */}
                      <td className="py-3.5 px-4 text-right font-mono font-bold text-slate-200">
                        {fmt(item.costPrice)} <span className="text-[10px] font-normal text-slate-500">VND</span>
                      </td>

                      {/* Ngày hết hạn */}
                      <td className="py-3.5 px-4 text-center font-mono text-slate-300">
                        {item.expiredAt || "?"}
                      </td>

                      {/* Ghi chú */}
                      <td className="py-3.5 px-4 text-slate-400 truncate max-w-[150px]">
                        {item.note || "—"}
                      </td>

                      {/* Thao tác */}
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                          {!isUnlinked && (
                            <button
                              onClick={() => onEditItem(item)}
                              className="p-1.5 text-slate-400 hover:text-cyan-300 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                              title="Sửa thông tin gói"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            onClick={() => onViewItem(item)}
                            className="p-1.5 text-slate-400 hover:text-cyan-300 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                            title="Xem chi tiết"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          {!isUnlinked && (
                            <button
                              onClick={() => onDeleteItem(item.id)}
                              className="p-1.5 text-slate-400 hover:text-rose-400 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                              title="Xóa gói"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>

                    {/* Expandable Slot Grid */}
                    {isExpanded && (
                      <tr className="bg-slate-950/90 border-b border-cyan-500/20">
                        <td colSpan={8} className="p-4 sm:p-6">
                          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 space-y-4 shadow-2xl backdrop-blur-xl">
                            {isGoogleOnePackage(item) ? (
                              <GoogleOne_check
                                item={item}
                                availSlots={availSlots}
                                onMembersChange={handleGoogleOneMembersChange}
                              />
                            ) : (
                              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                                <div>
                                  <h4 className="text-base font-extrabold text-white flex items-center gap-2">
                                    <Zap className="w-4 h-4 text-amber-400 fill-amber-400/20" />
                                    Chi Tiết Các Vị Trí ({item.name})
                                  </h4>
                                  <p className="text-xs font-mono text-slate-400 mt-0.5">{item.accountInfo}</p>
                                </div>
                                <div className="px-3.5 py-1.5 rounded-full bg-slate-950 border border-slate-800 text-[11px] font-extrabold tracking-wider uppercase text-cyan-300">
                                  {item.usedSlots} DÙNG / {availSlots} TRỐNG
                                </div>
                              </div>
                            )}

                            {/* Thanh Tiến Độ Dung Lượng (Nếu gói có giới hạn dung lượng) */}
                            {item.capacityLimit && item.capacityLimit > 0 && (
                              <div className="bg-slate-950/80 border border-purple-500/25 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-lg shadow-purple-950/10">
                                <div className="flex items-center gap-2.5">
                                  <div className="p-1.5 rounded-lg bg-purple-500/15 border border-purple-500/30 text-purple-400">
                                    <HardDrive className="w-4 h-4" />
                                  </div>
                                  <div className="text-xs">
                                    <span className="text-slate-400">Tiến độ Dung Lượng: </span>
                                    <strong className="text-purple-300 font-mono font-bold text-sm">
                                      {item.capacityIncomplete ? "Chưa đủ cấu hình" : (item.capacityUsed || 0)}
                                    </strong>
                                    <span className="text-slate-500 font-mono"> / {item.capacityLimit} GB</span>
                                    <span className="ml-2.5 text-[11px] text-emerald-400 font-semibold bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20 font-mono">
                                      Còn trống: {item.capacityIncomplete ? "Chưa xác định" : (item.remainingCapacity || 0)} GB
                                    </span>
                                  </div>
                                </div>
                                <div className="w-full sm:w-56 bg-slate-900 h-2 rounded-full overflow-hidden border border-slate-800 shrink-0">
                                  <div
                                    className="h-full rounded-full bg-purple-500 shadow-[0_0_8px_rgba(168,85,247,0.5)] transition-all duration-500"
                                    style={{
                                      width: `${Math.min(100, Math.round(((item.capacityUsed || 0) / item.capacityLimit) * 100))}%`,
                                    }}
                                  />
                                </div>
                              </div>
                            )}

                            {/* Slot Grid Cards */}
                            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
                              {(() => {
                                const pkgMembers = googleOneMembersByPkg[item.id];
                                const extractEmails = (values: Array<string | null | undefined>) =>
                                  new Set(
                                    values
                                      .filter(Boolean)
                                      .flatMap((s) => String(s).match(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi) || [])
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
                                    email && !assignedEmails.has(email) && !ignoredSystemEmails.has(email)
                                  );
                                });
                                const usedSlotCount = item.slotAssignments?.length || (item.usedSlots ?? 0);

                                return Array.from({ length: item.totalSlots }, (_, idx) => {
                                  const slotNum = idx + 1;
                                  const assignment = item.slotAssignments?.[idx];
                                  const isUsed = Boolean(assignment) || (item.usedSlots != null && slotNum <= item.usedSlots);
                                  const unmatchedMember = !isUsed
                                    ? unmatchedMembers[idx - usedSlotCount]
                                    : undefined;

                                  return (
                                    <div
                                      key={slotNum}
                                      className={`p-3.5 rounded-xl border flex flex-col items-center justify-center text-center transition-all duration-300 hover:scale-[1.03] ${
                                        isUsed
                                          ? "bg-amber-500/10 border-amber-500/20 text-amber-200 shadow-lg shadow-amber-950/20"
                                          : unmatchedMember
                                          ? "bg-cyan-500/10 border-cyan-500/25 text-cyan-200 shadow-lg shadow-cyan-950/20"
                                          : "bg-emerald-500/10 border-emerald-500/20 text-emerald-300 shadow-lg shadow-emerald-950/20"
                                      }`}
                                    >
                                      <div
                                        className={`p-2 rounded-lg mb-1.5 ${
                                          isUsed
                                            ? "bg-amber-500/20 text-amber-400"
                                            : unmatchedMember
                                            ? "bg-cyan-500/20 text-cyan-300"
                                            : "bg-emerald-500/20 text-emerald-400"
                                        }`}
                                      >
                                        <Zap className="w-4 h-4" />
                                      </div>

                                      {/* 1. MÃ ĐƠN */}
                                      {isUsed ? (
                                        <div
                                          className="text-xs font-mono font-extrabold text-amber-300 tracking-wide truncate max-w-full"
                                          title={assignment?.orderCode ? `Mã đơn: ${assignment.orderCode}` : undefined}
                                        >
                                          {assignment?.orderCode
                                            ? assignment.orderCode.startsWith("#") || assignment.orderCode.startsWith("ĐƠN")
                                              ? assignment.orderCode
                                              : `#${assignment.orderCode}`
                                            : "ĐÃ DÙNG"}
                                        </div>
                                      ) : (
                                        <div
                                          className={`text-xs font-bold font-mono ${
                                            unmatchedMember ? "text-cyan-300" : "text-emerald-300"
                                          }`}
                                        >
                                          Slot {slotNum}
                                        </div>
                                      )}

                                      {/* 2. TÊN KHÁCH / TRẠNG THÁI */}
                                      {isUsed ? (
                                        <div
                                          className="text-[11px] font-bold text-white truncate max-w-full mt-0.5"
                                          title={
                                            assignment?.customerContact
                                              ? `${assignment.customerName || "Khách"} (${assignment.customerContact})`
                                              : assignment?.customerName
                                          }
                                        >
                                          {assignment?.customerName || assignment?.customerContact || "Khách hàng"}
                                        </div>
                                      ) : unmatchedMember ? (
                                        <div className="text-[10px] font-bold text-amber-300 uppercase tracking-wider mt-0.5">
                                          Chưa thanh toán
                                        </div>
                                      ) : (
                                        <div className="text-[10px] font-bold text-emerald-400/90 uppercase tracking-widest mt-0.5">
                                          AVAILABLE
                                        </div>
                                      )}

                                      {/* 3. SLOT / THÔNG TIN VỊ TRÍ */}
                                      {isUsed && (
                                        <div
                                          className="text-[10px] font-bold text-amber-400/90 font-mono tracking-wide mt-1 truncate max-w-full"
                                          title={assignment?.slotLabel || `Slot ${slotNum}`}
                                        >
                                          {assignment?.slotLabel || `Slot ${slotNum}`}
                                        </div>
                                      )}
                                      {unmatchedMember && (
                                        <div
                                          className="text-[10px] font-bold text-cyan-200 font-mono tracking-wide mt-1 truncate max-w-full"
                                          title={unmatchedMember.email}
                                        >
                                          {unmatchedMember.email}
                                        </div>
                                      )}

                                      {/* Hiển thị số GB đã dùng / tổng mua */}
                                      {assignment?.capacity != null && (() => {
                                        const memberMap = pkgMembers?.byEmail;
                                        const emailMatch = [assignment.slotLabel, assignment.informationOrder, assignment.orderSlot]
                                          .filter(Boolean)
                                          .map((s) => String(s).match(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i)?.[0]?.toLowerCase())
                                          .find(Boolean);
                                        const usage = emailMatch && memberMap ? memberMap[emailMatch] : undefined;
                                        const isOverLimit =
                                          usage?.usedBytes != null &&
                                          assignment.capacity > 0 &&
                                          usage.usedBytes > assignment.capacity * 1e9;
                                        return (
                                          <span
                                            className={`mt-1 px-2 py-0.5 rounded-md border text-[9.5px] font-mono font-bold tracking-wide ${
                                              isOverLimit
                                                ? "bg-rose-500/20 text-rose-200 border-rose-500/40"
                                                : "bg-purple-500/20 text-purple-300 border-purple-500/30"
                                            }`}
                                            title={
                                              usage
                                                ? `Đã dùng ${usage.sharedStorageText} / Tổng mua ${assignment.capacity} GB`
                                                : `Tổng mua ${assignment.capacity} GB`
                                            }
                                          >
                                            {usage ? `${usage.sharedStorageText} / ${assignment.capacity} GB` : `${assignment.capacity} GB`}
                                          </span>
                                        );
                                      })()}
                                      {unmatchedMember && (
                                        <span className="mt-1 px-2 py-0.5 rounded-md bg-cyan-500/15 text-cyan-200 border border-cyan-500/30 text-[9.5px] font-mono font-bold tracking-wide">
                                          {unmatchedMember.sharedStorageText}
                                        </span>
                                      )}
                                      {assignment?.capacityMissing && <span className="text-xs text-amber-300">Chưa cấu hình dung lượng</span>}
                                    </div>
                                  );
                                });
                              })()}
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile Card List */}
      <div className="block sm:hidden divide-y divide-slate-800/80 p-3 space-y-3">
        {loading ? (
          <div className="py-12 text-center text-slate-400 flex flex-col items-center justify-center gap-2">
            <div className="w-7 h-7 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin" />
            <span>Đang tải danh sách kho gói...</span>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="py-12 text-center text-slate-500 flex flex-col items-center justify-center gap-2">
            <Package className="w-9 h-9 text-slate-600 stroke-[1.5]" />
            <span className="text-sm font-medium">
              {selectedCategory
                ? `Không tìm thấy gói nào thuộc loại "${selectedCategory}"`
                : "Không tìm thấy gói nào phù hợp với bộ lọc"}
            </span>
          </div>
        ) : (
          filteredItems.map((item) => {
            const isUnlinked = item.status === "unlinked";
            const percentUsed = isUnlinked ? null : Math.min(100, Math.round((item.usedSlots / item.totalSlots) * 100));

            return (
              <div key={item.id} className="bg-slate-900/80 p-4 rounded-xl border border-slate-800 space-y-3 shadow-md mt-3 first:mt-0 relative overflow-hidden">
                {item.capacityLimit != null && <p className={`text-xs ${item.capacityIncomplete ? "text-amber-300" : "text-purple-300"}`}>
                  {item.capacityIncomplete ? "Chưa đủ cấu hình dung lượng" : `${item.capacityUsed || 0} / ${item.capacityLimit} GB`}
                </p>}
                <div className="flex items-center justify-between">
                  <div className="min-w-0 overflow-x-auto">
                    <PackageNameBadge item={item} />
                  </div>
                  <div className="flex items-center gap-1.5">
                    {!isUnlinked && (
                      <button
                        onClick={() => onEditItem(item)}
                        className="p-1.5 text-slate-400 hover:text-cyan-300 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer bg-slate-800/50"
                        title="Sửa thông tin gói"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      onClick={() => onViewItem(item)}
                      className="p-1.5 text-slate-400 hover:text-cyan-300 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer bg-slate-800/50"
                      title="Xem chi tiết"
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                
                <div className="font-mono text-slate-300 text-xs space-y-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-400 border border-blue-500/20 font-sans font-bold">
                      GỐC
                    </span>
                    <span className="truncate">{item.accountInfo}</span>
                  </div>
                  {item.storageAccountInfo && (
                    <div className="flex items-center gap-1.5 text-xs text-amber-300/90">
                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20 font-sans font-bold">
                        LIÊN KẾT
                      </span>
                      <span className="truncate">{item.storageAccountInfo}</span>
                      {item.storageTotal && (
                        <span className="text-[10px] text-cyan-300 font-bold bg-cyan-500/10 px-1.5 py-0.5 rounded border border-cyan-500/20 font-sans">
                          {item.storageTotal}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {percentUsed === null ? (
                  <p className="text-xs text-amber-300">{UNLINKED_PACKAGE_LABEL}</p>
                ) : (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-bold">
                      <span className="text-white font-mono">
                        {item.usedSlots} / {item.totalSlots} Vị trí
                      </span>
                    </div>
                    {/* Progress bar */}
                    <div className="w-full bg-slate-950 h-1.5 rounded-full overflow-hidden border border-slate-800">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          percentUsed >= 100
                            ? "bg-rose-500"
                            : percentUsed >= 50
                            ? "bg-amber-400"
                            : "bg-emerald-400"
                        }`}
                        style={{ width: `${percentUsed}%` }}
                      />
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="space-y-1">
                    <span className="text-slate-500 block">NCC</span>
                    <span className="text-purple-300 font-semibold block">{item.supplier}</span>
                  </div>
                  <div className="space-y-1">
                    <span className="text-slate-500 block">Ngày hết hạn</span>
                    <span className="text-slate-300 font-mono block">{item.expiredAt || "?"}</span>
                  </div>
                </div>
                
                <div className="space-y-1 mt-2">
                   <span className="text-slate-500 block text-xs">Giá nhập</span>
                   <span className="text-slate-200 font-mono font-bold text-sm block">{fmt(item.costPrice)} <span className="text-[10px] font-normal text-slate-500">VND</span></span>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
