import { simulate } from "@vision/model/specialists";
import { pct } from "./data";
import { Reveal } from "./motion";
import { useEffect, useState } from "react";
import { AppState, View } from "react-native";
import Svg, { Rect, Path, Circle, Line } from "react-native-svg";
import { type Fixture } from "@vision/model";
import { api, commentary, type Commentary } from "@vision/model/feeds";
import { momentum, projection } from "@vision/model/context";
import { get, useVision } from "./data";
import { s, T, mint, muted, Note } from "./ui";

const other = "#91A5FF";
const cache = new Map<string, { feed: Commentary; stamp: number }>();
function useLive(id?: string, at?: string) {
  const [feed, set] = useState(id ? cache.get(id)?.feed : undefined),
    [error, fail] = useState(false);
  useEffect(() => {
    if (!id || !at) return;
    let dead = false,
      fetching = false;
    const update = async () => {
      if (
        dead ||
        fetching ||
        AppState.currentState === "background" ||
        Date.now() < Date.parse(at)
      )
        return;
      const previous = cache.get(id);
      if (
        previous &&
        (previous.feed.state === "post" || Date.now() - previous.stamp < 55000)
      )
        return;
      fetching = true;
      try {
        const fresh = commentary(
          JSON.parse(await get(api + "summary?event=" + id)),
        );
        cache.set(id, { feed: fresh, stamp: Date.now() });
        if (!dead) {
          set(fresh);
          fail(false);
        }
      } catch {
        if (!dead) fail(true);
      } finally {
        fetching = false;
      }
    };
    void update();
    const timer = setInterval(update, 60000);
    return () => {
      dead = true;
      clearInterval(timer);
    };
  }, [id, at]);
  return { feed, error };
}

