import { useTheme } from "./theme";
import { PageScroll, usePageScroll } from "./scroll";
import { useSegments } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Platform } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ScrollView, View, Image } from "react-native";
import type { ReactNode } from "react";
import { T, Tap } from "./ui";
import { useVision } from "./data";
export function Page({
  title,
  children,
}: {
  title?: string;
  children: ReactNode;
}) {
  const { bg, s } = useTheme();
  const segments: readonly string[] = useSegments();
  const scroll = usePageScroll(segments[1] ?? "index");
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
          paddingHorizontal: 15,
          paddingTop: 12,
          paddingBottom: Platform.OS === "web" ? 24 : insets.bottom + 106,
          gap: 16,
        }}
      >
        {title && (
          <View style={s.row}>
            <Mark />
            <T w={8} size={29}>
              {title}
            </T>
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
      style={{ width: 38, height: 38, borderRadius: 12 }}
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
          onPress={() => select(k)}
          style={{
            backgroundColor: k === code ? mint : panel,
            borderRadius: 24,
            paddingVertical: 11,
            paddingHorizontal: 15,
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
