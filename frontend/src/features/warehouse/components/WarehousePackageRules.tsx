import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Clock,
  Edit2,
  ExternalLink,
  Layers,
  Package,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import { BaseModal, CustomSelect, ToggleSwitch } from "@/shared/components";
import { warehouseRequest, WarehousePackageRule, WarehouseTag } from "../api/warehouseResources";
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
  const candidate = /^[a-z][a-z\d+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed.href;
  } catch {
    return null;
  }
}

function sortTerms(terms: WarehousePackageRule["terms"]) {
  const unitWeight = (u: string) => (u === "day" ? 1 : u === "month" ? 30 : u === "year" ? 365 : 1);
  return [...terms].sort(
    (a, b) => a.duration_value * unitWeight(a.duration_unit) - b.duration_value * unitWeight(b.duration_unit)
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
  const [savingPackageId, setSavingPackageId] = useState<string | number | null>(null);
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

  const [expandedProducts, setExpandedProducts] = useState<Record<string, boolean>>({});
  const [expandedPackages, setExpandedPackages] = useState<Record<string, boolean>>({});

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
    const nextTagId = patch.tagId !== undefined ? patch.tagId : String(row.tag_id || "");
    const selectedTag = nextTagId ? tagMap.get(String(nextTagId)) : undefined;
    const isTagChanged = patch.tagId !== undefined;
    const shouldInheritTagResource = isTagChanged && selectedTag?.kind === "resource";
    const manageResource = shouldInheritTagResource ? true : row.amount != null;
    const resourceKey = shouldInheritTagResource
      ? selectedTag.resource_key || "storage"
      : row.resource_key || "";
    const unit = shouldInheritTagResource ? selectedTag.unit || "GB" : row.unit || "";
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

  const visible = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (!(catalogByProductId.get(String(r.product_id))?.length)) return false;
      if (keyword) {
        const tagName = tagMap.get(String(r.tag_id))?.name || "";
        const termsText = r.terms.map((t) => formatTermLabel(t.duration_value, t.duration_unit)).join(" ");
        const servicesText = (catalogByProductId.get(String(r.product_id)) || [])
          .map((s) => `${s.name} ${s.loginUrl || ""}`)
          .join(" ");
        const matchesText = `${r.product_name} ${r.package_name} ${tagName} ${termsText} ${servicesText}`
          .toLowerCase()
          .includes(keyword);
        if (!matchesText) return false;
      }
      if (statusFilter === "enabled" && !r.auto_create_key) return false;
      if (statusFilter === "disabled" && (r.auto_create_key || r.slots == null)) return false;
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
    const map = new Map<string, { productId: string; productName: string; items: WarehousePackageRule[] }>();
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
    // Ưu tiên sản phẩm đã có dịch vụ kho lên trên
    return Array.from(map.values()).sort((a, b) => {
      const hasA = (catalogByProductId.get(a.productId)?.length || 0) > 0 ? 0 : 1;
      const hasB = (catalogByProductId.get(b.productId)?.length || 0) > 0 ? 0 : 1;
      if (hasA !== hasB) return hasA - hasB;
      return a.productName.localeCompare(b.productName, "vi");
    });
  }, [visible, catalogByProductId]);

  const allProductsExpanded =
    productGroups.length > 0 && productGroups.every((g) => Boolean(expandedProducts[g.productId]));

  const toggleAllLevels = () => {
    if (allProductsExpanded) {
      setExpandedProducts({});
      setExpandedPackages({});
      return;
    }
    const nextProds: Record<string, boolean> = {};
    const nextPkgs: Record<string, boolean> = {};
    for (const g of productGroups) {
      nextProds[g.productId] = true;
      for (const item of g.items) {
        if (item.terms.length > 0) {
          nextPkgs[String(item.package_id)] = true;
        }
      }
    }
    setExpandedProducts(nextProds);
    setExpandedPackages(nextPkgs);
  };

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

  return (
    <section className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/60 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-bold text-white flex flex-wrap items-center gap-2">
            <span>Cấu hình dịch vụ kho & cấp hàng theo gói</span>
            <span className="rounded-full bg-purple-500/15 border border-purple-500/30 px-2.5 py-0.5 text-[11px] font-semibold text-purple-300 tabular-nums">
              {catalog.length} dịch vụ kho
            </span>
            <span className="rounded-full bg-cyan-500/15 border border-cyan-500/30 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-300 tabular-nums">
              {productGroups.length} sản phẩm · {visible.length} gói
            </span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Phân tầng 3 cấp: Cấp 1 (Sản phẩm & Dịch vụ kho) → Cấp 2 (Gói sản phẩm) → Cấp 3 (Thời hạn)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onCreateService && (
            <button
              type="button"
              onClick={onCreateService}
              className="inline-flex items-center gap-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer transition-colors shadow-lg shadow-purple-600/20"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Thêm dịch vụ kho</span>
            </button>
          )}
          {productGroups.length > 0 && (
            <button
              type="button"
              onClick={toggleAllLevels}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 hover:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 cursor-pointer transition-colors"
            >
              {allProductsExpanded ? (
                <>
                  <ChevronsDownUp className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Thu gọn tất cả</span>
                </>
              ) : (
                <>
                  <ChevronsUpDown className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Mở tất cả</span>
                </>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 hover:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-cyan-300 cursor-pointer transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Tải lại</span>
          </button>
        </div>
      </div>

      {/* Thanh tìm kiếm & lọc */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            aria-label="Tìm sản phẩm hoặc gói"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm theo sản phẩm, dịch vụ kho, gói, tag hoặc thời hạn..."
            className="w-full rounded-xl border border-slate-800 bg-slate-950/70 pl-10 pr-9 py-2.5 text-xs sm:text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="min-w-[215px]">
          <CustomSelect
            ariaLabel="Lọc trạng thái cấu hình"
            size="sm"
            accent="cyan"
            searchable={false}
            value={statusFilter}
            onChange={(v) => setStatusFilter(v as RuleStatusFilter)}
            className="bg-slate-950/70 border-slate-800"
            options={[
              { value: "all", label: "Tất cả trạng thái" },
              { value: "enabled", label: "Tự tạo key" },
              { value: "disabled", label: "Match slot" },
              { value: "unconfigured", label: "Chưa cấu hình định mức" },
            ]}
          />
        </div>
      </div>

      {error && (
        <p role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs sm:text-sm text-rose-300">
          {error}
        </p>
      )}

      {/* BẢNG PHÂN TẦNG 3 CẤP */}
      <div className="rounded-2xl border border-slate-800/90 bg-slate-950/40 overflow-hidden">
        {loading ? (
          <div className="py-12 flex items-center justify-center gap-2.5 text-sm text-slate-400">
            <div className="w-5 h-5 border-2 border-cyan-500 border-t-transparent rounded-full animate-spin" />
            <span>Đang tải cấu hình...</span>
          </div>
        ) : productGroups.length === 0 && visibleUnlinkedServices.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-400">
            Không tìm thấy sản phẩm hoặc dịch vụ nào phù hợp.
          </div>
        ) : (
          <div className="overflow-x-auto custom-scrollbar">
            <table className="w-full min-w-[980px] border-collapse text-left text-xs">
              <thead>
                <tr className="bg-slate-950/90 border-b border-slate-800 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  <th className="py-3 px-3 w-10"></th>
                  <th className="py-3 px-4">Sản phẩm / Gói / Thời hạn</th>
                  <th className="py-3 px-4">Dịch vụ kho & Trạng thái</th>
                  <th className="py-3 px-4">Dịch vụ yêu cầu</th>
                  <th className="py-3 px-4 text-center">Slot / đơn</th>
                  <th className="py-3 px-4">Tài nguyên</th>
                  <th className="py-3 px-4 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {/* Các dịch vụ kho chưa gắn với sản phẩm nào (VD: Mail) */}
                {visibleUnlinkedServices.map((srv) => (
                  <tr key={`unlinked-${srv.id}`} className="bg-slate-900/50 hover:bg-slate-900/80 transition-colors">
                    <td className="py-3 px-3 text-center text-slate-600">—</td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <div className="p-1.5 rounded-lg bg-purple-500/10 border border-purple-500/25 text-purple-300 shrink-0">
                          <Package className="w-4 h-4" />
                        </div>
                        <span className="text-sm font-bold text-white">{srv.name}</span>
                        <span className="rounded-md bg-slate-800 border border-slate-700 px-2 py-0.5 text-[10px] text-slate-400">
                          Chưa liên kết sản phẩm
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="rounded-md bg-slate-800 border border-slate-700 px-2 py-0.5 text-[11px] font-semibold text-slate-200 tabular-nums">
                          {srv.totalAccounts ?? srv.totalSlots ?? 0} TK
                        </span>
                        {srv.loginUrl && (
                          <a
                            href={srv.loginUrl.startsWith("http") ? srv.loginUrl : `https://${srv.loginUrl}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] text-cyan-300 hover:underline max-w-[180px] truncate"
                            title={srv.loginUrl}
                          >
                            <ExternalLink className="w-3 h-3 shrink-0" />
                            <span className="truncate">{srv.loginUrl}</span>
                          </a>
                        )}
                        {(() => {
                          const peers = getSharedLoginPeers(srv.loginUrl, srv.name);
                          return peers.length > 0 ? (
                            <span
                              className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-semibold text-emerald-300"
                              title={`Tự động dùng chung phiên đăng nhập với: ${peers.join(", ")}`}
                            >
                              Chung phiên: {peers.join(", ")}
                            </span>
                          ) : null;
                        })()}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-slate-500">—</td>
                    <td className="py-3 px-4 text-center text-slate-500">—</td>
                    <td className="py-3 px-4 text-slate-500">—</td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {onManageTags && (
                          <button
                            type="button"
                            onClick={() => onManageTags(srv)}
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/20 px-2 py-1 text-[11px] font-semibold text-amber-200 cursor-pointer"
                          >
                            <Tag className="w-3 h-3" />
                            <span>Tag</span>
                          </button>
                        )}
                        {onEditService && (
                          <button
                            type="button"
                            onClick={() => onEditService(srv)}
                            className="inline-flex items-center gap-1 rounded-lg border border-purple-500/30 bg-purple-500/10 hover:bg-purple-500/20 px-2 py-1 text-[11px] font-semibold text-purple-200 cursor-pointer"
                          >
                            <Edit2 className="w-3 h-3" />
                            <span>Sửa</span>
                          </button>
                        )}
                        {onDeleteService && (
                          <button
                            type="button"
                            onClick={() => onDeleteService(srv)}
                            className="p-1.5 rounded-lg border border-rose-500/30 text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                            title="Xóa dịch vụ kho"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}

                {productGroups.map((group) => {
                  const isProdOpen = Boolean(expandedProducts[group.productId]) || Boolean(search.trim());
                  const autoKeyCount = group.items.filter((i) => i.auto_create_key).length;
                  const unconfiguredCount = group.items.filter((i) => i.slots == null).length;
                  const linkedServices = catalogByProductId.get(group.productId) || [];
                  const primaryService = linkedServices[0] || null;

                  return (
                    <React.Fragment key={group.productId}>
                      {/* CẤP 1: SẢN PHẨM & DỊCH VỤ KHO */}
                      <tr
                        onClick={() =>
                          setExpandedProducts((prev) => ({
                            ...prev,
                            [group.productId]: !prev[group.productId],
                          }))
                        }
                        className={`cursor-pointer transition-colors ${
                          isProdOpen ? "bg-slate-900/90" : "hover:bg-slate-900/50"
                        }`}
                      >
                        <td className="py-3 px-3 text-center">
                          <button
                            type="button"
                            aria-label={isProdOpen ? "Thu gọn sản phẩm" : "Mở rộng sản phẩm"}
                            className={`p-1 rounded-md transition-colors cursor-pointer ${
                              isProdOpen
                                ? "bg-cyan-500/20 text-cyan-300"
                                : "text-slate-400 hover:text-white hover:bg-slate-800"
                            }`}
                          >
                            {isProdOpen ? (
                              <ChevronDown className="w-4 h-4" />
                            ) : (
                              <ChevronRight className="w-4 h-4" />
                            )}
                          </button>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2.5 flex-wrap">
                            <div className="p-1.5 rounded-lg bg-indigo-500/10 border border-indigo-500/25 text-indigo-300 shrink-0">
                              <Package className="w-4 h-4" />
                            </div>
                            <span className="text-sm font-bold text-white">{group.productName}</span>
                            <span className="rounded-md bg-slate-800 border border-slate-700 px-2 py-0.5 text-[11px] font-semibold text-slate-300 tabular-nums">
                              {group.items.length} gói
                            </span>
                            {linkedServices.length > 1 && (
                              <span className="rounded-md bg-purple-500/15 border border-purple-500/30 px-2 py-0.5 text-[10px] font-semibold text-purple-200">
                                {linkedServices.length} dịch vụ kho
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4" onClick={(e) => e.stopPropagation()}>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {autoKeyCount > 0 && (
                              <span className="rounded-full bg-purple-500/15 border border-purple-500/30 px-2 py-0.5 text-[10px] font-semibold text-purple-200 tabular-nums">
                                {autoKeyCount} tự tạo key
                              </span>
                            )}
                            {unconfiguredCount > 0 && (
                              <span className="rounded-full bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 text-[10px] font-semibold text-amber-300 tabular-nums">
                                {unconfiguredCount} chưa cấu hình
                              </span>
                            )}
                            {primaryService?.loginUrl && (
                              <a
                                href={
                                  primaryService.loginUrl.startsWith("http")
                                    ? primaryService.loginUrl
                                    : `https://${primaryService.loginUrl}`
                                }
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-[11px] text-cyan-300 hover:underline max-w-[180px] truncate"
                                title={primaryService.loginUrl}
                              >
                                <ExternalLink className="w-3 h-3 shrink-0" />
                                <span className="truncate">{primaryService.loginUrl}</span>
                              </a>
                            )}
                            {(() => {
                              const peers = getSharedLoginPeers(primaryService?.loginUrl, primaryService?.name);
                              return peers.length > 0 ? (
                                <span
                                  className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-semibold text-emerald-300"
                                  title={`Tự động dùng chung phiên đăng nhập với: ${peers.join(", ")}`}
                                >
                                  Chung phiên: {peers.join(", ")}
                                </span>
                              ) : null;
                            })()}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-slate-500">—</td>
                        <td className="py-3 px-4 text-center text-slate-500">—</td>
                        <td className="py-3 px-4 text-slate-500">—</td>
                        <td className="py-3 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                          {primaryService ? (
                            <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              {onManageTags && (
                                <button
                                  type="button"
                                  onClick={() => onManageTags(primaryService)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/20 px-2 py-1 text-[11px] font-semibold text-amber-200 cursor-pointer"
                                  title={`Quản lý tag cho ${primaryService.name}`}
                                >
                                  <Tag className="w-3 h-3" />
                                  <span>Tag</span>
                                </button>
                              )}
                              {onEditService && (
                                <button
                                  type="button"
                                  onClick={() => onEditService(primaryService)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-purple-500/30 bg-purple-500/10 hover:bg-purple-500/20 px-2 py-1 text-[11px] font-semibold text-purple-200 cursor-pointer"
                                  title={`Sửa dịch vụ ${primaryService.name}`}
                                >
                                  <Edit2 className="w-3 h-3" />
                                  <span>Sửa</span>
                                </button>
                              )}
                              {onDeleteService && (
                                <button
                                  type="button"
                                  onClick={() => onDeleteService(primaryService)}
                                  className="p-1.5 rounded-lg border border-rose-500/30 text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                                  title={`Xóa dịch vụ ${primaryService.name}`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          ) : null}
                        </td>
                      </tr>

                      {/* Nếu sản phẩm có từ 2 dịch vụ kho trở lên (VD: Youtube & Youtube Premium), hiện thanh thao tác nhanh cho các dịch vụ phụ */}
                      {isProdOpen && linkedServices.length > 1 && (
                        <tr className="bg-slate-900/40">
                          <td className="py-2 px-3"></td>
                          <td colSpan={6} className="py-2 px-4 pl-9">
                            <div className="flex flex-wrap items-center gap-2 border-l-2 border-purple-500/40 pl-3">
                              <span className="text-[11px] text-slate-400">Dịch vụ kho liên kết:</span>
                              {linkedServices.map((srv) => (
                                <div
                                  key={srv.id}
                                  className="inline-flex items-center gap-2 rounded-lg border border-slate-700/80 bg-slate-950/70 px-2.5 py-1 text-[11px]"
                                >
                                  <span className="font-semibold text-white">{srv.name}</span>
                                  <span className="text-slate-400">
                                    ({srv.totalAccounts ?? srv.totalSlots ?? 0} TK)
                                  </span>
                                  {onManageTags && (
                                    <button
                                      type="button"
                                      onClick={() => onManageTags(srv)}
                                      className="text-amber-200 hover:underline cursor-pointer"
                                    >
                                      Tag
                                    </button>
                                  )}
                                  {onEditService && (
                                    <button
                                      type="button"
                                      onClick={() => onEditService(srv)}
                                      className="text-purple-300 hover:underline cursor-pointer"
                                    >
                                      Sửa
                                    </button>
                                  )}
                                  {onDeleteService && (
                                    <button
                                      type="button"
                                      onClick={() => onDeleteService(srv)}
                                      className="text-rose-300 hover:underline cursor-pointer"
                                    >
                                      Xóa
                                    </button>
                                  )}
                                </div>
                              ))}
                            </div>
                          </td>
                        </tr>
                      )}

                      {/* CẤP 2: GÓI SẢN PHẨM */}
                      {isProdOpen &&
                        group.items.map((row) => {
                          const pkgKey = String(row.package_id);
                          const hasTerms = row.terms.length > 0;
                          const isPkgOpen = Boolean(expandedPackages[pkgKey]);
                          const matchedTag = row.tag_id ? tagMap.get(String(row.tag_id)) : undefined;
                          const sortedTerms = sortTerms(row.terms);
                          const serviceTagOptions = [
                            { value: "", label: "Không yêu cầu dịch vụ riêng" },
                            ...tags
                              .filter(
                                (t) =>
                                  t.product_id == null || String(t.product_id) === String(row.product_id)
                              )
                              .map((t) => ({
                                value: String(t.id),
                                label:
                                  t.kind === "resource" && t.value != null
                                    ? `${t.name} (${Number(t.value)} ${t.unit})`
                                    : t.name,
                              })),
                          ];

                          return (
                            <React.Fragment key={pkgKey}>
                              <tr
                                onClick={() =>
                                  hasTerms &&
                                  setExpandedPackages((prev) => ({
                                    ...prev,
                                    [pkgKey]: !prev[pkgKey],
                                  }))
                                }
                                className={`bg-slate-950/55 transition-colors ${
                                  hasTerms ? "cursor-pointer hover:bg-slate-900/70" : ""
                                }`}
                              >
                                <td className="py-2.5 px-3"></td>
                                <td className="py-2.5 px-4 pl-9">
                                  <div className="flex items-center gap-2 border-l-2 border-cyan-500/35 pl-3">
                                    {hasTerms ? (
                                      <button
                                        type="button"
                                        aria-label={isPkgOpen ? "Thu gọn thời hạn" : "Mở rộng thời hạn"}
                                        className={`p-0.5 rounded transition-colors cursor-pointer ${
                                          isPkgOpen
                                            ? "bg-cyan-500/20 text-cyan-300"
                                            : "text-slate-400 hover:text-white"
                                        }`}
                                      >
                                        {isPkgOpen ? (
                                          <ChevronDown className="w-3.5 h-3.5" />
                                        ) : (
                                          <ChevronRight className="w-3.5 h-3.5" />
                                        )}
                                      </button>
                                    ) : (
                                      <Layers className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                                    )}
                                    <span className="font-semibold text-slate-100">
                                      {row.package_name}
                                    </span>
                                    <span className="rounded bg-slate-800/90 border border-slate-700/80 px-1.5 py-0.5 text-[10px] text-slate-300 tabular-nums">
                                      {hasTerms ? `${row.terms.length} thời hạn` : "Chưa có thời hạn"}
                                    </span>
                                  </div>
                                </td>

                                <td className="py-2.5 px-4" onClick={(e) => e.stopPropagation()}>
                                  <ToggleSwitch
                                    size="sm"
                                    variant="purple"
                                    checked={Boolean(row.auto_create_key)}
                                    disabled={savingPackageId === row.package_id}
                                    onChange={(checked) => void updateRuleField(row, { autoCreateKey: checked })}
                                    title={row.auto_create_key ? "Đang bật tự tạo key" : "Đang tắt tự tạo key"}
                                    label={
                                      row.auto_create_key ? (
                                        <span className="text-[11px] font-semibold text-purple-200">
                                          Tự tạo key
                                        </span>
                                      ) : row.slots == null ? (
                                        <span className="text-[11px] font-semibold text-amber-300">
                                          Chưa cấu hình
                                        </span>
                                      ) : undefined
                                    }
                                  />
                                </td>

                                <td className="py-2.5 px-4" onClick={(e) => e.stopPropagation()}>
                                  <CustomSelect
                                    value={row.tag_id ? String(row.tag_id) : ""}
                                    onChange={(tagId) => void updateRuleField(row, { tagId })}
                                    disabled={savingPackageId === row.package_id}
                                    size="sm"
                                    accent="cyan"
                                    searchable={false}
                                    ariaLabel={`Chọn dịch vụ yêu cầu cho ${row.package_name}`}
                                    leadingIcon={<Tag className="w-3.5 h-3.5 text-cyan-400" />}
                                    className="w-full max-w-[220px] bg-slate-950/70 border-slate-800"
                                    options={serviceTagOptions}
                                  />
                                </td>

                                <td className="py-2.5 px-4 text-center text-slate-300 tabular-nums">
                                  {row.slots || 1} slot/đơn
                                </td>

                                <td className="py-2.5 px-4">
                                  {row.amount != null ? (
                                    <span className="rounded-lg bg-indigo-500/15 border border-indigo-500/30 px-2 py-0.5 text-[11px] font-semibold text-indigo-200 tabular-nums">
                                      {row.amount} {row.unit}/đơn
                                    </span>
                                  ) : (
                                    <span className="text-slate-500">Không tính tài nguyên</span>
                                  )}
                                </td>

                                <td
                                  className="py-2.5 px-4 text-right"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <button
                                    type="button"
                                    onClick={() => start(row)}
                                    className="inline-flex items-center gap-1.5 rounded-lg border border-purple-500/40 bg-purple-500/10 hover:bg-purple-500/20 px-2.5 py-1 text-xs font-semibold text-purple-200 cursor-pointer transition-colors"
                                  >
                                    <SlidersHorizontal className="w-3 h-3" />
                                    <span>Cấu hình</span>
                                  </button>
                                </td>
                              </tr>

                              {/* CẤP 3: THỜI HẠN */}
                              {isPkgOpen &&
                                sortedTerms.map((term) => (
                                  <tr
                                    key={term.id}
                                    className="bg-slate-950/85 hover:bg-slate-900/60 transition-colors"
                                  >
                                    <td className="py-2 px-3"></td>
                                    <td className="py-2 px-4 pl-16">
                                      <div className="flex items-center gap-2 border-l border-slate-700/80 pl-3 text-slate-300">
                                        <Clock className="w-3 h-3 text-slate-500 shrink-0" />
                                        <span className="font-medium">
                                          {formatTermLabel(term.duration_value, term.duration_unit)}
                                        </span>
                                      </div>
                                    </td>
                                    <td className="py-2 px-4 text-[11px] text-slate-500">
                                      Kế thừa gói cha
                                    </td>
                                    <td className="py-2 px-4 text-[11px] text-slate-400">
                                      {matchedTag ? matchedTag.name : "—"}
                                    </td>
                                    <td className="py-2 px-4 text-center text-[11px] text-slate-400 tabular-nums">
                                      {row.slots || 1} slot
                                    </td>
                                    <td className="py-2 px-4 text-[11px] text-slate-400">
                                      {row.amount != null ? `${row.amount} ${row.unit}` : "—"}
                                    </td>
                                    <td className="py-2 px-4"></td>
                                  </tr>
                                ))}
                            </React.Fragment>
                          );
                        })}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <BaseModal
        isOpen={!!edit}
        onClose={() => setEdit(null)}
        title={`Cấu hình ${edit?.package_name || ""}`}
        footer={
          <button
            type="button"
            disabled={busy}
            onClick={save}
            className="rounded-lg bg-cyan-600 hover:bg-cyan-500 px-4 py-2 text-white font-semibold disabled:opacity-50 cursor-pointer"
          >
            Lưu cấu hình
          </button>
        }
      >
        <div className="space-y-4 text-sm text-slate-200">
          <ToggleSwitch
            checked={form.autoCreateKey}
            onChange={(autoCreateKey) => setForm({ ...form, autoCreateKey, enabled: autoCreateKey })}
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
                    amount: selectedTag.value != null ? String(Number(selectedTag.value)) : "",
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
            <p className="text-xs text-slate-400">Kiểm tra khả năng cung cấp như Pro/Plus. Nguồn do tài khoản trong slot của đơn quyết định.</p>
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-slate-300">Slot mỗi đơn</span>
            <input
              type="number"
              min="1"
              step="1"
              value={form.slots}
              onChange={(e) => setForm({ ...form, slots: e.target.value })}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 p-2 text-white"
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
                    setForm({ ...form, resourceKey: option.key, unit: option.unit });
                  }
                }}
                options={resourceOptions}
              />
              <label className="block space-y-1">
                <span className="text-xs text-slate-300">Lượng tài nguyên mỗi đơn</span>
                <input
                  type="number"
                  min="0"
                  step="0.001"
                  value={form.amount}
                  onChange={(e) => setForm({ ...form, amount: e.target.value })}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 p-2 text-white"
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
