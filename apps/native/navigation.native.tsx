import { NativeTabs } from "expo-router/unstable-native-tabs";
import { useRouter, usePathname } from "expo-router";
import { Platform, View, Keyboard } from "react-native";
import { useEffect, useState } from "react";
import { NativeCompactTabBar } from "expo-native-compact-tabs";
import { tabBarController } from "./scroll.native";
import { useTheme } from "./theme";
const routes = ["/", "/slip", "/matchup", "/history", "/settings"] as const;
const items = [
  {
    key: "index",
    label: "Matches",
    icon: require("./assets/tab-icons/football.png"),
  },
  {
    key: "slip",
    label: "Bet slip",
    icon: require("./assets/tab-icons/ticket.png"),
  },
  {
    key: "matchup",
    label: "Matchup",
    icon: require("./assets/tab-icons/swap-horizontal.png"),
  },
  {
    key: "history",
    label: "History",
    icon: require("./assets/tab-icons/stats-chart.png"),
  },
  {
    key: "settings",
    label: "Settings",
    icon: require("./assets/tab-icons/settings.png"),
  },
];
export default function Layout() {
  const router = useRouter(),
    pathname = usePathname();
  const { bg, white, muted, scheme } = useTheme();
  const compact = tabBarController.useCompact();
  const [hidden, hide] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", () => hide(true)),
      close = Keyboard.addListener("keyboardDidHide", () => hide(false));
    return () => {
      show.remove();
      close.remove();
    };
  }, []);
  return (
    <View style={{ flex: 1, backgroundColor: bg }}>
      <NativeTabs hidden minimizeBehavior="never">
        <NativeTabs.Trigger name="index" />
        <NativeTabs.Trigger name="slip" />
        <NativeTabs.Trigger name="matchup" />
        <NativeTabs.Trigger name="history" />
        <NativeTabs.Trigger name="settings" />
      </NativeTabs>
      {!hidden && (
        <NativeCompactTabBar
          key={scheme}
          items={items}
          compact={compact}
          selectedIndex={Math.max(
            0,
            routes.indexOf(pathname as (typeof routes)[number]),
          )}
          tintColor={white}
          inactiveTintColor={muted}
          expandedHeight={94}
          compactHeight={82}
          expandedHorizontalInset={8}
          selectionDragEnabled
          onTabSelected={({ nativeEvent }) => {
            tabBarController.expand();
            const key = items[nativeEvent.index]?.key,
              route = routes[nativeEvent.index];
            if (Platform.OS === "android" && key)
              tabBarController.scrollToTop(key, route === pathname);
            if (route && route !== pathname) router.navigate(route);
          }}
          style={{
            position: "absolute",
            left: 16,
            right: 16,
            bottom: 0,
            height: 94,
          }}
        />
      )}
    </View>
  );
}
