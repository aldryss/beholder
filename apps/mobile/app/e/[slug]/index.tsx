import { useState } from "react";
import { ScrollView, Pressable, Text, TextInput, View, useColorScheme } from "react-native";
import { SessionList } from "../../../src/components/SessionList";
import { useEvent } from "../../../src/EventProvider";
import { palette } from "../../../src/theme";

export default function Schedule() {
  const { sessions, snapshot } = useEvent();
  const c = palette(useColorScheme(), snapshot?.event.accentColor);
  const [query, setQuery] = useState("");
  const [track, setTrack] = useState<string | null>(null);
  const speakers = new Map(snapshot?.speakers.map((s) => [s.id, s.name.toLowerCase()]));
  const q = query.trim().toLowerCase();
  const list = sessions.filter(
    (s) =>
      (!track || s.trackId === track) &&
      (!q || s.title.toLowerCase().includes(q) || s.speakerIds.some((id) => speakers.get(id)?.includes(q))),
  );
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Search a panel or a guest"
        placeholderTextColor={c.muted}
        style={{ margin: 12, marginBottom: 4, padding: 10, borderRadius: 8, borderWidth: 1, borderColor: c.border, color: c.text, backgroundColor: c.surface }}
      />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, paddingHorizontal: 8 }}>
        {[{ id: null, name: "All", color: c.accent }, ...(snapshot?.tracks ?? [])].map((t) => (
          <Pressable
            key={t.id ?? "all"}
            onPress={() => setTrack(t.id)}
            style={{ paddingHorizontal: 12, paddingVertical: 6, margin: 4, borderRadius: 16, borderWidth: 1, borderColor: t.color, backgroundColor: track === t.id ? t.color : "transparent" }}
          >
            <Text style={{ color: track === t.id ? "#fff" : c.text }}>{t.name}</Text>
          </Pressable>
        ))}
      </ScrollView>
      <SessionList sessions={list} empty="No session matches." />
    </View>
  );
}
