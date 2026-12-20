import React from "react";
import { PackageCategory } from "../types";
import { WarehousePackageRules } from "@/features/warehouse/components/WarehousePackageRules";

export function PackageVariantConfigTab(_props: { categories: PackageCategory[]; onChanged: () => Promise<void> }) {
  return <WarehousePackageRules />;
}
