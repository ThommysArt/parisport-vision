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
      {l.sides.map((side, i) => (
        <PlayerChoice
          key={i}
          team={l.labels[i]}
          items={l.options
            .filter((p) => p.id !== l.sides[1 - i].id)
            .map((p) => ({ value: p.id, label: p.name }))}
          value={side.id}
          select={(id) => l.choose(i, id)}
        />
      ))}
      <Tap onPress={l.swap} style={s.center}>
        <T color={mint}>Swap sides</T>
      </Tap>
      {!basketball && !l.women && (
        <Segments
          labels={["Best of 3", "Best of 5"]}
          value={l.best}
          select={l.format}
        />
      )}
      <Note>
        Hypothetical games use current form and cannot be added to a slip.
      </Note>
      <Tap
        style={{
          ...s.center,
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
  );
}
