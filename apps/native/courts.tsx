import { ScrollView, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import {
  type CourtSport,
  sports,
  emptyLibrary,
  pickWinner,
  when,
  score,
  upcoming,
} from "@vision/model/courts";
import { filters, useCourts } from "@vision/model/useCourts";
import { useTheme } from "./theme";
import { preferences, useVision, day } from "./data";
import { Page } from "./shell";
import { T, Tap, Note } from "./ui";

function Choices({
  labels,
  value,
  choose,
}: {
  labels: readonly string[];
  value: number;
  choose: (i: number) => void;
}) {
  const { s, mint, panel, bg, white } = useTheme();
  return (
    <View style={s.row}>
      {labels.map((label, i) => (
        <Tap
          key={label}
          selected={i === value}
          style={{
            flex: 1,
            borderRadius: 24,
            backgroundColor: value === i ? mint : panel,
            paddingVertical: 13,
            alignItems: "center",
          }}
          onPress={() => choose(i)}
        >
          <T size={13} color={value === i ? bg : white}>
            {label}
          </T>
        </Tap>
      ))}
    </View>
  );
}
export function SportSwitch({
  index,
  select,
}: {
  index: number;
  select: (i: number) => void;
}) {
  return <Choices labels={sports} value={index} choose={select} />;
}
export function Courts({
  sport,
  select,
}: {
  sport: CourtSport;
  select: (i: number) => void;
}) {
  const { s, mint, bg, white, muted, panel } = useTheme();
  const { prefs } = useVision();
  const b = useCourts(sport, prefs.courts ?? emptyLibrary, (courts) =>
    preferences({ courts }),
  );
  return (
    <Page title={sport}>
      <SportSwitch index={sports.indexOf(sport)} select={select} />
      <View style={s.between}>
        <T>{sport === "Basketball" ? "NBA" : "ATP & WTA singles"} · ESPN</T>
        <Tap
          label="Refresh fixtures"
          disabled={b.loading}
          onPress={b.retry}
          style={s.circle}
        >
          <Ionicons name="refresh" color={mint} size={21} />
        </Tap>
      </View>
      <Choices labels={filters} value={b.filter} choose={b.change} />
      <TextInput
        accessibilityLabel="Search fixtures"
        value={b.query}
        onChangeText={b.search}
        placeholder="Search fixtures"
        placeholderTextColor={muted}
        style={{
          color: white,
          padding: 13,
          borderRadius: 14,
          backgroundColor: panel,
        }}
      />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 6 }}
      >
        {["", ...b.days].map((d) => (
          <Tap
            key={d}
            selected={b.date === d}
            onPress={() => b.setDate(d)}
            style={{
              padding: 12,
              borderRadius: 20,
              backgroundColor: b.date === d ? mint : panel,
            }}
          >
            <T size={13} color={b.date === d ? bg : white}>
              {d ? day(d + "T12:00:00") : "All dates"}
            </T>
          </Tap>
        ))}
      </ScrollView>
      {b.loading ? (
        <Note>Loading ESPN fixtures…</Note>
      ) : b.warning ? (
        <Note>{b.warning}</Note>
      ) : null}
      {!b.loading && !b.games.length && <Note>{b.empty}</Note>}
      {b.games.map((g) => {
        const open = b.open === g.id;
        const detail = open ? b.details(g) : null;
        const names = g.sides.map((p) => p.name).join(" vs ");
        return (
          <View key={g.id} style={s.box}>
            <View style={s.between}>
              <T style={{ flex: 1 }} size={12} color={muted}>
                {g.title} · {when(g)}
              </T>
              <Tap
                label={(b.saved(g) ? "Unsave " : "Save ") + names}
                onPress={() => b.toggle(g)}
                style={s.circle}
              >
                <Ionicons
                  name={b.saved(g) ? "star" : "star-outline"}
                  color={mint}
                  size={19}
                />
              </Tap>
            </View>
            <Tap
              label={(open ? "Close " : "Open ") + names}
              onPress={() => b.expand(open ? "" : g.id)}
            >
              <View style={s.between}>
                <View style={{ flex: 1, gap: 5 }}>
                  {g.sides.map((p) => (
                    <T key={p.id} size={18} w={8}>
                      {p.name}
                    </T>
                  ))}
                  <T color={mint}>{score(g, b.now)}</T>
                </View>
                <Ionicons
                  name={open ? "chevron-up" : "chevron-down"}
                  color={white}
                  size={18}
                />
              </View>
            </Tap>
            {detail && (
              <>
                <Note>
                  {detail.snapshot ? "Saved snapshot · " : ""}
                  {g.venue || g.title}
                </Note>
                {g.sides.map((p, i) => (
                  <View key={p.id} style={{ gap: 4, paddingVertical: 6 }}>
                    <T>
                      {p.name}
                      {!detail.snapshot && detail.percent
                        ? " · " + detail.percent[i] + "% win"
                        : ""}
                    </T>
                    <Note>{detail.stats[i].notes}</Note>
                    {detail.canPick && (
                      <Tap
                        onPress={() => detail.pick(p.name)}
                        style={{
                          padding: 12,
                          borderRadius: 14,
                          backgroundColor: bg,
                        }}
                      >
                        <T color={mint}>
                          {detail.winner === p.name
                            ? "Remove from slip"
                            : "Pin winner · " + p.name}
                        </T>
                      </Tap>
                    )}
                  </View>
                ))}
                {!detail.snapshot && <Note>{detail.explanation}</Note>}
                {detail.canPick && (
                  <Note>Manual picks only · No prices or combined odds.</Note>
                )}
              </>
            )}
          </View>
        );
      })}
    </Page>
  );
}
export function CourtPicks({ now }: { now: number }) {
  const { prefs } = useVision();
  const library = prefs.courts ?? emptyLibrary;
  const { s, mint } = useTheme();
  const picks = Object.values(library.picks);
  if (!picks.length) return null;
  return (
    <View style={s.box}>
      <T size={18}>Manual winners</T>
      <Note>
        Saved at selection · No prices. Excluded from football totals.
      </Note>
      {picks.map(({ game, winner }) => (
        <Tap
          key={game.id}
          label={"Remove " + winner}
          onPress={() => preferences({ courts: pickWinner(library, game) })}
        >
          <View style={s.between}>
            <View style={{ flex: 1 }}>
              <T>
                {game.tour} · {winner} to win
              </T>
              <Note>
                {game.sides.map((p) => p.name).join(" vs ")} · {when(game)}
                {upcoming(game, now) ? "" : " · Check status"}
              </Note>
            </View>
            <Ionicons name="close-circle-outline" color={mint} size={24} />
          </View>
        </Tap>
      ))}
    </View>
  );
}
