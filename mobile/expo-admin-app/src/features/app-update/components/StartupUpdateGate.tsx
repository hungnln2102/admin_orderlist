import { checkForUpdateAsync, fetchUpdateAsync, isEnabled, reloadAsync, useUpdates } from "expo-updates";
import { useEffect, useRef, useState, type PropsWithChildren } from "react";
import { StyleSheet, Text, View } from "react-native";
import { StartupLoadingScreen } from "./StartupLoadingScreen";

const CHECK_TIMEOUT_MS = 8_000;
type Phase = "checking" | "downloading" | "applying" | "ready";

export function StartupUpdateGate({ children, showVersionDetails = true }: PropsWithChildren<{ showVersionDetails?: boolean }>) {
  const updates = useUpdates();
  const [phase, setPhase] = useState<Phase>(isEnabled && updates.restartCount === 0 ? "checking" : "ready");
  const [updateFailed, setUpdateFailed] = useState(false);
  const checkingStarted = useRef(false);
  const continued = useRef(false);
  const reloadAttempted = useRef(false);
  const running = updates.currentlyRunning;

  function continueWithCurrentVersion() {
    if (reloadAttempted.current) return;
    continued.current = true;
    setPhase("ready");
  }

  useEffect(() => {
    if (phase !== "checking") return;
    const timeout = setTimeout(continueWithCurrentVersion, CHECK_TIMEOUT_MS);
    return () => clearTimeout(timeout);
  }, [phase]);

  useEffect(() => {
    if (phase !== "checking" || updates.isStartupProcedureRunning || checkingStarted.current || continued.current) return;
    checkingStarted.current = true;

    async function prepareUpdate() {
      try {
        const check = await checkForUpdateAsync();
        if (continued.current) return;
        const differentUpdate = check.isAvailable && check.manifest.id && check.manifest.id !== running.updateId;
        const rollback = check.isRollBackToEmbedded && !running.isEmbeddedLaunch;
        if (!differentUpdate && !rollback) {
          setPhase("ready");
          return;
        }

        setPhase("downloading");
        const result = await fetchUpdateAsync();
        if (continued.current) return;
        const newBundle = result.isNew && result.manifest.id && result.manifest.id !== running.updateId;
        const embeddedBundle = result.isRollBackToEmbedded && !running.isEmbeddedLaunch;
        setPhase(newBundle || embeddedBundle ? "applying" : "ready");
      } catch {
        if (continued.current) return;
        setUpdateFailed(true);
        setPhase("ready");
      }
    }

    void prepareUpdate();
  }, [phase, running.isEmbeddedLaunch, running.updateId, updates.isStartupProcedureRunning]);

  useEffect(() => {
    if (phase !== "applying" || continued.current || reloadAttempted.current) return;
    reloadAttempted.current = true;
    void reloadAsync().catch(() => {
      setUpdateFailed(true);
      setPhase("ready");
    });
  }, [phase]);

  const nativeProgress = updates.downloadProgress;
  const progress = updates.isDownloading && typeof nativeProgress === "number" && Number.isFinite(nativeProgress)
    ? Math.round(Math.min(1, Math.max(0, nativeProgress)) * 100)
    : null;
  const runningId = running.updateId ?? "Không có ID cập nhật";
  const runningDate = running.createdAt?.toLocaleString("vi-VN") ?? "Không có ngày phát hành";
  const source = !isEnabled ? "Cập nhật qua Expo đang tắt"
    : running.isEmbeddedLaunch || running.isEmergencyLaunch ? "Bản kèm APK"
    : running.channel ? `Bản OTA · ${running.channel}` : "Bản OTA";
  if (phase !== "ready") {
    return (
      <StartupLoadingScreen
        phase={phase}
        progress={phase === "applying" ? 100 : progress}
        onContinue={phase === "applying" ? undefined : continueWithCurrentVersion}
      />
    );
  }

  return (
    <View style={styles.root}>
      {showVersionDetails && <View style={styles.header}>
        <Text style={styles.headerTitle}>Phiên bản đang chạy</Text>
        <Text style={styles.meta}>ID: {runningId}</Text>
        <Text style={styles.meta}>Ngày: {runningDate}</Text>
        <Text style={styles.meta}>Nguồn: {source}</Text>
        {running.runtimeVersion && <Text style={styles.meta}>Runtime: {running.runtimeVersion}</Text>}
        {updateFailed && <Text style={styles.warning}>Cập nhật chưa hoàn tất. Đang dùng phiên bản hiện tại.</Text>}
      </View>}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#f5f7fb" },
  header: { padding: 16, gap: 4, backgroundColor: "#eaf2ff", borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "#cbd5e1" },
  headerTitle: { fontSize: 15, fontWeight: "700", color: "#0f172a" },
  meta: { color: "#475569", fontSize: 12 },
  warning: { color: "#92400e", marginTop: 6 },
});
