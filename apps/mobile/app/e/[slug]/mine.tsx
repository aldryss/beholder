import { Linking, Pressable, Text, View, useColorScheme } from "react-native";
import { SessionList } from "../../../src/components/SessionList";
import { API_BASE_URL } from "../../../src/config";
import { useEvent } from "../../../src/EventProvider";
import { palette } from "../../../src/theme";

export default function Mine() {
  const { sessions, favorites, snapshot } = useEvent();
  const c = palette(useColorScheme(), snapshot?.event.accentColor);
  const mine = sessions.filter((s) => favorites.has(s.id));
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      {mine.length > 0 && snapshot && (
        <Pressable
          onPress={() => void Linking.openURL(`${API_BASE_URL}/api/public/events/${snapshot.event.slug}/calendar?ids=${[...favorites].join(",")}`)}
          style={{ margin: 12, padding: 10, borderRadius: 8, borderWidth: 1, borderColor: c.accent, alignItems: "center" }}
        >
          <Text style={{ color: c.accent }}>Add to my calendar</Text>
        </Pressable>
      )}
      <SessionList sessions={mine} empty="Tap ☆ on a session to build your schedule. You will be notified if it moves." />
    </View>
  );
}
