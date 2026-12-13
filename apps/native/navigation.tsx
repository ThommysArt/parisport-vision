import { useTheme } from "./theme";
import { Tabs } from "expo-router";
import type { BottomTabBarProps } from "expo-router/js-tabs";
import { Ionicons } from "@expo/vector-icons";
import { Animated, Keyboard, Platform, View } from "react-native";
import { useState, useEffect } from "react";
import { Tap, T } from "./ui";
import { useReduced, useTween } from "./motion";

const tabs = [
  ["index", "Matches", "football"],
  ["slip", "Bet slip", "ticket"],
  ["matchup", "Matchup", "swap-horizontal"],
  ["history", "History", "stats-chart"],
  ["settings", "Settings", "settings"],
] as const;

function TabIcon({
  icon,
  active,
}: {
  icon: (typeof tabs)[number][2];
  active: boolean;
}) {
  const { bg, muted } = useTheme();
  const v = useTween(active ? 1 : 0);
  return (
    <Animated.View
      style={{
        transform: [
          { translateY: Animated.multiply(v, -1) },
          {
            scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 1.1] }),
          },
        ],
      }}
    >
      <Ionicons
        name={active ? icon : `${icon}-outline`}
        size={23}
        color={active ? bg : muted}
      />
    </Animated.View>
  );
}

function NavigationBar({
  state,
  navigation,
  insets,
  descriptors,
}: BottomTabBarProps) {
  const { bg, mint, muted, panel } = useTheme();
  const [width, measure] = useState(0);
  const [hidden, hide] = useState(Keyboard.isVisible?.() ?? false);
  useEffect(() => {
    const show = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow",
      () => hide(true),
    );
    const close = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide",
      () => hide(false),
    );
    return () => {
      show.remove();
      close.remove();
    };
  }, []);
  const progress = useTween(state.index);
  if (hidden) return null;
  const slot = width / state.routes.length;
  return (
    <View
      style={{
        backgroundColor: bg,
        paddingTop: 6,
        paddingBottom: Math.max(insets.bottom, 7),
        paddingLeft: insets.left,
        paddingRight: insets.right,
      }}
    >
      <View
        accessibilityRole="tablist"
        onLayout={(e) => measure(e.nativeEvent.layout.width)}
        style={{
          width: "95%",
          backgroundColor: panel,
          borderRadius: 40,
          maxWidth: 680,
          alignSelf: "center",
          flexDirection: "row",
        }}
      >
        {width > 0 && (
          <Animated.View
            pointerEvents="none"
            style={{
              position: "absolute",
              top: 4,
              left: 3,
              bottom: 4,
              width: slot - 6,
              borderRadius: 32,
              backgroundColor: mint,
              transform: [{ translateX: Animated.multiply(progress, slot) }],
            }}
          />
        )}
        {state.routes.map((route, i) => {
          const active = state.index === i;
          const title = descriptors[route.key].options.title ?? route.name;
          const icon =
            tabs.find(([name]) => name === route.name)?.[2] ?? "football";
          return (
            <Tap
              key={route.key}
              tab
              selected={active}
              label={title}
              style={{
                flex: 1,
                minHeight: 63,
                paddingTop: 6,
                paddingBottom: 5,
                alignItems: "center",
                justifyContent: "center",
                gap: 4,
              }}
              onLongPress={() =>
                navigation.emit({ type: "tabLongPress", target: route.key })
              }
              onPress={() => {
                const event = navigation.emit({
                  type: "tabPress",
                  target: route.key,
                  canPreventDefault: true,
                });
                if (!active && !event.defaultPrevented)
                  navigation.navigate(route.name, route.params);
              }}
            >
              <TabIcon icon={icon} active={active} />
              <T
                size={width > 0 && width < 360 ? 10 : 11}
                lines={1}
                w={active ? 8 : 6}
                color={active ? bg : muted}
              >
                {title}
              </T>
            </Tap>
          );
        })}
      </View>
    </View>
  );
}

export default function Layout() {
  const { bg } = useTheme();
  const reduced = useReduced();
  return (
    <Tabs
      tabBar={(props) => <NavigationBar {...props} />}
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: bg },
        animation: reduced ? "none" : "fade",
      }}
    >
      {tabs.map(([name, title]) => (
        <Tabs.Screen key={name} name={name} options={{ title }} />
      ))}
    </Tabs>
  );
}
