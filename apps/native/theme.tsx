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
  const m = material ? getMaterial3Theme("#8FBD12")[scheme] : undefined;
  const bg = m?.background ?? (dark ? "#0B0B0B" : "#F1F1EC"),
    white = m?.onSurface ?? (dark ? "#FAFAF7" : "#121310"),
    mint = m?.primary ?? (dark ? "#BCFF00" : "#446300"),
    muted = m?.onSurfaceVariant ?? (dark ? "#B4B4AE" : "#575950"),
    panel = m?.surfaceContainer ?? (dark ? "#191919" : "#FFFFFF"),
    line = m?.surfaceContainerHighest ?? (dark ? "#292929" : "#E1E3D9"),
    danger = m?.error ?? (dark ? "#FFB6A9" : "#A32C23"),
    amber = dark ? "#FFC77A" : "#894500",
    other = m?.tertiary ?? (dark ? "#CFC6FF" : "#494CA4"),
    selectedSurface = m?.secondaryContainer ?? (dark ? "#293314" : "#E2F7AC");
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
      borderRadius: material ? 22 : 18,
      padding: 12,
      gap: 8,
    },
    pad: { paddingHorizontal: 10, paddingVertical: 8, gap: 8 },
    circle: {
      width: 44,
      height: 44,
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
    lime: m?.primaryContainer ?? "#BCFF00",
    ink: m?.onPrimaryContainer ?? "#0B0B0B",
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
  const scheme = !prefs.mode
    ? "dark"
    : prefs.mode && prefs.mode !== "system"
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
