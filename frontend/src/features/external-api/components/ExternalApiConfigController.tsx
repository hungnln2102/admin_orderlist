import React, { useState } from "react";
import { Loader2, Radio, Zap } from "lucide-react";
import { TabSwitcher } from "@/shared/components";
import { useExternalApiConfig } from "@/features/external-api/hooks/useExternalApiConfig";
import { ExternalApiHeader } from "@/features/external-api/components/ExternalApiHeader";
import { ProductApiMappingTab } from "@/features/external-api/components/ProductApiMappingTab";
import { OtpPortalSlotsTab } from "@/features/external-api/components/OtpPortalSlotsTab";

type ActiveTab = "slots" | "products";

export const ExternalApiConfigController: React.FC = () => {
  const [activeTab, setActiveTab] = useState<ActiveTab>("slots");

  const {
    providers,
    configuredCount,
    unconfiguredCount,
    testInputs,
    setInput,
    testProvider,

    slots,
    addServiceToSlot,
    removeServiceFromSlot,
    toggleSlotEnabled,
    updatingSlot,
    removingSlotProvider,

    routingRules,
    suppliers,
    supplierVariants,
    availableApis,
    createRoutingRule,
    updateRoutingRule,
    deleteRoutingRule,
    deleteSupplierVariant,
    toggleRoutingRuleActive,

    loading,
    refreshing,
    load,
  } = useExternalApiConfig();

  if (loading) {
    return (
      <div className="w-full py-24 text-slate-300 flex flex-col items-center justify-center gap-3">
        <Loader2 className="w-7 h-7 text-sky-400 animate-spin" />
        <p className="text-xs font-medium text-slate-400 animate-pulse">
          Đang nạp cấu hình cổng API và OTP Gateway...
        </p>
      </div>
    );
  }

  return (
    <div className="w-full space-y-5 animate-fade-in">
      {/* Header with Hero Stats */}
      <ExternalApiHeader
        totalProviders={providers.length}
        configuredCount={configuredCount}
        unconfiguredCount={unconfiguredCount}
        totalSlots={slots.length}
        refreshing={refreshing || updatingSlot || Boolean(removingSlotProvider)}
        onRefresh={() => void load(true)}
      />

      {/* Main G1 Outer Shell */}
      <div className="outer-shell-3d rounded-3xl p-4 sm:p-5 space-y-5">
        {/* SSOT TabSwitcher */}
        <TabSwitcher
          tabs={[
            {
              key: "slots",
              label: "Cổng Dịch Vụ & Ô Input OTP",
              count: slots.length,
              icon: Radio,
            },
            {
              key: "products",
              label: "Điều Phối OTP Variant",
              count: routingRules.length,
              icon: Zap,
            },
          ]}
          activeTab={activeTab}
          onChange={(key) => setActiveTab(key)}
        />

        {/* Tab Panels */}
        <main className="transition-all duration-200">
          {activeTab === "slots" && (
            <OtpPortalSlotsTab
              slots={slots}
              providers={providers}
              updatingSlot={updatingSlot}
              removingSlotProvider={removingSlotProvider}
              onAddService={addServiceToSlot}
              onRemoveService={removeServiceFromSlot}
              onToggleEnabled={toggleSlotEnabled}
              testInputs={testInputs}
              onInputChange={setInput}
              onTestProvider={testProvider}
            />
          )}

          {activeTab === "products" && (
            <ProductApiMappingTab
              slots={slots}
              routingRules={routingRules}
              suppliers={suppliers}
              supplierVariants={supplierVariants}
              providers={providers}
              availableApis={availableApis}
              onCreateRoutingRule={createRoutingRule}
              onUpdateRoutingRule={updateRoutingRule}
              onDeleteRoutingRule={deleteRoutingRule}
              onToggleRoutingRuleActive={toggleRoutingRuleActive}
              onDeleteSupplierVariant={deleteSupplierVariant}
            />
          )}
        </main>
      </div>
    </div>
  );
};

export default ExternalApiConfigController;
