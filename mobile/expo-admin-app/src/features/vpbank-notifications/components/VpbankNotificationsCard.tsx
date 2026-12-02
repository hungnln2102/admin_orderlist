import { useEffect, useState } from "react";
import { AppState, Pressable, StyleSheet, Text, View } from "react-native";
import native from "../../../../modules/vpbank-notifications/src";
const formatVnd = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" });

export function VpbankNotificationsCard() {
  const [snapshot, setSnapshot] = useState(() => native?.getSnapshot());
  const [settingsError, setSettingsError] = useState(false);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [captureBusy, setCaptureBusy] = useState(false);

  useEffect(() => {
    const reader = native;
    if (!reader) return;
    const refresh = () => setSnapshot(reader.getSnapshot());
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

  const transaction = snapshot?.transaction;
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
          <View accessibilityLiveRegion="polite" style={styles.details}>
            {transaction ? (
              <>
                <Text style={styles.amount}>
                  {transaction.direction === "in" ? "Tiền vào" : "Tiền ra"} · {formatVnd.format(transaction.amount)}
                </Text>
                <Text>Nhận lúc {new Date(transaction.receivedAt).toLocaleString("vi-VN")}</Text>
                {transaction.balance != null && <Text>Số dư {formatVnd.format(transaction.balance)}</Text>}
              </>
            ) : (
              <Text>Chưa nhận diện được thông báo biến động số dư.</Text>
            )}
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
  },
  buttonText: { color: "#ffffff", fontWeight: "600" },
  disabled: { backgroundColor: "#64748b" },
  capture: { gap: 8, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "#cbd5e1" },
  fieldLabel: { color: "#334155", fontWeight: "600" },
  clearButton: { color: "#1d4ed8", fontWeight: "600", paddingVertical: 10 },
  details: { gap: 4 },
  amount: { fontSize: 16, fontWeight: "600", color: "#0f172a" },
});
