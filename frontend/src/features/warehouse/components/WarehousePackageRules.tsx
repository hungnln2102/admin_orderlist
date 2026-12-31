import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Edit2,
  ExternalLink,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Tag,
  Trash2,
} from "lucide-react";
import {
  BaseModal,
  CustomSelect,
  SearchInput,
  SegmentedControl,
  SlideOverDrawer,
  ToggleSwitch,
} from "@/shared/components";
import { getCategoryBrandVisual } from "@/features/packages/components/PackageCategoryCards";
import {
  warehouseRequest,
  WarehousePackageRule,
  WarehouseTag,
} from "../api/warehouseResources";
import { ServiceNameCategoryItem } from "../types";

type RuleStatusFilter = "all" | "enabled" | "disabled" | "unconfigured";

interface WarehousePackageRulesProps {
  catalog?: ServiceNameCategoryItem[];
  refreshSignal?: number;
  onCreateService?: () => void;
  onEditService?: (item: ServiceNameCategoryItem) => void;
  onManageTags?: (item: ServiceNameCategoryItem) => void;
  onDeleteService?: (item: ServiceNameCategoryItem) => void;
}

type ActiveConfigDrawer =
  | { kind: "product"; productId: string }
  | { kind: "unlinked"; serviceId: number }
  | null;

function formatTermLabel(durationValue: number, durationUnit: string) {
  const unitLabel =
    durationUnit === "month"
      ? "tháng"
      : durationUnit === "day"
        ? "ngày"
        : durationUnit === "year"
          ? "năm"
          : durationUnit;
  return `${durationValue} ${unitLabel}`;
}

function normalizeLoginUrlKey(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const candidate = /^[a-z][a-z\d+.-]*:/i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed.href;
  } catch {
    return null;
  }
}

function sortTerms(terms: WarehousePackageRule["terms"]) {
  const unitWeight = (u: string) =>
    u === "day" ? 1 : u === "month" ? 30 : u === "year" ? 365 : 1;
  return [...terms].sort(
    (a, b) =>
      a.duration_value * unitWeight(a.duration_unit) -
      b.duration_value * unitWeight(b.duration_unit)
  );
}

