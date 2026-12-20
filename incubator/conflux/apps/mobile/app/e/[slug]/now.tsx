import { nowAndNext } from "@conflux/core";
import { useEffect, useState } from "react";
import { Text, View, useColorScheme } from "react-native";
import { SessionList } from "../../../src/components/SessionList";
import { useEvent } from "../../../src/EventProvider";
import { palette } from "../../../src/theme";

export default function Now() {
  const { sessions, snapshot } = useEvent();
  const c = palette(useColorScheme(), snapshot?.event.accentColor);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);
  const { now: live, next } = nowAndNext(sessions, now);
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Text style={{ color: c.muted, paddingHorizontal: 16, paddingTop: 12 }}>Happening now ({live.length}) and starting within 90 minutes ({next.length})</Text>
      <SessionList sessions={[...live, ...next]} empty="Nothing right now. Check the full schedule." />
    </View>
  );
}
