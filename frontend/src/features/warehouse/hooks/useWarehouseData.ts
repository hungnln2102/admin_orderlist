import { useState, useMemo, useEffect, useCallback, useRef } from "react";
import { useNotification } from "@/shared/context/NotificationContext";
import { fetchCachedJson, invalidateApiCache } from "@/shared/api/apiCache";
import { isMobileWebView } from "@/routes/mobileWebView";
import { useWarehouseBrowserSessions } from './useWarehouseBrowserSessions';
import {
  WarehouseAccountItem,
  WarehouseServiceSlot,
  WarehouseSlotSessionState,
  WarehouseSlotEditFormData,
  ServiceNameCategoryItem,
  SystemProduct,
  WarehouseAccountFormData,
  WarehouseAddServiceFormData,
  CatalogFormData,
} from "../types";

export const INITIAL_ACCOUNT_FORM: WarehouseAccountFormData = {
  account: "",
  serviceName: "",
  category: "",
  variantTag: "",
  password: "",
  backupEmail: "",
  twoFa: "",
  providerKey: "",
  otpEnabled: false,
  statusCheckEnabled: false,
  expiresAt: "",
  note: "",
  createPackage: false,
  hasLinkedAccount: false,
  linkedAccountRole: "storage",
  linkedAccountId: null,
  storageTotal: "",
};

export const INITIAL_CATALOG_FORM: CatalogFormData = {
  name: "",
  category: "",
  productId: null,
  loginUrl: "",
};

/**
 * useWarehouseData — Hook quản lý dữ liệu, bộ lọc, thống kê và các thao tác CRUD của Kho Hàng.
 * Tách khỏi WarehousePage để giữ Page Orchestrator mỏng gọn (FE-09, FE-10).
 */
