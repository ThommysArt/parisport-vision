import { Reveal, useReduced } from "./motion";
import { useState, useEffect, useMemo } from "react";
import { View, TextInput, Modal, Pressable } from "react-native";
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
import {
  T,
  Tap,
  Kit,
  Note,
  s,
  mint,
  white,
  bg,
  muted,
  panel,
  line,
} from "./ui";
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
const amber = "#FFC77A";
type Forecast = ReturnType<typeof adjusted>;
function Game({
  f,
  withDate,
  now,
  result,
}: {
  f: EventGame;
  withDate: boolean;
  now: number;
  result: Forecast;
}) {
  const { prefs } = useVision();
  const router = useRouter();
  const fav = prefs.favorites.includes(f.id);
  const p = result.m.result;
  const start = Date.parse(f.at) <= now;
  const alert = result.warnings.find((w) => w.level !== "Info");
  const accent = alert?.level === "High" ? "#FF9D8F" : alert ? amber : mint;
  return (
    <View
      style={{
        gap: 10,
        borderTopWidth: 1,
        borderColor: line,
        paddingVertical: 13,
      }}
    >
      <View style={s.between}>
        <View style={{ ...s.row, flex: 1 }}>
          <T size={12} color={start ? amber : muted}>
            {withDate ? day(f.at) + "  ·  " : ""}
            {time(f.at)}
          </T>
          <T lines={1} size={11} color={accent} style={{ flex: 1 }}>
            {start
              ? f.score
                ? "FT   " + f.score.join(" – ")
                : "Past kickoff"
              : result.decision.toUpperCase()}
          </T>
        </View>
        <Tap
          label={(fav ? "Unsave " : "Save ") + f.home + " vs " + f.away}
          onPress={() =>
            preferences({
              favorites: fav
                ? prefs.favorites.filter((id) => id !== f.id)
                : [...prefs.favorites, f.id],
            })
          }
          style={{ padding: 7, marginVertical: -6 }}
        >
          <Ionicons
            name={fav ? "star" : "star-outline"}
            color={fav ? amber : muted}
            size={19}
          />
        </Tap>
      </View>
      <Tap
        label={"Open " + f.home + " vs " + f.away}
        onPress={() =>
          router.push({ pathname: "/match", params: { id: f.id } })
        }
        style={{ gap: 11 }}
      >
        <View style={s.between}>
          <View style={{ flex: 1, gap: 9 }}>
            {[f.home, f.away].map((name) => (
              <View key={name} style={s.row}>
                <Kit name={name} size={23} />
                <T w={7} size={15} lines={1} style={{ flex: 1 }}>
                  {name}
                </T>
              </View>
            ))}
          </View>
          <View style={{ width: 122, gap: 6 }}>
            <View style={s.between}>
              {["1", "X", "2"].map((k, i) => (
                <View key={k} style={{ gap: 3, alignItems: "center", flex: 1 }}>
                  <T size={11} color={muted}>
                    {k}
                  </T>
                  <T
                    w={8}
                    size={14}
                    color={p[i] === Math.max(...p) ? mint : white}
                  >
                    {pct(p[i])}
                  </T>
                </View>
              ))}
            </View>
            <View
              style={{
                flexDirection: "row",
                height: 4,
                gap: 2,
                overflow: "hidden",
                borderRadius: 6,
              }}
            >
              {p.map((v, i) => (
                <View
                  key={i}
                  style={{
                    flex: v,
                    backgroundColor: [mint, "#627786", "#A7AEFF"][i],
                  }}
                />
              ))}
            </View>
          </View>
        </View>
        <View style={s.row}>
          <Ionicons
            name={alert ? "alert-circle-outline" : "pulse-outline"}
            size={15}
            color={accent}
          />
          <T size={12} color={accent} lines={1} style={{ flex: 1 }}>
            {alert ? alert.title : "Review complete"}
            {result.warnings.length > 1
              ? "  +" + (result.warnings.length - 1)
              : ""}
          </T>
          <T size={12} color={muted}>
            {result.m.home.toFixed(2)} – {result.m.away.toFixed(2)} goals
          </T>
          <Ionicons name="chevron-forward" color={muted} size={14} />
        </View>
      </Tap>
    </View>
  );
}
export function Board({ saved = false }: { saved?: boolean }) {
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
  const today = localDay(new Date(now)),
    days = Array.from({ length: 21 }, (_, i) => {
      const d = new Date(now);
      d.setDate(d.getDate() + i);
      return localDay(d);
    });
  const selected = days.includes(date) ? date : today,
    pos = days.indexOf(selected);
  const q = query.toLowerCase().trim();
  const list = context.games
    .filter(
      (g) =>
        leagues[g.league]?.teams[g.home] &&
        leagues[g.league].teams[g.away] &&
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
  const choose = (i: number) => {
    if (days[i]) {
      setDate(days[i]);
      show(false);
    }
  };
  return (
    <Page title={saved ? "Saved matches" : undefined}>
      {!saved && (
        <View style={s.between}>
          <View style={s.row}>
            <Mark />
            <View>
              <T size={11} color={mint} style={s.eyebrow}>
                Parisport Vision
              </T>
              <T size={27} w={8}>
                Match centre
              </T>
            </View>
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <T size={25} w={8}>
              {visible.length}
            </T>
            <T size={11} color={muted}>
              fixtures
            </T>
          </View>
        </View>
      )}
      {!saved && (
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
                fontFamily: "DMSans_600SemiBold",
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
          <Tap
            label="Open calendar"
            onPress={() => {
              setMode(0);
              search("");
              show(true);
            }}
            style={s.circle}
          >
            <Ionicons name="calendar-outline" color={white} size={22} />
          </Tap>
        </View>
      )}
      {!saved && !q && (
        <View
          style={{
            flexDirection: "row",
            borderBottomColor: line,
            borderBottomWidth: 1,
          }}
        >
          {["Games", "Leagues", "Warnings", "Shortlist"].map((label, i) => (
            <Tap
              key={label}
              label={label}
              onPress={() => {
                setMode(i);
                setFilter("");
              }}
              style={{
                flex: 1,
                paddingVertical: 12,
                alignItems: "center",
                borderBottomWidth: 2,
                borderBottomColor: mode === i ? mint : "transparent",
              }}
            >
              <T size={12} w={8} color={mode === i ? mint : muted}>
                {label}
                {i === 2 && !directory ? "  " + flagged.length : ""}
              </T>
            </Tap>
          ))}
        </View>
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
                  {!pos ? "Today" : day(selected + "T12:00:00")}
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
                color={pos < 20 ? mint : line}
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
              backgroundColor: panel,
              borderRadius: 16,
              borderWidth: 1,
              borderColor: line,
              paddingHorizontal: 12,
            }}
          >
            <Tap
              label={"Filter " + leagues[code].name}
              onPress={() => {
                if (!saved) {
                  setFilter(code);
                  setMode(0);
                  search("");
                  if (across) setDate(localDay(new Date(rows[0].at)));
                }
              }}
              style={{ ...s.row, paddingVertical: 13 }}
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
              {!saved && (
                <Ionicons name="chevron-forward" size={16} color={muted} />
              )}
            </Tap>
            {!directory &&
              rows.map((f) => (
                <Game
                  key={f.id}
                  f={f}
                  result={forecasts.get(f.id)!}
                  now={now}
                  withDate={across}
                />
              ))}
          </Reveal>
        );
      })}
      {!games.length && (
        <View style={s.box}>
          <T w={8} size={18}>
            {saved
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
            {saved
              ? "Tap the star beside a match to follow it here."
              : mode === 2
                ? "No flagged fixtures in this view."
                : q
                  ? "Try another team or league."
                  : "Choose a different day or browse the three-week schedule."}
          </Note>
          {!saved && !q && (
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
              {day(days[0] + "T12:00:00")} – {day(days[20] + "T12:00:00")} ·
              Dots mark matchdays
            </Note>
          </Reveal>
        </Pressable>
      </Modal>
    </Page>
  );
}
