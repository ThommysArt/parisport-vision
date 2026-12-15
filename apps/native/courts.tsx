import { usePickStatus } from "@vision/model/useCourtSlip";
import { useRouter } from "expo-router";
import { Back } from "./ui";
import { PlayerTable, Tactics } from "./data-views";
import { tactics } from "@vision/model/courtDetail";
import type { Game } from "@vision/model/courts";
import { MatchReport } from "./match-report";
import { PlayerChoice } from "./player-choice";
import { Fragment, useState } from "react";
import { Reveal } from "./motion";
import { Image, ScrollView, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import {
  type CourtSport,
  type Side,
  sports,
  emptyLibrary,
  pickWinner,
  when,
  score,
  tennisRankLabel,
  marketsOpen,
} from "@vision/model/courts";
import { filters, useCourts } from "@vision/model/useCourts";
import { useTheme } from "./theme";
import { preferences, useVision, day } from "./data";
import { Page } from "./shell";
import { T, Tap, Note, Display } from "./ui";

function Mark({ side, size = 42 }: { side: Side; size?: number }) {
  const [failed, fail] = useState(false);
  return side.logo && !failed ? (
    <Image
      style={{ width: size, height: size }}
      resizeMode="contain"
      source={{ uri: side.logo }}
      onError={() => fail(true)}
    />
  ) : (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size,
        backgroundColor: "#171717",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <T size={size * 0.35} color="#fff">
        {side.name
          .split(" ")
          .map((w) => w[0])
          .slice(0, 2)
          .join("")}
      </T>
    </View>
  );
}
function TennisRank({
  tour,
  side,
  color,
}: {
  tour: Game["tour"];
  side: Side;
  color: string;
}) {
  const label = tennisRankLabel(tour, side);
  return label ? (
    <T size={12} color={color} style={{ textAlign: "center" }}>
      {label}
    </T>
  ) : null;
}

function Choices({
  labels,
  prefix,
  value,
  choose,
}: {
  labels: readonly string[];
  prefix?: string;
  value: number;
  choose: (i: number) => void;
}) {
  const { s, mint, panel, bg, white } = useTheme();
  return (
    <View style={s.row}>
      {labels.map((label, i) => (
        <Tap
          key={label}
          label={prefix ? prefix + " · " + label : undefined}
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
          <T
            size={labels.length > 4 ? 11 : 13}
            lines={1}
            color={value === i ? bg : white}
          >
            {label}
          </T>
        </Tap>
      ))}
    </View>
  );
}
export function SportSwitch({
  prefix,
  index,
  select,
}: {
  prefix?: string;
  index: number;
  select: (i: number) => void;
}) {
  return (
    <Choices prefix={prefix} labels={sports} value={index} choose={select} />
  );
}
export function Courts({
  sport,
  select,
}: {
  sport: CourtSport;
  select: (i: number) => void;
}) {
  const { s, mint, bg, white, muted, panel, lime, ink, line, amber, other } =
    useTheme();
  const row = {
    ...s.between,
    borderBottomWidth: 1,
    borderBottomColor: line,
    paddingVertical: 7,
  };
  const { prefs } = useVision();
  const router = useRouter();
  const b = useCourts(sport, prefs.courts ?? emptyLibrary, (courts) =>
    preferences({ courts }),
  );
  return (
    <Page title={sport}>
      <SportSwitch index={sports.indexOf(sport)} select={select} />
      <View style={s.between}>
        <T>
          {sport === "Basketball" ? "NBA" : "ATP & WTA singles"} ·{" "}
          {b.archive ? "Archive" : "ESPN"}
        </T>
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
      {b.archive && sport === "Tennis" && (
        <>
          <Choices
            labels={["All reports", "With point log"]}
            value={+b.charted}
            choose={(i) => b.onlyPoints(!!i)}
          />
          <Note>
            Dates show tournament start unless a point log supplies the match
            date.
          </Note>
        </>
      )}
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
      {b.games.map((g, index) => {
        const names = g.sides.map((p) => p.name).join(" vs ");
        const [date, time] = when(g).split(" · ");
        const nba = g.tour === "NBA";
        const scheduled = g.state === "scheduled",
          featured = !index;
        const accent = featured ? ink : "#111";
        return (
          <View key={g.id} style={{ gap: 8 }}>
            <View
              style={{
                backgroundColor: "#F7F7F3",
                borderRadius: 25,
                overflow: "hidden",
              }}
            >
              <Tap
                label={"Open " + names}
                onPress={() =>
                  router.push({
                    pathname: "/court",
                    params: { game: JSON.stringify(g) },
                  })
                }
              >
                <View
                  style={{
                    ...s.between,
                    backgroundColor: featured ? lime : "#DEDEDA",
                    paddingHorizontal: 16,
                    paddingVertical: 11,
                  }}
                >
                  {g.sides.map((p, i) => (
                    <Fragment key={p.id}>
                      {i === 1 && (
                        <View
                          style={{
                            ...s.circle,
                            width: 37,
                            height: 37,
                            backgroundColor: "#0b0b0b",
                          }}
                        >
                          <Display size={14} color="#fff">
                            vs
                          </Display>
                        </View>
                      )}
                      <View style={{ ...s.center, flex: 1 }}>
                        <Mark side={p} />
                        <Display
                          lines={2}
                          size={17}
                          color={accent}
                          style={{ textAlign: "center" }}
                        >
                          {p.name}
                        </Display>
                        <TennisRank tour={g.tour} side={p} color={accent} />
                      </View>
                    </Fragment>
                  ))}
                </View>
                <View
                  style={{
                    ...s.between,
                    paddingHorizontal: 15,
                    paddingVertical: 9,
                  }}
                >
                  {["left", "right"].map((edge) => (
                    <View
                      key={edge}
                      style={{
                        position: "absolute",
                        top: -7,
                        [edge]: -7,
                        width: 14,
                        height: 14,
                        borderRadius: 7,
                        backgroundColor: bg,
                      }}
                    />
                  ))}
                  <View style={{ flex: 1, gap: 3 }}>
                    <Display size={15} color="#111">
                      {g.tour}
                    </Display>
                    <T size={10} color="#555" lines={2}>
                      {nba ? g.venue || "Basketball" : g.title.split(" · ")[1]}
                    </T>
                  </View>
                  <View style={s.center}>
                    <Display size={23} lines={1} color="#111">
                      {scheduled
                        ? time || "TBC"
                        : nba && g.sides.every((p) => p.points != null)
                          ? g.sides.map((p) => p.points).join(" : ")
                          : g.status}
                    </Display>
                    <T size={10} color="#555">
                      {date}
                    </T>
                  </View>
                  <View style={{ flex: 1, gap: 3, alignItems: "flex-end" }}>
                    <Display
                      size={nba ? 14 : 12}
                      color="#111"
                      lines={2}
                      style={{ textAlign: "right" }}
                    >
                      {scheduled
                        ? "Analysis"
                        : nba
                          ? score(g, b.now)
                          : score(g, b.now).split(" · ").at(-1)}
                    </Display>
                    <T size={10} color="#555" lines={1}>
                      {nba
                        ? g.sides
                            .map((p) => p.record ?? "")
                            .filter(Boolean)
                            .join(" · ")
                        : g.title.split(" · ")[2]}
                    </T>
                  </View>
                </View>
              </Tap>
              <Tap
                label={(b.saved(g) ? "Unsave " : "Save ") + names}
                onPress={() => b.toggle(g)}
                style={{
                  ...s.circle,
                  position: "absolute",
                  right: 1,
                  top: 0,
                  backgroundColor: "transparent",
                }}
              >
                <Ionicons
                  name={b.saved(g) ? "star" : "star-outline"}
                  color={accent}
                  size={19}
                />
              </Tap>
            </View>
          </View>
        );
      })}
      {b.games.length < b.total && (
        <Tap onPress={b.more} style={{ ...s.center, padding: 12 }}>
          <T color={mint}>
            More results · {b.games.length} of {b.total}
          </T>
        </Tap>
      )}
    </Page>
  );
}
export function CourtPage({ game }: { game: Game }) {
  const router = useRouter();
  const { s, mint, bg, white, muted, panel, line, amber, other } = useTheme();
  const row = {
    ...s.between,
    borderBottomWidth: 1,
    borderBottomColor: line,
    paddingVertical: 7,
  };
  const { prefs } = useVision();
  const b = useCourts(
    game.sport,
    prefs.courts ?? emptyLibrary,
    (courts) => preferences({ courts }),
    0,
    game,
  );
  const g = b.selectedGame ?? game,
    nba = g.tour === "NBA",
    d = b.details(g),
    a = d.analysis;
  return (
    <Page>
      <Back
        title={g.sport + " · " + g.tour}
        onPress={() =>
          router.canGoBack() ? router.back() : router.replace("/")
        }
      />
      <View style={s.between}>
        <Note>
          {g.id.startsWith("lab:") ? "Hypothetical matchup" : when(g)}
        </Note>
        {!g.id.startsWith("lab:") && (
          <Tap
            label={b.saved(g) ? "Unsave match" : "Save match"}
            style={s.circle}
            onPress={() => b.toggle(g)}
          >
            <Ionicons
              name={b.saved(g) ? "star" : "star-outline"}
              size={19}
              color={mint}
            />
          </Tap>
        )}
      </View>
      <View
        style={{
          ...s.between,
          backgroundColor: panel,
          borderRadius: 22,
          padding: 12,
        }}
      >
        {g.sides.map((p, i) => (
          <Fragment key={p.id}>
            {i === 1 && (
              <Display size={21}>
                {g.state === "scheduled" ? "VS" : g.status}
              </Display>
            )}
            <View style={{ ...s.center, flex: 1, gap: 6 }}>
              <Mark side={p} size={48} />
              <T w={8} size={14} style={{ textAlign: "center" }}>
                {p.name}
              </T>
              <TennisRank tour={g.tour} side={p} color={muted} />
            </View>
          </Fragment>
        ))}
      </View>
      <Reveal style={s.box}>
        <T>
          {g.title} · {d.snapshot ? "Saved snapshot" : g.venue}
        </T>
        {a && (
          <Choices
            labels={d.sections}
            value={d.section}
            choose={d.changeSection}
          />
        )}
        {a &&
          nba &&
          (d.section === 0 || d.section === 2) &&
          d.choices.map((pool, i) =>
            pool.length ? (
              <PlayerChoice
                key={i}
                team={g.sides[i].name}
                value={d.players[i]}
                select={(id) => d.choose(i, id)}
                items={[
                  { value: "", label: "Auto · lead scorer" },
                  ...pool.map((x) => ({
                    value: x.id,
                    label: x.name + (x.status ? " · " + x.status : ""),
                  })),
                ]}
              />
            ) : null,
          )}
        {d.selecting && <Note>Checking player game logs…</Note>}
        {g.state === "final" && <MatchReport key={g.id} game={g} />}
        {g.state !== "final" && (!a || d.section === 0 || d.section === 3) && (
          <>
            {a && d.section === 3 && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 6 }}
              >
                {d.options.map((o, i) => (
                  <Tap
                    key={o}
                    selected={d.scenario === i}
                    style={{
                      padding: 12,
                      borderRadius: 18,
                      backgroundColor: d.scenario === i ? mint : bg,
                    }}
                    onPress={() => d.simulate(i)}
                  >
                    <T size={12} color={d.scenario === i ? bg : white}>
                      {o}
                    </T>
                  </Tap>
                ))}
              </ScrollView>
            )}
            {a && d.scenario > 0 && (
              <T color={mint}>Scenario · {d.options[d.scenario]}</T>
            )}
            {d.percent && (
              <>
                <View style={s.between}>
                  {d.percent.map((v, i) => (
                    <View
                      key={i}
                      style={{
                        flex: 1,
                        alignItems: i ? "flex-end" : "flex-start",
                      }}
                    >
                      <Display color={mint} size={26}>
                        {v}%
                      </Display>
                      <T size={12}>{g.sides[i].name}</T>
                    </View>
                  ))}
                </View>
                <View
                  style={{
                    height: 7,
                    backgroundColor: other,
                    borderRadius: 5,
                    overflow: "hidden",
                  }}
                >
                  <View
                    style={{
                      backgroundColor: mint,
                      width: (d.percent[0] + "%") as `${number}%`,
                      height: 7,
                    }}
                  />
                </View>
              </>
            )}
            {a?.score && (
              <View style={s.between}>
                <Display size={20}>
                  {nba ? "Median score" : "Most likely sets"}
                </Display>
                <Display size={24}>{a.score}</Display>
              </View>
            )}
            {!!a?.flow.length && (
              <View style={{ gap: 6 }}>
                <T size={12} color={muted}>
                  {nba
                    ? "Lead after quarter · grey = tied"
                    : "Set winner · grey = not played"}
                </T>
                {a.flow.map((f) => (
                  <View key={f.label} style={s.row}>
                    <T size={11} style={{ width: 22 }}>
                      {f.label}
                    </T>
                    <T size={11} color={mint} style={{ width: 33 }}>
                      {Math.round(f.left * 100)}%
                    </T>
                    <View
                      style={{
                        flex: 1,
                        borderRadius: 5,
                        overflow: "hidden",
                        height: 8,
                        flexDirection: "row",
                        backgroundColor: line,
                        justifyContent: "space-between",
                      }}
                    >
                      <View
                        style={{
                          backgroundColor: mint,
                          flex: f.left,
                        }}
                      />
                      <View
                        style={{
                          flex: Math.max(0, 1 - f.left - f.right),
                        }}
                      />
                      <View
                        style={{
                          backgroundColor: other,
                          flex: f.right,
                        }}
                      />
                    </View>
                    <T
                      size={11}
                      color={other}
                      style={{ width: 33, textAlign: "right" }}
                    >
                      {Math.round(f.right * 100)}%
                    </T>
                  </View>
                ))}
              </View>
            )}
            {!!a?.ranges.length && (
              <View>
                {[
                  {
                    label: "Projection",
                    band: ["Low", "Mid", "High"],
                  },
                  ...a.ranges,
                ].map((r) => (
                  <View key={r.label} style={row}>
                    <T size={12} style={{ flex: 1 }}>
                      {r.label}
                    </T>
                    {r.band.map((v, i) => (
                      <T
                        key={i}
                        size={13}
                        color={i === 1 ? mint : white}
                        style={{ width: 38, textAlign: "right" }}
                      >
                        {v}
                      </T>
                    ))}
                  </View>
                ))}
              </View>
            )}
            {!d.snapshot && <Note>{d.explanation}</Note>}
            {a?.context.map((t) => (
              <Note key={t}>{t}</Note>
            ))}
            {d.loadingPlayers && (
              <Note>Checking rotations and availability…</Note>
            )}
            {a?.warnings.map((t) => (
              <T key={t} color={amber} size={12}>
                {t}
              </T>
            ))}
            {!a?.wins.length &&
              g.sides.map((p, i) => (
                <Note key={p.id}>
                  {p.name} · {d.stats[i].notes}
                </Note>
              ))}
            {d.canPick && !d.scenario && (
              <View style={s.row}>
                {g.sides.map((p) => (
                  <Tap
                    key={p.id}
                    style={{
                      padding: 10,
                      flex: 1,
                      borderRadius: 14,
                      backgroundColor: bg,
                    }}
                    onPress={() => d.pick(p.name)}
                  >
                    <T color={mint} size={13}>
                      {d.winner === p.name
                        ? "Remove from slip"
                        : "Pin winner · " + p.name}
                    </T>
                  </Tap>
                ))}
              </View>
            )}
          </>
        )}
        {a && (d.section === 1 || d.section === 3) && (
          <>
            <View>
              {[
                { label: g.tour, values: g.sides.map((p) => p.name) },
                ...a.periods,
                ...(d.section === 1 ? a.metrics : []),
              ].map((m) => (
                <View key={m.label} style={row}>
                  <T size={12} style={{ flex: 1 }}>
                    {m.values[0]}
                  </T>
                  <T
                    color={muted}
                    size={12}
                    style={{ flex: 1.45, textAlign: "center" }}
                  >
                    {m.label}
                  </T>
                  <T size={12} style={{ flex: 1, textAlign: "right" }}>
                    {m.values[1]}
                  </T>
                </View>
              ))}
            </View>
            {d.section === 1 &&
              g.sides.map((p, i) => (
                <View key={p.id}>
                  <Display size={19}>{p.name}</Display>
                  {a.rows[i].slice(0, 5).map(({ game, side, opp }) => (
                    <View key={game.id} style={row}>
                      <T size={10} color={muted}>
                        {when(game).split(" · ")[0]}
                      </T>
                      <Mark side={opp} size={20} />
                      <T size={12} style={{ flex: 1 }}>
                        {opp.name}
                      </T>
                      <T size={12} color={side.winner ? mint : white}>
                        {side.winner ? "W" : "L"}{" "}
                        {nba
                          ? side.points + "–" + opp.points
                          : side.periods
                              .map((v, j) => v + "–" + opp.periods[j])
                              .join(" ")}
                      </T>
                    </View>
                  ))}
                  <PlayerTable players={a.rotation[i]} />
                </View>
              ))}
          </>
        )}
        {a && d.section === 4 && (
          <Tactics boards={tactics(g, a)} names={g.sides.map((s) => s.name)} />
        )}
        {a && d.section === 2 && (
          <>
            <Note>
              {g.state === "live" && (a.live ?? "Pre-match baseline · ")}
              {d.scenario
                ? "Scenario only · Return to Baseline or Auto to pin."
                : "One pick per match · Simulated lines, no bookmaker prices."}
            </Note>
            {!a.markets.length && <Note>{a.warnings.join(" ")}</Note>}
            {d.lines.map((l) => (
              <View key={l.label} style={{ gap: 3 }}>
                <View style={s.between}>
                  <T size={13} style={{ flex: 1 }}>
                    {l.label}
                  </T>
                  <Tap
                    label={"Lower " + l.label}
                    style={s.circle}
                    disabled={l.at <= 0.5}
                    onPress={() => d.adjust(l.label, l.at - 1)}
                  >
                    <T size={19}>−</T>
                  </Tap>
                  <T>{l.at}</T>
                  <Tap
                    label={"Raise " + l.label}
                    style={s.circle}
                    onPress={() => d.adjust(l.label, l.at + 1)}
                  >
                    <T size={19}>+</T>
                  </Tap>
                </View>
                <View style={s.row}>
                  {l.options.map((o) => (
                    <Tap
                      key={o.label}
                      label={o.label}
                      disabled={!d.canPick || !!d.scenario}
                      selected={d.selectedEvent === o.label}
                      style={{
                        ...s.between,
                        flex: 1,
                        padding: 12,
                        overflow: "hidden",
                        backgroundColor: bg,
                        borderRadius: 14,
                      }}
                      onPress={() => d.event(o.label, o.percent / 100)}
                    >
                      <View
                        pointerEvents="none"
                        style={{
                          position: "absolute",
                          left: 0,
                          top: 0,
                          bottom: 0,
                          width: `${o.percent}%`,
                          backgroundColor: mint,
                          opacity: 0.18,
                        }}
                      />
                      <T size={13}>
                        {d.selectedEvent === o.label ? "✓ " : "+ "}
                        {o.side}
                      </T>
                      <T color={mint}>{o.percent}%</T>
                    </Tap>
                  ))}
                </View>
              </View>
            ))}
            {a.markets.map((m) => (
              <Tap
                key={m.label}
                disabled={!d.canPick || !!d.scenario}
                style={{
                  ...s.between,
                  backgroundColor: bg,
                  overflow: "hidden",
                  borderRadius: 14,
                  padding: 12,
                }}
                onPress={() => d.event(m.label, m.p)}
              >
                <View
                  pointerEvents="none"
                  style={{
                    position: "absolute",
                    left: 0,
                    top: 0,
                    bottom: 0,
                    width: `${100 * m.p}%`,
                    backgroundColor: mint,
                    opacity: 0.18,
                  }}
                />
                <T size={13} style={{ flex: 1 }}>
                  {d.selectedEvent === m.label ? "✓ " : "+ "}
                  {m.label}
                </T>
                <T color={mint}>{Math.round(m.p * 100)}%</T>
              </Tap>
            ))}
          </>
        )}
      </Reveal>
    </Page>
  );
}
export function CourtPicks({ now }: { now: number }) {
  const { prefs } = useVision();
  const library = prefs.courts ?? emptyLibrary;
  usePickStatus(library, (courts) => preferences({ courts }), now);
  const { s, mint } = useTheme();
  const picks = Object.values(library.picks).filter(
    (p) => !library.sport || p.game.sport === library.sport,
  );
  if (!picks.length) return null;
  return (
    <View style={s.box}>
      <T size={18}>{library.sport ?? "Basketball & tennis"}</T>
      <Note>
        {library.mixed
          ? "Included in mixed slip when active and estimated."
          : "Separate by sport · Choose Mixed to combine picks."}
      </Note>
      {picks.map(({ game, winner, market, probability }) => (
        <Tap
          key={game.id}
          label={"Remove " + winner}
          onPress={() => preferences({ courts: pickWinner(library, game) })}
        >
          <View style={s.between}>
            <View style={{ flex: 1 }}>
              <T>
                {game.tour} · {winner}
                {market ? "" : " to win"}
                {probability != null
                  ? " · " + Math.round(probability * 100) + "%"
                  : " · No estimate, excluded"}
              </T>
              <Note>
                {game.sides.map((p) => p.name).join(" vs ")} · {when(game)}
                {marketsOpen(game) ? "" : " · Closed, excluded"}
              </Note>
            </View>
            <Ionicons name="close-circle-outline" color={mint} size={24} />
          </View>
        </Tap>
      ))}
    </View>
  );
}
