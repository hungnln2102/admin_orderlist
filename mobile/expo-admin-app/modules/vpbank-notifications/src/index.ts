import { NativeModule, requireOptionalNativeModule } from 'expo-modules-core';

export type Transaction = {
  direction: 'in' | 'out';
  amount: number;
  balance: number | null;
  receivedAt: number;
};

export type Snapshot = {
  permissionGranted: boolean;
  transaction: Transaction | null;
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
  openSettings(): Promise<void>;
  startCapture(): Promise<void>;
  clearSample(): Promise<void>;
}

export default requireOptionalNativeModule<VpbankNotifications>('VpbankNotifications');
