import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

type StartupPhase = "checking" | "downloading" | "applying";

type StartupLoadingScreenProps = {
  phase: StartupPhase;
  progress: number | null;
  onContinue?: () => void;
};

const loadingText: Record<StartupPhase, { title: string; detail: string }> = {
  checking: { title: "Đang kiểm tra cập nhật", detail: "Đang tìm phiên bản mới cho ứng dụng." },
  downloading: { title: "Đang tải bản cập nhật", detail: "Ứng dụng sẽ tiếp tục khi tải xong." },
  applying: { title: "Đang áp dụng bản cập nhật", detail: "Ứng dụng sẽ tự khởi động lại." },
};

export function StartupLoadingScreen({ phase, progress, onContinue }: StartupLoadingScreenProps) {
  const [reduceMotion, setReduceMotion] = useState(true);
  const sweep = useRef(new Animated.Value(0)).current;
  const percent = phase !== "checking" && progress !== null && Number.isFinite(progress)
    ? Math.round(Math.min(100, Math.max(0, progress)))
    : null;
  const animate = percent === null && !reduceMotion;
  const pulseOpacity = sweep.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.32, 1, 0.32] });
  const logoScale = sweep.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.97, 1.04, 0.97] });
  const { title, detail } = loadingText[phase];

  useEffect(() => {
    let active = true;
    let receivedMotionEvent = false;
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", (enabled) => {
      receivedMotionEvent = true;
      setReduceMotion(enabled);
    });
    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (active && !receivedMotionEvent) setReduceMotion(enabled);
    }).catch(() => {
      // Keep the static indicator if the system preference is unavailable.
    });
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    if (!animate) return;
    const animation = Animated.loop(Animated.timing(sweep, {
      toValue: 1,
      duration: 1_350,
      easing: Easing.inOut(Easing.sin),
      useNativeDriver: true,
      isInteraction: false,
    }));
    animation.start();
    return () => animation.stop();
  }, [animate, sweep]);

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.center}>
      <View style={styles.panel}>
        <Animated.View style={[styles.logoFrame, animate && { transform: [{ scale: logoScale }] }]}>
          <Image source={require("../../../../assets/icon.png")} style={styles.logo} accessible={false} />
        </Animated.View>

        <Text style={styles.title} accessibilityRole="header" accessibilityLiveRegion="polite">{title}</Text>
        <Text style={styles.detail}>{detail}</Text>

        <View style={styles.progress}>
          {percent !== null ? (
            <View accessible accessibilityRole="progressbar" accessibilityLabel="Tiến độ tải bản cập nhật" accessibilityValue={{ min: 0, max: 100, now: percent }}>
              <Text style={styles.percent}>{percent}%</Text>
              <View style={styles.track}>
                <View style={[styles.fill, { width: `${percent}%` }]} />
              </View>
            </View>
          ) : (
            <View style={[styles.track, styles.indeterminate]} importantForAccessibility="no-hide-descendants">
              {animate ? (
                <Animated.View style={[styles.pulse, { opacity: pulseOpacity }]} />
              ) : <View style={styles.pulse} />}
            </View>
          )}
        </View>

        {onContinue && (
          <Pressable accessibilityRole="button" onPress={onContinue} style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
            <Text style={styles.buttonText}>Tiếp tục với phiên bản hiện tại</Text>
          </Pressable>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  center: { flexGrow: 1, justifyContent: "center", alignItems: "center", padding: 24 },
  panel: { width: "100%", maxWidth: 360, alignItems: "center" },
  logoFrame: { width: 68, height: 68, borderRadius: 18, overflow: "hidden", marginBottom: 24 },
  logo: { width: "100%", height: "100%" },
  title: { color: "#0f172a", fontSize: 24, fontWeight: "700", textAlign: "center" },
  detail: { color: "#475569", fontSize: 15, lineHeight: 22, marginTop: 8, textAlign: "center" },
  progress: { width: "100%", marginTop: 24, marginBottom: 20 },
  percent: { color: "#1e40af", fontSize: 15, fontWeight: "700", textAlign: "right", marginBottom: 8 },
  track: { height: 6, borderRadius: 3, backgroundColor: "#dbeafe", overflow: "hidden" },
  indeterminate: { alignItems: "center" },
  fill: { height: "100%", borderRadius: 3, backgroundColor: "#2563eb" },
  pulse: { width: "32%", height: "100%", borderRadius: 3, backgroundColor: "#2563eb" },
  button: { minHeight: 48, justifyContent: "center", alignSelf: "stretch", paddingVertical: 10, paddingHorizontal: 12, borderRadius: 10 },
  pressed: { backgroundColor: "#dbeafe" },
  buttonText: { color: "#1e40af", fontSize: 15, fontWeight: "600", textAlign: "center" },
});
