import { Segments } from "../../intelligence";
import { emptyLibrary } from "@vision/model/courts";
import { preferences } from "../../data";
import { SportBuilder } from "../../sport-builder";
import {
  slipReview,
  slipMode,
  modes,
  selectMode,
} from "@vision/model/courtSlip";
import { CourtPicks } from "../../courts";
import { useTheme } from "../../theme";
import { useState, useEffect, useMemo } from "react";
import {
  ScrollView,
  View,
  TextInput,
  Keyboard,
  AppState,
  ActivityIndicator,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import {
  criteria,
  favoriteHandicap,
  reviewReason,
  assess,
  rank,
  type Pick,
  type Criteria,
} from "@vision/model/slip";
import { Page } from "../../shell";
import {
  players,
  localDay,
  pinEvent,
  day,
  time,
  pct,
  refreshPrices,
  useVision,
} from "../../data";
import { T, Note, Tap, Kit, Stepper } from "../../ui";
import { Reveal } from "../../motion";

function Price({
  label,
  value,
  edit,
}: {
  label: string;
  value: string;
  edit: (v: string) => void;
}) {
  const { bg, white, mint, muted, line } = useTheme();
  const [focus, set] = useState(false);
  return (
    <View
      style={{
        flexGrow: 1,
        flexBasis: 0,
        minWidth: 0,
        borderRadius: 15,
        paddingHorizontal: 10,
        paddingVertical: 6,
        backgroundColor: bg,
        borderWidth: 1,
        borderColor: focus ? mint : line,
      }}
    >
      <T size={12} color={focus ? mint : muted}>
        {label}
      </T>
      <TextInput
        accessibilityLabel={label + " odds"}
        keyboardType="decimal-pad"
        returnKeyType="done"
        selectTextOnFocus
        maxLength={7}
        value={value}
        onChangeText={edit}
        onFocus={() => set(true)}
        onBlur={() => set(false)}
        placeholder={label === "Minimum" ? "1.50" : "2.00"}
        placeholderTextColor={muted}
        style={{
          fontWeight: "800",
          fontSize: 21,
          width: "100%",
          color: white,
          padding: 0,
          minHeight: 36,
        }}
      />
    </View>
  );
}

function Row({
  pick,
  index,
  selected,
  toggle,
  swaps,
  alternate,
  replace,
}: {
  pick: Pick;
  index: number;
  selected: boolean;
  toggle: () => void;
  swaps: Pick[];
  alternate?: Pick;
  replace: (id: string) => void;
}) {
  const { bg, white, mint, muted, line, selectedSurface, s } = useTheme();
  const router = useRouter();
  const g = pick.game;
  return (
    <Reveal
      delay={Math.min(index, 5) * 35}
      style={{
        ...s.box,
        borderWidth: 1,
        borderColor: selected ? mint : line,
        gap: 8,
      }}
    >
      <Tap
        label={"Forecast for " + g.home + " vs " + g.away}
        onPress={() =>
          router.push({ pathname: "/match", params: { id: g.id } })
        }
        style={s.row}
      >
        <T size={12} color={muted}>
          #{index + 1}
        </T>
        <Kit name={g.home} size={19} />
        <Kit name={g.away} size={19} />
        <View style={{ flex: 1, gap: 2 }}>
          <T size={14} w={7}>
            {g.home} v {g.away}
          </T>
          <T size={12} color={muted}>
            {day(g.at)} · {time(g.at)}
          </T>
        </View>
        <Ionicons name="chevron-forward" color={muted} size={16} />
      </Tap>
      <Tap
        label={
          pick.pinned
            ? "Remove pinned " + pick.label
            : (selected ? "Remove pick " : "Add pick ") + (index + 1)
        }
        selected={selected}
        onPress={toggle}
        style={{
          ...s.row,
          padding: 11,
          borderRadius: 12,
          backgroundColor: selected ? selectedSurface : bg,
        }}
      >
        <Reveal key={String(selected)} kind="pop">
          <Ionicons
            name={selected ? "checkmark-circle" : "add-circle-outline"}
            size={23}
            color={selected ? mint : muted}
          />
        </Reveal>
        <View style={{ flex: 1, gap: 2 }}>
          <T w={7}>{pick.label}</T>
          <T size={12} color={muted}>
            {pick.pinned ? "Manual · " : ""}
            {pick.major ? "Major · " : ""}
            {pct(pick.probability)} · {pick.decision}
            {pick.reason ? " · " + pick.reason : ""}
          </T>
        </View>
        <T w={8} size={18} color={selected ? mint : white}>
          {pick.price
            ? (pick.estimated ? "Est. " : "") + pick.price.toFixed(2)
            : "—"}
        </T>
      </Tap>
      {reviewReason(pick) && !pick.warning && <Note>{reviewReason(pick)}</Note>}
      {pick.warning && <Note>{pick.warning}</Note>}
      {alternate && alternate.label !== pick.label && (
        <Tap
          label={"Pin " + alternate.label}
          onPress={() => pinEvent(g.id, alternate.label)}
        >
          <T color={mint} size={13}>
            Pin {alternate.label} · {pct(alternate.probability)} ·{" "}
            {alternate.estimated ? "Est. " : ""}
            {alternate.price.toFixed(2)}
          </T>
        </Tap>
      )}
      {!!swaps.length && (
        <Reveal style={{ gap: 8 }}>
          <T size={13} color={muted}>
            Which pick should this replace?
          </T>
          {swaps.map((p) => (
            <Tap
              key={p.game.id}
              onPress={() => replace(p.game.id)}
              style={{
                ...s.between,
                backgroundColor: bg,
                borderRadius: 12,
                padding: 12,
              }}
            >
              <View style={{ flex: 1, gap: 3 }}>
                <T size={13}>
                  {p.game.home} v {p.game.away}
                </T>
                <T size={12} color={muted}>
                  {p.label} ·{" "}
                  {(p.estimated ? "Est. " : "") + p.price.toFixed(2)}
                </T>
              </View>
              <Ionicons name="swap-horizontal" size={18} color={mint} />
            </Tap>
          ))}
        </Reveal>
      )}
    </Reveal>
  );
}

function Results({ filter }: { filter: Criteria }) {
  const { bg, white, mint, muted, panel, line, selectedSurface, s } =
    useTheme();
  const { data, prefs } = useVision();
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    const sync = () => tick(Date.now());
    const sub = AppState.addEventListener("change", sync);
    const next = data.context.games.reduce((a, g) => {
      const t = Date.parse(g.at);
      return t > now ? Math.min(a, t) : a;
    }, now + 60000);
    const timer = setTimeout(sync, Math.max(20, next - Date.now() + 10));
    return () => {
      clearTimeout(timer);
      sub.remove();
    };
  }, [now, data]);
  const { pins, top, eligible, breakdown, markets, draft, selected } = useMemo(
    () =>
      rank(
        data,
        players,
        prefs.changes,
        { ...filter, pinned: prefs.pinned },
        now,
      ),
    [data, prefs.changes, prefs.pinned, filter, now],
  );
  const [manual, choose] = useState<string[]>();
  const chosen = manual ?? selected.map((p) => p.game.id);
  const preview = assess(draft);
  const picks = top.filter((p) => chosen.includes(p.game.id));
  const full = picks.length === filter.count;
  const [swap, setSwap] = useState("");
  const stamp = Math.min(
    ...[...top, ...pins]
      .filter((p) => p.price && !p.estimated)
      .map((p) => data.checked[p.game.at.slice(0, 10)]),
  );
  const [limit, more] = useState(40);
  const [showSlip, view] = useState(false);
  const { all, assessment, combined } = slipReview(
    [...pins, ...picks],
    prefs.courts ?? emptyLibrary,
    now,
  );
  function toggle(id: string) {
    const current = picks.map((p) => p.game.id);
    if (current.includes(id)) choose(current.filter((k) => k !== id));
    else if (full) {
      setSwap(swap === id ? "" : id);
      return;
    } else choose([...current, id]);
    setSwap("");
    view(false);
  }
  const missing = Object.entries(prefs.pinned ?? {}).filter(
    ([id]) => !pins.some((p) => p.game.id === id),
  );
  const short = eligible < filter.count;
  return (
    <>
      {missing.map(([id, label]) => (
        <Tap key={id} style={s.box} onPress={() => pinEvent(id)}>
          <T>{label} · Unavailable, excluded</T>
          <Note>Tap to remove this event</Note>
        </Tap>
      ))}
      {filter.count > 0 && (
        <View style={s.box}>
          {short && (
            <T w={8}>
              Found {eligible} of {filter.count} automatic picks
            </T>
          )}
          <Note>{breakdown}</Note>
          {preview && selected.length < draft.length && (
            <>
              <T w={8}>
                {selected.length
                  ? selected.length + " shortlisted"
                  : "Review only"}
              </T>
              <Note>
                {draft.length}-pick draft · {pct(preview.chance)} to land
                assuming independent games. Auto-selection skips flagged and
                disputed picks and requires a combined forecast of at least 50%.
              </Note>
              {!manual && (
                <Tap
                  label="Use full draft"
                  onPress={() => {
                    choose(draft.map((p) => p.game.id));
                    setSwap("");
                    view(false);
                  }}
                >
                  <T color={mint}>Use full draft ({draft.length})</T>
                </Tap>
              )}
            </>
          )}
          {manual && (
            <Tap
              label="Reset to shortlist"
              onPress={() => {
                choose(undefined);
                setSwap("");
                view(false);
              }}
            >
              <T color={mint}>Reset to shortlist</T>
            </Tap>
          )}
        </View>
      )}
      {assessment && (
        <>
          <Reveal>
            <LinearGradient
              colors={[selectedSurface, panel]}
              style={{ ...s.box, borderWidth: 1, borderColor: line }}
            >
              <View style={s.between}>
                <View style={{ gap: 3, flex: 1 }}>
                  <T size={12} color={muted}>
                    Your slip
                  </T>
                  <T size={20} w={8}>
                    {filter.count
                      ? picks.length + " of " + filter.count + " selected"
                      : "Manual picks"}
                    {pins.length ? " · " + pins.length + " pinned" : ""}
                  </T>
                </View>
                <View style={{ alignItems: "flex-end", flex: 1, gap: 3 }}>
                  <T size={12} color={muted}>
                    {combined && [...pins, ...picks].some((p) => p.estimated)
                      ? "Est. combined odds"
                      : "Combined odds"}
                  </T>
                  <Reveal key={String(combined)} kind="pop">
                    <T color={mint} size={22} w={8}>
                      {combined && Number.isFinite(combined)
                        ? combined >= 1e7
                          ? combined.toExponential(2)
                          : combined.toFixed(2)
                        : "—"}
                    </T>
                  </Reveal>
                </View>
              </View>
              <T w={8}>{assessment.verdict}</T>
              <Note>
                All {all.length} to land · {pct(assessment.chance)} forecast
                {assessment.comparison !== undefined
                  ? " · " + pct(assessment.comparison) + " form model"
                  : ""}
                . Assumes independent games.
              </Note>
              <Note>
                Weakest · {assessment.weakest.game.home} v{" "}
                {assessment.weakest.game.away} · {assessment.weakest.label} (
                {pct(assessment.weakest.probability)})
              </Note>
              {!!assessment.repeated.length && (
                <Note>
                  Repeated teams · {assessment.repeated.join(", ")}. Shared form
                  and availability can link these outcomes.
                </Note>
              )}
              {assessment.disputed.map((p) => (
                <Note key={p.game.id}>
                  {p.label} · {pct(p.probability)} forecast vs{" "}
                  {pct(p.alternative!)} form model
                </Note>
              ))}
              {!!assessment.risky.length && (
                <Note>
                  Check{" "}
                  {assessment.risky
                    .map(
                      (p) =>
                        p.game.home + " v " + p.game.away + " · " + p.decision,
                    )
                    .join(", ")}{" "}
                  before relying on the estimate.
                </Note>
              )}
              {!combined && (
                <Note>Combined odds unavailable for unpriced events.</Note>
              )}
            </LinearGradient>
          </Reveal>
        </>
      )}
      {pins.map((p, i) => (
        <Row
          key={p.game.id}
          pick={p}
          index={i}
          selected
          toggle={() => pinEvent(p.game.id)}
          swaps={[]}
          replace={() => {}}
        />
      ))}
      {!!top.length && (
        <>
          <View style={s.row}>
            {([false, true] as const).map((only) => (
              <Tap
                key={String(only)}
                selected={showSlip === only}
                onPress={() => {
                  view(only);
                  setSwap("");
                }}
                style={{
                  flex: 1,
                  alignItems: "center",
                  paddingVertical: 11,
                  borderRadius: 24,
                  backgroundColor: showSlip === only ? white : line,
                }}
              >
                <T color={showSlip === only ? bg : white} w={7}>
                  {only ? "My slip (" + all.length + ")" : "Top " + top.length}
                </T>
              </Tap>
            ))}
          </View>

          {showSlip && !all.length && (
            <Note>Select picks from the ranked matches to fill your slip.</Note>
          )}
          {top.map((p, i) => {
            const active = chosen.includes(p.game.id);
            if (showSlip ? !active : i >= limit && !active) return null;
            return (
              <Row
                key={p.game.id}
                pick={p}
                index={i}
                selected={active}
                toggle={() => toggle(p.game.id)}
                alternate={favoriteHandicap(
                  markets.get(p.game.id) ?? [],
                  filter,
                )}
                swaps={swap === p.game.id && full ? picks : []}
                replace={(id) => {
                  choose(
                    picks.map((x) =>
                      x.game.id === id ? p.game.id : x.game.id,
                    ),
                  );
                  setSwap("");
                }}
              />
            );
          })}
          {!showSlip && top.length > limit && (
            <Tap style={s.box} onPress={() => more(limit + 40)}>
              <T color={mint}>Show more matches</T>
            </Tap>
          )}
          <Note>
            {Number.isFinite(stamp)
              ? "Oldest price check · " +
                new Date(stamp).toLocaleString() +
                ". "
              : ""}{" "}
            Prices can change. Combined odds multiply the selected prices. No
            wager is placed.
          </Note>
        </>
      )}
    </>
  );
}

