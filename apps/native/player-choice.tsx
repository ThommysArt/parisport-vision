import { useState } from "react";
import { Modal, View, TextInput, ScrollView, Pressable } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { T, Tap } from "./ui";
import { useTheme } from "./theme";

export function PlayerChoice({
  team,
  items,
  value,
  select,
  paired,
}: {
  team: string;
  items: { value: string; label: string }[];
  value: string;
  select: (v: string) => void;
  paired?: boolean;
}) {
  const [open, show] = useState(false),
    [query, search] = useState("");
  const { s, panel, bg, white, mint, muted } = useTheme();
  const normalize = (s: string) =>
    s
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
  const results = items.filter((x) =>
    normalize(x.label).includes(normalize(query.trim())),
  );
  return (
    <>
      <Tap
        label={"Choose player · " + team}
        style={{
          ...s.between,
          backgroundColor: bg,
          borderRadius: 12,
          padding: 10,
          minHeight: 48,
          ...(paired ? { flexGrow: 1, flexBasis: 132, maxWidth: "100%" } : {}),
        }}
        onPress={() => {
          search("");
          show(true);
        }}
      >
        <View style={{ flex: 1 }}>
          <T color={muted} size={11}>
            {team}
          </T>
          <T lines={paired ? 2 : 1}>
            {items.find((i) => i.value === value)?.label ?? "Choose player"}
          </T>
        </View>
        <Ionicons name="chevron-down" size={18} color={white} />
      </Tap>
      <Modal
        visible={open}
        transparent
        animationType="slide"
        onRequestClose={() => show(false)}
      >
        <View
          style={{
            flex: 1,
            justifyContent: "flex-end",
            backgroundColor: "#0008",
          }}
        >
          <Pressable
            accessibilityLabel="Dismiss"
            style={{ flex: 1 }}
            onPress={() => show(false)}
          />
          <View
            style={{
              backgroundColor: panel,
              borderTopLeftRadius: 24,
              borderTopRightRadius: 24,
              maxHeight: "80%",
              padding: 16,
              paddingBottom: 36,
              gap: 10,
            }}
          >
            <View style={s.between}>
              <T size={17} style={{ flex: 1 }}>
                {team}
              </T>
              <Tap
                label="Close player list"
                onPress={() => show(false)}
                style={s.circle}
              >
                <Ionicons name="close" color={white} size={22} />
              </Tap>
            </View>
            <TextInput
              accessibilityLabel="Search players"
              placeholder="Search players"
              placeholderTextColor={muted}
              value={query}
              onChangeText={search}
              style={{
                backgroundColor: bg,
                color: white,
                borderRadius: 14,
                padding: 12,
              }}
            />
            <ScrollView keyboardShouldPersistTaps="handled">
              {results.map((x) => (
                <Tap
                  key={x.value}
                  selected={value === x.value}
                  style={{ ...s.between, minHeight: 46 }}
                  onPress={() => {
                    select(x.value);
                    show(false);
                  }}
                >
                  <T
                    style={{ flex: 1 }}
                    color={value === x.value ? mint : white}
                  >
                    {x.label}
                  </T>
                  {value === x.value && (
                    <Ionicons name="checkmark" size={17} color={mint} />
                  )}
                </Tap>
              ))}
              {!results.length && <T>No matching players</T>}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
}
