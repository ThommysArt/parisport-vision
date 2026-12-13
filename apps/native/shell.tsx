import { SafeAreaView } from "react-native-safe-area-context";
import { ScrollView, View, Image } from "react-native";
import type { ReactNode } from "react";
import { s, T, Tap, bg, mint, panel, white } from "./ui";
import { useVision } from "./data";
export function Page({
  title,
  children,
}: {
  title?: string;
  children: ReactNode;
}) {
  return (
    <SafeAreaView
      edges={["top", "left", "right"]}
      style={{ flex: 1, backgroundColor: bg }}
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          width: "100%",
          maxWidth: 680,
          alignSelf: "center",
          paddingHorizontal: 15,
          paddingTop: 12,
          paddingBottom: 24,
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
      </ScrollView>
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
