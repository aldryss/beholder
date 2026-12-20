import { groupByDay, localTime } from "@conflux/core";
import { useState } from "react";
import { Pressable, SectionList, StyleSheet, Text, View, useColorScheme } from "react-native";
import { useEvent } from "../EventProvider";
import { palette } from "../theme";

type Session = ReturnType<typeof useEvent>["sessions"][number];

export function SessionList({ sessions, empty }: { sessions: Session[]; empty: string }) {
  const { snapshot, favorites, toggle } = useEvent();
  const [open, setOpen] = useState<string | null>(null);
  const c = palette(useColorScheme(), snapshot?.event.accentColor);
  if (!snapshot) return null;
  const tz = snapshot.event.timezone;
  const rooms = new Map(snapshot.rooms.map((r) => [r.id, r.name]));
  const tracks = new Map(snapshot.tracks.map((t) => [t.id, t]));
  const speakers = new Map(snapshot.speakers.map((s) => [s.id, s.name]));
  const sections = [...groupByDay(sessions, tz).entries()].map(([day, data]) => ({
    title: new Intl.DateTimeFormat(undefined, { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).format(new Date(`${day}T00:00:00Z`)),
    data,
  }));

  return (
    <SectionList
      sections={sections}
      keyExtractor={(s) => s.id}
      contentContainerStyle={{ paddingBottom: 32 }}
      ListEmptyComponent={<Text style={[styles.empty, { color: c.muted }]}>{empty}</Text>}
      renderSectionHeader={({ section }) => <Text style={[styles.day, { color: c.text, backgroundColor: c.bg }]}>{section.title}</Text>}
      renderItem={({ item: s }) => {
        const fav = favorites.has(s.id);
        const track = s.trackId ? tracks.get(s.trackId) : undefined;
        const cancelled = s.status === "CANCELLED";
        return (
          <View style={[styles.row, { borderColor: c.border, backgroundColor: c.surface }]}>
            <View style={styles.time}>
              <Text style={{ color: c.text }}>{localTime(s.startsAt, tz)}</Text>
              <Text style={{ color: c.muted, fontSize: 12 }}>{localTime(s.endsAt, tz)}</Text>
            </View>
            <Pressable style={{ flex: 1 }} onPress={() => setOpen(open === s.id ? null : s.id)} accessibilityRole="button">
              <Text style={[styles.title, { color: cancelled ? c.muted : c.text, textDecorationLine: cancelled ? "line-through" : "none" }]}>
                {track ? <Text style={{ color: track.color }}>● </Text> : null}
                {s.title}
              </Text>
              <Text style={{ color: c.muted, fontSize: 13 }}>
                {[s.roomId ? rooms.get(s.roomId) : null, s.speakerIds.map((id) => speakers.get(id)).filter(Boolean).join(", ")].filter(Boolean).join(" · ")}
                {s.isFull ? "  · FULL" : ""}
                {cancelled ? "  · CANCELLED" : ""}
              </Text>
              {open === s.id && s.description ? <Text style={{ color: c.text, marginTop: 6 }}>{s.description}</Text> : null}
            </Pressable>
            <Pressable
              onPress={() => toggle(s.id)}
              accessibilityRole="button"
              accessibilityLabel={fav ? `Remove ${s.title} from my schedule` : `Add ${s.title} to my schedule`}
              hitSlop={12}
            >
              <Text style={{ fontSize: 22, color: fav ? c.accent : c.muted }}>{fav ? "★" : "☆"}</Text>
            </Pressable>
          </View>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  day: { fontSize: 18, fontWeight: "700", paddingHorizontal: 16, paddingTop: 20, paddingBottom: 8 },
  row: { flexDirection: "row", gap: 12, padding: 12, marginHorizontal: 12, borderBottomWidth: StyleSheet.hairlineWidth, alignItems: "flex-start" },
  time: { width: 56 },
  title: { fontSize: 16, fontWeight: "600" },
  empty: { textAlign: "center", marginTop: 48, paddingHorizontal: 24 },
});
