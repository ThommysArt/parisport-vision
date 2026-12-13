import { createCompactTabBarController } from "expo-native-compact-tabs";
import Animated from "react-native-reanimated";
export const tabBarController = createCompactTabBarController();
export const PageScroll = Animated.ScrollView;
export const usePageScroll = tabBarController.useCollapsingScroll;
