import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Platform,
  type ViewStyle,
} from "react-native";

export const nativeDriver = Platform.OS !== "web";
const Motion = createContext(false);
export const useReduced = () => useContext(Motion);

export function MotionProvider({ children }: { children: ReactNode }) {
  const [reduced, set] = useState(false);
  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((v) => {
        if (mounted) set(v);
      })
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", set);
    return () => {
      mounted = false;
      sub.remove();
    };
  }, []);
  return <Motion.Provider value={reduced}>{children}</Motion.Provider>;
}

export function useTween(
  target: number,
  initial = target,
  duration = 220,
  delay = 0,
) {
  const reduced = useReduced();
  const value = useRef(new Animated.Value(reduced ? target : initial)).current;
  useEffect(() => {
    if (reduced) {
      value.setValue(target);
      return;
    }
    const run = Animated.timing(value, {
      toValue: target,
      duration,
      delay,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: nativeDriver,
      isInteraction: false,
    });
    run.start();
    return () => run.stop();
  }, [value, target, reduced, duration, delay]);
  return value;
}

export function Reveal({
  children,
  style,
  delay = 0,
  kind = "rise",
}: {
  children?: ReactNode;
  style?: ViewStyle;
  delay?: number;
  kind?: "rise" | "pop" | "chart" | "slide";
}) {
  const v = useTween(1, 0, kind === "chart" ? 440 : 230, delay);
  const from = (start: number, end: number) =>
    v.interpolate({ inputRange: [0, 1], outputRange: [start, end] });
  const transform =
    kind === "pop"
      ? [{ scale: from(0.82, 1) }]
      : kind === "chart"
        ? [{ scaleY: from(0.06, 1) }]
        : kind === "slide"
          ? [{ translateX: from(14, 0) }]
          : [{ translateY: from(10, 0) }];
  return (
    <Animated.View style={[style, { opacity: v, transform }]}>
      {children}
    </Animated.View>
  );
}