export function useWarehouseData() {
  const notification = useNotification();

  const [searchTerm, setSearchTerm] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [expandedAccountIds, setExpandedAccountIds] = useState<number[]>([]);
  const [showPasswordMap, setShowPasswordMap] = useState<Record<number, boolean>>({});
  const [copiedKeyMap, setCopiedKeyMap] = useState<Record<string, boolean>>({});
  const [updatingSessionSlotIds, setUpdatingSessionSlotIds] = useState<Record<number, boolean>>({});

  const [accounts, setAccounts] = useState<WarehouseAccountItem[]>([]);
  const [catalog, setCatalog] = useState<ServiceNameCategoryItem[]>([]);
  const [systemProducts, setSystemProducts] = useState<SystemProduct[]>([]);
  const [loading, setLoading] = useState(false);

  const systemProductsLoadedRef = useRef(false);

  // Lazy-fetch /api/warehouse/system-products chỉ khi cần (mở tab Danh mục hoặc mở modal liên quan)
  const ensureSystemProducts = useCallback(async (forceRefresh = false) => {
    if (systemProductsLoadedRef.current && !forceRefresh) return;
    try {
      const result = await fetchCachedJson<SystemProduct[]>("/api/warehouse/system-products", {
        ttlMs: 5 * 60 * 1000,
        staleWhileRevalidateMs: 5 * 60 * 1000,
      });
      setSystemProducts(Array.isArray(result.data) ? result.data : []);
      systemProductsLoadedRef.current = true;
      void result.revalidate
        ?.then((data) => setSystemProducts(Array.isArray(data) ? data : []))
        .catch(() => undefined);
    } catch (err) {
      console.error("Error loading system products:", err);
    }
  }, []);

  const loadWarehouseData = useCallback(async () => {
    setLoading(true);
    try {
      const [accRes, catalogResult] = await Promise.all([
        fetch("/api/warehouse", { credentials: "include" }),
        fetchCachedJson<ServiceNameCategoryItem[]>("/api/warehouse/catalog", {
          ttlMs: 5 * 60 * 1000,
          staleWhileRevalidateMs: 5 * 60 * 1000,
        }),
      ]);

      if (!accRes.ok) throw new Error("Không thể tải danh sách kho.");
      const accData: WarehouseAccountItem[] = await accRes.json();
      const nextAccounts = Array.isArray(accData) ? accData : [];
      setAccounts(nextAccounts);
      setCatalog(Array.isArray(catalogResult.data) ? catalogResult.data : []);

      void catalogResult.revalidate
        ?.then((data) => setCatalog(Array.isArray(data) ? data : []))
        .catch(() => undefined);

      if (systemProductsLoadedRef.current) {
        void ensureSystemProducts(true);
      }
    } catch (err) {
      console.error("Error loading warehouse data:", err);
      notification.error("Không thể kết nối đến cơ sở dữ liệu kho hàng.");
    } finally {
      setLoading(false);
    }
  }, [notification, ensureSystemProducts]);

  useEffect(() => {
    void loadWarehouseData();
  }, [loadWarehouseData]);

  const invalidateAndReload = useCallback(async () => {
    invalidateApiCache(["/api/warehouse/catalog", "/api/warehouse/system-products"]);
    await loadWarehouseData();
  }, [loadWarehouseData]);

  const toggleExpand = useCallback((id: number) => {
    const numericId = Number(id);
    setExpandedAccountIds((prev) =>
      prev.map(Number).includes(numericId)
        ? prev.filter((i) => Number(i) !== numericId)
        : [...prev, numericId]
    );
  }, []);

  const toggleShowPassword = useCallback((serviceId: number) => {
    setShowPasswordMap((prev) => ({ ...prev, [serviceId]: !prev[serviceId] }));
  }, []);

  const copyToClipboard = useCallback(
    (text: string, label: string, keyId: string) => {
      navigator.clipboard.writeText(text);
      setCopiedKeyMap((prev) => ({ ...prev, [keyId]: true }));
      notification.success(`Đã sao chép ${label} vào bộ nhớ tạm!`, "Sao chép thành công");
      setTimeout(() => {
        setCopiedKeyMap((prev) => ({ ...prev, [keyId]: false }));
      }, 2000);
    },
    [notification]
  );

  const filteredAccounts = useMemo(() => {
    return accounts.filter((acc) => {
      const matchSearch =
        searchTerm === "" ||
        acc.account.toLowerCase().includes(searchTerm.toLowerCase()) ||
        acc.services.some(
          (s) =>
            s.display_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
            (s.note && s.note.toLowerCase().includes(searchTerm.toLowerCase()))
        );

      const matchCategory =
        categoryFilter === "all" ||
        acc.services.some((s) => s.category === categoryFilter || s.display_name === categoryFilter);

      const matchStatus =
        statusFilter === "all" ||
        (statusFilter === "AVAILABLE" && acc.services.some((s) => s.status === "AVAILABLE")) ||
        (statusFilter === "EXPIRED" &&
          acc.services.some((s) => s.status === "EXPIRED" || s.status === "UNAVAILABLE")) ||
        (statusFilter === "RESERVED" &&
          acc.services.some((s) => s.status === "IN_USE" || s.status === "RESERVED"));

      return matchSearch && matchCategory && matchStatus;
    });
  }, [accounts, searchTerm, categoryFilter, statusFilter]);

  const availableCategories = useMemo(() => {
    const set = new Set<string>();
    catalog.forEach((c) => {
      if (c.name) set.add(c.name);
    });
    accounts.forEach((a) => {
      (a.services || []).forEach((s) => {
        if (s.display_name) set.add(s.display_name);
        else if (s.category) set.add(s.category);
      });
    });
    return Array.from(set).sort();
  }, [catalog, accounts]);

  const stats = useMemo(() => {
    let totalAvailableSlots = 0;
    let totalReservedSlots = 0;
    let totalExpiredSlots = 0;
    for (const item of accounts) {
      for (const s of item.services) {
        if (s.status === "AVAILABLE") totalAvailableSlots += 1;
        else if (s.status === "IN_USE" || s.status === "RESERVED") totalReservedSlots += 1;
        else if (s.status === "EXPIRED" || s.status === "UNAVAILABLE") totalExpiredSlots += 1;
      }
    }
    return {
      totalAccounts: accounts.length,
      totalAvailableSlots,
      totalReservedSlots,
      totalExpiredSlots,
    };
  }, [accounts]);

  const createAccount = useCallback(
    async (formData: WarehouseAccountFormData) => {
      const {
        createPackage,
        hasLinkedAccount,
        linkedAccountRole,
        linkedAccountId,
        storageTotal: _storageTotal,
        ...warehousePayload
      } = formData;

      const res = await fetch("/api/warehouse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(warehousePayload),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Lỗi tạo tài khoản kho");
      }
      const createdAccount = await res.json();

      if (createPackage) {
        const linkedAcc =
          hasLinkedAccount && linkedAccountId
            ? accounts.find((acc) => Number(acc.id) === Number(linkedAccountId))
            : null;
        if (hasLinkedAccount && !linkedAcc) {
          await invalidateAndReload();
          throw new Error("Đã tạo tài khoản kho, nhưng chưa chọn tài khoản liên kết hợp lệ để tạo gói.");
        }

        const isLinkedMain = Boolean(linkedAcc && linkedAccountRole === "main");
        const packagePayload = {
          category: formData.serviceName || formData.category || "Dịch vụ",
          name: formData.serviceName || formData.category || "Dịch vụ",
          accountUsername: isLinkedMain ? linkedAcc!.account : createdAccount.account,
          storageAccountUsername: linkedAcc
            ? isLinkedMain
              ? createdAccount.account
              : linkedAcc.account
            : undefined,
          note: formData.note || "",
        };

        const pkgRes = await fetch("/api/products/packages", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(packagePayload),
        });
        if (!pkgRes.ok) {
          const pkgErr = await pkgRes.json().catch(() => ({}));
          await invalidateAndReload();
          throw new Error(
            `Đã tạo tài khoản kho, nhưng tạo gói sản phẩm thất bại: ${pkgErr.error || "Lỗi không xác định"}`
          );
        }
        notification.success("Đã tạo tài khoản kho và gói sản phẩm thành công!", "Tạo tài khoản & gói");
      } else {
        notification.success("Đã tạo mới tài khoản kho thành công!", "Tạo tài khoản");
      }

      await invalidateAndReload();
    },
    [accounts, notification, invalidateAndReload]
  );

  const updateAccount = useCallback(
    async (accountId: number, newAccountName: string) => {
      const res = await fetch(`/api/warehouse/accounts/${accountId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ account: newAccountName }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Không thể cập nhật tài khoản kho");
      }
      notification.success(
        `Đã cập nhật tài khoản "${newAccountName}" thành công!`,
        "Cập Nhật Thành Công"
      );
      await invalidateAndReload();
    },
    [notification, invalidateAndReload]
  );

  const deleteAccount = useCallback(
    async (acc: WarehouseAccountItem) => {
      const res = await fetch(`/api/warehouse/${acc.id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || data?.message || "Lỗi xóa tài khoản");
      notification.success("Đã xóa tài khoản kho thành công!");
      await invalidateAndReload();
    },
    [notification, invalidateAndReload]
  );

  const addServiceToAccount = useCallback(
    async (account: WarehouseAccountItem, formData: WarehouseAddServiceFormData) => {
      const res = await fetch(`/api/warehouse/accounts/${account.id}/services`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Không thể thêm dịch vụ vào tài khoản");
      }
      notification.success(
        `Đã thêm dịch vụ "${formData.serviceName}" vào tài khoản ${account.account} thành công!`,
        "Thêm dịch vụ kho"
      );
      await invalidateAndReload();
    },
    [notification, invalidateAndReload]
  );

  const updateSlot = useCallback(
    async (slotId: number, formData: WarehouseSlotEditFormData) => {
      const res = await fetch(`/api/warehouse/services/${slotId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Không thể cập nhật slot dịch vụ");
      }
      notification.success("Cập nhật thông tin slot thành công!");
      await invalidateAndReload();
    },
    [notification, invalidateAndReload]
  );

  const deleteSlot = useCallback(
    async (srv: WarehouseServiceSlot) => {
      const res = await fetch(`/api/warehouse/services/${srv.id}`, { method: "DELETE" });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Lỗi xóa dịch vụ kho");
      }
      notification.success(`Đã xóa dịch vụ "${srv.display_name || srv.category}" thành công!`);
      await invalidateAndReload();
    },
    [notification, invalidateAndReload]
  );

  const createCatalogItem = useCallback(
    async (formData: CatalogFormData) => {
      const res = await fetch("/api/warehouse/catalog", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Lỗi tạo dịch vụ danh mục");
      }
      notification.success("Đã thêm dịch vụ vào danh mục thành công!", "Tạo dịch vụ");
      await invalidateAndReload();
    },
    [notification, invalidateAndReload]
  );

  const updateCatalogItem = useCallback(
    async (data: {
      id: number;
      name: string;
      category: string;
      loginUrl: string;
      productId: number | null;
      syncSlotsTag?: boolean;
    }) => {
      const res = await fetch(`/api/warehouse/catalog/${data.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const resData = await res.json();
      if (!res.ok) {
        throw new Error(resData.error || "Không thể cập nhật dịch vụ kho");
      }
      notification.success(
        `Đã cập nhật dịch vụ "${data.name}" thành công!`,
        "Cập Nhật Thành Công"
      );
      await invalidateAndReload();
    },
    [notification, invalidateAndReload]
  );

  const deleteCatalogItem = useCallback(
    async (item: ServiceNameCategoryItem) => {
      const res = await fetch(`/api/warehouse/catalog/${item.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Không thể xóa dịch vụ kho");
      }
      notification.success(
        data.message || `Đã xóa dịch vụ "${item.name}" khỏi danh mục kho thành công!`,
        "Xóa Dịch Vụ Kho"
      );
      await invalidateAndReload();
    },
    [notification, invalidateAndReload]
  );

  const toggleCatalogPackage = useCallback(
    async (item: ServiceNameCategoryItem) => {
      try {
        const nextVal = !item.isPackage;
        const res = await fetch(`/api/warehouse/catalog/${item.id}/toggle-package`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isPackage: nextVal }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Không thể cập nhật cấu hình gói kho");
        }
        notification.success(
          `Đã ${nextVal ? "BẬT" : "TẮT"} chế độ tự động tạo gói kho cho dịch vụ "${item.name}"!`,
          "Cập Nhật Dịch Vụ"
        );
        await invalidateAndReload();
      } catch (err: any) {
        console.error("Lỗi toggle package:", err);
        notification.error(err.message || "Lỗi cập nhật cấu hình gói kho");
      }
    },
    [notification, invalidateAndReload]
  );

  const openBrowserForCatalog = useCallback(
    (item: ServiceNameCategoryItem) => {
      const loginUrl = item.loginUrl?.trim() || "";
      const isAbsolute = /^[a-z][a-z\d+.-]*:/i.test(loginUrl);
      const isDomain = /^(?:[a-z\d-]+\.)+[a-z\d-]+(?::\d+)?(?:[/?#]|$)/i.test(loginUrl);
      const normalizedUrl = isDomain ? `https://${loginUrl}` : loginUrl;
      const url = (isAbsolute || isDomain) && URL.canParse(normalizedUrl) ? new URL(normalizedUrl) : null;
      if (!url || !["http:", "https:"].includes(url.protocol) || url.username || url.password) {
        notification.error("Đường dẫn đăng nhập phải là URL HTTP hoặc HTTPS hợp lệ.");
        return;
      }

      if (isMobileWebView()) {
        if (url.protocol !== "https:") {
          notification.error("Ứng dụng Android chỉ mở đường dẫn đăng nhập HTTPS.");
          return;
        }
        window.open(url.href, "_blank", "noopener,noreferrer");
        return;
      }

      const browserWindow = window.open("", "_blank");
      if (!browserWindow) {
        notification.error("Hãy cho phép cửa sổ bật lên để mở trang đăng nhập.");
        return;
      }
      browserWindow.opener = null;
      browserWindow.location.replace(url.href);
    },
    [notification]
  );

  const serverBrowser = useWarehouseBrowserSessions(accounts, expandedAccountIds);
  const openBrowserForSlot = useCallback(
    (account: WarehouseAccountItem, service: WarehouseServiceSlot) => {
      void serverBrowser.open(account, service);
    },
    [serverBrowser.open]
  );

  const updateSlotSessionState = useCallback(
    async (slot: WarehouseServiceSlot, nextState: WarehouseSlotSessionState) => {
      const slotId = Number(slot.id);
      if (!slotId || updatingSessionSlotIds[slotId]) return;

      setUpdatingSessionSlotIds((prev) => ({ ...prev, [slotId]: true }));
      try {
        const res = await fetch(`/api/warehouse/services/${slotId}/session-state`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ state: nextState }),
        });
        const payload = await res.json().catch(() => null);
        if (!res.ok || !payload?.data) {
          throw new Error(payload?.error || "Không thể cập nhật trạng thái đăng nhập slot.");
        }

        const updated = payload.data;
        const syncedSlotIds = new Set<number>(
          Array.isArray(updated.synced_slot_ids) && updated.synced_slot_ids.length > 0
            ? updated.synced_slot_ids.map((id: unknown) => Number(id))
            : [slotId]
        );
        setAccounts((prev) =>
          prev.map((acc) => ({
            ...acc,
            services: (acc.services || []).map((srv) =>
              syncedSlotIds.has(Number(srv.id))
                ? {
                    ...srv,
                    session_auth_state: updated.session_auth_state,
                    is_authenticated: Boolean(updated.is_authenticated),
                    session_checked_at: updated.session_checked_at ?? null,
                  }
                : srv
            ),
          }))
        );

        const messageByState: Record<WarehouseSlotSessionState, string> = {
          VERIFYING: "Đã chuyển sang trạng thái Đang verify.",
          IDLE: "Đã đặt lại trạng thái Chưa làm gì.",
          AUTHENTICATED: "Đã đánh dấu tài khoản Đã đăng nhập.",
        };
        const syncSuffix =
          syncedSlotIds.size > 1
            ? ` (đã đồng bộ ${syncedSlotIds.size} dịch vụ cùng link đăng nhập)`
            : "";
        notification.success(`${messageByState[nextState]}${syncSuffix}`);
      } catch (err: any) {
        notification.error(err?.message || "Không thể cập nhật trạng thái đăng nhập slot.");
      } finally {
        setUpdatingSessionSlotIds((prev) => {
          const next = { ...prev };
          delete next[slotId];
          return next;
        });
      }
    },
    [notification, updatingSessionSlotIds]
  );

  return {
    accounts: accounts.map(a=>({...a,browser_state:serverBrowser.states[a.id]})),
    catalog,
    systemProducts,
    loading,
    searchTerm,
    setSearchTerm,
    categoryFilter,
    setCategoryFilter,
    statusFilter,
    setStatusFilter,
    expandedAccountIds,
    showPasswordMap,
    copiedKeyMap,
    openingSlotId: serverBrowser.openingSlotId,
    updatingSessionSlotIds,
    filteredAccounts: filteredAccounts.map(a=>({...a,browser_state:serverBrowser.states[a.id]})),
    availableCategories,
    stats,
    loadWarehouseData,
    ensureSystemProducts,
    invalidateAndReload,
    toggleExpand,
    toggleShowPassword,
    copyToClipboard,
    createAccount,
    updateAccount,
    deleteAccount,
    addServiceToAccount,
    updateSlot,
    deleteSlot,
    createCatalogItem,
    updateCatalogItem,
    deleteCatalogItem,
    toggleCatalogPackage,
    openBrowserForCatalog,
    openBrowserForSlot,
    updateSlotSessionState,
  };
}
