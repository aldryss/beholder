import { useState } from "react";
import { FlatList, Linking, Pressable, Text, TextInput, View, useColorScheme } from "react-native";
import { useEvent } from "../../../src/EventProvider";
import { palette } from "../../../src/theme";

export default function Exhibitors() {
  const { snapshot } = useEvent();
  const c = palette(useColorScheme(), snapshot?.event.accentColor);
  const [q, setQ] = useState("");
  const list = (snapshot?.exhibitors ?? []).filter((e) => !q || `${e.name} ${e.category ?? ""} ${e.booth ?? ""}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <TextInput
        value={q}
        onChangeText={setQ}
        placeholder="Search name, booth or category"
        placeholderTextColor={c.muted}
        style={{ margin: 12, padding: 10, borderRadius: 8, borderWidth: 1, borderColor: c.border, color: c.text, backgroundColor: c.surface }}
      />
      <FlatList
        data={list}
        keyExtractor={(e) => e.id}
        ListEmptyComponent={<Text style={{ color: c.muted, textAlign: "center", marginTop: 32 }}>No exhibitor found.</Text>}
        renderItem={({ item: e }) => (
          <View style={{ padding: 12, marginHorizontal: 12, borderBottomWidth: 0.5, borderColor: c.border, backgroundColor: c.surface }}>
            <Text style={{ color: c.text, fontWeight: "600", fontSize: 16 }}>
              {e.name} {e.booth ? <Text style={{ color: c.muted, fontWeight: "400" }}>· {e.booth}</Text> : null}
            </Text>
            {e.category && <Text style={{ color: c.muted }}>{e.category}</Text>}
            {e.description && <Text style={{ color: c.text, marginTop: 4 }}>{e.description}</Text>}
            {e.url && (
              <Pressable onPress={() => void Linking.openURL(e.url!)}>
                <Text style={{ color: c.accent, marginTop: 4 }}>{e.url.replace(/^https?:\/\//, "")}</Text>
              </Pressable>
            )}
          </View>
        )}
      />
    </View>
  );
}
