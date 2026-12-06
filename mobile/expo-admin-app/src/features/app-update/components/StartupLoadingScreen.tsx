import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  Dimensions,
  Easing,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { StatusBar } from "expo-status-bar";

export type StartupPhase = "checking" | "downloading" | "applying" | "connecting";

interface StartupLoadingScreenProps {
  phase: StartupPhase;
  progress: number | null;
  statusText?: string;
  onContinue?: () => void;
}

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get("window");

const PHASE_COPY: Record<StartupPhase, { title: string; subtitle: string }> = {
  checking: {
    title: "Đang kiểm tra cập nhật",
    subtitle: "Đồng bộ cấu hình hệ thống mới nhất...",
  },
  downloading: {
    title: "Đang tải tài nguyên mới",
    subtitle: "Đang tải gói nâng cấp giao diện...",
  },
  applying: {
    title: "Đang áp dụng phiên bản",
    subtitle: "Chuẩn bị khởi chạy lại ứng dụng...",
  },
  connecting: {
    title: "Đang vào Dashboard",
    subtitle: "Kết nối dữ liệu tổng quan Mavryk Admin...",
  },
};

const SPARKLE_STARS = [
  { id: 1, left: 0.14, top: 0.14, size: 12, color: "#E0F2FE", delay: 0, duration: 2400 },
  { id: 2, left: 0.82, top: 0.17, size: 14, color: "#FBCFE8", delay: 400, duration: 2800 },
  { id: 3, left: 0.25, top: 0.28, size: 9, color: "#C7D2FE", delay: 900, duration: 2200 },
  { id: 4, left: 0.72, top: 0.31, size: 11, color: "#BAE6FD", delay: 1300, duration: 2600 },
  { id: 5, left: 0.11, top: 0.48, size: 10, color: "#FDE68A", delay: 650, duration: 3000 },
  { id: 6, left: 0.88, top: 0.45, size: 12, color: "#FBCFE8", delay: 200, duration: 2500 },
  { id: 7, left: 0.48, top: 0.11, size: 10, color: "#F8FAFC", delay: 1100, duration: 2700 },
  { id: 8, left: 0.61, top: 0.22, size: 8, color: "#DDD6FE", delay: 1600, duration: 2100 },
  { id: 9, left: 0.19, top: 0.74, size: 9, color: "#C4B5FD", delay: 500, duration: 2900 },
  { id: 10, left: 0.83, top: 0.76, size: 10, color: "#FBCFE8", delay: 1400, duration: 2400 },
];

const SAKURA_PETALS = [
  { id: 1, startX: 0.12, driftX: 48, scale: 0.95, duration: 7600, delay: 0, opacity: 0.78 },
  { id: 2, startX: 0.34, driftX: -36, scale: 0.8, duration: 8400, delay: 1200, opacity: 0.65 },
  { id: 3, startX: 0.58, driftX: 44, scale: 1.05, duration: 7900, delay: 2400, opacity: 0.82 },
  { id: 4, startX: 0.78, driftX: -42, scale: 0.85, duration: 8800, delay: 600, opacity: 0.7 },
  { id: 5, startX: 0.9, driftX: -52, scale: 0.75, duration: 7200, delay: 3300, opacity: 0.68 },
  { id: 6, startX: 0.46, driftX: 38, scale: 0.9, duration: 9100, delay: 4200, opacity: 0.72 },
];

