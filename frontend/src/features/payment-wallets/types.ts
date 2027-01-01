export type PaymentTabKey = "bank" | "usdt";

export interface BankAccountItem {
  id: number;
  label?: string | null;
  accountNumber: string;
  accountHolder: string;
  bankDisplayName?: string | null;
  bankBin?: string | null;
  bankShortCode?: string | null;
  qrNotePrefix?: string | null;
  accountScope?: "SHOP" | "PERSONAL";
  isDefault: boolean;
  isActive: boolean;
  totalReceived: number;
  totalWithdrawn: number;
  balanceRemaining: number;
  cardLastDigits?: string | null;
}

export interface UsdtNetworkAddress {
  network: string;
  address: string;
}

export interface UsdtWalletItem {
  id: number;
  label?: string | null;
  walletAddress: string;
  network: string;
  networkAddresses?: UsdtNetworkAddress[];
  isDefault: boolean;
  isActive: boolean;
  totalReceived: number;
  totalWithdrawn: number;
  balanceRemaining: number;
}

export interface WalletFormData {
  accountNumber: string;
  accountHolder: string;
  bankDisplayName: string;
  bankShortCode: string;
  bankBin: string;
  qrNotePrefix: string;
  label: string;
  walletAddress: string;
  network: string;
  networkAddresses?: UsdtNetworkAddress[];
  accountScope: "SHOP" | "PERSONAL";
  isDefault: boolean;
  isActive: boolean;
  cardLastDigits?: string;
}

export interface WalletTarget {
  id: number;
  type: "bank" | "usdt";
  title: string;
}
