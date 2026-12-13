import { Animated, View, useWindowDimensions } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTween } from "./motion";
import { useTheme } from "./theme";
import { Tap, T } from "./ui";

export const tabs = [
  ["index", "Matches", "football"],
  ["slip", "Bet slip", "ticket"],
  ["matchup", "Matchup", "swap-horizontal"],
  ["history", "History", "stats-chart"],
  ["settings", "Settings", "settings"],
] as const;

// Used by Expo Go and the Expo web export. Installed apps use the native bar.
export function FloatingTabs({
  index,
  compact = false,
  select,
  onLongPress,
}: {
  index: number;
  compact?: boolean;
  select: (i: number) => void;
  onLongPress?: (i: number) => void;
}) {
  const { panel, line, mint, muted } = useTheme();
  const width = Math.min(useWindowDimensions().width - 20, compact ? 310 : 500);
  const slot = width / tabs.length;
  const progress = useTween(index);
  return (
    <View
      accessibilityRole="tablist"
      style={{
        width,
        alignSelf: "center",
        flexDirection: "row",
        backgroundColor: panel,
        borderRadius: 40,
        height: compact ? 46 : 56,
      }}
    >
      <Animated.View
        pointerEvents="none"
        style={{
          position: "absolute",
          top: 3,
          left: 3,
          bottom: 3,
          width: slot - 6,
          borderRadius: 32,
          backgroundColor: line,
          transform: [{ translateX: Animated.multiply(progress, slot) }],
        }}
      />
      {tabs.map(([key, title, icon], i) => {
        const active = index === i;
        return (
          <Tap
            key={key}
            tab
            label={title}
            selected={active}
            onPress={() => select(i)}
            onLongPress={onLongPress ? () => onLongPress(i) : undefined}
            style={{
              flex: 1,
              alignItems: "center",
              justifyContent: "center",
              gap: 2,
            }}
          >
            <Ionicons
              name={active ? icon : `${icon}-outline`}
              size={compact ? 22 : 21}
              color={active ? mint : muted}
            />
            {!compact && (
              <T
                lines={1}
                size={width < 340 ? 10 : 11}
                w={active ? 8 : 6}
                color={active ? mint : muted}
              >
                {title}
              </T>
            )}
          </Tap>
        );
      })}
    </View>
  );
}
