import { Tabs, useLocalSearchParams } from "expo-router";
import { ActivityIndicator, StyleSheet, Text, View, useColorScheme } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { EventProvider, useEvent } from "../../../src/EventProvider";
import { palette } from "../../../src/theme";

function Gate() {
  const { status, snapshot, offline, needsAppUpdate } = useEvent();
  const c = palette(useColorScheme(), snapshot?.event.accentColor);
  if (status === "loading") {
    return (
      <View style={[styles.center, { backgroundColor: c.bg }]}>
        <ActivityIndicator />
      </View>
    );
  }
  if (status === "not_found" || status === "offline_empty") {
    return (
      <View style={[styles.center, { backgroundColor: c.bg }]}>
        <Text style={{ color: c.text, textAlign: "center", padding: 24 }}>
          {status === "not_found" ? "This event does not exist or is not published yet." : "No connection, and this event has not been downloaded yet."}
        </Text>
      </View>
    );
  }
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }} edges={["top"]}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: c.text }]} numberOfLines={1}>
          {snapshot?.event.name}
        </Text>
        {offline && <Text style={{ color: c.muted, fontSize: 12 }}>Offline — saved programme</Text>}
        {needsAppUpdate && <Text style={{ color: "#b42318", fontSize: 12 }}>Update the app to get the latest programme.</Text>}
      </View>
      <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: c.accent, tabBarStyle: { backgroundColor: c.surface } }}>
        <Tabs.Screen name="index" options={{ title: "Schedule", tabBarIcon: ({ color }) => <Text style={{ color }}>▦</Text> }} />
        <Tabs.Screen name="now" options={{ title: "Now", tabBarIcon: ({ color }) => <Text style={{ color }}>◷</Text> }} />
        <Tabs.Screen name="mine" options={{ title: "My schedule", tabBarIcon: ({ color }) => <Text style={{ color }}>★</Text> }} />
        <Tabs.Screen name="exhibitors" options={{ title: "Exhibitors", tabBarIcon: ({ color }) => <Text style={{ color }}>⌂</Text> }} />
        <Tabs.Screen name="info" options={{ title: "Info", tabBarIcon: ({ color }) => <Text style={{ color }}>ⓘ</Text> }} />
      </Tabs>
    </SafeAreaView>
  );
}

export default function EventLayout() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  return (
    <EventProvider slug={String(slug)}>
      <Gate />
    </EventProvider>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  header: { paddingHorizontal: 16, paddingVertical: 8 },
  title: { fontSize: 20, fontWeight: "800" },
});
