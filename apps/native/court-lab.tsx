import { useRouter } from "expo-router";
import { useCourtLab } from "@vision/model/useCourtLab";
import { PlayerChoice } from "./player-choice";
import { Segments } from "./intelligence";
import { View } from "react-native";
import { Note, T, Tap } from "./ui";
import { useTheme } from "./theme";
export function CourtLab({ basketball }: { basketball: boolean }) {
  const l = useCourtLab(basketball),
    router = useRouter(),
    { s, mint, bg } = useTheme();
  return (
    <View style={s.box}>
      {!basketball && (
        <Segments labels={["ATP", "WTA"]} value={l.women} select={l.tour} />
      )}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {l.sides.map((side, i) => (
          <PlayerChoice
            paired
            key={i}
            team={l.labels[i]}
            items={l.options
              .filter((p) => p.id !== l.sides[1 - i].id)
              .map((p) => ({ value: p.id, label: p.name }))}
            value={side.id}
            select={(id) => l.choose(i, id)}
          />
        ))}
      </View>
      {!basketball && !l.women && (
        <Segments
          labels={["Best of 3", "Best of 5"]}
          value={l.best}
          select={l.format}
        />
      )}
      <View style={s.row}>
        <Tap
          onPress={l.swap}
          style={{
            ...s.center,
            flex: 1,
            minHeight: 46,
            justifyContent: "center",
            backgroundColor: bg,
            borderRadius: 16,
          }}
        >
          <T color={mint}>Swap sides</T>
        </Tap>
        <Tap
          style={{
            ...s.center,
            flex: 1,
            justifyContent: "center",
            backgroundColor: mint,
            borderRadius: 18,
            minHeight: 46,
          }}
          onPress={() =>
            router.push({
              pathname: "/court",
              params: { game: JSON.stringify(l.run()) },
            })
          }
        >
          <T color={bg} w={8}>
            Run model
          </T>
        </Tap>
      </View>
      <Note>
        Hypothetical games use current form and cannot be added to a slip.
      </Note>
    </View>
  );
}
