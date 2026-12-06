import { NativeModule, requireOptionalNativeModule } from 'expo-modules-core';

export type SyncStatus = 'PENDING' | 'SYNCED' | 'UNMAPPED' | 'FAILED' | 'UNCONFIGURED';

export type Transaction = {
  accountKey: string;
  accountMask: string | null;
  instrumentKind: 'BANK_ACCOUNT' | 'CARD' | null;
  direction: 'in' | 'out';
  amount: number;
  balance: number | null;
  content: string | null;
  receivedAt: number;
  fingerprint: string;
  syncStatus: SyncStatus;
  syncError: string | null;
  accountLabel: string | null;
  syncedAt: number | null;
};

export type Snapshot = {
  permissionGranted: boolean;
  transaction: Transaction | null;
  accounts: Transaction[];
  pendingCount: number;
  hasIngestKey: boolean;
  apiBaseUrl: string;
  captureArmed: boolean;
  sample: NotificationSample | null;
};

export type NotificationSample = {
  receivedAt: number;
  title: string | null;
  text: string | null;
  bigText: string | null;
  textLines: string[] | null;
};

declare class VpbankNotifications extends NativeModule<{
  onTransaction: (transaction: Transaction) => void;
  onSample: (sample: NotificationSample) => void;
}> {
  getSnapshot(): Snapshot;
  configureSync(apiBaseUrl: string | null, ingestKey: string | null): Promise<boolean>;
  syncPending(): Promise<number>;
  openSettings(): Promise<void>;
  startCapture(): Promise<void>;
  clearSample(): Promise<void>;
}

export default requireOptionalNativeModule<VpbankNotifications>('VpbankNotifications');
