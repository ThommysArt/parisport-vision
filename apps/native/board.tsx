import { matchResult } from "@vision/model/priceModel";
import { Courts, SportSwitch } from "./courts";
import { useTheme } from "./theme";
import { Reveal, useReduced } from "./motion";
import { useState, useEffect, useMemo } from "react";
import { View, TextInput, Modal, Pressable, ScrollView } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import type { EventGame } from "@vision/model/feeds";
import { adjusted } from "@vision/model/context";
import {
  useVision,
  preferences,
  localDay,
  day,
  time,
  pct,
  players,
} from "./data";
import { Page, Mark } from "./shell";
import { T, Tap, Kit, Note, Display } from "./ui";
const flags: Record<string, string[]> = {
  CLUB: ["🌍", "Club tournaments"],
  INT: ["🌐", "National sides"],
  E0: ["🏴󠁧󠁢󠁥󠁮󠁧󠁿", "England"],
  SP1: ["🇪🇸", "Spain"],
  D1: ["🇩🇪", "Germany"],
  F1: ["🇫🇷", "France"],
  I1: ["🇮🇹", "Italy"],
  P1: ["🇵🇹", "Portugal"],
  N1: ["🇳🇱", "Netherlands"],
  B1: ["🇧🇪", "Belgium"],
  T1: ["🇹🇷", "Türkiye"],
  SC0: ["🏴󠁧󠁢󠁳󠁣󠁴󠁿", "Scotland"],
  E1: ["🏴󠁧󠁢󠁥󠁮󠁧󠁿", "England"],
};

