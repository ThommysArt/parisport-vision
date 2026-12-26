import { View } from "react-native";
import { useVision, preferences, pct } from "./data";
import { Segments } from "./intelligence";
import { useCourtSlip } from "@vision/model/useCourtSlip";
import { slipReview } from "@vision/model/courtSlip";
import { emptyLibrary, when, type CourtSport } from "@vision/model/courts";
import { Tap, Note, T, Stepper } from "./ui";
import { useTheme } from "./theme";
export function SportBuilder({
  sport,
  now,
}: {
  sport: CourtSport;
  now: number;
}) {
  const { prefs } = useVision(),
    lib = prefs.courts ?? emptyLibrary;
  const b = useCourtSlip(lib, (courts) => preferences({ courts }), sport);
  const { all, assessment } = slipReview([], lib, now, sport);
  const { s, mint, bg } = useTheme();
  return (
    <View style={s.box}>
      {assessment && (
        <>
          <T>
            {all.length} to land · {pct(assessment.chance)}
          </T>
          <Note>
            Independent forecast · weakest pick {assessment.weakest.label} ·{" "}
            {assessment.verdict}
          </Note>
        </>
      )}
      <T size={18} w={8}>
        {sport} builder
      </T>
      <Segments
        labels={["Today", "Through tomorrow", "Next 7 days"]}
        value={b.days}
        select={b.range}
      />
      <View style={{ ...s.between, flexWrap: "wrap" }}>
        <Stepper
          value={b.count}
          min={1}
          decrease="Fewer picks"
          increase="More picks"
          onChange={b.change}
        >
          <T>{b.count} picks</T>
        </Stepper>
        <Tap
          style={{
            ...s.center,
            flexGrow: 1,
            paddingHorizontal: 12,
            justifyContent: "center",
            backgroundColor: mint,
            minHeight: 44,
            borderRadius: 16,
          }}
          disabled={b.pending}
          onPress={b.build}
        >
          <T color={bg}>{b.pending ? "Checking games…" : "Find picks"}</T>
        </Tap>
      </View>
      <Note>
        Unpriced winners from historical simulations. Verify availability before
        using these projections.
      </Note>
      {!!b.error && <Note>{b.error}</Note>}
      {!!b.available.length && (
        <Tap onPress={() => b.add(b.available.slice(0, b.count))}>
          <T color={mint}>Add top {Math.min(b.count, b.available.length)}</T>
        </Tap>
      )}
      {b.available.map((p) => (
        <Tap key={p.game.id} onPress={() => b.add([p])}>
          <T>
            {p.winner} · {pct(p.probability)} ＋
          </T>
          <Note>
            {p.game.sides.map((s) => s.name).join(" v ")} · {when(p.game)}
          </Note>
        </Tap>
      ))}
    </View>
  );
}
