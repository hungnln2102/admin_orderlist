import { useEffect, useRef, useState } from "react";
import { Animated, BackHandler, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import WebView from "react-native-webview";
import { API_BASE_URL } from "../../config/env";
import { StartupLoadingScreen } from "../app-update/components/StartupLoadingScreen";
import { HealthCheckScreen } from "../health-check/screens/HealthCheckScreen";
import { VpbankNotificationsCard } from "../vpbank-notifications/components/VpbankNotificationsCard";

const adminOrigin = new URL(API_BASE_URL).origin;
const startUrl = `${adminOrigin}/dashboard`;
const mobileAgent = "MavrykAdminMobile/1";

function parseUrl(value: string) {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

export function AdminWorkspace() {
  const webView = useRef<WebView<object>>(null);
  const canGoBack = useRef(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [bootOverlayVisible, setBootOverlayVisible] = useState(true);
  const [bootProgress, setBootProgress] = useState(55);
  const bootFade = useRef(new Animated.Value(1)).current;
  const isDismissingBoot = useRef(false);

  function dismissBootOverlay() {
    if (!bootOverlayVisible || isDismissingBoot.current) return;
    isDismissingBoot.current = true;
    setBootProgress(100);
    Animated.timing(bootFade, {
      toValue: 0,
      duration: 320,
      useNativeDriver: true,
    }).start(() => {
      setBootOverlayVisible(false);
    });
  }

  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      if (!canGoBack.current || !webView.current) return false;
      webView.current.goBack();
      return true;
    });
    return () => subscription.remove();
  }, []);

  function openExternal(value: string) {
    const url = parseUrl(value);
    if (url?.protocol === "https:") void Linking.openURL(url.href).catch(() => undefined);
  }

  if (Platform.OS === "web") {
    return <View style={styles.error}>
      <Pressable accessibilityRole="link" onPress={() => openExternal(startUrl)}>
        <Text style={styles.action}>Mở trang quản trị</Text>
      </Pressable>
    </View>;
  }

  return (
    <View style={styles.root}>
      <WebView<object>
        key={loadAttempt}
        ref={webView}
        source={{ uri: startUrl }}
        applicationNameForUserAgent={mobileAgent}
        originWhitelist={["*"]}
        allowsBackForwardNavigationGestures
        allowFileAccess={false}
        mixedContentMode="never"
        setSupportMultipleWindows
        onShouldStartLoadWithRequest={(request) => {
          const url = parseUrl(request.url);
          if (url?.protocol === "https:" && url.origin === adminOrigin) return true;
          if (request.isTopFrame !== false) openExternal(request.url);
          return false;
        }}
        onOpenWindow={({ nativeEvent }) => openExternal(nativeEvent.targetUrl)}
        onNavigationStateChange={(state) => { canGoBack.current = state.canGoBack; }}
        onMessage={({ nativeEvent }) => {
          if (parseUrl(nativeEvent.url)?.origin === adminOrigin && nativeEvent.data === "open-device-settings") {
            setSettingsOpen(true);
          }
        }}
        onLoadProgress={({ nativeEvent }) => {
          if (bootOverlayVisible) {
            const pct = Math.round(55 + Math.max(0, Math.min(1, nativeEvent.progress)) * 42);
            setBootProgress((prev) => (pct > prev ? pct : prev));
          }
        }}
        onLoadEnd={() => {
          dismissBootOverlay();
        }}
        onError={() => {
          setBootOverlayVisible(false);
          setFailed(true);
        }}
        style={styles.webView}
      />
      {bootOverlayVisible && !failed && (
        <Animated.View style={[styles.bootOverlay, { opacity: bootFade }]}>
          <StartupLoadingScreen
            phase="connecting"
            progress={bootProgress}
            onContinue={dismissBootOverlay}
          />
        </Animated.View>
      )}
      {failed && (
        <View style={styles.error}>
          <Text style={styles.errorTitle}>Không kết nối được trang quản trị</Text>
          <Pressable accessibilityRole="button" onPress={() => {
            setFailed(false);
            isDismissingBoot.current = false;
            setBootProgress(55);
            bootFade.setValue(1);
            setBootOverlayVisible(true);
            canGoBack.current = false;
            setLoadAttempt((attempt) => attempt + 1);
          }}>
            <Text style={styles.action}>Thử lại</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => setSettingsOpen(true)}>
            <Text style={styles.action}>Cài đặt thiết bị</Text>
          </Pressable>
        </View>
      )}
      <Modal
        visible={settingsOpen}
        animationType="slide"
        onRequestClose={() => setSettingsOpen(false)}
      >
        <View style={styles.settings}>
          <View style={styles.heading}>
            <Text accessibilityRole="header" style={styles.title}>Cài đặt thiết bị</Text>
            <Pressable accessibilityRole="button" onPress={() => setSettingsOpen(false)} hitSlop={10}>
              <Text style={styles.close}>Đóng</Text>
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled">
            {Platform.OS === "android" && <VpbankNotificationsCard />}
            <HealthCheckScreen />
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#0b0f19" },
  webView: { backgroundColor: "#0b0f19" },
  bootOverlay: { ...StyleSheet.absoluteFillObject, zIndex: 20 },
  settings: { flex: 1, backgroundColor: "#f5f7fb" },
  heading: { padding: 18, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { fontSize: 20, fontWeight: "700", color: "#0f172a" },
  close: { color: "#1d4ed8", fontSize: 16, fontWeight: "600" },
  error: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center", backgroundColor: "#0b0f19", gap: 16 },
  errorTitle: { color: "#f8fafc", fontSize: 17, fontWeight: "600", textAlign: "center" },
  action: { color: "#67e8f9", padding: 12, fontSize: 16, fontWeight: "600" },
});
