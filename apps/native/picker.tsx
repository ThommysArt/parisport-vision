import { useTheme } from "./theme";
import { Reveal } from "./motion";
import { useState } from "react";
import { View, TextInput } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useVision } from "./data";
import { Kit, T, Note, Tap } from "./ui";

export function Picker({ code }: { code: string }) {
  const { bg, white, mint, muted, panel, line, selectedSurface, s } =
    useTheme();
  const router = useRouter();
  const {
    data: { leagues },
  } = useVision();
  const names = Object.keys(leagues[code].teams).sort();
  const [home, setHome] = useState(names[0]);
  const [away, setAway] = useState(names[1]);
  const [query, search] = useState("");
  const [limit, more] = useState(40);
  const matching = names.filter((n) =>
    n.toLowerCase().includes(query.toLowerCase().trim()),
  );
  const [side, setSide] = useState(0);
  const swap = () => {
    setHome(away);
    setAway(home);
  };
  return (
    <>
      <View style={s.box}>
        <View style={s.between}>
          {[home, away]
            .map((name, i) => (
              <View key={name} style={{ flex: 1 }}>
                <Tap
                  style={{
                    ...s.center,
                    padding: 8,
                    gap: 4,
                    borderRadius: 14,
                    backgroundColor: side === i ? selectedSurface : bg,
                  }}
                  selected={side === i}
                  onPress={() => setSide(i)}
                >
                  <T size={12} color={mint}>
                    {i ? "AWAY" : "HOME"}
                  </T>
                  <Reveal key={name} kind="slide">
                    <Kit name={name} size={32} />
                  </Reveal>
                  <T style={{ textAlign: "center" }}>{name}</T>
                </Tap>
              </View>
            ))
            .reduce((a, b) => (
              <>
                {a}
                <Tap style={s.circle} label="Swap teams" onPress={swap}>
                  <Ionicons name="swap-horizontal" size={23} color={muted} />
                </Tap>
                {b}
              </>
            ))}
        </View>
        <Tap
          style={{
            backgroundColor: mint,
            borderRadius: 14,
            padding: 14,
            alignItems: "center",
          }}
          onPress={() =>
            router.push({
              pathname: "/match",
              params: { home, away, league: code },
            })
          }
        >
          <T w={8} size={16} color={bg}>
            Run forecast
          </T>
        </Tap>
        <Note>
          Hypothetical match using ratings through {leagues[code].last}.
          Includes teams that have since changed divisions.
        </Note>
      </View>
      <View
        style={{
          ...s.row,
          backgroundColor: panel,
          borderRadius: 12,
          paddingHorizontal: 12,
        }}
      >
        <T size={13} color={mint}>
          {side ? "Away" : "Home"}
        </T>
        <Ionicons name="search" color={muted} size={18} />
        <TextInput
          accessibilityLabel={side ? "Choose away team" : "Choose home team"}
          value={query}
          onChangeText={search}
          placeholder="Find a team"
          placeholderTextColor={muted}
          style={{
            minHeight: 44,
            flex: 1,
            color: white,
          }}
        />
        {!!query && (
          <Tap
            label="Clear team search"
            style={s.circle}
            onPress={() => search("")}
          >
            <Ionicons name="close-circle" color={muted} size={20} />
          </Tap>
        )}
      </View>
      {!matching.length && <Note>No matching teams in this league.</Note>}
      <Reveal style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {matching.slice(0, limit).map((name) => (
          <Tap
            key={name}
            selected={name === (side ? away : home)}
            style={{
              ...s.row,
              paddingHorizontal: 9,
              minHeight: 44,
              maxWidth: "100%",
              borderRadius: 12,
              backgroundColor:
                name === (side ? away : home) ? selectedSurface : line,
            }}
            onPress={() => {
              if (name === (side ? home : away)) swap();
              else if (side) setAway(name);
              else setHome(name);
              search("");
              setSide(1 - side);
            }}
          >
            <Kit name={name} size={19} />
            <T style={{ flexShrink: 1 }}>{name}</T>
          </Tap>
        ))}
      </Reveal>
      {limit < matching.length && (
        <Tap onPress={() => more(limit + 40)}>
          <T color={mint}>Show more teams</T>
        </Tap>
      )}
    </>
  );
}
