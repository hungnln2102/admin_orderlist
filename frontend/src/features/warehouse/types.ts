export type WarehouseSlotStatus =
  | "AVAILABLE"
  | "IN_USE"
  | "EXPIRED"
  | "RESERVED"
  | "UNAVAILABLE";

export type WarehouseSlotSessionState =
  | "VERIFYING"
  | "IDLE"
  | "AUTHENTICATED";

export interface WarehouseServiceSlot {
  id: number;
  display_name: string;
  category: string;
  variant_tag?: string;
  login_url?: string;
  password?: string;
  backup_email?: string;
  two_fa?: string;
  otp_type?: string;
  provider_key?: string | null;
  package_usage?: { used: number; total: number };
  otp_enabled?: boolean | null;
  status_check_enabled?: boolean | null;
  status_provider_key?: string | null;
  profile_name?: string | null;
  expires_at?: string;
  raw_expires_at?: string;
  note?: string;
  session_auth_state?: WarehouseSlotSessionState;
  is_authenticated?: boolean;
  session_checked_at?: string | null;
  status: WarehouseSlotStatus;
}

export interface WarehouseSlotEditFormData {
  tagIds?: string[];
  accountUsername: string;
  serviceName: string;
  variantTag: string;
  password: string;
  backupEmail: string;
  twoFa: string;
  otpType?: string;
  providerKey?: string;
  otpEnabled?: boolean;
  statusCheckEnabled?: boolean;
  statusProviderKey?: string;
  profileName?: string;
  expiresAt: string;
  note: string;
  saveTagToCatalog?: boolean;
}

export interface WarehouseAccountItem {
  browser_state?: string;
  id: number;
  account: string;
  created_at: string;
  updated_at: string;
  services: WarehouseServiceSlot[];
}

export interface SystemProduct {
  id: number;
  name: string;
  isActive?: boolean;
  tags?: string[];
}

export interface ServiceNameCategoryItem {
  id: number;
  name: string;
  category: string;
  loginUrl?: string | null;
  productId?: number | null;
  systemProductName?: string | null;
  isPackage?: boolean;
  requiresStorage?: boolean;
  totalSlots?: number;
  inStockSlots: number;
  reservedSlots: number;
  totalAccounts?: number;
  inStockAccounts?: number;
  reservedAccounts?: number;
  variants?: Array<{ tag: string; accountCount: number }>;
  availableTags?: string[];
  status: "ACTIVE" | "LOW_STOCK" | "OUT_OF_STOCK";
}

export interface WarehouseAccountFormData {
  tagIds?: string[];
  otpEnabled?: boolean;
  statusCheckEnabled?: boolean;
  statusProviderKey?: string;
  account: string;
  serviceName: string;
  category: string;
  variantTag: string;
  password: string;
  backupEmail: string;
  twoFa: string;
  providerKey?: string;
  expiresAt: string;
  note: string;
  createPackage?: boolean;
  hasLinkedAccount?: boolean;
  linkedAccountRole?: "storage" | "main";
  linkedAccountId?: number | null;
  storageTotal?: string;
}

export interface CatalogFormData {
  name: string;
  category: string;
  productId?: number | null;
  loginUrl?: string;
}

export interface CatalogEditFormData {
  id: number;
  name: string;
  category: string;
  productId?: number | null;
  loginUrl: string;
}

export interface WarehouseAddServiceFormData {
  tagIds?: string[];
  serviceName: string;
  category: string;
  variantTag: string;
  password: string;
  backupEmail: string;
  twoFa: string;
  expiresAt: string;
  note: string;
  providerKey?: string;
}
