import {
  createContext,
  useContext,
  useMemo,
  type ReactNode,
  useEffect,
  useState,
} from "react";
import {
  StyleSheet,
  useColorScheme,
  Appearance,
  Platform,
  AppState,
} from "react-native";
import { getMaterial3Theme } from "@pchmn/expo-material3-theme";
import { useVision } from "./data";
function palette(scheme: "light" | "dark", material: boolean) {
  const dark = scheme === "dark";
  const m = material ? getMaterial3Theme("#006B56")[scheme] : undefined;
  const bg = m?.background ?? (dark ? "#091217" : "#F3F7F6"),
    white = m?.onSurface ?? (dark ? "#F3F6FB" : "#102329"),
    mint = m?.primary ?? (dark ? "#62E9C0" : "#00674F"),
    muted = m?.onSurfaceVariant ?? (dark ? "#9BAFC0" : "#50646A"),
    panel = m?.surfaceContainer ?? (dark ? "#132129" : "#FFFFFF"),
    line = m?.surfaceContainerHighest ?? (dark ? "#263942" : "#DCE8E6"),
    danger = m?.error ?? (dark ? "#FFB6A9" : "#A32C23"),
    amber = dark ? "#FFC77A" : "#894500",
    other = m?.tertiary ?? (dark ? "#A8B5FF" : "#494CA4"),
    selectedSurface = m?.secondaryContainer ?? (dark ? "#253E36" : "#CDEEE3");
  const s = StyleSheet.create({
    row: { flexDirection: "row", alignItems: "center", gap: 9 },
    between: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    box: {
      borderWidth: 1,
      borderColor: line,
      backgroundColor: panel,
      borderRadius: material ? 26 : 16,
      padding: 16,
      gap: 12,
    },
    pad: { padding: 18, gap: 18 },
    circle: {
      width: 42,
      height: 42,
      borderRadius: 22,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: panel,
    },
    center: { alignItems: "center", gap: 7 },
    eyebrow: { fontSize: 11, letterSpacing: 1.6, textTransform: "uppercase" },
  });
  return {
    scheme,
    bg,
    white,
    mint,
    muted,
    panel,
    line,
    danger,
    amber,
    other,
    selectedSurface,
    s,
  };
}
const Theme = createContext(palette("dark", false));
export const useTheme = () => useContext(Theme);
export function ThemeProvider({ children }: { children: ReactNode }) {
  const { prefs } = useVision();
  const system = useColorScheme();
  useEffect(() => {
    if (Platform.OS !== "web")
      Appearance.setColorScheme(
        prefs.mode === "light" || prefs.mode === "dark"
          ? prefs.mode
          : "unspecified",
      );
  }, [prefs.mode]);
  const scheme =
    prefs.mode && prefs.mode !== "system"
      ? prefs.mode
      : system === "light"
        ? "light"
        : "dark";
  const [revision, tick] = useState(0);
  useEffect(() => {
    const sub = AppState.addEventListener("change", (v) => {
      if (v === "active") tick((n) => n + 1);
    });
    return () => sub.remove();
  }, []);
  const value = useMemo(
    () => palette(scheme, !!prefs.material),
    [scheme, prefs.material, revision],
  );
  return <Theme.Provider value={value}>{children}</Theme.Provider>;
}
