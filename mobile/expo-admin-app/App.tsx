import { StatusBar } from "expo-status-bar";
import { Platform, SafeAreaView, StatusBar as NativeStatusBar, StyleSheet } from "react-native";
import { StartupUpdateGate } from "./src/features/app-update/components/StartupUpdateGate";
import { AdminWorkspace } from "./src/features/admin-workspace/AdminWorkspace";

export default function App() {
  return (
    <SafeAreaView style={styles.root}>
      {Platform.OS === "android" ? (
        <StartupUpdateGate showVersionDetails={false}><AdminWorkspace /></StartupUpdateGate>
      ) : <AdminWorkspace />}
      <StatusBar style="light" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#0b0f19",
    paddingTop: Platform.OS === "android" ? NativeStatusBar.currentHeight : undefined,
  },
});
