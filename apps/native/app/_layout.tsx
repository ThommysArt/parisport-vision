import { MotionProvider, useReduced } from "../motion";
import { useEffect } from "react";
import { start } from "../data";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import {
  useFonts,
  DMSans_400Regular,
  DMSans_600SemiBold,
  DMSans_700Bold,
  DMSans_800ExtraBold,
} from "@expo-google-fonts/dm-sans";

export default function Layout() {
  useEffect(start, []);
  const [loaded, error] = useFonts({
    DMSans_400Regular,
    DMSans_600SemiBold,
    DMSans_700Bold,
    DMSans_800ExtraBold,
  });
  if (!loaded && !error) return null;
  return (
    <MotionProvider>
      <Navigation />
    </MotionProvider>
  );
}
function Navigation() {
  const reduced = useReduced();
  return (
    <>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerShown: false,
          animation: reduced ? "none" : "slide_from_right",
          contentStyle: { backgroundColor: "#091217" },
        }}
      />
    </>
  );
}
