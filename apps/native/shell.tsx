import { useTheme } from "./theme";
import { PageScroll, usePageScroll } from "./scroll";
import type { tabs } from "./floating-tabs";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Platform } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ScrollView, View, Image } from "react-native";
import type { ReactNode } from "react";
import { T, Tap, Display } from "./ui";
import { useVision } from "./data";
export function Page({
  title,
  tab,
  children,
  action,
  subtitle,
}: {
  title?: string;
  tab?: (typeof tabs)[number][0];
  children: ReactNode;
  action?: ReactNode;
  subtitle?: string;
}) {
  const { bg, s } = useTheme();
  const scroll = usePageScroll(tab);
  const insets = useSafeAreaInsets();
  return (
    <SafeAreaView
      edges={["top", "left", "right"]}
      style={{ flex: 1, backgroundColor: bg }}
    >
      <PageScroll
        {...scroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          width: "100%",
          maxWidth: 680,
          alignSelf: "center",
          ...s.pad,
          paddingBottom:
            insets.bottom + (tab && Platform.OS !== "web" ? 82 : 16),
        }}
      >
        {title && (
          <View style={s.between}>
            <View style={{ flex: 1 }}>
              <Display size={32}>{title}</Display>
              {subtitle && <T size={12}>{subtitle}</T>}
            </View>
            {action ?? <Mark />}
          </View>
        )}
        {children}
      </PageScroll>
    </SafeAreaView>
  );
}
export function Mark() {
  return (
    <Image
      source={require("./assets/icon.png")}
      style={{ width: 34, height: 34, borderRadius: 17 }}
    />
  );
}
export function Leagues({
  code,
  select,
  all = false,
}: {
  code: string;
  select: (code: string) => void;
  all?: boolean;
}) {
  const { bg, white, mint, panel } = useTheme();
  const {
    data: { leagues },
  } = useVision();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: 7 }}
    >
      {[
        ...(all ? ["all"] : []),
        ...Object.keys(leagues).filter(
          (k) => !all || !["INT", "CLUB"].includes(k),
        ),
      ].map((k) => (
        <Tap
          key={k}
          selected={k === code}
          onPress={() => select(k)}
          style={{
            backgroundColor: k === code ? mint : panel,
            borderRadius: 24,
            minHeight: 44,
            justifyContent: "center",
            paddingHorizontal: 10,
          }}
        >
          <T size={13} color={code === k ? bg : white}>
            {leagues[k]?.name || "All leagues"}
          </T>
        </Tap>
      ))}
    </ScrollView>
  );
}
