import { WarehouseProviderCatalog } from "@/features/warehouse/components/WarehouseProviderCatalog";
import React, { useState, useMemo, lazy, Suspense } from "react";
import {
  RefreshCw,
  Plus,
  Key,
  Package,
  AlertTriangle,
  ShieldCheck,
  Archive,
} from "lucide-react";
import { StatCard } from "@/shared/components";
import { useNotification } from "@/shared/context/NotificationContext";
import {
  WarehouseAccountItem,
  WarehouseServiceSlot,
  ServiceNameCategoryItem,
  WarehouseAccountFormData,
  CatalogFormData,
  WarehouseFilterBar,
  WarehouseAccountsTable,
  WarehouseAccountDetailDrawer,
} from "@/features/warehouse";
import {
  useWarehouseData,
  INITIAL_ACCOUNT_FORM,
  INITIAL_CATALOG_FORM,
} from "@/features/warehouse/hooks/useWarehouseData";

// Lazy-load Tab 2 & toàn bộ 7 Modals (FE-08 / FE-10) để giảm mạnh JS tải ban đầu
const WarehouseCatalogGrid = lazy(() =>
  import("@/features/warehouse/components/WarehouseCatalogGrid").then((m) => ({
    default: m.WarehouseCatalogGrid,
  }))
);
const WarehouseCreateModal = lazy(() =>
  import("@/features/warehouse/components/WarehouseCreateModal").then((m) => ({
    default: m.WarehouseCreateModal,
  }))
);
const WarehouseAddServiceModal = lazy(() =>
  import("@/features/warehouse/components/WarehouseAddServiceModal").then((m) => ({
    default: m.WarehouseAddServiceModal,
  }))
);
const WarehouseEditSlotModal = lazy(() =>
  import("@/features/warehouse/components/WarehouseEditSlotModal").then((m) => ({
    default: m.WarehouseEditSlotModal,
  }))
);
const WarehouseEditAccountModal = lazy(() =>
  import("@/features/warehouse/components/WarehouseEditAccountModal").then((m) => ({
    default: m.WarehouseEditAccountModal,
  }))
);
const CatalogCreateModal = lazy(() =>
  import("@/features/warehouse/components/CatalogCreateModal").then((m) => ({
    default: m.CatalogCreateModal,
  }))
);
const CatalogDeleteModal = lazy(() =>
  import("@/features/warehouse/components/CatalogDeleteModal").then((m) => ({
    default: m.CatalogDeleteModal,
  }))
);
const CatalogEditModal = lazy(() =>
  import("@/features/warehouse/components/CatalogEditModal").then((m) => ({
    default: m.CatalogEditModal,
  }))
);

export interface WarehousePageProps {
  embedded?: boolean;
}