export function Attack({
  match,
  id,
  rates,
}: {
  match: Fixture;
  id?: string;
  rates: number[];
}) {
  const {
    data: { context, leagues },
  } = useVision();
  const { feed, error } = useLive(id, match.at);
  const projectionByTeam = projection(
    match,
    context,
    rates,
    leagues[match.league].firstHalf,
  );
  const observed = momentum(feed?.plays ?? []);
  const played =
    feed?.state === "post" ? 90 : feed?.state === "in" ? feed.minute : 0;
  const projected = Array.from({ length: 90 }, (_, i) => {
    const bin = Math.floor(i / 5);
    const a = projectionByTeam[0][bin],
      b = projectionByTeam[1][bin];
    const prior = (a - b) / (a + b);
    const pulse = played ? Math.tanh(observed[played - 1] / 6) : 0;
    return i >= played
      ? prior +
          0.25 * (pulse - prior) * Number(played > 0) * 2 ** (-(i - played) / 5)
      : prior;
  });
  const simulation =
    feed?.state === "in"
      ? simulate(
          rates,
          2000,
          played,
          feed.score,
          [0, 0],
          Math.tanh((observed[played - 1] ?? 0) / 6),
          feed.dismissals,
        )
      : undefined;
  const peak = Math.max(6, ...observed.map(Math.abs));
  const goals = feed?.plays.filter((p) => p.goal) ?? [];
  const live = played > 0 && !!feed?.plays.length;
  return (
    <View style={s.box}>
      <View style={s.between}>
        <T size={19} w={8}>
          Game momentum
        </T>
        <T color={mint} size={12}>
          {live
            ? feed?.state === "post"
              ? "Full time"
              : feed?.clock || played + "′"
            : "Projection"}
        </T>
      </View>
      <View style={s.between}>
        <T color={mint} style={{ flex: 1 }} lines={1}>
          {match.home}
        </T>
        {!!feed && feed.state !== "pre" && (
          <Reveal key={feed.score.join("-")} kind="pop">
            <T w={8}>{feed.score.join(" – ")}</T>
          </Reveal>
        )}
        <T color={other} style={{ flex: 1, textAlign: "right" }} lines={1}>
          {match.away}
        </T>
      </View>
      {feed?.dismissals.some(Boolean) && (
        <T color="#FFAD93">Red cards · {feed.dismissals.join(" – ")}</T>
      )}
      {simulation && (
        <View style={{ gap: 5 }}>
          <T color={mint}>
            Live 1X2 · {simulation.results.map(pct).join("  /  ")}
          </T>
          <Note>
            2,000 scenarios from the current score, clock and pressure. Live
            updates can lag.
          </Note>
        </View>
      )}
      <Reveal kind="chart">
        <Svg
          width="100%"
          height={130}
          viewBox="0 0 360 130"
          preserveAspectRatio="none"
        >
          <Rect x={0} y={12} width={360} height={53} fill="#21382F" />
          <Rect x={0} y={65} width={360} height={53} fill="#222E50" />
          <Path d="M0 65H360M180 12V118" stroke="#718095" opacity={0.65} />
          {projected.map((v, i) => {
            const actual = i < played;
            const value = actual ? observed[i] / peak : v;
            const h = Math.abs(value) * 51;
            return (
              <Rect
                key={i}
                x={i * 4}
                y={value > 0 ? 65 - h : 65}
                width={actual ? 3.5 : 4}
                height={h}
                fill={value >= 0 ? mint : other}
                opacity={actual ? 1 : 0.65}
              />
            );
          })}
          {played > 0 && played < 90 && (
            <Line
              x1={played * 4}
              x2={played * 4}
              y1={10}
              y2={120}
              stroke="white"
              strokeWidth={2}
            />
          )}
          {goals.map((p, i) => (
            <Circle
              key={i}
              cx={Math.min(355, p.minute * 4)}
              cy={p.side ? 124 : 6}
              r={4.5}
              fill={p.side ? other : mint}
            />
          ))}
        </Svg>
      </Reveal>
      <View style={s.between}>
        {["0′", "15′", "30′", "HT", "60′", "75′", "90′"].map((label) => (
          <T key={label} size={10} color={muted}>
            {label}
          </T>
        ))}
      </View>
      {error && (
        <T color="#FFCE86" size={12}>
          Live update unavailable.{" "}
          {feed ? "Showing last known events." : "No live events shown."}
        </T>
      )}
      {live && (
        <Note>
          Solid bars show five-minute pressure from ESPN shots, corners and
          goals. Dots mark reported goals.{" "}
          {played < 90
            ? "The white line marks the latest minute. Updates every minute."
            : ""}
        </Note>
      )}
      {live && feed?.plays.every((p) => p.goal) && (
        <Note>
          Only goals reported so far. Other attacking events may be missing.
        </Note>
      )}
      {played > 0 && !live && (
        <Note>Event coverage unavailable for elapsed minutes.</Note>
      )}
      {played < 90 && (
        <Note>
          Muted bars project the stronger attack in each five-minute period
          using scoring rates and recent event patterns. During play, the latest
          pressure shifts the short-term projection.
        </Note>
      )}
      <T size={17} w={8}>
        Attacking report
      </T>
      {(
        [
          ["Projected goals", rates],
          [
            "First half",
            projectionByTeam.map((values) =>
              values.slice(0, 9).reduce((a, b) => a + b, 0),
            ),
          ],
          [
            "Second half",
            projectionByTeam.map((values) =>
              values.slice(9).reduce((a, b) => a + b, 0),
            ),
          ],
        ] as [string, number[]][]
      ).map(([label, values]) => (
        <View key={label} style={{ gap: 6 }}>
          <View style={s.between}>
            <T color={mint}>{values[0].toFixed(2)}</T>
            <T size={13}>{label}</T>
            <T color={other}>{values[1].toFixed(2)}</T>
          </View>
          <View
            style={{
              flexDirection: "row",
              height: 5,
              borderRadius: 4,
              gap: 3,
              overflow: "hidden",
            }}
          >
            {values.map((v, i) => (
              <View
                key={i}
                style={{ flex: v, backgroundColor: i ? other : mint }}
              />
            ))}
          </View>
        </View>
      ))}
      <Note>
        Experimental · {context.profiles[match.home]?.games || 0} home-team and{" "}
        {context.profiles[match.away]?.games || 0} away-team samples through{" "}
        {context.profileDate}. Sparse coverage leans on league averages.
      </Note>
    </View>
  );
}