export function WarehousePackageRules({
  catalog = [],
  refreshSignal = 0,
  onCreateService,
  onEditService,
  onManageTags,
  onDeleteService,
}: WarehousePackageRulesProps) {
  const [rows, setRows] = useState<WarehousePackageRule[]>([]);
  const [tags, setTags] = useState<WarehouseTag[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<RuleStatusFilter>("all");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [edit, setEdit] = useState<WarehousePackageRule | null>(null);
  const [busy, setBusy] = useState(false);
  const [savingPackageId, setSavingPackageId] = useState<string | number | null>(
    null
  );
  const [activeDrawer, setActiveDrawer] = useState<ActiveConfigDrawer>(null);
  const [expandedPackages, setExpandedPackages] = useState<Record<string, boolean>>(
    {}
  );
  const [form, setForm] = useState({
    tagId: "",
    enabled: true,
    autoCreateKey: false,
    slots: "1",
    manageResource: false,
    resourceKey: "",
    unit: "",
    amount: "",
  });

  const load = useCallback(async () => {
    setError("");
    setLoading(true);
    try {
      const [rules, nextTags] = await Promise.all([
        warehouseRequest<WarehousePackageRule[]>("/package-rules"),
        warehouseRequest<WarehouseTag[]>("/tags"),
      ]);
      setRows(rules);
      setTags(nextTags);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshSignal]);

  const tagMap = useMemo(() => {
    const map = new Map<string, WarehouseTag>();
    tags.forEach((t) => map.set(String(t.id), t));
    return map;
  }, [tags]);

  const catalogByProductId = useMemo(() => {
    const map = new Map<string, ServiceNameCategoryItem[]>();
    for (const item of catalog) {
      if (item.productId == null) continue;
      const key = String(item.productId);
      const list = map.get(key) || [];
      list.push(item);
      map.set(key, list);
    }
    return map;
  }, [catalog]);

  const unlinkedCatalogItems = useMemo(
    () => catalog.filter((item) => item.productId == null),
    [catalog]
  );

  const sharedLoginPeersByUrl = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const item of catalog) {
      const key = normalizeLoginUrlKey(item.loginUrl);
      if (!key) continue;
      const list = map.get(key) || [];
      if (!list.includes(item.name)) list.push(item.name);
      map.set(key, list);
    }
    return map;
  }, [catalog]);

  const getSharedLoginPeers = useCallback(
    (loginUrl?: string | null, selfName?: string) => {
      const key = normalizeLoginUrlKey(loginUrl);
      if (!key) return [];
      const all = sharedLoginPeersByUrl.get(key) || [];
      return selfName ? all.filter((name) => name !== selfName) : all;
    },
    [sharedLoginPeersByUrl]
  );

  const start = (row: WarehousePackageRule) => {
    const autoCreateKey = Boolean(row.auto_create_key);
    setEdit(row);
    setForm({
      tagId: row.tag_id || "",
      enabled: autoCreateKey,
      autoCreateKey,
      slots: String(row.slots || 1),
      manageResource: row.amount != null,
      resourceKey: row.resource_key || "",
      unit: row.unit || "",
      amount: row.amount || "",
    });
  };

  const save = async () => {
    if (!edit) return;
    setBusy(true);
    setError("");
    try {
      await warehouseRequest(`/package-rules/${edit.package_id}`, "PUT", {
        ...form,
        enabled: form.autoCreateKey,
      });
      setEdit(null);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const updateRuleField = async (
    row: WarehousePackageRule,
    patch: { autoCreateKey?: boolean; tagId?: string }
  ) => {
    setSavingPackageId(row.package_id);
    setError("");
    const nextAutoCreateKey = patch.autoCreateKey ?? Boolean(row.auto_create_key);
    const nextTagId =
      patch.tagId !== undefined ? patch.tagId : String(row.tag_id || "");
    const selectedTag = nextTagId ? tagMap.get(String(nextTagId)) : undefined;
    const isTagChanged = patch.tagId !== undefined;
    const shouldInheritTagResource =
      isTagChanged && selectedTag?.kind === "resource";
    const manageResource = shouldInheritTagResource ? true : row.amount != null;
    const resourceKey = shouldInheritTagResource
      ? selectedTag.resource_key || "storage"
      : row.resource_key || "";
    const unit = shouldInheritTagResource
      ? selectedTag.unit || "GB"
      : row.unit || "";
    const amount = shouldInheritTagResource
      ? selectedTag.value != null
        ? String(Number(selectedTag.value))
        : ""
      : row.amount || "";
    try {
      await warehouseRequest(`/package-rules/${row.package_id}`, "PUT", {
        tagId: nextTagId,
        enabled: nextAutoCreateKey,
        autoCreateKey: nextAutoCreateKey,
        slots: String(row.slots || 1),
        manageResource,
        resourceKey,
        unit,
        amount,
      });
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSavingPackageId(null);
    }
  };

  const visible = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (!(catalogByProductId.get(String(r.product_id))?.length)) return false;
      if (keyword) {
        const tagName = tagMap.get(String(r.tag_id))?.name || "";
        const termsText = r.terms
          .map((t) => formatTermLabel(t.duration_value, t.duration_unit))
          .join(" ");
        const servicesText = (catalogByProductId.get(String(r.product_id)) || [])
          .map((s) => `${s.name} ${s.loginUrl || ""}`)
          .join(" ");
        const matchesText = `${r.product_name} ${r.package_name} ${tagName} ${termsText} ${servicesText}`
          .toLowerCase()
          .includes(keyword);
        if (!matchesText) return false;
      }
      if (statusFilter === "enabled" && !r.auto_create_key) return false;
      if (statusFilter === "disabled" && (r.auto_create_key || r.slots == null))
        return false;
      if (statusFilter === "unconfigured" && r.slots != null) return false;
      return true;
    });
  }, [rows, search, statusFilter, tagMap, catalogByProductId]);

  const visibleUnlinkedServices = useMemo(() => {
    if (statusFilter !== "all") return [];
    const keyword = search.trim().toLowerCase();
    return unlinkedCatalogItems.filter((item) => {
      if (!keyword) return true;
      return `${item.name} ${item.loginUrl || ""}`.toLowerCase().includes(keyword);
    });
  }, [unlinkedCatalogItems, search, statusFilter]);

  const productGroups = useMemo(() => {
    const map = new Map<
      string,
      { productId: string; productName: string; items: WarehousePackageRule[] }
    >();
    for (const row of visible) {
      const key = String(row.product_id);
      const group = map.get(key) || {
        productId: key,
        productName: row.product_name,
        items: [],
      };
      group.items.push(row);
      map.set(key, group);
    }
    return Array.from(map.values()).sort((a, b) =>
      a.productName.localeCompare(b.productName, "vi")
    );
  }, [visible]);

  const eligible = tags.filter(
    (t) => t.product_id == null || String(t.product_id) === String(edit?.product_id)
  );
  const resourceOptions = [
    ...new Map(
      eligible
        .filter((t) => t.kind === "resource")
        .map((t) => [
          `${t.resource_key}:${t.unit}`,
          {
            value: `${t.resource_key}:${t.unit}`,
            label: `${t.resource_key} (${t.unit})`,
            key: t.resource_key!,
            unit: t.unit!,
          },
        ])
    ).values(),
  ];

  // Active drawer resolution
  const activeProductGroup =
    activeDrawer?.kind === "product"
      ? productGroups.find((g) => g.productId === activeDrawer.productId) || null
      : null;
  const activeUnlinkedService =
    activeDrawer?.kind === "unlinked"
      ? unlinkedCatalogItems.find((s) => s.id === activeDrawer.serviceId) || null
      : null;
  const activeLinkedCatalog = activeProductGroup
    ? catalogByProductId.get(activeProductGroup.productId)?.[0] || null
    : null;
  const drawerServiceItem = activeUnlinkedService || activeLinkedCatalog;
  const drawerTitleName =
    activeProductGroup?.productName || activeUnlinkedService?.name || "";
  const drawerVisual = getCategoryBrandVisual(drawerTitleName);
  const drawerSharedPeers = getSharedLoginPeers(
    drawerServiceItem?.loginUrl,
    drawerServiceItem?.name
  );

  return (
    <section className="outer-shell-3d rounded-3xl p-4 sm:p-6 space-y-5">
      {/* Header & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-sky-400/12">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-white flex flex-wrap items-center gap-2">
            <span>Cấu Hình Dịch Vụ, Tag & Quy Tắc Gói</span>
            <span className="rounded-full bg-purple-500/15 border border-purple-400/30 px-2.5 py-0.5 text-[11px] font-semibold text-purple-200 tabular-nums">
              {catalog.length} dịch vụ
            </span>
            <span className="rounded-full bg-sky-500/15 border border-sky-400/30 px-2.5 py-0.5 text-[11px] font-semibold text-sky-200 tabular-nums">
              {visible.length} biến thể
            </span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Bấm vào dịch vụ để mở ngăn kéo cấu hình 3 tầng (Dịch vụ → Biến thể → Thời hạn), bật/tắt Tag & Auto Key
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/20 bg-white/[0.04] hover:bg-white/[0.08] px-3 py-2 text-xs font-semibold text-sky-200 cursor-pointer transition disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Tải lại</span>
          </button>
          {onCreateService && (
            <button
              type="button"
              onClick={onCreateService}
              className="btn-3d-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Thêm dịch vụ kho</span>
            </button>
          )}
        </div>
      </div>

      {/* Filter Bar M2 */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex-1 max-w-md">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Tìm dịch vụ, biến thể, tag hoặc thời hạn..."
          />
        </div>
        <SegmentedControl
          value={statusFilter}
          onChange={(v) => setStatusFilter(v as RuleStatusFilter)}
          options={[
            { value: "all", label: "Tất cả" },
            { value: "enabled", label: "Auto Key" },
            { value: "disabled", label: "Tắt Auto Key" },
            { value: "unconfigured", label: "Chưa cấu hình" },
          ]}
        />
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200"
        >
          {error}
        </div>
      )}

      {/* 3-Column 3D Service Cards Grid */}
      {loading ? (
        <div className="panel-3d rounded-2xl p-10 text-center text-xs text-slate-400">
          Đang tải danh mục cấu hình dịch vụ...
        </div>
      ) : visibleUnlinkedServices.length === 0 && productGroups.length === 0 ? (
        <div className="panel-3d rounded-2xl p-10 text-center text-xs text-slate-400">
          Không tìm thấy dịch vụ hoặc biến thể nào khớp bộ lọc.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {/* Unlinked services (e.g. Mail) */}
          {visibleUnlinkedServices.map((svc) => {
            const visual = getCategoryBrandVisual(svc.name);
            const sharedPeers = getSharedLoginPeers(svc.loginUrl, svc.name);
            const isSelected =
              activeDrawer?.kind === "unlinked" &&
              activeDrawer.serviceId === svc.id;
            return (
              <div
                key={`unlinked-${svc.id}`}
                onClick={() =>
                  setActiveDrawer({ kind: "unlinked", serviceId: svc.id })
                }
                className={`card-3d rounded-2xl p-4 sm:p-5 cursor-pointer space-y-3.5 relative overflow-hidden ${
                  isSelected ? "border-sky-400/55 ring-1 ring-sky-400/30" : ""
                }`}
              >
                <div
                  className={`absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r ${visual.hairlineClass}`}
                />
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`icon-3d-pedestal ${visual.pedestalClass} w-10 h-10 rounded-xl shrink-0 text-white text-xs font-extrabold`}
                  >
                    {visual.code}
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      DỊCH VỤ KHO
                    </div>
                    <div className="text-lg font-extrabold text-white leading-tight truncate">
                      {svc.name}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="sub-block-3d rounded-xl py-2 px-3 flex items-center justify-between">
                    <span className="text-[11px] text-slate-400">Tài khoản</span>
                    <span className="font-mono text-sm font-extrabold text-sky-300 tabular-nums">
                      {svc.totalAccounts ?? 0} TK
                    </span>
                  </div>
                  <div className="rounded-xl py-2 px-3 flex items-center justify-center bg-slate-900/50 border border-slate-700/70">
                    <span className="text-[11px] text-slate-400 truncate">
                      Chưa liên kết SP
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 min-h-[22px]">
                  {sharedPeers.length > 0 ? (
                    <span className="px-2 py-0.5 rounded-md bg-emerald-500/12 border border-emerald-400/30 text-emerald-300 text-[11px] font-semibold">
                      Chung phiên: {sharedPeers.join(", ")}
                    </span>
                  ) : svc.loginUrl ? (
                    <span className="font-mono text-[11px] text-slate-400 truncate">
                      {svc.loginUrl}
                    </span>
                  ) : (
                    <span className="text-[11px] text-slate-500">
                      Chưa có link đăng nhập
                    </span>
                  )}
                </div>
              </div>
            );
          })}

          {/* Linked product groups (e.g. Adobe, GoogleOne, Youtube) */}
          {productGroups.map((group) => {
            const visual = getCategoryBrandVisual(group.productName);
            const autoCount = group.items.filter((i) => i.auto_create_key).length;
            const linkedCatalog = catalogByProductId.get(group.productId)?.[0];
            const sharedPeers = getSharedLoginPeers(
              linkedCatalog?.loginUrl,
              linkedCatalog?.name
            );
            const usedTags = [
              ...new Set(
                group.items
                  .map((i) => tagMap.get(String(i.tag_id))?.name)
                  .filter(Boolean)
              ),
            ] as string[];
            const isSelected =
              activeDrawer?.kind === "product" &&
              activeDrawer.productId === group.productId;

            return (
              <div
                key={group.productId}
                onClick={() =>
                  setActiveDrawer({ kind: "product", productId: group.productId })
                }
                className={`card-3d rounded-2xl p-4 sm:p-5 cursor-pointer space-y-3.5 relative overflow-hidden ${
                  isSelected ? "border-sky-400/55 ring-1 ring-sky-400/30" : ""
                }`}
              >
                <div
                  className={`absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r ${visual.hairlineClass}`}
                />
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`icon-3d-pedestal ${visual.pedestalClass} w-10 h-10 rounded-xl shrink-0 text-white text-xs font-extrabold`}
                  >
                    {visual.code}
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      DỊCH VỤ
                    </div>
                    <div className="text-lg font-extrabold text-white leading-tight truncate">
                      {group.productName}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="sub-block-3d rounded-xl py-2 px-3 flex items-center justify-between">
                    <span className="text-[11px] text-slate-400">Biến thể</span>
                    <span className="font-mono text-sm font-extrabold text-white tabular-nums">
                      {group.items.length}
                    </span>
                  </div>
                  <div
                    className={`rounded-xl py-2 px-3 flex items-center justify-between ${
                      autoCount > 0
                        ? "bg-purple-500/[0.10] border border-purple-400/30"
                        : "sub-block-3d opacity-60"
                    }`}
                  >
                    <span
                      className={`text-[11px] ${
                        autoCount > 0 ? "text-purple-200" : "text-slate-400"
                      }`}
                    >
                      Auto Key
                    </span>
                    <span
                      className={`font-mono text-sm font-extrabold tabular-nums ${
                        autoCount > 0 ? "text-purple-300" : "text-slate-400"
                      }`}
                    >
                      {autoCount}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 min-h-[22px]">
                  {sharedPeers.length > 0 && (
                    <span className="px-2 py-0.5 rounded-md bg-emerald-500/12 border border-emerald-400/30 text-emerald-300 text-[11px] font-semibold">
                      Chung phiên: {sharedPeers.join(", ")}
                    </span>
                  )}
                  {usedTags.map((tagName) => (
                    <span
                      key={tagName}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-500/10 border border-sky-400/20 text-sky-200 text-[11px] font-medium"
                    >
                      <Tag className="w-2.5 h-2.5" />
                      {tagName}
                    </span>
                  ))}
                  {sharedPeers.length === 0 && usedTags.length === 0 && (
                    <span className="text-[11px] text-slate-500">
                      Chưa yêu cầu tag riêng
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* SlideOverDrawer: Service Config (Tier 2 Variants + 1-click Tag chips + Tier 3 Terms) */}
      <SlideOverDrawer
        isOpen={Boolean(activeDrawer && (activeProductGroup || activeUnlinkedService))}
        onClose={() => setActiveDrawer(null)}
        size="xl"
        icon={
          <div
            className={`icon-3d-pedestal ${drawerVisual.pedestalClass} w-9 h-9 rounded-xl shrink-0 text-white text-xs font-extrabold`}
          >
            {drawerVisual.code}
          </div>
        }
        title={`Cấu hình · ${drawerTitleName}`}
        subtitle={
          activeProductGroup
            ? `${activeProductGroup.items.length} biến thể • ${
                activeProductGroup.items.filter((i) => i.auto_create_key).length
              } tự tạo key`
            : `${activeUnlinkedService?.totalAccounts ?? 0} tài khoản • Chưa liên kết sản phẩm`
        }
        headerActions={
          drawerServiceItem ? (
            <div className="inline-flex items-center gap-1.5">
              {onManageTags && (
                <button
                  type="button"
                  onClick={() => onManageTags(drawerServiceItem)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-amber-500/12 hover:bg-amber-500/20 text-amber-300 border border-amber-400/30 transition cursor-pointer"
                >
                  <Tag className="w-3.5 h-3.5" />
                  <span>Tag</span>
                </button>
              )}
              {onEditService && (
                <button
                  type="button"
                  onClick={() => onEditService(drawerServiceItem)}
                  title={`Sửa dịch vụ ${drawerServiceItem.name}`}
                  className="p-2 rounded-xl text-slate-300 hover:text-sky-300 bg-white/[0.05] hover:bg-sky-500/15 border border-white/10 transition cursor-pointer"
                >
                  <Edit2 className="w-4 h-4" />
                </button>
              )}
              {onDeleteService && (
                <button
                  type="button"
                  onClick={() => onDeleteService(drawerServiceItem)}
                  title={`Xóa dịch vụ ${drawerServiceItem.name}`}
                  className="p-2 rounded-xl text-slate-300 hover:text-rose-300 bg-white/[0.05] hover:bg-rose-500/15 border border-white/10 transition cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          ) : undefined
        }
      >
        {/* Login URL & Shared Session bar */}
        <div className="sub-block-3d rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="min-w-0 flex items-center gap-1.5 truncate">
            <span className="text-slate-400 shrink-0">Link đăng nhập:</span>
            {drawerServiceItem?.loginUrl ? (
              <a
                href={drawerServiceItem.loginUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-mono text-sky-300 hover:underline truncate inline-flex items-center gap-1"
              >
                <span className="truncate">{drawerServiceItem.loginUrl}</span>
                <ExternalLink className="w-3 h-3 shrink-0" />
              </a>
            ) : (
              <span className="text-slate-500 italic">Chưa cấu hình</span>
            )}
          </div>
          {drawerSharedPeers.length > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-[11px] font-semibold">
              Chung phiên: {drawerSharedPeers.join(", ")}
            </span>
          )}
        </div>

        {activeUnlinkedService ? (
          <div className="sub-block-3d rounded-2xl p-6 text-center space-y-2">
            <div className="text-xs font-bold text-slate-200">
              Dịch vụ chưa liên kết sản phẩm ({activeUnlinkedService.totalAccounts ?? 0} TK trong kho)
            </div>
            <p className="text-xs text-slate-400">
              Bấm nút <strong>Sửa</strong> ở góc trên để liên kết sản phẩm hoặc cập nhật link đăng nhập.
            </p>
          </div>
        ) : activeProductGroup ? (
          <div className="space-y-2.5">
            {activeProductGroup.items.map((row) => {
              const pkgKey = String(row.package_id);
              const isExpanded = Boolean(expandedPackages[pkgKey]);
              const isSaving = savingPackageId === row.package_id;
              const sortedTerms = sortTerms(row.terms || []);
              const rowEligibleTags = tags.filter(
                (t) =>
                  t.product_id == null ||
                  String(t.product_id) === String(row.product_id)
              );

              return (
                <div
                  key={row.package_id}
                  className={`sub-block-3d rounded-xl overflow-hidden transition ${
                    isExpanded ? "border-sky-400/35" : ""
                  }`}
                >
                  {/* Tier 2: Variant Card */}
                  <div className="p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedPackages((prev) => ({
                            ...prev,
                            [pkgKey]: !prev[pkgKey],
                          }))
                        }
                        className="flex items-center gap-2 min-w-0 text-left cursor-pointer group"
                      >
                        <span className="w-5 h-5 rounded-md bg-[#091120] border border-sky-400/20 text-sky-300 inline-flex items-center justify-center shrink-0">
                          {isExpanded ? (
                            <ChevronDown className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5" />
                          )}
                        </span>
                        <span className="font-bold text-white group-hover:text-sky-200 text-xs truncate">
                          {row.package_name}
                        </span>
                        <span className="shrink-0 px-2 py-0.5 rounded-md bg-[#091120] border border-slate-700/80 text-slate-300 text-[10px] font-mono">
                          {sortedTerms.length} thời hạn
                        </span>
                      </button>

                      <div className="inline-flex items-center gap-2.5 shrink-0">
                        <ToggleSwitch
                          checked={Boolean(row.auto_create_key)}
                          disabled={isSaving}
                          onChange={(checked) =>
                            void updateRuleField(row, { autoCreateKey: checked })
                          }
                          label="Auto Key"
                          variant="indigo"
                          size="sm"
                        />
                        <button
                          type="button"
                          onClick={() => start(row)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-purple-500/15 hover:bg-purple-500/25 text-purple-200 border border-purple-400/35 transition cursor-pointer"
                        >
                          <SlidersHorizontal className="w-3 h-3" />
                          <span>Cấu hình</span>
                        </button>
                      </div>
                    </div>

                    {/* 1-click Tag Toggle Chips + Slot/Resource */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] text-slate-400 mr-0.5">
                          Tag:
                        </span>
                        {rowEligibleTags.map((t) => {
                          const isActive = String(row.tag_id || "") === String(t.id);
                          const label =
                            t.kind === "resource" && t.value != null
                              ? `${t.name} (${Number(t.value)} ${t.unit})`
                              : t.name;
                          return (
                            <button
                              key={t.id}
                              type="button"
                              disabled={isSaving}
                              onClick={() =>
                                void updateRuleField(row, {
                                  tagId: isActive ? "" : String(t.id),
                                })
                              }
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer disabled:opacity-50 ${
                                isActive
                                  ? "bg-sky-500/20 text-sky-100 border-sky-400/50 shadow-[inset_0_1px_0_rgba(125,211,252,0.28)]"
                                  : "bg-[#091120] text-slate-400 border-slate-700/80 hover:border-sky-400/30 hover:text-slate-200"
                              }`}
                            >
                              {isActive ? (
                                <Check className="w-3 h-3 text-sky-300" />
                              ) : (
                                <Plus className="w-3 h-3 opacity-70" />
                              )}
                              <span>{label}</span>
                            </button>
                          );
                        })}
                        {!row.tag_id && (
                          <span className="text-[10px] italic text-slate-500 ml-1">
                            Không yêu cầu riêng
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2.5 text-[11px]">
                        <span className="font-mono text-slate-200">
                          {row.slots || 1} slot/đơn
                        </span>
                        <span className="text-slate-600">•</span>
                        <span
                          className={
                            row.amount != null
                              ? "text-sky-300 font-semibold"
                              : "text-slate-500"
                          }
                        >
                          {row.amount != null
                            ? `${row.amount} ${row.unit}`
                            : "Không tính tài nguyên"}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Tier 3: Expandable Terms */}
                  {isExpanded && sortedTerms.length > 0 && (
                    <div className="px-3.5 py-2.5 bg-[#060b15]/95 border-t border-sky-400/12 space-y-1.5">
                      {sortedTerms.map((term) => (
                        <div
                          key={term.id}
                          className="flex items-center justify-between gap-2 pl-3 border-l-2 border-sky-400/30 py-1 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <Clock className="w-3 h-3 text-sky-400/80 shrink-0" />
                            <span className="font-semibold text-slate-100 whitespace-nowrap">
                              {formatTermLabel(
                                term.duration_value,
                                term.duration_unit
                              )}
                            </span>
                            <span className="text-[11px] text-slate-400 truncate">
                              Kế thừa gói cha
                            </span>
                          </div>
                          <div className="flex items-center gap-3 shrink-0 font-mono text-[11px]">
                            <span className="text-slate-300">
                              {row.slots || 1} slot
                            </span>
                            <span className="text-slate-500">
                              {row.amount != null
                                ? `${row.amount} ${row.unit}`
                                : "—"}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : null}
      </SlideOverDrawer>

      {/* Detailed Rule Edit Modal */}
      <BaseModal
        isOpen={!!edit}
        onClose={() => setEdit(null)}
        title={`Cấu hình ${edit?.package_name || ""}`}
        footer={
          <button
            type="button"
            disabled={busy}
            onClick={() => void save()}
            className="btn-3d-primary rounded-xl px-4 py-2 text-xs disabled:opacity-50 cursor-pointer"
          >
            Lưu cấu hình
          </button>
        }
      >
        <div className="space-y-4 text-sm text-slate-200">
          <ToggleSwitch
            checked={form.autoCreateKey}
            onChange={(autoCreateKey) =>
              setForm({ ...form, autoCreateKey, enabled: autoCreateKey })
            }
            label="Tự tạo key cho đơn"
            description="Bật nếu sản phẩm tự tạo key từ kho theo NCC Mavryk. Tắt nếu chỉ match slot theo đơn hàng."
          />
          <label className="block space-y-1">
            <span className="text-xs text-slate-300">Dịch vụ yêu cầu</span>
            <CustomSelect
              ariaLabel="Dịch vụ yêu cầu"
              value={form.tagId}
              onChange={(tagId) => {
                const selectedTag = tagId ? tagMap.get(String(tagId)) : undefined;
                if (selectedTag?.kind === "resource") {
                  setForm({
                    ...form,
                    tagId,
                    manageResource: true,
                    resourceKey: selectedTag.resource_key || "storage",
                    unit: selectedTag.unit || "GB",
                    amount:
                      selectedTag.value != null
                        ? String(Number(selectedTag.value))
                        : "",
                  });
                } else {
                  setForm({ ...form, tagId });
                }
              }}
              options={[
                { value: "", label: "Không yêu cầu dịch vụ riêng" },
                ...eligible.map((t) => ({
                  value: String(t.id),
                  label:
                    t.kind === "resource" && t.value != null
                      ? `${t.name} (${Number(t.value)} ${t.unit})`
                      : t.name,
                })),
              ]}
            />
            <p className="text-xs text-slate-400">
              Kiểm tra khả năng cung cấp như Pro/Plus. Nguồn do tài khoản trong slot của đơn quyết định.
            </p>
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-slate-300">Slot mỗi đơn</span>
            <input
              type="number"
              min="1"
              step="1"
              value={form.slots}
              onChange={(e) => setForm({ ...form, slots: e.target.value })}
              className="input-m2 w-full rounded-xl p-2 text-white"
            />
          </label>
          <ToggleSwitch
            checked={form.manageResource}
            onChange={(manageResource) => setForm({ ...form, manageResource })}
            label="Tính tài nguyên mỗi đơn"
          />
          {form.manageResource && (
            <>
              <CustomSelect
                ariaLabel="Tài nguyên và đơn vị"
                value={`${form.resourceKey}:${form.unit}`}
                onChange={(v) => {
                  const option = resourceOptions.find((o) => o.value === v);
                  if (option) {
                    setForm({
                      ...form,
                      resourceKey: option.key,
                      unit: option.unit,
                    });
                  }
                }}
                options={resourceOptions}
              />
              <label className="block space-y-1">
                <span className="text-xs text-slate-300">
                  Lượng tài nguyên mỗi đơn
                </span>
                <input
                  type="number"
                  min="0"
                  step="0.001"
                  value={form.amount}
                  onChange={(e) => setForm({ ...form, amount: e.target.value })}
                  className="input-m2 w-full rounded-xl p-2 text-white"
                />
              </label>
            </>
          )}
          {error && (
            <p role="alert" className="text-rose-300 text-xs">
              {error}
            </p>
          )}
        </div>
      </BaseModal>
    </section>
  );
}
