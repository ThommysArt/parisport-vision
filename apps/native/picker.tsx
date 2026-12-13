import { useTheme } from "./theme";
import { Reveal } from "./motion";
import { useState } from "react";
import { View, TextInput } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useVision } from "./data";
import { Kit, T, Note, Tap } from "./ui";

export function Picker({ code }: { code: string }) {
  const { bg, mint, muted, panel, line, selectedSurface, s } = useTheme();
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
                    padding: 12,
                    borderRadius: 14,
                    backgroundColor: side === i ? selectedSurface : bg,
                  }}
                  onPress={() => setSide(i)}
                >
                  <T size={12} color={mint}>
                    {i ? "AWAY" : "HOME"}
                  </T>
                  <Reveal key={name} kind="slide">
                    <Kit name={name} size={44} />
                  </Reveal>
                  <T style={{ textAlign: "center" }}>{name}</T>
                </Tap>
              </View>
            ))
            .reduce((a, b) => (
              <>
                {a}
                <Tap label="Swap teams" onPress={swap}>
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
      <T size={19} w={8}>
        Choose {side ? "away" : "home"} team
      </T>
      <TextInput
        value={query}
        onChangeText={search}
        placeholder="Find a team"
        placeholderTextColor={muted}
        style={{
          backgroundColor: panel,
          padding: 14,
          borderRadius: 12,
          color: "#fff",
        }}
      />
      <Reveal style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {matching.slice(0, limit).map((name) => (
          <Tap
            key={name}
            style={{
              ...s.row,
              padding: 11,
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
            <T>{name}</T>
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
