import type { ColorSchemeName } from "react-native";

export function palette(scheme: ColorSchemeName, accent?: string | null) {
  const dark = scheme === "dark";
  return {
    bg: dark ? "#141413" : "#f7f7f5",
    surface: dark ? "#1e1e1c" : "#ffffff",
    text: dark ? "#ecebe6" : "#1c1c1a",
    muted: dark ? "#a09f99" : "#6b6b66",
    border: dark ? "#33322f" : "#e2e1dc",
    accent: accent ?? (dark ? "#9c87ff" : "#5b3fd6"),
  };
}
