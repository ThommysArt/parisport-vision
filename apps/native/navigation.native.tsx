import { isRunningInExpoGo } from "expo";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FloatingTabs } from "./floating-tabs";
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
  const { bg, mint, muted, scheme } = useTheme();
  const compact = tabBarController.useCompact();
  const { bottom } = useSafeAreaInsets();
  const index = Math.max(
    0,
    routes.indexOf(pathname as (typeof routes)[number]),
  );
  const select = (next: number) => {
    const item = items[next],
      route = routes[next];
    if (!item || !route) return;
    tabBarController.expand();
    if (Platform.OS === "android" || isRunningInExpoGo())
      tabBarController.scrollToTop(item.key, route === pathname);
    if (route !== pathname) router.navigate(route);
  };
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
      {!hidden &&
        (isRunningInExpoGo() ? (
          <View
            pointerEvents="box-none"
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              bottom: Math.max(bottom, 12) + (compact ? 6 : 0),
            }}
          >
            <FloatingTabs index={index} compact={compact} select={select} />
          </View>
        ) : (
          <NativeCompactTabBar
            key={scheme}
            items={items}
            compact={compact}
            selectedIndex={index}
            tintColor={mint}
            inactiveTintColor={muted}
            expandedHorizontalInset={10}
            compactWidth={310}
            selectionDragEnabled
            onTabSelected={({ nativeEvent }) => select(nativeEvent.index)}
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              bottom: 0,
              height: Math.max(78, bottom + 62),
            }}
          />
        ))}
    </View>
  );
}