export const WarehousePage: React.FC<WarehousePageProps> = ({ embedded = false }) => {
  const notification = useNotification();

  const {
    accounts,
    catalog,
    systemProducts,
    loading,
    searchTerm,
    setSearchTerm,
    categoryFilter,
    setCategoryFilter,
    statusFilter,
    setStatusFilter,
    showPasswordMap,
    copiedKeyMap,
    openingSlotId,
    updatingSessionSlotIds,
    filteredAccounts,
    availableCategories,
    stats,
    loadWarehouseData,
    ensureSystemProducts,
    invalidateAndReload,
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
  } = useWarehouseData();

  const [activeTab, setActiveTab] = useState<"accounts" | "catalog">("accounts");
  const [selectedAccountId, setSelectedAccountId] = useState<number | null>(null);

  const selectedAccount = useMemo(() => {
    if (selectedAccountId === null) return null;
    return accounts.find((a) => Number(a.id) === Number(selectedAccountId)) || null;
  }, [accounts, selectedAccountId]);

  // Modal open states
  const [isAccountModalOpen, setIsAccountModalOpen] = useState(false);
  const [isCatalogModalOpen, setIsCatalogModalOpen] = useState(false);
  const [deletingCatalogItem, setDeletingCatalogItem] = useState<ServiceNameCategoryItem | null>(null);
  const [isDeletingCatalog, setIsDeletingCatalog] = useState(false);
  const [editingCatalogItem, setEditingCatalogItem] = useState<ServiceNameCategoryItem | null>(null);
  const [isUpdatingCatalog, setIsUpdatingCatalog] = useState(false);
  const [editingAccount, setEditingAccount] = useState<WarehouseAccountItem | null>(null);
  const [addingServiceAccount, setAddingServiceAccount] = useState<WarehouseAccountItem | null>(null);
  const [isAddingService, setIsAddingService] = useState(false);
  const [editingSlotData, setEditingSlotData] = useState<{
    account: WarehouseAccountItem;
    slot: WarehouseServiceSlot;
  } | null>(null);
  const [isUpdatingSlot, setIsUpdatingSlot] = useState(false);

  const [accountForm, setAccountForm] = useState<WarehouseAccountFormData>(INITIAL_ACCOUNT_FORM);
  const [catalogForm, setCatalogForm] = useState<CatalogFormData>(INITIAL_CATALOG_FORM);

  const handleTabChange = (tab: "accounts" | "catalog") => {
    setActiveTab(tab);
    if (tab === "catalog") {
      void ensureSystemProducts();
    }
  };

  const handleOpenCreateCatalog = () => {
    void ensureSystemProducts();
    setIsCatalogModalOpen(true);
  };

  const handleOpenEditCatalog = (cat: ServiceNameCategoryItem) => {
    void ensureSystemProducts();
    setEditingCatalogItem(cat);
  };

  const handleOpenEditSlot = (acc: WarehouseAccountItem, srv: WarehouseServiceSlot) => {
    void ensureSystemProducts();
    setEditingSlotData({ account: acc, slot: srv });
  };

  return (
    <WarehouseProviderCatalog><div className={embedded ? "space-y-6 animate-fadeIn" : "p-4 sm:p-6 lg:p-8 space-y-6 max-w-[1600px] mx-auto animate-fadeIn"}>
      {/* STATISTICS CARDS (C3 Compact Executive 3D — Clickable Quick Filter) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div
          onClick={() => setStatusFilter("all")}
          className={`cursor-pointer rounded-2xl transition ${
            statusFilter === "all" ? "ring-2 ring-sky-400/50" : ""
          }`}
          title="Xem toàn bộ tài khoản kho"
        >
          <StatCard
            title="TỔNG TÀI KHOẢN GỐC"
            value={stats.totalAccounts}
            subtitle="Bấm để xem toàn bộ"
            icon={Archive}
            accent="cyan"
          />
        </div>
        <div
          onClick={() =>
            setStatusFilter(statusFilter === "AVAILABLE" ? "all" : "AVAILABLE")
          }
          className={`cursor-pointer rounded-2xl transition ${
            statusFilter === "AVAILABLE" ? "ring-2 ring-emerald-400/55" : ""
          }`}
          title="Lọc tài khoản có slot tồn kho"
        >
          <StatCard
            title="SLOT SẴN SÀNG (TỒN KHO)"
            value={stats.totalAvailableSlots}
            subtitle="Sẵn sàng gán cho khách"
            icon={ShieldCheck}
            accent="emerald"
          />
        </div>
        <div
          onClick={() =>
            setStatusFilter(statusFilter === "RESERVED" ? "all" : "RESERVED")
          }
          className={`cursor-pointer rounded-2xl transition ${
            statusFilter === "RESERVED" ? "ring-2 ring-purple-400/55" : ""
          }`}
          title="Lọc tài khoản có slot đang sử dụng"
        >
          <StatCard
            title="SLOT ĐANG SỬ DỤNG"
            value={stats.totalReservedSlots}
            subtitle="Đang gắn vào đơn mua"
            icon={Package}
            accent="purple"
          />
        </div>
        <div
          onClick={() =>
            setStatusFilter(statusFilter === "EXPIRED" ? "all" : "EXPIRED")
          }
          className={`cursor-pointer rounded-2xl transition ${
            statusFilter === "EXPIRED" ? "ring-2 ring-amber-400/55" : ""
          }`}
          title="Lọc tài khoản sắp hết / hết hạn"
        >
          <StatCard
            title="CẢNH BÁO HẾT HẠN"
            value={stats.totalExpiredSlots}
            subtitle="Cần gia hạn / thay thế key"
            icon={AlertTriangle}
            accent="amber"
          />
        </div>
      </div>

      {/* KHỐI VỎ 3D LỚN: KHO TÀI KHOẢN & BẢNG DỮ LIỆU */}
      <section className="outer-shell-3d rounded-3xl p-4 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-sky-400/12">
          <div className="flex items-center gap-3">
            <div className="icon-3d-pedestal w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-400 via-emerald-600 to-teal-700 text-white shrink-0">
              <Key className="w-4 h-4" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base sm:text-lg font-bold text-white tracking-tight">
                  Danh Sách Tài Khoản Kho
                </h2>
                <span className="rounded-full bg-emerald-500/12 border border-emerald-400/25 px-2.5 py-0.5 font-mono text-[11px] font-bold text-emerald-200 tabular-nums">
                  {filteredAccounts.length} tài khoản
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Quản lý tài khoản Adobe, Canva, ChatGPT, Netflix... với cơ chế Isolated Chrome Profile tự động đăng nhập
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <a
              href="/warehouse-browser-helper.zip"
              download
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] text-slate-300 hover:text-white text-xs font-semibold border border-sky-400/15 transition"
            >
              Tải công cụ Windows
            </a>
            <button
              type="button"
              onClick={loadWarehouseData}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] text-slate-200 text-xs font-semibold border border-sky-400/20 transition disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-sky-400" : ""}`} />
              <span>Làm Mới</span>
            </button>

            <button
              type="button"
              onClick={() => setIsAccountModalOpen(true)}
              className="btn-3d-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Thêm Tài Khoản Kho</span>
            </button>
          </div>
        </div>

        {/* FILTER & TABS TOOLBAR */}
        <WarehouseFilterBar
          activeTab={activeTab}
          onTabChange={handleTabChange}
          hideTabs={embedded}
          searchTerm={searchTerm}
          onSearchChange={setSearchTerm}
          categoryFilter={categoryFilter}
          onCategoryFilterChange={setCategoryFilter}
          statusFilter={statusFilter}
          onStatusFilterChange={setStatusFilter}
          accountCount={filteredAccounts.length}
          catalogCount={catalog.length}
          availableCategories={availableCategories}
        />

        {/* TAB 1: ACCOUNTS TABLE */}
        {activeTab === "accounts" && (
          <WarehouseAccountsTable
            accounts={filteredAccounts}
            selectedAccountId={selectedAccount?.id ?? null}
            onSelectAccount={(acc) => setSelectedAccountId(Number(acc.id))}
            onCopy={copyToClipboard}
            onEditAccount={(acc) => setEditingAccount(acc)}
            onDeleteAccount={(acc) =>
              notification.confirm({
                title: "Xóa tài khoản kho?",
                message: `Bạn có chắc muốn xóa tài khoản ${acc.account}? Các slot bên trong sẽ bị gỡ bỏ!`,
                danger: true,
                onConfirm: async () => {
                  try {
                    await deleteAccount(acc);
                    if (Number(selectedAccountId) === Number(acc.id)) {
                      setSelectedAccountId(null);
                    }
                  } catch (err: any) {
                    notification.error(err.message || "Không thể xóa tài khoản");
                  }
                },
              })
            }
            onOpenBrowser={openBrowserForSlot}
            openingSlotId={openingSlotId}
            onUpdateSlotSessionState={(_, srv, nextState) =>
              updateSlotSessionState(srv, nextState)
            }
            updatingSessionSlotIds={updatingSessionSlotIds}
          />
        )}
      </section>

      {/* SLIDE-OVER DETAIL DRAWER (L-YT4) */}
      <WarehouseAccountDetailDrawer
        isOpen={Boolean(selectedAccount)}
        account={selectedAccount}
        showPasswordMap={showPasswordMap}
        copiedKeyMap={copiedKeyMap}
        onClose={() => setSelectedAccountId(null)}
        onToggleShowPassword={toggleShowPassword}
        onCopy={copyToClipboard}
        onAddService={(acc) => setAddingServiceAccount(acc)}
        onEditAccount={(acc) => setEditingAccount(acc)}
        onDeleteAccount={(acc) =>
          notification.confirm({
            title: "Xóa tài khoản kho?",
            message: `Bạn có chắc muốn xóa tài khoản ${acc.account}? Các slot bên trong sẽ bị gỡ bỏ!`,
            danger: true,
            onConfirm: async () => {
              try {
                await deleteAccount(acc);
                setSelectedAccountId(null);
              } catch (err: any) {
                notification.error(err.message || "Không thể xóa tài khoản");
              }
            },
          })
        }
        onEditSlot={handleOpenEditSlot}
        onDeleteSlot={(acc, srv) =>
          notification.confirm({
            title: "Xóa dịch vụ kho?",
            message: `Bạn có chắc muốn xóa dịch vụ "${srv.display_name || srv.category}" khỏi tài khoản ${acc.account}?`,
            danger: true,
            onConfirm: async () => {
              try {
                await deleteSlot(srv);
              } catch (err: any) {
                notification.error(err.message || "Không thể xóa dịch vụ kho");
              }
            },
          })
        }
        onOpenBrowser={openBrowserForSlot}
        openingSlotId={openingSlotId}
        onUpdateSlotSessionState={(_, srv, nextState) =>
          updateSlotSessionState(srv, nextState)
        }
        updatingSessionSlotIds={updatingSessionSlotIds}
      />

      {/* TAB 2 & MODALS (Lazy-loaded) */}
      <Suspense fallback={null}>
        {activeTab === "catalog" && (
          <WarehouseCatalogGrid
            catalogItems={catalog}
            onOpenCreateCatalog={handleOpenCreateCatalog}
            onEditCatalog={handleOpenEditCatalog}
            onDeleteCatalog={(cat) => setDeletingCatalogItem(cat)}
            onOpenBrowser={openBrowserForCatalog}
            onTogglePackage={toggleCatalogPackage}
          />
        )}

        {isAccountModalOpen && (
          <WarehouseCreateModal
            open={isAccountModalOpen}
            formData={accountForm}
            catalogItems={catalog}
            existingAccounts={accounts}
            onClose={() => setIsAccountModalOpen(false)}
            onFormChange={setAccountForm}
            onSubmit={async () => {
              try {
                await createAccount(accountForm);
                setIsAccountModalOpen(false);
                setAccountForm(INITIAL_ACCOUNT_FORM);
              } catch (err: any) {
                notification.error(err.message || "Tạo tài khoản kho thất bại");
              }
            }}
          />
        )}

        {isCatalogModalOpen && (
          <CatalogCreateModal
            open={isCatalogModalOpen}
            formData={catalogForm}
            systemProducts={systemProducts}
            onClose={() => setIsCatalogModalOpen(false)}
            onFormChange={setCatalogForm}
            onSubmit={async () => {
              try {
                await createCatalogItem(catalogForm);
                setIsCatalogModalOpen(false);
              } catch (err: any) {
                notification.error(err.message || "Tạo dịch vụ thất bại");
              }
            }}
          />
        )}

        {addingServiceAccount && (
          <WarehouseAddServiceModal
            open={!!addingServiceAccount}
            account={addingServiceAccount}
            catalogItems={catalog}
            isSubmitting={isAddingService}
            onClose={() => setAddingServiceAccount(null)}
            onSubmit={async (formData) => {
              setIsAddingService(true);
              try {
                await addServiceToAccount(addingServiceAccount, formData);
                setAddingServiceAccount(null);
              } catch (err: any) {
                console.error("Lỗi thêm dịch vụ kho:", err);
                notification.error(err.message || "Không thể thêm dịch vụ vào tài khoản");
              } finally {
                setIsAddingService(false);
              }
            }}
          />
        )}

        {deletingCatalogItem && (
          <CatalogDeleteModal
            item={deletingCatalogItem}
            onClose={() => setDeletingCatalogItem(null)}
            onConfirmDelete={async () => {
              setIsDeletingCatalog(true);
              try {
                await deleteCatalogItem(deletingCatalogItem);
                setDeletingCatalogItem(null);
              } catch (err: any) {
                console.error("Lỗi xóa dịch vụ kho:", err);
                notification.error(err.message || "Xóa dịch vụ kho thất bại", "Lỗi Xóa Dịch Vụ");
              } finally {
                setIsDeletingCatalog(false);
              }
            }}
            submitting={isDeletingCatalog}
          />
        )}

        {editingSlotData && (
          <WarehouseEditSlotModal
            open={!!editingSlotData}
            account={editingSlotData.account}
            slot={editingSlotData.slot}
            catalogItems={catalog}
            isSubmitting={isUpdatingSlot}
            onClose={() => setEditingSlotData(null)}
            onSubmit={async (formData) => {
              setIsUpdatingSlot(true);
              try {
                await updateSlot(editingSlotData.slot.id, formData);
                setEditingSlotData(null);
              } catch (err: any) {
                console.error("Lỗi cập nhật slot:", err);
                notification.error(err.message || "Lỗi cập nhật slot");
              } finally {
                setIsUpdatingSlot(false);
              }
            }}
          />
        )}

        {editingAccount && (
          <WarehouseEditAccountModal
            open={!!editingAccount}
            account={editingAccount}
            onClose={() => setEditingAccount(null)}
            onSubmit={async (accountId, newAccountName) => {
              try {
                await updateAccount(accountId, newAccountName);
                setEditingAccount(null);
              } catch (err: any) {
                console.error("Lỗi cập nhật tài khoản kho:", err);
                notification.error(err.message || "Cập nhật tài khoản kho thất bại");
                throw err;
              }
            }}
          />
        )}

        {editingCatalogItem && (
          <CatalogEditModal
            open={!!editingCatalogItem}
            item={editingCatalogItem}
            systemProducts={systemProducts}
            isSubmitting={isUpdatingCatalog}
            onClose={() => setEditingCatalogItem(null)}
            onSubmit={async (data) => {
              setIsUpdatingCatalog(true);
              try {
                await updateCatalogItem(data);
                setEditingCatalogItem(null);
              } catch (err: any) {
                console.error("Lỗi cập nhật catalog item:", err);
                notification.error(err.message || "Cập nhật dịch vụ thất bại");
              } finally {
                setIsUpdatingCatalog(false);
              }
            }}
            onTagChanged={invalidateAndReload}
          />
        )}
      </Suspense>
    </div></WarehouseProviderCatalog>
  );
};

export default WarehousePage;