export default function SlipScreen() {
  const { revision } = useVision();
  return <Slip key={revision} />;
}
function Slip() {
  const router = useRouter();
  const { bg, white, mint, muted, line, amber, s } = useTheme();
  const [range, setRange] = useState<string[]>([]),
    [open, show] = useState(false),
    [major, prioritize] = useState(false);
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  const days = Array.from({ length: 21 }, (_, i) => {
    const d = new Date(now);
    d.setDate(d.getDate() + i);
    return localDay(d);
  });
  const from = days.includes(range[0]) ? range[0] : days[0],
    through = range[1] >= from ? range[1] : from;
  const format = (d: string) => day(d + "T12:00:00");
  const { data, status, ready, warning, prefs } = useVision();
  const [min, low] = useState("1.50"),
    [max, high] = useState("2.00"),
    [count, setCount] = useState(3);
  const [built, build] = useState<{ filter: Criteria; at: number }>();
  const [attempted, attempt] = useState(false);
  const [collapsed, collapse] = useState(false);
  const settings = criteria(min, max, count);
  const reset = () => {
    build(undefined);
    collapse(false);
    attempt(false);
  };
  const lib = prefs.courts ?? emptyLibrary;
  const mode = slipMode(lib);
  const busy = status === "Refreshing prices";
  const stamp = Math.min(
    ...data.context.games
      .filter((g) => g.quotes?.length && Date.parse(g.at) > Date.now())
      .map((g) => data.checked[g.at.slice(0, 10)]),
  );
  return (
    <Page tab="slip" title="Bet slip">
      <Segments
        labels={modes}
        prefix="Slip"
        value={mode}
        select={(i) => preferences({ courts: selectMode(lib, i) })}
      />
      {mode === 3 && (
        <Note>
          Mixed slip · active picks from all three sports share one assessment.
          The odds filter applies to football only.
        </Note>
      )}
      <CourtPicks now={now} />
      {mode === 1 || mode === 2 ? (
        <SportBuilder
          key={mode}
          sport={mode === 1 ? "Basketball" : "Tennis"}
          now={now}
        />
      ) : (
        <>
          {built && (
            <Tap
              label={collapsed ? "Edit filters" : "Hide filters"}
              expanded={!collapsed}
              style={{ ...s.box, ...s.between }}
              onPress={() => collapse(!collapsed)}
            >
              <View style={{ flex: 1, gap: 3 }}>
                <T size={14} w={8}>
                  {count} {count === 1 ? "match" : "matches"} · {min} – {max}
                </T>
                <T size={12} color={muted}>
                  {built.filter.from ? format(built.filter.from) : "Today"}
                  {built.filter.through &&
                  built.filter.through !== built.filter.from
                    ? " – " + format(built.filter.through)
                    : ""}
                  {major ? " · Major teams" : ""}
                </T>
              </View>
              <T color={mint} size={13}>
                {collapsed ? "Edit filters" : "Hide filters"}
              </T>
              <Ionicons
                name={collapsed ? "chevron-down" : "chevron-up"}
                color={mint}
                size={18}
              />
            </Tap>
          )}
          {!collapsed && (
            <View style={s.box}>
              <View style={{ ...s.between, flexWrap: "wrap" }}>
                <T size={17} w={8}>
                  Decimal odds per pick
                </T>
                <Tap
                  label="Refresh prices"
                  disabled={!ready || !!status}
                  onPress={() => {
                    Keyboard.dismiss();
                    reset();
                    void refreshPrices();
                  }}
                  style={{ ...s.row, minHeight: 44 }}
                >
                  {busy ? (
                    <ActivityIndicator color={mint} />
                  ) : (
                    <Ionicons name="refresh" size={16} color={mint} />
                  )}
                  <T size={13} color={mint}>
                    {busy ? "Refreshing" : "Refresh"}
                  </T>
                </Tap>
              </View>
              <T size={12} color={muted}>
                DraftKings via ESPN ·{" "}
                {Number.isFinite(stamp)
                  ? new Date(stamp).toLocaleString()
                  : "No cached prices"}
              </T>
              <View style={s.row}>
                <Price
                  label="Minimum"
                  value={min}
                  edit={(v) => {
                    low(v);
                    reset();
                  }}
                />
                <T color={muted}>–</T>
                <Price
                  label="Maximum"
                  value={max}
                  edit={(v) => {
                    high(v);
                    reset();
                  }}
                />
              </View>
              {attempted && !settings && (
                <Reveal>
                  <T color={amber}>
                    Enter odds from 1.01 to 1000 with up to two decimals.
                    Minimum cannot exceed maximum.
                  </T>
                </Reveal>
              )}
              <View style={s.between}>
                <View style={{ flex: 1, gap: 4 }}>
                  <T size={16} w={7}>
                    Matches
                  </T>
                  <T size={12} color={muted}>
                    Automatic picks · one per game
                  </T>
                </View>
                <Stepper
                  value={count}
                  min={1}
                  decrease="Fewer matches"
                  increase="More matches"
                  onChange={(v) => {
                    setCount(v);
                    reset();
                  }}
                />
              </View>
              <Tap
                label="Date range"
                expanded={open}
                style={{
                  ...s.between,
                  backgroundColor: bg,
                  borderRadius: 14,
                  padding: 12,
                }}
                onPress={() => show(!open)}
              >
                <Ionicons name="calendar-outline" size={19} color={mint} />
                <T style={{ flex: 1 }}>
                  {from === days[0] && through === from
                    ? "Today"
                    : format(from) +
                      (through !== from ? " – " + format(through) : "")}
                </T>
                <T color={mint} size={12}>
                  Date range
                </T>
              </Tap>
              {open && (
                <>
                  <Note>
                    Choose the first and last day. Tap the same day twice for
                    one date.
                  </Note>
                  <ScrollView horizontal contentContainerStyle={{ gap: 6 }}>
                    {days.map((d) => (
                      <Tap
                        key={d}
                        label={"Choose " + d}
                        selected={d >= from && d <= through}
                        onPress={() => {
                          reset();
                          if (range.length === 1 && range[0] <= d) {
                            setRange([range[0], d]);
                            show(false);
                          } else setRange([d]);
                        }}
                        style={{
                          padding: 12,
                          borderRadius: 16,
                          backgroundColor:
                            d >= from && d <= through ? mint : line,
                        }}
                      >
                        <T color={d >= from && d <= through ? bg : white}>
                          {format(d)}
                        </T>
                      </Tap>
                    ))}
                  </ScrollView>
                  <View style={s.between}>
                    <Tap
                      onPress={() => {
                        setRange([]);
                        reset();
                        show(false);
                      }}
                    >
                      <T color={mint}>Today only</T>
                    </Tap>
                    <Tap
                      onPress={() => {
                        setRange([days[0], days[20]]);
                        reset();
                        show(false);
                      }}
                    >
                      <T color={mint}>Next 21 days</T>
                    </Tap>
                  </View>
                </>
              )}
              <Tap
                selected={major}
                label="Major teams only"
                style={{ ...s.row, minHeight: 44 }}
                onPress={() => {
                  prioritize(!major);
                  reset();
                }}
              >
                <Ionicons
                  name={major ? "checkbox" : "square-outline"}
                  size={22}
                  color={mint}
                />
                <T>Major teams only</T>
              </Tap>
              <Note>
                Est. odds use bookmaker lines or forecasts plus a 5% margin.
                Check current prices before use.
              </Note>
              {major && (
                <Note>
                  Each automatic pick must feature at least one major team. If
                  fewer qualify, the slip stays short. Manual pins are kept.
                </Note>
              )}
              <Tap
                label="Build slip"
                disabled={!ready || !!status}
                onPress={() => {
                  Keyboard.dismiss();
                  attempt(true);
                  if (settings) {
                    show(false);
                    collapse(true);
                    build({
                      filter: {
                        ...settings,
                        from: range.length ? from : undefined,
                        through: range.length ? through : undefined,
                        major,
                      },
                      at: Date.now(),
                    });
                  }
                }}
                style={{
                  ...s.row,
                  backgroundColor: mint,
                  borderRadius: 16,
                  justifyContent: "center",
                  paddingVertical: 15,
                }}
              >
                <Ionicons name="sparkles" size={18} color={bg} />
                <T w={8} size={16} color={bg}>
                  {built ? "Rebuild slip" : "Build slip"}
                </T>
              </Tap>
            </View>
          )}
          {!!warning && (
            <T size={12} color={amber}>
              {warning}
            </T>
          )}
          <Tap
            onPress={() => router.navigate("/")}
            style={{ ...s.row, minHeight: 44 }}
          >
            <Ionicons name="add-circle-outline" color={mint} size={22} />
            <T color={mint}>Find a match to add</T>
          </Tap>
          {!built && (
            <Note>
              Pin an event in Matches → Markets to bypass filters and replace
              the pick for that game.
            </Note>
          )}
          {built ? (
            <Results key={built.at} filter={built.filter} />
          ) : Object.keys(prefs.pinned ?? {}).length ||
            (lib.mixed && Object.keys(lib.picks).length) ? (
            <Results filter={{ min: Infinity, max: Infinity, count: 0 }} />
          ) : (
            <Reveal style={s.box}>
              <T size={17} w={8}>
                How picks are ranked
              </T>
              <Note>
                Vision compares results, totals, both teams to score and
                handicaps. Within a match it blends the two forecasts with
                related bookmaker lines where available. Wait and Abstain are
                excluded. Reconsider picks are for review only.
              </Note>
              <Note>
                Prices are snapshots and may change. The slip is a forecast
                only.
              </Note>
            </Reveal>
          )}
        </>
      )}
    </Page>
  );
}