function SparkleStar({
  left,
  top,
  size,
  color,
  delay,
  duration,
  reduceMotion,
}: {
  left: number;
  top: number;
  size: number;
  color: string;
  delay: number;
  duration: number;
  reduceMotion: boolean;
}) {
  const pulse = useRef(new Animated.Value(0.35)).current;

  useEffect(() => {
    if (reduceMotion) {
      pulse.setValue(0.7);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(delay),
        Animated.timing(pulse, {
          toValue: 1,
          duration: duration * 0.5,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0.25,
          duration: duration * 0.5,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [delay, duration, pulse, reduceMotion]);

  const scale = pulse.interpolate({
    inputRange: [0.25, 1],
    outputRange: [0.68, 1.15],
  });

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.starAnchor,
        {
          left: left * SCREEN_WIDTH - size / 2,
          top: top * SCREEN_HEIGHT - size / 2,
          width: size,
          height: size,
          opacity: pulse,
          transform: [{ scale }],
        },
      ]}
    >
      {/* Subtle core halo */}
      <View
        style={{
          position: "absolute",
          width: size * 0.65,
          height: size * 0.65,
          borderRadius: 999,
          backgroundColor: color,
          opacity: 0.22,
        }}
      />
      {/* Vertical 4-point anime flare */}
      <View
        style={{
          position: "absolute",
          width: Math.max(1.4, size * 0.13),
          height: size,
          borderRadius: 999,
          backgroundColor: color,
        }}
      />
      {/* Horizontal 4-point anime flare */}
      <View
        style={{
          position: "absolute",
          width: size,
          height: Math.max(1.4, size * 0.13),
          borderRadius: 999,
          backgroundColor: color,
        }}
      />
      {/* Crisp core dot */}
      <View
        style={{
          width: Math.max(2, size * 0.22),
          height: Math.max(2, size * 0.22),
          borderRadius: 999,
          backgroundColor: "#FFFFFF",
        }}
      />
    </Animated.View>
  );
}

function SakuraPetal({
  startX,
  driftX,
  scale,
  duration,
  delay,
  opacity,
  reduceMotion,
}: {
  startX: number;
  driftX: number;
  scale: number;
  duration: number;
  delay: number;
  opacity: number;
  reduceMotion: boolean;
}) {
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reduceMotion) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(delay),
        Animated.timing(progress, {
          toValue: 1,
          duration,
          easing: Easing.linear,
          useNativeDriver: true,
        }),
        Animated.timing(progress, {
          toValue: 0,
          duration: 0,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [delay, duration, progress, reduceMotion]);

  if (reduceMotion) return null;

  const translateY = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [-30, SCREEN_HEIGHT + 40],
  });
  const translateX = progress.interpolate({
    inputRange: [0, 0.35, 0.7, 1],
    outputRange: [0, driftX * 0.55, driftX * 0.2, driftX],
  });
  const rotate = progress.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: ["0deg", "125deg", "260deg"],
  });
  const fade = progress.interpolate({
    inputRange: [0, 0.08, 0.85, 1],
    outputRange: [0, opacity, opacity, 0],
  });

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.petalWrap,
        {
          left: startX * SCREEN_WIDTH,
          opacity: fade,
          transform: [{ translateY }, { translateX }, { rotate }, { scale }],
        },
      ]}
    >
      <View style={styles.petalBody}>
        <View style={styles.petalHighlight} />
      </View>
    </Animated.View>
  );
}

