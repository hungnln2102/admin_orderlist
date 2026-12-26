export interface SlotAssignment {
  slotNumber: number;
  orderCode?: string;
  customerName?: string;
  customerContact?: string;
  informationOrder?: string;
  orderSlot?: string;
  slotLabel?: string;
  capacity?: number | null;
  capacityMissing?: boolean;
}

interface PackageItemFields {
  id: number;
  accountId?: number | null;
  storageAccountId?: number | null;
  storageSlotId?: number | null;
  checkAccountId?: number | null;
  checkAccountEmail?: string | null;
  checkAccountSource?: "family" | "storage" | null;
  famAuthenticated?: boolean;
  storageAuthenticated?: boolean;
  isAuthenticated?: boolean;
  productName?: string;
  category: string;
  name: string;
  accountInfo: string;
  variantTags?: string[];
  resources?: Array<{ key: string; unit: string; total: number; used: number; remaining: number }>;
  password?: string | null;
  twoFa?: string | null;
  backupEmail?: string | null;
  storageAccountInfo?: string | null;
  storagePassword?: string | null;
  storageTwoFa?: string | null;
  storageBackupEmail?: string | null;
  storageTotal?: string | null;
  requiresStorage?: boolean;
  totalSlots: number;
  capacityLimit?: number | null;
  capacityUsed?: number | null;
  capacityIncomplete?: boolean;
  remainingCapacity?: number | null;
  supplier: string;
  costPrice: number;
  expiredAt: string | null;
  providerKey?: string | null;
  providerBySlot?: Record<string, string> | null;
  note: string;
  matchRule?: "information" | "slot" | "both";
  slotAssignments?: SlotAssignment[];
  costPerSlotDay?: number;
  vacantSlots?: number;
  todayVacantCost?: number;
  totalAccumulatedVacantCost?: number;
  importOrderCode?: string | null;
}

export const UNLINKED_PACKAGE_LABEL = "Chưa liên kết dịch vụ";

export type PackageItem = PackageItemFields & (
  | { status: "active" | "warning" | "expired"; usedSlots: number; warehouseSlotId?: number }
  | { status: "unlinked"; usedSlots: null; warehouseSlotId: null; expiredAt: null }
);

export interface CategorySummary {
  name: string;
  total: number;
  low: number;
  out: number;
  requiresStorage?: boolean;
}

export interface PackageFormData {
  accountSlotId?: string;
  name: string;
  category?: string;
  accountInfo: string;
  storageAccountInfo?: string;
  storageTotal?: string;
  usedSlots?: number;
  totalSlots: number;
  supplier: string;
  costPrice: number;
  expiredAt: string;
  providerBySlot: Record<string, string | null>;
  note: string;
  matchRule?: "information" | "slot" | "both";
}

export interface PackageCategory {
  id: number;
  name: string;
  isPackage: boolean;
  requiresStorage?: boolean;
  packageNote?: string;
  serviceNote?: string;
}
