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
  refreshScouting,
  fetchWeather,
  useVision,
  players,
  pct,
} from "../data";
import {
  Back,
  Hero,
  T,
  Note,
  Tap,
  s,
  bg,
  mint,
  white,
  line,
  muted,
} from "../ui";
function Chance({ label, p }: { label: string; p: number }) {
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
  const [tab, select] = useState(0);
  const [total, setTotal] = useState(2),
    [handicap, setHandicap] = useState(1);
  const {
    data: { leagues, context },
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
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: bg }}>
      <ScrollView
        contentContainerStyle={[
          s.pad,
          { maxWidth: 640, width: "100%", alignSelf: "center" },
        ]}
      >
        <Back title="Match forecast" onPress={back} />
        <Hero match={f} m={m} />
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
            <Attack id={params.id} match={f} rates={[m.home, m.away]} />
          </>
        )}
        {tab === 1 && <Teams report={report} match={f} />}
        {tab === 2 && <Lab report={report} match={f} />}
        {tab <= 1 && <TeamNews sides={sides} matchKey={matchKey} />}
        {tab === 3 && (
          <>
            <View style={s.box}>
              <T size={19} w={8}>
                Total goals
              </T>
              <Selector value={total} set={setTotal} offset={0.5} />
              <Chance label={"Over " + (total + 0.5)} p={m.goals[total]} />
              <Chance label={"Under " + (total + 0.5)} p={1 - m.goals[total]} />
            </View>
            {sides
              .filter((s) => s.candidates.length)
              .map(({ team: t, candidates }) => (
                <View key={t} style={s.box}>
                  <T size={19} w={8}>
                    Anytime scorer · {t}
                  </T>
                  {candidates.map((p) => (
                    <Chance
                      key={p.name}
                      label={p.name}
                      p={scorer(p, t === home ? m.home : m.away)}
                    />
                  ))}
                  <Note>
                    Experimental estimates assume the player appears. Based on
                    shrunken goals per appearance. Playing time is uncertain.
                  </Note>
                </View>
              ))}
            <View style={s.box}>
              <T size={19} w={8}>
                Both teams to score
              </T>
              <Chance label="Yes" p={m.both} />
              <Chance label="No" p={1 - m.both} />
            </View>
            <View style={s.box}>
              <T size={19} w={8}>
                Asian handicap
              </T>
              <Note>Select the home team's handicap.</Note>
              <Selector value={handicap} set={setHandicap} offset={-2.5} />
              <Chance
                label={home + " " + (spread > 0 ? "+" : "") + spread}
                p={m.margin[handicap]}
              />
              <Chance
                label={away + " " + (spread < 0 ? "+" : "") + -spread}
                p={1 - m.margin[handicap]}
              />
            </View>
            <View style={s.box}>
              <T size={19} w={8}>
                2UP · Early payout
              </T>
              <Note>
                Win at full time or lead by two goals at any point. Each side is
                evaluated independently.
              </Note>
              {[home, away].map((t, i) => (
                <View key={t} style={{ gap: 6 }}>
                  <Chance label={t} p={m.early[i]} />
                  <T size={12} color={muted}>
                    Chance of a two-goal lead alone · {pct(m.lead[i])}
                  </T>
                </View>
              ))}
              <Note>
                Experimental. Assumes constant scoring rates throughout the
                match. Actual settlement rules vary.
              </Note>
            </View>
            <View style={s.box}>
              <T size={19} w={8}>
                Most likely scores
              </T>
              {m.scores.map(({ x, y, p }) => (
                <View style={s.between} key={x + "-" + y}>
                  <T>
                    {x} – {y}
                  </T>
                  <T color={mint}>{pct(p)}</T>
                </View>
              ))}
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
