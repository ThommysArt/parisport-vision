import { useFonts } from "expo-font";
import { MotionProvider, useReduced } from "../motion";
import { useEffect } from "react";
import { start } from "../data";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { ThemeProvider, useTheme } from "../theme";
export default function Layout() {
  useEffect(start, []);
  useFonts({ Anton: require("../../../packages/design/Anton.ttf") });
  return (
    <ThemeProvider>
      <MotionProvider>
        <Navigation />
      </MotionProvider>
    </ThemeProvider>
  );
}
function Navigation() {
  const { scheme, bg } = useTheme();
  const reduced = useReduced();
  return (
    <>
      <StatusBar style={scheme === "dark" ? "light" : "dark"} />
      <Stack
        screenOptions={{
          headerShown: false,
          animation: reduced ? "none" : "slide_from_right",
          contentStyle: { backgroundColor: bg },
        }}
      />
    </>
  );
}
