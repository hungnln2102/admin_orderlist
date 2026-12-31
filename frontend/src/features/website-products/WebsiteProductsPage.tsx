import { useState } from "react";
import { FileText, Images, Package } from "lucide-react";
import { PageHeader, TabSwitcher, type TabSwitcherItem } from "@/shared/components";
import { VariantDescriptionsTab } from "./components/VariantDescriptionsTab";
import { ProductImagesTab } from "./components/ProductImagesTab";
import type { WebsiteProductsTab } from "./types";

const PRODUCT_TABS: ReadonlyArray<TabSwitcherItem<WebsiteProductsTab>> = [
  {
    key: "descriptions",
    label: "Nội dung biến thể",
    shortLabel: "Biến thể",
    icon: FileText,
    accent: "sky",
  },
  {
    key: "images",
    label: "Thư viện ảnh R2",
    shortLabel: "Ảnh R2",
    icon: Images,
    accent: "emerald",
  },
];

export function WebsiteProductsPage() {
  const [tab, setTab] = useState<WebsiteProductsTab>("descriptions");
  const [workspaceOpen, setWorkspaceOpen] = useState(false);

  return (
    <div className="p-3 sm:p-6 lg:p-8 max-w-[1600px] mx-auto space-y-5 pb-12 text-slate-100 animate-fadeIn">
      {!workspaceOpen && (
        <>
          <PageHeader
            title="Thông tin sản phẩm"
            subtitle="Biên tập mô tả hiển thị cho các biến thể gói và quản lý kho ảnh sản phẩm trên Storage R2"
            icon={Package}
            iconAccent="emerald"
          />

          <TabSwitcher tabs={PRODUCT_TABS} activeTab={tab} onChange={setTab} />
        </>
      )}

      {tab === "descriptions" ? (
        <VariantDescriptionsTab onWorkspaceChange={setWorkspaceOpen} />
      ) : (
        <ProductImagesTab />
      )}
    </div>
  );
}