export function StartupLoadingScreen({
  phase,
  progress,
  statusText,
  onContinue,
}: StartupLoadingScreenProps) {
  const [reduceMotion, setReduceMotion] = useState(false);
  const [showSlowFallback, setShowSlowFallback] = useState(false);
  const resolvedProgress = progress ?? (phase === "checking" ? 20 : phase === "downloading" ? 45 : 100);
  const clampedProgress = Math.max(4, Math.min(100, Math.round(resolvedProgress)));

  const orbitSpin = useRef(new Animated.Value(0)).current;
  const breathScale = useRef(new Animated.Value(1)).current;
  const cometAnim = useRef(new Animated.Value(0)).current;
  const progressAnim = useRef(new Animated.Value(clampedProgress)).current;

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (active) setReduceMotion(Boolean(enabled));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!onContinue) {
      setShowSlowFallback(false);
      return;
    }
    const timer = setTimeout(() => {
      setShowSlowFallback(true);
    }, 9500);
    return () => clearTimeout(timer);
  }, [onContinue]);

  useEffect(() => {
    Animated.timing(progressAnim, {
      toValue: clampedProgress,
      duration: reduceMotion ? 0 : 280,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [clampedProgress, progressAnim, reduceMotion]);

  useEffect(() => {
    if (reduceMotion) return;
    const orbitLoop = Animated.loop(
      Animated.timing(orbitSpin, {
        toValue: 1,
        duration: 14000,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );
    const breathLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(breathScale, {
          toValue: 1.045,
          duration: 2400,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(breathScale, {
          toValue: 1,
          duration: 2400,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );
    const cometLoop = Animated.loop(
      Animated.sequence([
        Animated.delay(1400),
        Animated.timing(cometAnim, {
          toValue: 1,
          duration: 1450,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.delay(3600),
        Animated.timing(cometAnim, {
          toValue: 0,
          duration: 0,
          useNativeDriver: true,
        }),
      ])
    );

    orbitLoop.start();
    breathLoop.start();
    cometLoop.start();

    return () => {
      orbitLoop.stop();
      breathLoop.stop();
      cometLoop.stop();
    };
  }, [breathScale, cometAnim, orbitSpin, reduceMotion]);

  const copy = useMemo(() => PHASE_COPY[phase], [phase]);
  const barWidth = progressAnim.interpolate({
    inputRange: [0, 100],
    outputRange: ["0%", "100%"],
  });
  const spinDeg = orbitSpin.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "360deg"],
  });
  const reverseSpinDeg = orbitSpin.interpolate({
    inputRange: [0, 1],
    outputRange: ["360deg", "0deg"],
  });
  const cometTranslateX = cometAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [-110, SCREEN_WIDTH + 90],
  });
  const cometTranslateY = cometAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [-30, 185],
  });
  const cometOpacity = cometAnim.interpolate({
    inputRange: [0, 0.15, 0.78, 1],
    outputRange: [0, 0.95, 0.7, 0],
  });

  return (
    <View style={styles.root}>
      <StatusBar style="light" />

      {/* Layered Shinkai Twilight Sky Gradient */}
      <View pointerEvents="none" style={styles.skyLayerOne} />
      <View pointerEvents="none" style={styles.skyLayerTwo} />
      <View pointerEvents="none" style={styles.skyLayerHorizon} />

      {/* Soft Celestial Aura Orbs */}
      <View pointerEvents="none" style={styles.auraTopLeft} />
      <View pointerEvents="none" style={styles.auraCenterSakura} />
      <View pointerEvents="none" style={styles.auraBottomGlow} />

      {/* 4-Point Anime Sparkle Stars */}
      {SPARKLE_STARS.map((star) => (
        <SparkleStar
          key={star.id}
          left={star.left}
          top={star.top}
          size={star.size}
          color={star.color}
          delay={star.delay}
          duration={star.duration}
          reduceMotion={reduceMotion}
        />
      ))}

      {/* Shooting Star Comet */}
      {!reduceMotion && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.cometWrap,
            {
              opacity: cometOpacity,
              transform: [
                { translateX: cometTranslateX },
                { translateY: cometTranslateY },
                { rotate: "24deg" },
              ],
            },
          ]}
        >
          <View style={styles.cometTail} />
          <View style={styles.cometHead} />
        </Animated.View>
      )}

      {/* Drifting Sakura Petals */}
      {SAKURA_PETALS.map((petal) => (
        <SakuraPetal
          key={petal.id}
          startX={petal.startX}
          driftX={petal.driftX}
          scale={petal.scale}
          duration={petal.duration}
          delay={petal.delay}
          opacity={petal.opacity}
          reduceMotion={reduceMotion}
        />
      ))}

      {/* Top Brand Ribbon */}
      <View style={styles.topHeader}>
        <View style={styles.brandChip}>
          <View style={styles.brandChipDot} />
          <Text style={styles.brandTag}>MAVRYK STUDIO</Text>
        </View>
      </View>

      {/* Center Anime Medallion + Real Transparent White MK Monogram */}
      <View style={styles.centerContent}>
        <View style={styles.medallionStage}>
          <Animated.View
            style={[
              styles.haloRingOuter,
              {
                transform: [{ scale: breathScale }],
              },
            ]}
          />

          <Animated.View
            style={[
              styles.orbitalTrack,
              {
                transform: [{ rotate: spinDeg }],
              },
            ]}
          >
            <View style={styles.orbitalNodePink} />
            <View style={styles.orbitalNodeCyan} />
          </Animated.View>

          <Animated.View
            style={[
              styles.orbitalTrackInner,
              {
                transform: [{ rotate: reverseSpinDeg }],
              },
            ]}
          />

          <View style={styles.medallionCore}>
            <Image
              source={require("../../../../assets/logo-mk-mark.png")}
              style={styles.logoImage}
              resizeMode="contain"
              accessibilityLabel="Mavryk Admin Logo"
            />
          </View>
        </View>

        <Text style={styles.appTitle}>Mavryk Admin</Text>
        <Text style={styles.phaseTitle}>{copy.title}</Text>
        <Text style={styles.phaseSubtitle}>{statusText || copy.subtitle}</Text>

        {/* Glowing Game-style Progress Bar */}
        <View style={styles.progressSection}>
          <View style={styles.progressTrack}>
            <Animated.View style={[styles.progressFill, { width: barWidth }]}>
              <View style={styles.progressHighlight} />
              <View style={styles.progressTipGlow} />
            </Animated.View>
          </View>

          <View style={styles.progressMetaRow}>
            <Text style={styles.progressStageText}>
              {phase === "connecting" ? "Vào thẳng Tổng Quan (/dashboard)" : "Khởi động hệ thống"}
            </Text>
            <Text style={styles.progressPercent}>{clampedProgress}%</Text>
          </View>
        </View>
      </View>

      {/* Bottom Footer + Timeout Fallback Only */}
      <View style={styles.bottomFooter}>
        {showSlowFallback && onContinue ? (
          <Pressable onPress={onContinue} style={styles.fallbackButton}>
            <Text style={styles.fallbackButtonText}>Vào thẳng Dashboard</Text>
          </Pressable>
        ) : (
          <Text style={styles.footerHint}>Đang chuẩn bị không gian làm việc...</Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#050816",
    alignItems: "center",
    justifyContent: "space-between",
    overflow: "hidden",
    paddingHorizontal: 24,
    paddingTop: 58,
    paddingBottom: 38,
  },
  skyLayerOne: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "#070C1F",
  },
  skyLayerTwo: {
    position: "absolute",
    left: 0,
    right: 0,
    top: "28%",
    bottom: 0,
    backgroundColor: "#141436",
    opacity: 0.72,
  },
  skyLayerHorizon: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: "36%",
    backgroundColor: "#291A3B",
    opacity: 0.65,
  },
  auraTopLeft: {
    position: "absolute",
    top: -90,
    left: -70,
    width: 290,
    height: 290,
    borderRadius: 999,
    backgroundColor: "#1D4ED8",
    opacity: 0.14,
  },
  auraCenterSakura: {
    position: "absolute",
    top: "27%",
    width: 320,
    height: 320,
    borderRadius: 999,
    backgroundColor: "#EC4899",
    opacity: 0.11,
  },
  auraBottomGlow: {
    position: "absolute",
    bottom: -110,
    width: SCREEN_WIDTH * 1.25,
    height: 240,
    borderRadius: 999,
    backgroundColor: "#A855F7",
    opacity: 0.12,
  },
  starAnchor: {
    position: "absolute",
    alignItems: "center",
    justifyContent: "center",
  },
  cometWrap: {
    position: "absolute",
    top: 40,
    left: 0,
    flexDirection: "row",
    alignItems: "center",
  },
  cometTail: {
    width: 96,
    height: 2,
    borderRadius: 999,
    backgroundColor: "rgba(186, 230, 253, 0.45)",
  },
  cometHead: {
    width: 5,
    height: 5,
    borderRadius: 999,
    backgroundColor: "#FFFFFF",
    marginLeft: -2,
    shadowColor: "#7DD3FC",
    shadowOpacity: 0.9,
    shadowRadius: 6,
  },
  petalWrap: {
    position: "absolute",
    top: -10,
  },
  petalBody: {
    width: 11,
    height: 15,
    borderTopLeftRadius: 11,
    borderTopRightRadius: 3,
    borderBottomRightRadius: 11,
    borderBottomLeftRadius: 4,
    backgroundColor: "#F472B6",
    overflow: "hidden",
  },
  petalHighlight: {
    width: 6,
    height: 9,
    borderTopLeftRadius: 6,
    borderBottomRightRadius: 6,
    backgroundColor: "#FBCFE8",
    opacity: 0.65,
  },
  topHeader: {
    width: "100%",
    alignItems: "center",
    zIndex: 2,
  },
  brandChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(244, 114, 182, 0.28)",
    backgroundColor: "rgba(15, 23, 42, 0.62)",
  },
  brandChipDot: {
    width: 6,
    height: 6,
    borderRadius: 999,
    backgroundColor: "#F472B6",
  },
  brandTag: {
    color: "#E2E8F0",
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 2.2,
  },
  centerContent: {
    width: "100%",
    alignItems: "center",
    zIndex: 2,
  },
  medallionStage: {
    width: 176,
    height: 176,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 22,
  },
  haloRingOuter: {
    position: "absolute",
    width: 164,
    height: 164,
    borderRadius: 999,
    backgroundColor: "rgba(244, 114, 182, 0.08)",
    borderWidth: 1,
    borderColor: "rgba(244, 114, 182, 0.22)",
  },
  orbitalTrack: {
    position: "absolute",
    width: 152,
    height: 152,
    borderRadius: 999,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "rgba(125, 211, 252, 0.35)",
  },
  orbitalNodePink: {
    position: "absolute",
    top: -4,
    left: "50%",
    marginLeft: -4,
    width: 8,
    height: 8,
    borderRadius: 999,
    backgroundColor: "#F472B6",
  },
  orbitalNodeCyan: {
    position: "absolute",
    bottom: -3,
    left: "50%",
    marginLeft: -3,
    width: 6,
    height: 6,
    borderRadius: 999,
    backgroundColor: "#38BDF8",
  },
  orbitalTrackInner: {
    position: "absolute",
    width: 132,
    height: 132,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(192, 132, 252, 0.26)",
  },
  medallionCore: {
    width: 122,
    height: 122,
    borderRadius: 999,
    backgroundColor: "rgba(15, 22, 46, 0.85)",
    borderWidth: 1.5,
    borderColor: "rgba(248, 250, 252, 0.22)",
    alignItems: "center",
    justifyContent: "center",
    padding: 18,
    shadowColor: "#F472B6",
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.35,
    shadowRadius: 18,
    elevation: 10,
  },
  logoImage: {
    width: 78,
    height: 54,
  },
  appTitle: {
    color: "#F8FAFC",
    fontSize: 22,
    fontWeight: "800",
    letterSpacing: 0.5,
  },
  phaseTitle: {
    marginTop: 8,
    color: "#FBCFE8",
    fontSize: 15,
    fontWeight: "700",
  },
  phaseSubtitle: {
    marginTop: 5,
    color: "#94A3B8",
    fontSize: 12.5,
    textAlign: "center",
  },
  progressSection: {
    width: "84%",
    maxWidth: 300,
    marginTop: 24,
  },
  progressTrack: {
    height: 7,
    borderRadius: 999,
    backgroundColor: "rgba(15, 23, 42, 0.9)",
    borderWidth: 1,
    borderColor: "rgba(148, 163, 184, 0.2)",
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    borderRadius: 999,
    backgroundColor: "#A855F7",
    justifyContent: "center",
  },
  progressHighlight: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "#F472B6",
    opacity: 0.45,
  },
  progressTipGlow: {
    position: "absolute",
    right: 0,
    width: 14,
    height: "100%",
    borderRadius: 999,
    backgroundColor: "#E0F2FE",
    opacity: 0.85,
  },
  progressMetaRow: {
    marginTop: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  progressStageText: {
    color: "#94A3B8",
    fontSize: 11,
  },
  progressPercent: {
    color: "#E2E8F0",
    fontSize: 11.5,
    fontWeight: "700",
  },
  bottomFooter: {
    minHeight: 40,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 2,
  },
  footerHint: {
    color: "#64748B",
    fontSize: 12,
    letterSpacing: 0.3,
  },
  fallbackButton: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(244, 114, 182, 0.35)",
    backgroundColor: "rgba(30, 41, 59, 0.85)",
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  fallbackButtonText: {
    color: "#F8FAFC",
    fontSize: 13,
    fontWeight: "600",
  },
});