type Forecast = ReturnType<typeof adjusted>;
function Game({
  f,
  featured,
  checkedAt,
  now,
  result,
}: {
  f: EventGame;
  checkedAt?: number;
  featured: boolean;
  now: number;
  result: Forecast;
}) {
  const { s, bg, lime, ink } = useTheme();
  const { prefs } = useVision();
  const router = useRouter();
  const fav = prefs.favorites.includes(f.id);
  const p = matchResult(
    f,
    result.m.result,
    checkedAt,
    now,
    !!prefs.changes[f.id]?.length,
    result.surprises,
  ).result;
  const start = Date.parse(f.at) <= now;
  const alert = result.warnings.find((w) => w.level !== "Info");
  const color = featured ? ink : "#101010";
  return (
    <View
      style={{
        backgroundColor: "#F7F7F3",
        borderRadius: 25,
        overflow: "hidden",
      }}
    >
      <Tap
        label={"Open " + f.home + " vs " + f.away}
        onPress={() =>
          router.push({ pathname: "/match", params: { id: f.id } })
        }
      >
        <View
          style={{
            ...s.between,
            backgroundColor: featured ? lime : "#DEDEDA",
            paddingVertical: 11,
            paddingHorizontal: 12,
          }}
        >
          {[f.home, f.away]
            .map((t) => (
              <View key={t} style={{ ...s.center, flex: 1 }}>
                <Kit name={t} size={42} />
                <Display
                  lines={2}
                  size={17}
                  color={color}
                  style={{ textAlign: "center" }}
                >
                  {t}
                </Display>
              </View>
            ))
            .reduce((a, b) => (
              <>
                {a}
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
                {b}
              </>
            ))}
        </View>
        <View
          style={{
            ...s.row,
            justifyContent: "space-between",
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
            <Display size={15} color="#121212">
              {start ? (f.score ? "Full time" : "Started") : result.decision}
            </Display>
            <T size={10} color="#555" lines={1}>
              {start
                ? f.score
                  ? time(f.at)
                  : "Kickoff passed"
                : (alert?.title ?? "Forecast")}
            </T>
          </View>
          <View style={{ alignItems: "center" }}>
            <Display size={26} color="#121212">
              {f.score ? f.score.join(":") : time(f.at)}
            </Display>
            <T size={10} color="#555">
              {day(f.at)}
            </T>
          </View>
          <View style={{ flex: 1, alignItems: "flex-end", gap: 3 }}>
            <Display size={15} color="#121212">
              {f.score
                ? "Match report"
                : pct(Math.max(...p)) +
                  " " +
                  ["Home", "Draw", "Away"][p.indexOf(Math.max(...p))]}
            </Display>
            <T size={10} color="#555">
              {f.score ? "View stats" : "Top outcome"}
            </T>
          </View>
        </View>
      </Tap>
      <Tap
        label={(fav ? "Unsave " : "Save ") + f.home + " vs " + f.away}
        onPress={() =>
          preferences({
            favorites: fav
              ? prefs.favorites.filter((id) => id !== f.id)
              : [...prefs.favorites, f.id],
          })
        }
        style={{ position: "absolute", right: 0, top: 0, padding: 12 }}
      >
        <Ionicons
          name={fav ? "star" : "star-outline"}
          color={color}
          size={18}
        />
      </Tap>
    </View>
  );
}
export function Board() {
  const [sport, select] = useState(0);
  const { bg, white, mint, muted, panel, line, s } = useTheme();
  const {
    data: { leagues, context, checked },
    prefs,
    warning,
    status,
  } = useVision();
  const reduced = useReduced();
  const [now, tick] = useState(Date.now),
    [query, search] = useState(""),
    [date, setDate] = useState(""),
    [filter, setFilter] = useState(""),
    [mode, setMode] = useState(0),
    [calendar, show] = useState(false);
  useEffect(() => {
    const t = setInterval(() => tick(Date.now()), 60000);
    return () => clearInterval(t);
  }, []);
  const saved = mode === 4,
    results = mode === 5;
  const today = localDay(new Date(now)),
    days = Array.from({ length: results ? 15 : 21 }, (_, i) => {
      const d = new Date(now);
      d.setDate(d.getDate() + i - (results ? 14 : 0));
      return localDay(d);
    });
  const recentDay = results
    ? context.games
        .filter(
          (g) =>
            g.score &&
            leagues[g.league]?.teams[g.home] &&
            leagues[g.league]?.teams[g.away],
        )
        .map((g) => localDay(new Date(g.at)))
        .filter((d) => days.includes(d))
        .sort()
        .at(-1)
    : undefined;
  const selected = days.includes(date) ? date : (recentDay ?? today),
    pos = days.indexOf(selected);
  const q = query.toLowerCase().trim();
  const list = context.games
    .filter(
      (g) =>
        leagues[g.league]?.teams[g.home] &&
        leagues[g.league].teams[g.away] &&
        (!results || !!g.score) &&
        (saved
          ? prefs.favorites.includes(g.id)
          : days.includes(localDay(new Date(g.at)))) &&
        [
          g.home,
          g.away,
          leagues[g.league].name,
          g.tournament,
          flags[g.league]?.[1],
        ].some((k) => k?.toLowerCase().includes(q)),
    )
    .sort((a, b) => a.at.localeCompare(b.at));
  const across = saved || !!q || mode === 1;
  const directory = !saved && !q && mode === 1;
  const visible = list.filter(
    (f) =>
      (!filter || f.league === filter) &&
      (across || localDay(new Date(f.at)) === selected),
  );
  const forecasts = useMemo(
    () =>
      new Map(
        visible
          .filter(() => !directory)
          .map((f) => [
            f.id,
            adjusted(
              leagues[f.league],
              f,
              context,
              players,
              prefs.changes[f.id],
              now,
            ),
          ]),
      ),
    [context, leagues, selected, directory, saved, q, filter, now, prefs],
  );
  const flagged = visible.filter((f) =>
    forecasts.get(f.id)?.warnings.some((w) => w.level !== "Info"),
  );
  const games =
    mode === 2
      ? flagged
      : mode === 3
        ? visible.filter((f) => (forecasts.get(f.id)?.risk ?? 1) < 0.4)
        : visible;
  const firstLeague = Object.keys(leagues).find((code) =>
    games.some((f) => f.league === code),
  );
  const choose = (i: number) => {
    if (days[i]) {
      setDate(days[i]);
      show(false);
    }
  };
  if (sport)
    return (
      <Courts
        key={sport}
        sport={sport === 1 ? "Basketball" : "Tennis"}
        select={select}
      />
    );
  return (
    <Page>
      <View style={s.between}>
        <View style={s.row}>
          <Mark />
          <T w={8} size={15}>
            Parisport Vision
          </T>
        </View>
        <Tap
          label="Open calendar"
          style={s.circle}
          onPress={() => {
            if (!results) setMode(0);
            search("");
            show(true);
          }}
        >
          <Ionicons name="calendar-outline" color={white} size={21} />
        </Tap>
      </View>
      <SportSwitch index={sport} select={select} />
      <View style={{ ...s.between, alignItems: "flex-end" }}>
        <View>
          <T size={16} color={muted} w={4}>
            Match centre
          </T>
          <Display size={52}>
            {
              [
                "Matches",
                "Leagues",
                "Warnings",
                "Shortlist",
                "Saved",
                "Results",
              ][mode]
            }
          </Display>
        </View>
        <T size={13} color={muted} style={{ paddingBottom: 5 }}>
          {games.length} fixtures
        </T>
      </View>
      <View style={s.row}>
        <View
          style={{
            ...s.row,
            flex: 1,
            borderRadius: 14,
            backgroundColor: panel,
            paddingHorizontal: 14,
          }}
        >
          <Ionicons name="search" color={muted} size={20} />
          <TextInput
            value={query}
            onChangeText={search}
            placeholder="Search teams or leagues"
            placeholderTextColor={muted}
            style={{
              flex: 1,
              height: 45,
              color: white,
              fontWeight: "600",
              fontSize: 14,
              padding: 0,
            }}
          />
          {!!query && (
            <Tap label="Clear search" onPress={() => search("")}>
              <Ionicons name="close-circle" size={20} color={muted} />
            </Tap>
          )}
        </View>
      </View>
      {!q && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 4, flexGrow: 1 }}
        >
          {(
            [
              ["Games", 0],
              ["Results", 5],
              ["Leagues", 1],
              ["Warnings", 2],
              ["Shortlist", 3],
              ["Saved", 4],
            ] as const
          ).map(([label, i]) => (
            <Tap
              key={label}
              label={label}
              onPress={() => {
                if ((i === 5) !== results) setDate("");
                setMode(i);
                setFilter("");
              }}
              style={{
                flexGrow: 1,
                paddingHorizontal: 9,
                paddingVertical: 12,
                alignItems: "center",
                borderRadius: 24,
                backgroundColor: mode === i ? mint : panel,
              }}
            >
              <T size={11} w={8} color={mode === i ? bg : white}>
                {label}
              </T>
            </Tap>
          ))}
        </ScrollView>
      )}
      {across ? (
        <View style={s.between}>
          <T size={16} w={8}>
            {q ? "Search results" : saved ? "Following" : "Next 21 days"}
          </T>
          <T color={muted}>{games.length} matches</T>
        </View>
      ) : (
        <View style={s.row}>
          {!results && (
            <Tap
              style={{
                ...s.row,
                backgroundColor: panel,
                paddingHorizontal: 13,
                height: 43,
                borderRadius: 24,
              }}
              onPress={() => (filter ? setFilter("") : setMode(1))}
            >
              <Ionicons
                name={filter ? "close" : "options-outline"}
                size={18}
                color={filter ? mint : white}
              />
              <T size={13}>{filter ? "Clear" : "Filter"}</T>
            </Tap>
          )}
          <View
            style={{
              ...s.between,
              flex: 1,
              backgroundColor: panel,
              borderRadius: 24,
              height: 43,
            }}
          >
            <Tap
              label="Previous day"
              onPress={() => choose(pos - 1)}
              style={{ padding: 11 }}
            >
              <Ionicons
                name="chevron-back"
                size={20}
                color={pos ? mint : line}
              />
            </Tap>
            <Tap onPress={() => show(true)}>
              <Reveal key={selected} kind="slide">
                <T size={14} color={mint} w={8}>
                  {selected === today ? "Today" : day(selected + "T12:00:00")}
                </T>
              </Reveal>
            </Tap>
            <Tap
              label="Next day"
              onPress={() => choose(pos + 1)}
              style={{ padding: 11 }}
            >
              <Ionicons
                name="chevron-forward"
                size={20}
                color={pos < days.length - 1 ? mint : line}
              />
            </Tap>
          </View>
        </View>
      )}
      {mode === 3 && (
        <Note>
          Form favorite’s estimated risk of failing to win is below 40%. Review
          all warnings. Low risk does not guarantee a win.
        </Note>
      )}
      {!!status && (
        <T size={12} color={mint}>
          {status}…
        </T>
      )}
      {!!warning && <Note>{warning}</Note>}
      {Object.keys(leagues).map((code, index) => {
        const rows = games.filter((f) => f.league === code);
        if (!rows.length) return null;
        return (
          <Reveal
            delay={Math.min(index, 4) * 24}
            key={[code, selected, mode, !!q, filter].join("-")}
            style={{
              gap: 10,
              ...(directory
                ? {
                    backgroundColor: panel,
                    borderRadius: 22,
                    paddingHorizontal: 14,
                  }
                : {}),
            }}
          >
            <Tap
              label={"Filter " + leagues[code].name}
              onPress={() => {
                if (!saved && !results) {
                  setFilter(code);
                  setMode(0);
                  search("");
                  if (across) setDate(localDay(new Date(rows[0].at)));
                }
              }}
              style={{ ...s.row, paddingVertical: directory ? 13 : 3 }}
            >
              <T size={25}>{flags[code][0]}</T>
              <View style={{ flex: 1 }}>
                <T w={8} size={16}>
                  {leagues[code].name}
                </T>
                <T color={muted} size={12}>
                  {[
                    ...new Set(rows.map((g) => g.tournament || flags[code][1])),
                  ].join(" · ")}
                </T>
              </View>
              <T color={muted} size={12}>
                {directory ? rows.length + " matches" : rows.length}
              </T>
              {!saved && !results && (
                <Ionicons name="chevron-forward" size={16} color={muted} />
              )}
            </Tap>
            {!directory &&
              rows.map((f) => (
                <Game
                  key={f.id}
                  f={f}
                  checkedAt={checked[f.at.slice(0, 10)]}
                  result={forecasts.get(f.id)!}
                  now={now}
                  featured={code === firstLeague && f === rows[0]}
                />
              ))}
          </Reveal>
        );
      })}
      {!games.length && (
        <View style={s.box}>
          <T w={8} size={18}>
            {results
              ? "No completed matches"
              : saved
                ? "No saved matches"
                : mode === 3
                  ? "No shortlisted fixtures"
                  : mode === 2
                    ? "No active warnings"
                    : q
                      ? "No results"
                      : checked[selected]
                        ? "No scheduled matches"
                        : "Schedule unavailable"}
          </T>
          <Note>
            {results
              ? "Try another matchday or team."
              : saved
                ? "Tap the star beside a match to follow it here."
                : mode === 2
                  ? "No flagged fixtures in this view."
                  : q
                    ? "Try another team or league."
                    : "Choose a different day or browse the three-week schedule."}
          </Note>
          {!results && !saved && !q && (
            <Tap
              onPress={() => {
                setMode(1);
                setFilter("");
              }}
            >
              <T color={mint}>Browse all leagues</T>
            </Tap>
          )}
        </View>
      )}
      <Note>
        Local time · 1 home, X draw, 2 away. Open any match for the review, team
        sheets and scenario simulator.
      </Note>
      <Modal
        visible={calendar}
        transparent
        animationType={reduced ? "none" : "fade"}
        onRequestClose={() => show(false)}
      >
        <Pressable
          style={{
            flex: 1,
            backgroundColor: "#03060BCB",
            justifyContent: "center",
            padding: 18,
          }}
          onPress={() => show(false)}
        >
          <Reveal
            kind="pop"
            style={{
              ...s.box,
              maxWidth: 540,
              width: "100%",
              alignSelf: "center",
            }}
          >
            <T size={21} w={8}>
              Choose a date
            </T>
            {[0, 7, 14].map((start) => (
              <View key={start} style={{ flexDirection: "row", gap: 3 }}>
                {days.slice(start, start + 7).map((d, i) => (
                  <Tap
                    key={d}
                    onPress={() => choose(start + i)}
                    style={{
                      ...s.center,
                      flex: 1,
                      backgroundColor: selected === d ? mint : bg,
                      borderRadius: 12,
                      paddingVertical: 10,
                    }}
                  >
                    <T size={10} color={selected === d ? bg : muted}>
                      {new Date(d + "T12:00:00").toLocaleDateString("en-GB", {
                        weekday: "short",
                      })}
                    </T>
                    <T size={15} color={selected === d ? bg : white}>
                      {Number(d.slice(-2))}
                    </T>
                    <View
                      style={{
                        height: 4,
                        width: 4,
                        borderRadius: 2,
                        backgroundColor: list.some(
                          (g) => localDay(new Date(g.at)) === d,
                        )
                          ? selected === d
                            ? bg
                            : mint
                          : "transparent",
                      }}
                    />
                  </Tap>
                ))}
              </View>
            ))}
            <Note>
              {day(days[0] + "T12:00:00")} –{" "}
              {day(days[days.length - 1] + "T12:00:00")} · Dots mark matchdays
            </Note>
          </Reveal>
        </Pressable>
      </Modal>
    </Page>
  );
}
