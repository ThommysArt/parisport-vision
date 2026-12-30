import { useTheme } from "./theme";
import { nativeDriver, useReduced, Reveal } from "./motion";
import { useState, useRef } from "react";
import { crestUrl } from "@vision/model/crests";
import {
  Image,
  View,
  Text,
  Pressable,
  Platform,
  Animated,
  StyleSheet,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import type { ReactNode } from "react";
import { Ionicons } from "@expo/vector-icons";
import Svg, { Path } from "react-native-svg";
import { LinearGradient } from "expo-linear-gradient";
import { type forecast, type Fixture } from "@vision/model";
import { useVision, pct, time, day } from "./data";
export function T({
  children,
  size = 14,
  color,
  w = 6,
  style,
  lines,
}: {
  children: ReactNode;
  size?: number;
  color?: string;
  w?: 4 | 6 | 7 | 8;
  style?: TextStyle;
  lines?: number;
}) {
  const { white } = useTheme();
  return (
    <Text
      numberOfLines={lines}
      style={{
        color: color ?? white,
        fontWeight: (w * 100) as TextStyle["fontWeight"],
        fontSize: size,
        letterSpacing: size >= 22 ? -0.9 : 0,
        ...style,
      }}
    >
      {children}
    </Text>
  );
}
export function Display({
  children,
  size = 42,
  color,
  lines,
  style,
}: {
  children: ReactNode;
  size?: number;
  color?: string;
  lines?: number;
  style?: TextStyle;
}) {
  const { white } = useTheme();
  return (
    <Text
      numberOfLines={lines}
      adjustsFontSizeToFit
      minimumFontScale={0.68}
      style={{
        color: color ?? white,
        fontFamily: "Anton",
        fontSize: size,
        lineHeight: Math.ceil(size * 1.22),
        includeFontPadding: false,
        textTransform: "uppercase",
        letterSpacing: -size * 0.015,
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
  expanded,
  onLongPress,
  tab = false,
}: {
  onPress: () => void;
  children: ReactNode;
  style?: ViewStyle;
  label?: string;
  disabled?: boolean;
  selected?: boolean;
  expanded?: boolean;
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
      accessibilityState={{ selected, disabled, expanded }}
      {...(Platform.OS === "web" && {
        "aria-selected": tab ? selected : undefined,
        "aria-pressed": tab ? undefined : selected,
        "aria-expanded": expanded,
      })}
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
export function Stepper({
  value,
  min,
  max = Infinity,
  onChange,
  decrease,
  increase,
  children,
}: {
  value: number;
  min: number;
  max?: number;
  onChange: (value: number) => void;
  decrease: string;
  increase: string;
  children?: ReactNode;
}) {
  const { s, mint, line } = useTheme();
  const button = (step: number, label: string) => (
    <Tap
      label={label}
      style={{ ...s.circle, backgroundColor: line }}
      disabled={value + step < min || value + step > max}
      onPress={() => onChange(value + step)}
    >
      <Ionicons name={step > 0 ? "add" : "remove"} size={20} color={mint} />
    </Tap>
  );
  return (
    <View style={{ ...s.row, gap: 4, justifyContent: "center" }}>
      {button(-1, decrease)}
      {children ?? (
        <T
          size={18}
          w={8}
          style={{
            minWidth: 26,
            textAlign: "center",
            fontVariant: ["tabular-nums"],
          }}
        >
          {value}
        </T>
      )}
      {button(1, increase)}
    </View>
  );
}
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
  const [failed, setFailed] = useState<string>();
  const uri = crestUrl(name);
  if (uri && failed !== uri)
    return (
      <Image
        accessibilityLabel={name}
        onError={() => setFailed(uri)}
        source={{
          uri,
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
export function FixtureTicket({
  sides,
  featured,
  open,
  saved,
  toggle,
  children,
}: {
  sides: { name: string; badge: ReactNode; rank?: string }[];
  featured: boolean;
  open: () => void;
  saved: boolean;
  toggle: () => void;
  children: ReactNode;
}) {
  const { bg, ink, lime, s } = useTheme();
  const names = sides.map((p) => p.name).join(" vs ");
  const accent = featured ? ink : "#101010";
  return (
    <View
      style={{
        backgroundColor: "#F7F7F3",
        borderRadius: 18,
        overflow: "hidden",
      }}
    >
      <Tap label={"Open " + names} onPress={open}>
        <View
          style={{
            ...s.between,
            gap: 52,
            backgroundColor: featured ? lime : "#DEDEDA",
            paddingHorizontal: 12,
            paddingVertical: 8,
            minHeight: 60,
          }}
        >
          {sides.map(({ name, badge, rank }, i) => (
            <View
              key={i}
              style={{
                ...s.row,
                gap: 6,
                flex: 1,
                flexDirection: i ? "row-reverse" : "row",
              }}
            >
              {badge}
              <View style={{ flex: 1 }}>
                <Display
                  size={16}
                  color={accent}
                  lines={2}
                  style={{ textAlign: i ? "right" : "left" }}
                >
                  {name}
                </Display>
                {!!rank && (
                  <T
                    size={11}
                    color={accent}
                    style={{ textAlign: i ? "right" : "left" }}
                  >
                    {rank}
                  </T>
                )}
              </View>
            </View>
          ))}
        </View>
        <View
          style={{ ...s.between, paddingHorizontal: 14, paddingVertical: 8 }}
        >
          {["left", "right"].map((edge) => (
            <View
              key={edge}
              style={{
                position: "absolute",
                top: -6,
                [edge]: -6,
                width: 12,
                height: 12,
                borderRadius: 6,
                backgroundColor: bg,
              }}
            />
          ))}
          {children}
        </View>
      </Tap>
      <Tap
        label={(saved ? "Unsave " : "Save ") + names}
        selected={saved}
        onPress={toggle}
        style={{
          ...s.circle,
          position: "absolute",
          left: "50%",
          marginLeft: -22,
          top: 8,
          backgroundColor: "#101010",
        }}
      >
        <Ionicons
          name={saved ? "star" : "star-outline"}
          color={saved ? "#BCFF00" : "#FFF"}
          size={20}
        />
      </Tap>
    </View>
  );
}
export function Hero({
  match,
  m,
}: {
  match: Fixture;
  m: ReturnType<typeof forecast> & { headline?: number[] };
}) {
  const { lime, ink, s } = useTheme();
  const {
    data: { leagues },
  } = useVision();
  const { home, away, at, league } = match;
  const score =
    "score" in match && Array.isArray(match.score) ? match.score : undefined;
  return (
    <View
      style={{
        borderRadius: 28,
        overflow: "hidden",
        backgroundColor: "#293520",
      }}
    >
      <LinearGradient
        colors={[
          "#050505F5",
          "#070707A0",
          "#00000000",
          "#04060052",
          "#0B0C09F7",
        ]}
        locations={[0, 0.25, 0.5, 0.65, 1]}
        style={{ padding: 12, gap: 9 }}
      >
        <View style={s.between}>
          <T size={12} color="#eee" style={{ flex: 1 }} lines={1}>
            {match.tournament || leagues[league].name}
          </T>
          <T color={lime} size={12}>
            {at ? day(at) : "Hypothetical"}
          </T>
        </View>
        <View style={{ ...s.between, alignItems: "flex-start" }}>
          {[home, away]
            .map((t, i) => (
              <View key={t} style={{ ...s.center, flex: 1 }}>
                <Kit name={t} size={34} />
                <Display
                  size={18}
                  color="#fff"
                  lines={2}
                  style={{
                    textAlign: "center",
                    textShadowColor: "#000",
                    textShadowRadius: 5,
                  }}
                >
                  {t}
                </Display>
              </View>
            ))
            .reduce((a, b) => (
              <>
                {a}
                <View style={s.center}>
                  <Display color="#fff" size={30}>
                    {score ? score.join(":") : at ? time(at) : "VS"}
                  </Display>
                  <T color="#fff" size={10}>
                    {score ? "FULL TIME" : at ? "LOCAL TIME" : "MATCHUP"}
                  </T>
                </View>
                {b}
              </>
            ))}
        </View>
        <View style={{ ...s.row, alignItems: "flex-end", gap: 6 }}>
          {(m.headline ?? m.result).map((p, i) => {
            const best = p === Math.max(...(m.headline ?? m.result));
            return (
              <Reveal
                key={i}
                delay={i * 50}
                style={{
                  flex: 1,
                  minHeight: 44,
                  borderRadius: 12,
                  backgroundColor: best
                    ? lime
                    : i === 1
                      ? "#FAFAF6"
                      : "#E3F8AC",
                  alignItems: "center",
                  justifyContent: "center",
                  flexDirection: "row",
                  flexWrap: "wrap",
                  padding: 5,
                  gap: 5,
                }}
              >
                <T size={12} color={best ? ink : "#111"}>
                  {["Home", "Draw", "Away"][i]}
                </T>
                <Display size={18} color={best ? ink : "#111"}>
                  {pct(p)}
                </Display>
              </Reveal>
            );
          })}
        </View>
      </LinearGradient>
    </View>
  );
}
export function Note({ children }: { children: ReactNode }) {
  const { muted } = useTheme();
  return (
    <T size={13} color={muted} w={4} style={{ lineHeight: 20 }}>
      {children}
    </T>
  );
}
export function Back({
  onPress,
  title,
  subtitle,
  action,
}: {
  onPress: () => void;
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  const { white, s } = useTheme();
  return (
    <View style={s.row}>
      <Tap label="Go back" style={s.circle} onPress={onPress}>
        <Ionicons name="chevron-back" size={22} color={white} />
      </Tap>
      <View style={{ flex: 1 }}>
        <T size={19} w={8}>
          {title}
        </T>
        {subtitle && <Note>{subtitle}</Note>}
      </View>
      {action}
    </View>
  );
}
