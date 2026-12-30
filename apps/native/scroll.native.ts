import { createCompactTabBarController } from "expo-native-compact-tabs";
import Animated from "react-native-reanimated";
export const tabBarController = createCompactTabBarController();
export const PageScroll = Animated.ScrollView;
export function usePageScroll(key?: string) {
  const { scrollRef, onScroll } = tabBarController.useCollapsingScroll(key);
  return { ref: scrollRef, onScroll };
}
