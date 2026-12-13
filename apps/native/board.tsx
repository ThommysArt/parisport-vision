import { Reveal, useReduced } from "./motion";
import { useState, useEffect } from "react";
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
const sports = [
  ["Football", "football"],
  ["Basketball", "basketball"],
  ["Tennis", "tennisball"],
] as const;
function Game({
  f,
  withDate,
  now,
}: {
  f: EventGame;
  withDate: boolean;
  now: number;
}) {
  const {
    data: { leagues, context },
    prefs,
  } = useVision();
  const router = useRouter();
  const fav = prefs.favorites.includes(f.id);
  const model = leagues[f.league];
  const { m } = adjusted(model, f, context, players, prefs.changes[f.id], now);
  const p = m.result;
  const kickoff = Date.parse(f.at);
  const started = now >= kickoff;
  return (
    <View
      style={{
        ...s.row,
        paddingVertical: 13,
        borderTopWidth: 1,
        borderColor: line,
        gap: 5,
      }}
    >
      <Tap
        style={{ ...s.row, flex: 1, gap: 8 }}
        onPress={() =>
          router.push({ pathname: "/match", params: { id: f.id } })
        }
      >
        <View style={{ width: 49, alignItems: "center", gap: 4 }}>
          {withDate && (
            <T color={muted} size={11}>
              {new Date(f.at).toLocaleDateString("en-GB", {
                day: "numeric",
                month: "short",
              })}
            </T>
          )}
          <T
            size={13}
            color={started && now - kickoff < 125 * 60000 ? "#ff9b83" : muted}
          >
            {time(f.at)}
          </T>
        </View>
        <View style={{ flex: 1, gap: 8 }}>
          {[f.home, f.away].map((team) => (
            <View style={{ ...s.row, gap: 7 }} key={team}>
              <Kit name={team} size={21} />
              <T style={{ flex: 1 }} size={14} lines={1}>
                {team}
              </T>
            </View>
          ))}
        </View>
        <View style={{ gap: 3, width: 86 }}>
          <View style={s.between}>
            {["1", "X", "2"].map((l, i) => (
              <T
                size={10}
                key={l}
                color={p[i] === Math.max(...p) ? mint : muted}
              >
                {l}
              </T>
            ))}
          </View>
          <View
            style={{
              flexDirection: "row",
              height: 4,
              borderRadius: 3,
              overflow: "hidden",
              gap: 2,
            }}
          >
            {p.map((v, i) => (
              <View
                key={i}
                style={{
                  flex: v,
                  backgroundColor: [mint, "#69768B", "#91A5FF"][i],
                }}
              />
            ))}
          </View>
          <View style={{ ...s.between, gap: 1 }}>
            {p.map((v, i) => (
              <T
                key={i}
                size={11}
                w={7}
                color={v === Math.max(...p) ? mint : white}
              >
                {pct(v)}
              </T>
            ))}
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
        style={{ paddingVertical: 12, paddingHorizontal: 5 }}
      >
        <Reveal key={String(fav)} kind="pop">
          <Ionicons
            name={fav ? "star" : "star-outline"}
            color={fav ? mint : muted}
            size={19}
          />
        </Reveal>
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
    [sport, setSport] = useState(0),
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
        [g.home, g.away, leagues[g.league].name, flags[g.league]?.[1]].some(
          (k) => k?.toLowerCase().includes(q),
        ),
    )
    .sort((a, b) => a.at.localeCompare(b.at));
  const across = saved || !!q || mode === 1;
  const directory = !saved && !q && mode === 1;
  const games = list.filter(
    (f) =>
      (!filter || f.league === filter) &&
      (across || localDay(new Date(f.at)) === selected),
  );
  const choose = (i: number) => {
    if (days[i]) {
      setDate(days[i]);
      show(false);
    }
  };
  return (
    <Page title={saved ? "Saved matches" : undefined}>
      {!saved && (
        <View style={s.row}>
          <Mark />
          <View
            style={{
              ...s.row,
              flex: 1,
              borderRadius: 28,
              backgroundColor: "#F3F6FB",
              paddingHorizontal: 14,
            }}
          >
            <Ionicons name="search" color={bg} size={20} />
            <TextInput
              value={query}
              onChangeText={search}
              placeholder="Search teams or leagues"
              placeholderTextColor="#546074"
              style={{
                flex: 1,
                height: 45,
                color: bg,
                fontFamily: "DMSans_600SemiBold",
                fontSize: 14,
                padding: 0,
              }}
            />
            {!!query && (
              <Tap label="Clear search" onPress={() => search("")}>
                <Ionicons name="close-circle" size={20} color={bg} />
              </Tap>
            )}
          </View>
          <Tap
            label="Open calendar"
            onPress={() => {
              setSport(0);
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
      {!saved && (
        <View
          style={{
            flexDirection: "row",
            borderBottomWidth: 1,
            borderColor: line,
          }}
        >
          {sports.map(([label, icon], i) => (
            <Tap
              key={label}
              style={{
                ...s.center,
                flex: 1,
                paddingBottom: 11,
                borderBottomWidth: 2,
                borderColor: sport === i ? mint : "transparent",
              }}
              onPress={() => setSport(i)}
            >
              <Ionicons
                name={icon}
                color={sport === i ? mint : muted}
                size={23}
              />
              <T size={13} color={sport === i ? white : muted}>
                {label}
              </T>
            </Tap>
          ))}
        </View>
      )}
      {sport !== 0 ? (
        <Reveal key={sport} style={s.box}>
          <T size={19} w={8}>
            {sports[sport][0]}
          </T>
          <Note>
            Forecasts for this sport are coming later. Football is available
            now.
          </Note>
          <Tap onPress={() => setSport(0)}>
            <T color={mint}>Back to football</T>
          </Tap>
        </Reveal>
      ) : (
        <>
          {!saved && !q && (
            <View
              style={{
                flexDirection: "row",
                backgroundColor: panel,
                borderRadius: 25,
                padding: 4,
              }}
            >
              {["Games", "Leagues"].map((label, i) => (
                <Tap
                  key={i}
                  style={{
                    flex: 1,
                    alignItems: "center",
                    paddingVertical: 9,
                    borderRadius: 22,
                    backgroundColor: mode === i ? white : panel,
                  }}
                  onPress={() => {
                    setMode(i);
                    setFilter("");
                  }}
                >
                  <T size={13} w={8} color={mode === i ? bg : muted}>
                    {label}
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
                <T size={13}>{filter ? "Clear" : "Leagues"}</T>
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
                  borderRadius: 21,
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
                      {flags[code][1]}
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
                    <Game key={f.id} f={f} now={now} withDate={across} />
                  ))}
              </Reveal>
            );
          })}
          {!games.length && (
            <View style={s.box}>
              <T w={8} size={18}>
                {saved
                  ? "No saved matches"
                  : q
                    ? "No results"
                    : checked[selected]
                      ? "No scheduled matches"
                      : "Schedule unavailable"}
              </T>
              <Note>
                {saved
                  ? "Tap the star beside a match to follow it here."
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
            Local time · 1 home, X draw, 2 away. Estimates include available
            team news. Check History for coverage and errors.
          </Note>
        </>
      )}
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
