import { useEffect, useState } from "react";
import { AppState, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import native, { type SyncStatus } from "../../../../modules/vpbank-notifications/src";
import { API_BASE_URL } from "../../../config/env";

const formatVnd = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" });

const SYNC_STATUS_LABEL: Record<SyncStatus, string> = {
  SYNCED: "Đã đồng bộ financial_accounts",
  PENDING: "Đang chờ đồng bộ",
  UNMAPPED: "Chưa khớp tài khoản trên hệ thống",
  FAILED: "Đồng bộ thất bại",
  UNCONFIGURED: "Chưa cấu hình mã xác thực",
};

export function VpbankNotificationsCard() {
  const [snapshot, setSnapshot] = useState(() => native?.getSnapshot());
  const [settingsError, setSettingsError] = useState(false);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [captureBusy, setCaptureBusy] = useState(false);
  const [ingestKeyInput, setIngestKeyInput] = useState("");
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  useEffect(() => {
    const reader = native;
    if (!reader) return;
    const refresh = () => setSnapshot(reader.getSnapshot());
    void reader.configureSync(API_BASE_URL, null).then(refresh).catch(() => {});
    const transactionSubscription = reader.addListener("onTransaction", refresh);
    const sampleSubscription = reader.addListener("onSample", refresh);
    const appStateSubscription = AppState.addEventListener("change", (state) => {
      if (state === "active") refresh();
    });
    refresh();
    return () => {
      transactionSubscription.remove();
      sampleSubscription.remove();
      appStateSubscription.remove();
    };
  }, []);

  const accounts = snapshot?.accounts?.length
    ? snapshot.accounts
    : snapshot?.transaction
      ? [snapshot.transaction]
      : [];
  const sample = snapshot?.sample;
  const sampleFields = sample ? [
    ["title", sample.title],
    ["text", sample.text],
    ["bigText", sample.bigText],
    ["textLines", sample.textLines?.join("\n")],
  ] : [];

  async function updateCapture(action: "start" | "clear") {
    if (!native) return;
    setCaptureBusy(true);
    setCaptureError(null);
    try {
      if (action === "start") await native.startCapture();
      else await native.clearSample();
      setSnapshot(native.getSnapshot());
    } catch {
      setCaptureError(action === "start" ? "Không bật được ghi nhận mẫu." : "Không xóa được mẫu.");
    } finally {
      setCaptureBusy(false);
    }
  }

  async function saveIngestKey() {
    if (!native) return;
    const trimmed = ingestKeyInput.trim();
    if (!trimmed) {
      setSyncMessage("Vui lòng nhập mã xác thực thiết bị.");
      return;
    }
    setSyncBusy(true);
    setSyncMessage(null);
    try {
      await native.configureSync(API_BASE_URL, trimmed);
      setIngestKeyInput("");
      await native.syncPending();
      setSnapshot(native.getSnapshot());
      setSyncMessage("Đã lưu mã xác thực và kiểm tra đồng bộ.");
    } catch {
      setSyncMessage("Không lưu được mã xác thực thiết bị.");
    } finally {
      setSyncBusy(false);
    }
  }

  async function runSyncPending() {
    if (!native) return;
    setSyncBusy(true);
    setSyncMessage(null);
    try {
      const syncedCount = await native.syncPending();
      setSnapshot(native.getSnapshot());
      setSyncMessage(syncedCount > 0 ? `Đã đồng bộ ${syncedCount} giao dịch.` : "Đã kiểm tra hàng đợi đồng bộ.");
    } catch {
      setSyncMessage("Không đồng bộ được tới máy chủ.");
    } finally {
      setSyncBusy(false);
    }
  }

  return (
    <View style={styles.card}>
      <Text style={styles.title}>Biến động số dư VPBank</Text>
      {!snapshot ? (
        <Text>Hãy mở bản APK Android của mavrykpremium để đọc thông báo.</Text>
      ) : (
        <>
          <Text accessibilityLiveRegion="polite">
            {snapshot.permissionGranted ? "Đã cấp quyền đọc thông báo" : "Chưa cấp quyền đọc thông báo"}
          </Text>
          <Pressable
            accessibilityRole="button"
            style={styles.button}
            onPress={async () => {
              setSettingsError(false);
              try {
                await native?.openSettings();
              } catch {
                setSettingsError(true);
              }
            }}
          >
            <Text style={styles.buttonText}>Mở cài đặt quyền thông báo</Text>
          </Pressable>
          {settingsError && <Text accessibilityRole="alert">Không mở được cài đặt quyền thông báo.</Text>}

          <View style={styles.capture}>
            <Text style={styles.amount}>Đồng bộ financial_accounts</Text>
            <Text>
              {snapshot.hasIngestKey ? "Đã lưu mã xác thực thiết bị." : "Chưa cấu hình mã xác thực thiết bị."}
              {snapshot.pendingCount > 0 ? ` · ${snapshot.pendingCount} mục chờ đồng bộ` : ""}
            </Text>
            <TextInput
              value={ingestKeyInput}
              onChangeText={setIngestKeyInput}
              placeholder={snapshot.hasIngestKey ? "Nhập mã mới để thay thế..." : "Nhập VPBANK_MOBILE_INGEST_KEY"}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              style={styles.input}
            />
            <View style={styles.rowActions}>
              <Pressable
                accessibilityRole="button"
                disabled={syncBusy}
                style={[styles.button, styles.flexButton, syncBusy && styles.disabled]}
                onPress={saveIngestKey}
              >
                <Text style={styles.buttonText}>Lưu khóa</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={syncBusy || snapshot.pendingCount === 0}
                style={[styles.button, styles.flexButton, (syncBusy || snapshot.pendingCount === 0) && styles.disabled]}
                onPress={runSyncPending}
              >
                <Text style={styles.buttonText}>Đồng bộ lại</Text>
              </Pressable>
            </View>
            {syncMessage && <Text accessibilityLiveRegion="polite">{syncMessage}</Text>}
          </View>

          <View accessibilityLiveRegion="polite" style={styles.capture}>
            <Text style={styles.amount}>Tài khoản đã nhận diện ({accounts.length})</Text>
            {accounts.length > 0 ? (
              accounts.map((item) => (
                <View key={item.accountKey} style={styles.accountCard}>
                  <View style={styles.fieldRow}>
                    <Text style={styles.fieldLabel}>
                      {item.accountLabel
                        ? `${item.accountLabel} (${item.accountMask ?? item.accountKey})`
                        : `${item.instrumentKind === "CARD" ? "Thẻ" : "Tài khoản"}: ${item.accountMask ?? "Chưa rõ số"}`}
                    </Text>
                    <Text selectable style={styles.schemaMeta}>
                      finance.vpbank_app_evidence.account_mask → finance.financial_accounts.account_number
                    </Text>
                  </View>

                  <View style={styles.fieldRow}>
                    <Text style={styles.amount}>
                      {item.direction === "in" ? "+" : "-"} {formatVnd.format(item.amount)}
                    </Text>
                    <Text selectable style={styles.schemaMeta}>
                      finance.vpbank_app_evidence.direction, amount → finance.financial_account_ledger.amount
                    </Text>
                  </View>

                  {item.balance != null && (
                    <View style={styles.fieldRow}>
                      <Text>{item.instrumentKind === "CARD" ? "Giá trị VPBank báo" : "Số dư thực tế"}: {formatVnd.format(item.balance)}</Text>
                      <Text selectable style={styles.schemaMeta}>
                        finance.vpbank_app_evidence.observed_balance → finance.financial_accounts.balance
                      </Text>
                    </View>
                  )}

                  {item.content != null && (
                    <View style={styles.fieldRow}>
                      <Text selectable>Nội dung: {item.content}</Text>
                      <Text selectable style={styles.schemaMeta}>
                        finance.vpbank_app_evidence.content → finance.financial_account_ledger.description
                      </Text>
                    </View>
                  )}

                  <View style={styles.fieldRow}>
                    <Text>Nhận lúc {new Date(item.receivedAt).toLocaleString("vi-VN")}</Text>
                    <Text selectable style={styles.schemaMeta}>
                      finance.vpbank_app_evidence.occurred_at → finance.personal_debit_transaction_logs.occurred_at
                    </Text>
                  </View>

                  <View style={styles.fieldRow}>
                    <Text style={styles.syncLabel}>
                      {SYNC_STATUS_LABEL[item.syncStatus]}
                      {item.syncError ? ` · ${item.syncError}` : ""}
                    </Text>
                    <Text selectable style={styles.schemaMeta}>
                      finance.vpbank_app_evidence.status, reason, financial_account_id, ledger_id
                    </Text>
                  </View>
                </View>
              ))
            ) : (
              <Text>Chưa nhận diện được thông báo biến động số dư.</Text>
            )}
          </View>

          <View style={styles.capture}>
            <Text style={styles.amount}>Mẫu thông báo VPBank</Text>
            <Text accessibilityLiveRegion="polite">
              {snapshot.captureArmed
                ? "Đang chờ một thông báo VPBank NEO mới."
                : sample ? "Đã ghi nhận một mẫu trên điện thoại." : "Chưa có mẫu thông báo."}
            </Text>
            <Pressable
              accessibilityRole="button"
              disabled={!snapshot.permissionGranted || snapshot.captureArmed || captureBusy}
              style={[
                styles.button,
                (!snapshot.permissionGranted || snapshot.captureArmed || captureBusy) && styles.disabled,
              ]}
              onPress={() => updateCapture("start")}
            >
              <Text style={styles.buttonText}>Ghi nhận mẫu VPBank</Text>
            </Pressable>
            {sample && (
              <>
                <Text>Nhận lúc {new Date(sample.receivedAt).toLocaleString("vi-VN")}</Text>
                {sampleFields.map(([label, value]) => (
                  <View key={label} style={styles.details}>
                    <Text style={styles.fieldLabel}>{label}</Text>
                    <Text selectable>{value ?? "Không có trường này"}</Text>
                  </View>
                ))}
              </>
            )}
            {(sample || snapshot.captureArmed) && (
              <Pressable accessibilityRole="button" disabled={captureBusy} onPress={() => updateCapture("clear")}>
                <Text style={styles.clearButton}>{sample ? "Xóa mẫu" : "Dừng ghi nhận"}</Text>
              </Pressable>
            )}
            {captureError && <Text accessibilityRole="alert">{captureError}</Text>}
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 20,
    marginTop: 16,
    padding: 16,
    gap: 10,
    borderRadius: 12,
    backgroundColor: "#ffffff",
  },
  title: { fontSize: 19, fontWeight: "700", color: "#0f172a" },
  button: {
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 12,
    backgroundColor: "#2563eb",
    paddingHorizontal: 12,
  },
  flexButton: { flex: 1 },
  rowActions: { flexDirection: "row", gap: 8 },
  input: {
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: "#0f172a",
    backgroundColor: "#f8fafc",
  },
  buttonText: { color: "#ffffff", fontWeight: "600" },
  disabled: { backgroundColor: "#64748b" },
  capture: { gap: 8, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "#cbd5e1" },
  accountCard: {
    gap: 8,
    padding: 12,
    borderRadius: 10,
    backgroundColor: "#f8fafc",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#cbd5e1",
  },
  fieldRow: { gap: 2 },
  fieldLabel: { color: "#334155", fontWeight: "600" },
  schemaMeta: { color: "#64748b", fontSize: 11, fontFamily: "monospace" },
  syncLabel: { color: "#1d4ed8", fontSize: 13, fontWeight: "500" },
  clearButton: { color: "#1d4ed8", fontWeight: "600", paddingVertical: 10 },
  details: { gap: 4 },
  amount: { fontSize: 16, fontWeight: "600", color: "#0f172a" },
});
