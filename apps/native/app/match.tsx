import { MatchReport } from "../match-report";
import { PlayerChoice } from "../player-choice";
import { DAY } from "@vision/model/fit";
import { useTheme } from "../theme";
import { eventChoices } from "@vision/model/slip";
import { Review, Teams, Lab, Segments } from "../intelligence";
import { useTween } from "../motion";
import { useEffect, useState } from "react";
import { View, ScrollView, Animated } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useLocalSearchParams } from "expo-router";
import { scorer } from "@vision/model";
import { Attack } from "../attack";
import { TeamNews } from "../team-news";
import { adjusted } from "@vision/model/context";
import {
  pinEvent,
  refreshScouting,
  fetchWeather,
  useVision,
  players,
  pct,
} from "../data";
import { Back, Hero, T, Note, Tap } from "../ui";
function Chance({ label, p }: { label: string; p: number }) {
  const { mint, line, s } = useTheme();
  const value = useTween(Math.min(1, p), 0, 420);
  return (
    <View style={{ gap: 6 }}>
      <View style={s.between}>
        <T style={{ flex: 1 }}>{label}</T>
        <T color={mint} w={8}>
          {pct(p)}
        </T>
      </View>
      <View style={{ height: 5, borderRadius: 3, backgroundColor: line }}>
        <Animated.View
          style={{
            height: 5,
            borderRadius: 3,
            transformOrigin: "left center",
            transform: [{ scaleX: value }],
            backgroundColor: mint,
          }}
        />
      </View>
    </View>
  );
}
function Selector({
  value,
  set,
  offset,
}: {
  value: number;
  set: (n: number) => void;
  offset: number;
}) {
  const { bg, white, mint, s } = useTheme();
  return (
    <View style={s.row}>
      {[0, 1, 2, 3, 4].map((n) => (
        <Tap
          key={n}
          onPress={() => set(n)}
          style={{
            flex: 1,
            alignItems: "center",
            paddingVertical: 10,
            backgroundColor: value === n ? mint : bg,
            borderRadius: 10,
          }}
        >
          <T size={13} color={value === n ? bg : white}>
            {offset < 0 && n + offset > 0 ? "+" : ""}
            {n + offset}
          </T>
        </Tap>
      ))}
    </View>
  );
}
export default function Match() {
  const { bg, mint, line, s } = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{
    id?: string;
    league?: string;
    home?: string;
    away?: string;
  }>();
  useEffect(() => {
    if (params.id) {
      void fetchWeather(params.id);
      void refreshScouting(params.id);
    }
  }, [params.id]);
  const [selectedPlayers, choose] = useState<Record<string, string>>({});
  const [tab, select] = useState(0);
  const [total, setTotal] = useState(2),
    [handicap, setHandicap] = useState(1);
  const {
    data: { leagues, context, checked },
    prefs,
  } = useVision();
  const custom = leagues[params.league ?? ""];
  const f =
    params.id !== undefined
      ? context.games.find(
          (g) =>
            g.id === params.id &&
            leagues[g.league]?.teams[g.home] &&
            leagues[g.league].teams[g.away],
        )
      : custom?.teams &&
          params.home &&
          params.away &&
          params.home !== params.away &&
          Object.hasOwn(custom.teams, params.home) &&
          Object.hasOwn(custom.teams, params.away)
        ? {
            home: params.home,
            away: params.away,
            league: params.league!,
            at: "",
          }
        : undefined;
  const back = () => (router.canGoBack() ? router.back() : router.replace("/"));
  if (!f)
    return (
      <SafeAreaView>
        <Back title="Match unavailable" onPress={back} />
      </SafeAreaView>
    );
  const { home, away, league } = f;
  const matchKey = params.id || [league, home, away].join("|");
  const report = adjusted(
    leagues[league],
    f,
    context,
    players,
    prefs.changes[matchKey],
  );
  const { m, sides } = report;
  const spread = handicap - 2.5;
  const game = context.games.find((g) => g.id === params.id);
  const picks =
    tab === 3 && game && !game.score && Date.parse(game.at) > Date.now()
      ? eventChoices(
          game,
          report,
          Date.now() - checked[game.at.slice(0, 10)] <= 2 * DAY,
        )
      : [];
  const option = (label: string, p: number, key = label) => {
    const pick = picks.find((x) => x.label === key);
    const active = prefs.pinned?.[matchKey] === key;
    return (
      <View key={key} style={{ gap: 6 }}>
        <Chance label={label} p={p} />
        {pick && (
          <Tap
            selected={active}
            label={(active ? "Remove from slip " : "Add to slip ") + key}
            onPress={() => pinEvent(matchKey, active ? undefined : key)}
            style={{
              ...s.between,
              backgroundColor: line,
              borderRadius: 14,
              padding: 10,
            }}
          >
            <T size={12} color={mint}>
              {active
                ? "✓ In slip · Remove"
                : prefs.pinned?.[matchKey]
                  ? "Replace pick"
                  : "+ Add to slip"}
            </T>
            <T size={12}>{pick.price ? pick.price.toFixed(2) : "Unpriced"}</T>
          </Tap>
        )}
      </View>
    );
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: bg }}>
      <ScrollView
        contentContainerStyle={[
          s.pad,
          { maxWidth: 640, width: "100%", alignSelf: "center" },
        ]}
      >
        <Back
          title={game?.score ? "Match report" : "Match forecast"}
          onPress={back}
        />
        {game?.score ? (
          <MatchReport key={game.id} game={game} />
        ) : (
          <Hero match={f} m={m} />
        )}
        <Note>
          {Date.parse(f.at) <= Date.now()
            ? "Past kickoff · These estimates use current ratings and are not live odds. "
            : ""}
          Results through {leagues[league].last} · Projected goals{" "}
          {m.home.toFixed(2)} – {m.away.toFixed(2)}
        </Note>
        <Segments
          labels={["Review", "Teams", "Simulate", "Markets"]}
          value={tab}
          select={select}
        />
        {tab === 0 && (
          <>
            <Review report={report} />
            {!game?.score && (
              <Attack
                fatigue={report.fatigue}
                id={params.id}
                match={f}
                rates={[m.home, m.away]}
              />
            )}
          </>
        )}
        {tab === 1 && <Teams report={report} match={f} />}
        {tab === 2 && <Lab report={report} match={f} />}
        {tab <= 1 && <TeamNews sides={sides} matchKey={matchKey} />}
        {tab === 3 && (
          <>
            {params.id && Date.parse(f.at) > Date.now() && (
              <View style={s.box}>
                <T w={8} size={18}>
                  Add to bet slip
                </T>
                <Note>
                  One event per match. A new choice replaces the previous one.
                  Unpriced picks are forecast only. Review · {report.decision}
                </Note>
                {prefs.pinned?.[matchKey] && (
                  <Tap onPress={() => router.navigate("/slip")}>
                    <T color={mint}>View bet slip →</T>
                  </Tap>
                )}
              </View>
            )}
            <View style={s.box}>
              <T size={19} w={8}>
                Match result
              </T>
              {[home + " to win", "Draw", away + " to win"].map((label, i) =>
                option(label, m.result[i]),
              )}
            </View>
            <View style={s.box}>
              <T size={19} w={8}>
                Total goals
              </T>
              <Selector value={total} set={setTotal} offset={0.5} />
              {option("Over " + (total + 0.5) + " goals", m.goals[total])}
              {option("Under " + (total + 0.5) + " goals", 1 - m.goals[total])}
            </View>
            <View style={s.box}>
              <T size={19} w={8}>
                Both teams to score
              </T>
              {option("Yes", m.both, "Both to score · Yes")}
              {option("No", 1 - m.both, "Both to score · No")}
            </View>
            <View style={s.box}>
              <T size={19} w={8}>
                Asian handicap
              </T>
              <Note>Select the home team's handicap.</Note>
              <Selector value={handicap} set={setHandicap} offset={-2.5} />
              {option(
                home + " " + (spread > 0 ? "+" : "") + spread + " handicap",
                m.margin[handicap],
              )}
              {option(
                away + " " + (spread < 0 ? "+" : "") + -spread + " handicap",
                1 - m.margin[handicap],
              )}
            </View>
            {sides
              .filter((s) => s.candidates.length)
              .map(({ team, candidates }) => {
                const player =
                  candidates.find((p) => p.name === selectedPlayers[team]) ??
                  candidates[0];
                return (
                  <View key={team} style={s.box}>
                    <T size={18}>Anytime scorer</T>
                    <PlayerChoice
                      team={team}
                      items={candidates.map((p) => ({
                        value: p.name,
                        label: p.name + (p.bench ? " · outside XI" : ""),
                      }))}
                      value={player.name}
                      select={(name) =>
                        choose((prev) => ({ ...prev, [team]: name }))
                      }
                    />
                    {option(
                      player.name,
                      scorer(player, team === home ? m.home : m.away),
                      team + " · " + player.name + " to score",
                    )}
                    <Note>
                      {player.goals} goals · {player.apps} appearances ·{" "}
                      {player.bench
                        ? "Outside starting XI. Estimate only if playing."
                        : "Conditional on playing."}
                    </Note>
                  </View>
                );
              })}
            <View style={s.box}>
              <T size={19} w={8}>
                2UP · Early payout
              </T>
              <Note>
                Win at full time or lead by two goals at any point.
                Experimental, settlement rules vary.
              </Note>
              {[home, away].map((t, i) => (
                <View key={t} style={{ gap: 6 }}>
                  {option(t, m.early[i], t + " · 2UP")}
                  <Note>
                    Chance of a two-goal lead alone · {pct(m.lead[i])}
                  </Note>
                </View>
              ))}
            </View>
            <View style={s.box}>
              <T size={19} w={8}>
                Most likely scores
              </T>
              {m.scores.map(({ x, y, p }) => option("Score " + x + "–" + y, p))}
            </View>
          </>
        )}
        <Note>
          Regulation time including stoppage time. Probabilities are rounded
          independently. No outcome is guaranteed.
        </Note>
      </ScrollView>
    </SafeAreaView>
  );
}
