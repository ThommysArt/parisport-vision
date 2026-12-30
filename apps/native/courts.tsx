import { usePickStatus } from "@vision/model/useCourtSlip";
import { useRouter } from "expo-router";
import { Segments } from "./intelligence";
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
import { Back, T, Tap, Note, Display, FixtureTicket, Stepper } from "./ui";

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
    <Segments prefix={prefix} labels={sports} value={index} select={select} />
  );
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
  const router = useRouter();
  const b = useCourts(sport, prefs.courts ?? emptyLibrary, (courts) =>
    preferences({ courts }),
  );
  return (
    <Page
      tab="index"
      title={sport}
      subtitle={
        (sport === "Basketball" ? "NBA" : "ATP & WTA singles") +
        " · " +
        (b.archive ? "Archive" : "ESPN")
      }
      action={
        <Tap
          label="Refresh fixtures"
          disabled={b.loading}
          onPress={b.retry}
          style={s.circle}
        >
          <Ionicons name="refresh" color={mint} size={21} />
        </Tap>
      }
    >
      <SportSwitch index={sports.indexOf(sport)} select={select} />
      <Segments labels={filters} value={b.filter} select={b.change} />
      {b.archive && sport === "Tennis" && (
        <>
          <Segments
            labels={["All reports", "With point log"]}
            value={+b.charted}
            select={(i) => b.onlyPoints(!!i)}
          />
          <Note>
            Dates show tournament start unless a point log supplies the match
            date.
          </Note>
        </>
      )}
      <View
        style={{
          ...s.row,
          backgroundColor: panel,
          borderRadius: 14,
          paddingHorizontal: 12,
        }}
      >
        <Ionicons name="search" color={muted} size={20} />
        <TextInput
          accessibilityLabel="Search fixtures"
          value={b.query}
          onChangeText={b.search}
          placeholder="Search fixtures"
          placeholderTextColor={muted}
          style={{
            color: white,
            flex: 1,
            minHeight: 44,
            padding: 0,
          }}
        />
        {!!b.query && (
          <Tap
            label="Clear fixture search"
            style={s.circle}
            onPress={() => b.search("")}
          >
            <Ionicons name="close-circle" size={20} color={muted} />
          </Tap>
        )}
      </View>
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
              minHeight: 44,
              justifyContent: "center",
              paddingHorizontal: 12,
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
        const [date, time] = when(g).split(" · ");
        const nba = g.tour === "NBA";
        const scheduled = g.state === "scheduled";
        return (
          <FixtureTicket
            key={g.id}
            sides={g.sides.map((p) => ({
              name: p.name,
              badge: <Mark key={p.id} side={p} size={30} />,
              rank: tennisRankLabel(g.tour, p) || undefined,
            }))}
            featured={!index}
            open={() =>
              router.push({
                pathname: "/court",
                params: { game: JSON.stringify(g) },
              })
            }
            saved={b.saved(g)}
            toggle={() => b.toggle(g)}
          >
            <View style={{ flex: 1, gap: 3 }}>
              <Display size={15} color="#111">
                {g.tour}
              </Display>
              <T size={10} color="#555" lines={2}>
                {nba ? g.venue || "Basketball" : g.title.split(" · ")[1]}
              </T>
            </View>
            <View style={{ ...s.center, maxWidth: "42%", gap: 2 }}>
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
          </FixtureTicket>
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
  const { s, mint, bg, white, muted, line, amber, other } = useTheme();
  const row = {
    ...s.between,
    borderBottomWidth: 1,
    borderBottomColor: line,
    paddingVertical: 5,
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
        subtitle={g.id.startsWith("lab:") ? "Hypothetical matchup" : when(g)}
        action={
          !g.id.startsWith("lab:") && (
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
          )
        }
      />
      <Reveal style={s.box}>
        {g.state !== "final" && (
          <View style={s.between}>
            {g.sides.map((p, i) => (
              <Fragment key={p.id}>
                {i === 1 && (
                  <Display
                    size={20}
                    lines={2}
                    style={{ maxWidth: "30%", textAlign: "center" }}
                  >
                    {g.state === "scheduled" ? "VS" : g.status}
                  </Display>
                )}
                <View style={{ ...s.center, flex: 1, gap: 6 }}>
                  <Mark side={p} size={32} />
                  <T w={8} size={14} style={{ textAlign: "center" }}>
                    {p.name}
                  </T>
                  <TennisRank tour={g.tour} side={p} color={muted} />
                </View>
              </Fragment>
            ))}
          </View>
        )}
        <Note>
          {[g.title, d.snapshot ? "Saved snapshot" : g.venue]
            .filter(Boolean)
            .join(" · ")}
        </Note>
        {g.state === "final" && !nba && (
          <View style={s.between}>
            {g.sides.map((side) => (
              <TennisRank
                key={side.id}
                tour={g.tour}
                side={side}
                color={muted}
              />
            ))}
          </View>
        )}
        {a && (
          <Segments
            labels={d.sections}
            value={d.section}
            select={d.changeSection}
          />
        )}
        {a &&
          nba &&
          (d.section === 0 || d.section === 2) &&
          d.choices.some((pool) => pool.length) && (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {d.choices.map((pool, i) =>
                pool.length ? (
                  <PlayerChoice
                    paired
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
            </View>
          )}
        {a && d.scenario > 0 && (
          <View style={{ ...s.between, flexWrap: "wrap" }}>
            <T color={mint}>Scenario · {d.options[d.scenario]}</T>
            <Tap
              label="Reset simulation"
              style={{
                minHeight: 44,
                justifyContent: "center",
                backgroundColor: bg,
                borderRadius: 12,
                paddingHorizontal: 12,
              }}
              onPress={() => d.simulate(0)}
            >
              <T color={mint}>Reset</T>
            </Tap>
          </View>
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
                      minHeight: 44,
                      justifyContent: "center",
                      paddingHorizontal: 12,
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
                  <Stepper
                    value={l.at}
                    min={0.5}
                    decrease={"Lower " + l.label}
                    increase={"Raise " + l.label}
                    onChange={(v) => d.adjust(l.label, v)}
                  />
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
                        paddingHorizontal: 8,
                        paddingVertical: 6,
                        minHeight: 44,
                        flexWrap: "wrap",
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
                selected={d.selectedEvent === m.label}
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
