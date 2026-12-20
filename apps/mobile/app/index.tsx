import AsyncStorage from "@react-native-async-storage/async-storage";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, TextInput, View, useColorScheme } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { parseEventInput } from "../src/snapshot-client";
import { palette } from "../src/theme";

const RECENT_KEY = "conflux:recent";

/** Entry screen: type an event code or open a link/QR code (deep link conflux://e/<slug>). */
export default function Home() {
  const c = palette(useColorScheme());
  const [input, setInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [recent, setRecent] = useState<string[]>([]);

  useEffect(() => {
    void AsyncStorage.getItem(RECENT_KEY).then((r) => setRecent(r ? (JSON.parse(r) as string[]) : []));
  }, []);

  const open = async (slug: string) => {
    const next = [slug, ...recent.filter((s) => s !== slug)].slice(0, 5);
    setRecent(next);
    await AsyncStorage.setItem(RECENT_KEY, JSON.stringify(next));
    router.push(`/e/${slug}`);
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
      <Text style={[styles.h1, { color: c.text }]}>Conflux</Text>
      <Text style={{ color: c.muted, marginBottom: 16 }}>Enter the event code shown on the posters, or scan the QR code with your camera.</Text>
      <TextInput
        value={input}
        onChangeText={(t) => {
          setInput(t);
          setError(null);
        }}
        placeholder="e.g. mangafest-2027"
        autoCapitalize="none"
        autoCorrect={false}
        style={[styles.input, { color: c.text, borderColor: c.border, backgroundColor: c.surface }]}
        onSubmitEditing={() => {
          const slug = parseEventInput(input);
          if (slug) void open(slug);
          else setError("This does not look like an event code.");
        }}
        returnKeyType="go"
      />
      {error && <Text style={{ color: "#b42318", marginTop: 8 }}>{error}</Text>}
      {recent.length > 0 && <Text style={[styles.h2, { color: c.text }]}>Recent events</Text>}
      <FlatList
        data={recent}
        keyExtractor={(s) => s}
        renderItem={({ item }) => (
          <Pressable onPress={() => void open(item)} style={[styles.recent, { borderColor: c.border }]}>
            <Text style={{ color: c.accent, fontSize: 16 }}>{item}</Text>
          </Pressable>
        )}
      />
      <View />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 20 },
  h1: { fontSize: 32, fontWeight: "800", marginTop: 24, marginBottom: 8 },
  h2: { fontSize: 18, fontWeight: "700", marginTop: 32, marginBottom: 8 },
  input: { borderWidth: 1, borderRadius: 8, padding: 12, fontSize: 16 },
  recent: { paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
});
