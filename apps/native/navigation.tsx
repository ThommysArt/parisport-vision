import { useTheme } from "./theme";
import { Tabs } from "expo-router";
import type { BottomTabBarProps } from "expo-router/js-tabs";

import { Keyboard, Platform, View } from "react-native";
import { useState, useEffect } from "react";

import { useReduced } from "./motion";

import { FloatingTabs, tabs } from "./floating-tabs";
function NavigationBar({ state, navigation, insets }: BottomTabBarProps) {
  const { bg } = useTheme();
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
  if (hidden) return null;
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
      <FloatingTabs
        index={state.index}
        select={(i) => {
          const route = state.routes[i];
          const event = navigation.emit({
            type: "tabPress",
            target: route.key,
            canPreventDefault: true,
          });
          if (state.index !== i && !event.defaultPrevented)
            navigation.navigate(route.name, route.params);
        }}
        onLongPress={(i) =>
          navigation.emit({ type: "tabLongPress", target: state.routes[i].key })
        }
      />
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
