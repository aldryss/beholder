import { Image, ScrollView, Text, useColorScheme } from "react-native";
import { useEvent } from "../../../src/EventProvider";
import { palette } from "../../../src/theme";

export default function Info() {
  const { snapshot } = useEvent();
  const c = palette(useColorScheme(), snapshot?.event.accentColor);
  if (!snapshot) return null;
  const { event } = snapshot;
  const h2 = { color: c.text, fontSize: 18, fontWeight: "700" as const, marginTop: 20, marginBottom: 8 };
  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 48 }}>
      {snapshot.announcements.length > 0 && <Text style={h2}>Announcements</Text>}
      {snapshot.announcements.map((a) => (
        <Text key={a.id} style={{ color: c.text, marginBottom: 12 }}>
          <Text style={{ fontWeight: "700" }}>{a.title}</Text>
          {"\n"}
          {a.body}
        </Text>
      ))}
      {snapshot.changes.length > 0 && <Text style={h2}>Schedule changes</Text>}
      {snapshot.changes.map((ch) => (
        <Text key={ch.id} style={{ color: c.text, marginBottom: 6 }}>
          • {ch.message}
        </Text>
      ))}
      <Text style={h2}>Venue</Text>
      <Text style={{ color: c.text }}>{event.venueName}</Text>
      {event.venueAddress && <Text style={{ color: c.muted }}>{event.venueAddress}</Text>}
      {event.mapImageUrl && (
        <Image source={{ uri: event.mapImageUrl }} style={{ width: "100%", aspectRatio: 1.4, marginTop: 12, borderRadius: 8 }} resizeMode="contain" accessibilityLabel="Venue map" />
      )}
      {event.description && <Text style={{ color: c.text, marginTop: 16 }}>{event.description}</Text>}
      {event.showBadge && <Text style={{ color: c.muted, marginTop: 32, textAlign: "center" }}>Event app by Conflux</Text>}
    </ScrollView>
  );
}
