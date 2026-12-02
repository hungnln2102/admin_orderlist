import { StatusBar } from "expo-status-bar";
import { Platform, SafeAreaView, ScrollView, StatusBar as NativeStatusBar, StyleSheet } from "react-native";
import { HealthCheckScreen } from "./src/features/health-check/screens/HealthCheckScreen";
import { VpbankNotificationsCard } from "./src/features/vpbank-notifications/components/VpbankNotificationsCard";

export default function App() {
  return (
    <SafeAreaView style={styles.root}>
      <ScrollView contentContainerStyle={styles.content}>
        {Platform.OS === "android" && <VpbankNotificationsCard />}
        <HealthCheckScreen />
      </ScrollView>
      <StatusBar style="dark" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#f5f7fb",
    paddingTop: Platform.OS === "android" ? NativeStatusBar.currentHeight : undefined,
  },
  content: {
    flexGrow: 1,
  },
});
