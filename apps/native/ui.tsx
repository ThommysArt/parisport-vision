import { nativeDriver, useReduced, Reveal } from "./motion";
import { useState, useRef } from "react";
import ids from "@vision/model/team-ids.json";
const badges: Record<string, string> = Object.fromEntries(
  Object.entries(ids).map(([id, name]) => [name, id]),
);
import {
  Image,
  View,
  Text,
  Pressable,
  Animated,
  StyleSheet,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import type { ReactNode } from "react";
import { Ionicons } from "@expo/vector-icons";
import Svg, { Path, Circle, G, Rect } from "react-native-svg";
import { LinearGradient } from "expo-linear-gradient";
import { type forecast, type Fixture } from "@vision/model";
import { useVision, pct, time, day } from "./data";
export const mint = "#62E9C0",
  white = "#F3F6FB",
  muted = "#9BAFC0",
  bg = "#091217",
  panel = "#132129",
  line = "#263942";
const fonts = {
  4: "DMSans_400Regular",
  6: "DMSans_600SemiBold",
  7: "DMSans_700Bold",
  8: "DMSans_800ExtraBold",
};
export function T({
  children,
  size = 14,
  color = white,
  w = 6,
  style,
  lines,
}: {
  children: ReactNode;
  size?: number;
  color?: string;
  w?: keyof typeof fonts;
  style?: TextStyle;
  lines?: number;
}) {
  return (
    <Text
      numberOfLines={lines}
      style={{
        color,
        fontFamily: fonts[w],
        fontSize: size,
        letterSpacing: size >= 22 ? -0.9 : 0,
        ...style,
      }}
    >
      {children}
    </Text>
  );
}
const Button = Animated.createAnimatedComponent(Pressable);
export function Tap({
  onPress,
  children,
  style,
  label,
  disabled = false,
  selected,
  onLongPress,
  tab = false,
}: {
  onPress: () => void;
  children: ReactNode;
  style?: ViewStyle;
  label?: string;
  disabled?: boolean;
  selected?: boolean;
  onLongPress?: () => void;
  tab?: boolean;
}) {
  const value = useRef(new Animated.Value(0)).current;
  const reduced = useReduced();
  const press = (down: boolean) => {
    Animated.timing(value, {
      toValue: down ? 1 : 0,
      duration: reduced ? 0 : down ? 75 : 165,
      useNativeDriver: nativeDriver,
      isInteraction: false,
    }).start();
  };
  return (
    <Button
      accessibilityRole={tab ? "tab" : "button"}
      accessibilityState={{ selected, disabled }}
      accessibilityLabel={label}
      disabled={disabled}
      onLongPress={onLongPress}
      onPress={onPress}
      onPressIn={() => press(true)}
      onPressOut={() => press(false)}
      style={[
        style,
        {
          opacity: disabled
            ? 0.48
            : value.interpolate({ inputRange: [0, 1], outputRange: [1, 0.68] }),
          transform: [
            {
              scale: value.interpolate({
                inputRange: [0, 1],
                outputRange: [1, reduced ? 1 : 0.956],
              }),
            },
          ],
        },
      ]}
    >
      {children}
    </Button>
  );
}
export const s = StyleSheet.create({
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
    borderRadius: 16,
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
const kits: Record<string, string[]> = {
  "Man City": ["#8acdf1", "#ffffff"],
  Chelsea: ["#3157ed", "#fff"],
  "Real Madrid": ["#fafafa", "#e4ba60"],
  Barcelona: ["#304bbe", "#d33357"],
  Arsenal: ["#ed4046", "#fff"],
  Liverpool: ["#d82740", "#ffc290"],
  Leeds: ["#fff", "#eac42b"],
  Fulham: ["#fff", "#222"],
  Brentford: ["#d73343", "#fff"],
  Newcastle: ["#292f34", "#fff"],
  Ipswich: ["#3669d9", "#fff"],
  Tottenham: ["#fff", "#222b69"],
  "Man United": ["#e32c32", "#171717"],
  Dortmund: ["#f5da36", "#191919"],
  "Bayern Munich": ["#cf2141", "#fff"],
  Juventus: ["#fff", "#191919"],
  Milan: ["#df3136", "#181818"],
  Inter: ["#285ab1", "#181818"],
};
export function Kit({ name, size = 26 }: { name: string; size?: number }) {
  const [error, setError] = useState(false);
  const id = badges[name];
  if (!error && id)
    return (
      <Image
        accessibilityLabel={name}
        onError={() => setError(true)}
        source={{
          uri: "https://a.espncdn.com/i/teamlogos/soccer/500/" + id + ".png",
          cache: "force-cache",
        }}
        style={{ width: size, height: size, resizeMode: "contain" }}
      />
    );
  const [main, trim] =
    kits[name] ??
    [
      ["#7091d3", "#e2f0f9"],
      ["#ed7162", "#fee9c5"],
      ["#e1ba54", "#202a2d"],
      ["#ccdbdf", "#43525c"],
      ["#9373cd", "#eee"],
    ][name.charCodeAt(0) % 5];
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Path
        d="M22 5Q32 12 42 5L53 9 63 23 51 31 48 27V59Q32 62 16 59V27L13 31 1 23 11 9Z"
        fill={main}
      />
      <Path
        d="M22 5Q32 22 42 5M3 21L15 29M49 29L61 21"
        stroke={trim}
        strokeWidth={4}
        fill="none"
      />
      <Path
        d="M16 27L22 19 20 57H44L42 19 48 27V59Q32 62 16 59Z"
        fill="#000"
        opacity={0.1}
      />
      <Path d="M37 20H44V25L40.5 28 37 25Z" fill={trim} />
    </Svg>
  );
}
export function Hero({
  match,
  m,
}: {
  match: Fixture;
  m: ReturnType<typeof forecast>;
}) {
  const {
    data: { leagues },
  } = useVision();
  const { home, away, league, at } = match;

  return (
    <LinearGradient
      colors={["#14463F", "#10262D"]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={{
        borderRadius: 24,
        overflow: "hidden",
        padding: 18,
        gap: 20,
        borderWidth: 1,
        borderColor: "#314555",
      }}
    >
      <Svg
        width="100%"
        height="100%"
        style={StyleSheet.absoluteFill}
        viewBox="0 0 340 226"
        preserveAspectRatio="xMidYMid slice"
      >
        <G
          stroke="#acfdd2"
          strokeWidth="1.2"
          fill="none"
          opacity={0.11}
          transform="rotate(-16 170 113)"
        >
          <Rect x="-35" y="-10" width={410} height={246} />
          <Path d="M170 -10V236M-35 42H30V184H-35M375 42H310V184H375" />
          <Circle cx={170} cy={113} r={47} />
          <Circle cx={170} cy={113} r={3} fill={mint} />
        </G>
      </Svg>
      <View style={s.between}>
        <T color={mint} size={12} w={7}>
          {match.tournament || leagues[league].name}
        </T>
        <T color="#daeee6" size={12}>
          {at ? day(at) : "Hypothetical"}
        </T>
      </View>
      <View style={s.between}>
        {[home, away]
          .map((name, i) => (
            <View key={name} style={[s.center, { flex: 1 }]}>
              <Kit name={name} size={54} />
              <T w={8} size={16} lines={2} style={{ textAlign: "center" }}>
                {name}
              </T>
            </View>
          ))
          .reduce((a, b) => (
            <>
              {a}
              <View style={s.center}>
                <T size={24} w={8}>
                  {at ? time(at) : "vs"}
                </T>
                <T size={11} color={mint}>
                  {at ? "LOCAL TIME" : ""}
                </T>
              </View>
              {b}
            </>
          ))}
      </View>
      <View style={s.row}>
        {m.result.map((p, i) => (
          <Reveal
            delay={i * 55}
            key={i}
            style={{
              flex: 1,
              paddingVertical: 10,
              alignItems: "center",
              borderRadius: 13,
              backgroundColor: p === Math.max(...m.result) ? mint : "#0A121DAA",
            }}
          >
            <T
              size={12}
              color={p === Math.max(...m.result) ? "#0A4232" : "#b8d2c8"}
            >
              {["Home", "Draw", "Away"][i]}
            </T>
            <T size={20} w={8} color={p === Math.max(...m.result) ? bg : white}>
              {pct(p)}
            </T>
          </Reveal>
        ))}
      </View>
    </LinearGradient>
  );
}
export function Note({ children }: { children: ReactNode }) {
  return (
    <T size={13} color={muted} w={4} style={{ lineHeight: 20 }}>
      {children}
    </T>
  );
}
export function Back({
  onPress,
  title,
}: {
  onPress: () => void;
  title: string;
}) {
  return (
    <View style={s.row}>
      <Tap label="Go back" style={s.circle} onPress={onPress}>
        <Ionicons name="chevron-back" size={22} color={white} />
      </Tap>
      <T size={21} w={8}>
        {title}
      </T>
    </View>
  );
}
