import { useState, useEffect, useMemo } from "react";
import {
  View,
  TextInput,
  Keyboard,
  AppState,
  ActivityIndicator,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { criteria, rank, type Pick, type Criteria } from "@vision/model/slip";
import { Page } from "../../shell";
import { players, day, time, pct, refreshPrices, useVision } from "../../data";
import { T, Note, Tap, s, bg, line, mint, muted, white, Kit } from "../../ui";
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
  const [focus, set] = useState(false);
  return (
    <View
      style={{
        flex: 1,
        borderRadius: 15,
        paddingHorizontal: 14,
        paddingVertical: 10,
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
          fontFamily: "DMSans_800ExtraBold",
          fontSize: 24,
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
  replace,
}: {
  pick: Pick;
  index: number;
  selected: boolean;
  toggle: () => void;
  swaps: Pick[];
  replace: (id: string) => void;
}) {
  const router = useRouter();
  const g = pick.game;
  return (
    <Reveal
      delay={Math.min(index, 5) * 35}
      style={{
        ...s.box,
        borderWidth: 1,
        borderColor: selected ? "#557440" : line,
        padding: 13,
        gap: 11,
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
        label={(selected ? "Remove pick " : "Add pick ") + (index + 1)}
        selected={selected}
        onPress={toggle}
        style={{
          ...s.row,
          padding: 11,
          borderRadius: 12,
          backgroundColor: selected ? "#25362B" : bg,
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
            {pct(pick.probability)} · {pick.decision}
            {pick.reason ? " · " + pick.reason : ""}
          </T>
        </View>
        <T w={8} size={18} color={selected ? mint : white}>
          {pick.price.toFixed(2)}
        </T>
      </Tap>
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
                  {p.label} · {p.price.toFixed(2)}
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
  const { top, priced, eligible, selected } = useMemo(
    () => rank(data, players, prefs.changes, filter, now),
    [data, prefs.changes, filter, now],
  );
  const [chosen, choose] = useState(() => selected.map((p) => p.game.id));
  const picks = top.filter((p) => chosen.includes(p.game.id));
  const full = picks.length === filter.count;
  const [swap, setSwap] = useState("");
  const stamp = Math.min(
    ...top.map((p) => data.checked[p.game.at.slice(0, 10)]),
  );
  const [showSlip, view] = useState(false);
  const combined = picks.reduce((n, p) => n * p.price, 1);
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
  if (eligible < filter.count)
    return (
      <Reveal style={s.box}>
        <T size={19} w={8}>
          {priced ? "Not enough matches" : "No recent prices"}
        </T>
        <Note>
          {priced
            ? `Found ${eligible} of ${filter.count} matches in range. Widen your odds range or choose fewer matches.`
            : "Refresh prices when connected. Only upcoming matches with prices checked within 48 hours qualify."}
        </Note>
      </Reveal>
    );
  return (
    <>
      <Reveal>
        <LinearGradient
          colors={["#233A32", "#192532"]}
          style={{ ...s.box, borderWidth: 1, borderColor: "#3C5547" }}
        >
          <View style={s.between}>
            <View style={{ gap: 3 }}>
              <T size={12} color={muted}>
                Your slip
              </T>
              <T size={20} w={8}>
                {picks.length} of {filter.count} selected
              </T>
            </View>
            <View style={{ alignItems: "flex-end", flex: 1, gap: 3 }}>
              <T size={12} color={muted}>
                Combined odds
              </T>
              <Reveal key={String(combined)} kind="pop">
                <T color={mint} size={22} w={8}>
                  {full ? combined.toFixed(2) : "—"}
                </T>
              </Reveal>
            </View>
          </View>
          <View style={{ flexDirection: "row", gap: 4 }}>
            {Array.from({ length: filter.count }, (_, i) => (
              <View
                key={i}
                style={{
                  flex: 1,
                  height: 4,
                  backgroundColor: line,
                  borderRadius: 4,
                }}
              >
                {i < picks.length && (
                  <Reveal
                    delay={i * 35}
                    style={{
                      backgroundColor: mint,
                      borderRadius: 4,
                      height: 4,
                    }}
                  />
                )}
              </View>
            ))}
          </View>
          <Note>
            Ranked by model probability · {eligible} eligible matches. Open a
            matchup for details or tap a pick to change it.
          </Note>
        </LinearGradient>
      </Reveal>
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
              {only ? "My slip (" + picks.length + ")" : "Top " + top.length}
            </T>
          </Tap>
        ))}
      </View>

      {showSlip && !picks.length && (
        <Note>Select picks from the ranked matches to fill your slip.</Note>
      )}
      {top.map((p, i) => {
        const active = chosen.includes(p.game.id);
        if (showSlip && !active) return null;
        return (
          <Row
            key={p.game.id}
            pick={p}
            index={i}
            selected={active}
            toggle={() => toggle(p.game.id)}
            swaps={swap === p.game.id && full ? picks : []}
            replace={(id) => {
              choose(
                picks.map((x) => (x.game.id === id ? p.game.id : x.game.id)),
              );
              setSwap("");
            }}
          />
        );
      })}
      <Note>
        Oldest price check · {new Date(stamp).toLocaleString()}. Prices can
        change. Combined odds multiply the selected prices. No wager is placed.
      </Note>
    </>
  );
}

export default function SlipScreen() {
  const { revision } = useVision();
  return <Slip key={revision} />;
}
function Slip() {
  const { data, status, ready, warning } = useVision();
  const [min, low] = useState("1.50"),
    [max, high] = useState("2.00"),
    [count, setCount] = useState(3);
  const [built, build] = useState<{ filter: Criteria; at: number }>();
  const [attempted, attempt] = useState(false);
  const settings = criteria(min, max, count);
  const reset = () => {
    build(undefined);
    attempt(false);
  };
  const busy = status === "Refreshing prices";
  const stamp = Math.min(
    ...data.context.games
      .filter((g) => g.quotes?.length && Date.parse(g.at) > Date.now())
      .map((g) => data.checked[g.at.slice(0, 10)]),
  );
  return (
    <Page title="Bet slip">
      <View style={s.box}>
        <View style={s.between}>
          <T size={17} w={8}>
            Decimal odds per pick
          </T>
          <Ionicons name="ticket-outline" color={mint} size={22} />
        </View>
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
            <T color="#FFB69E">
              Enter odds from 1.01 to 1000 with up to two decimals. Minimum
              cannot exceed maximum.
            </T>
          </Reveal>
        )}
        <View style={s.between}>
          <View style={{ flex: 1, gap: 4 }}>
            <T size={16} w={7}>
              Matches
            </T>
            <T size={12} color={muted}>
              One pick per game
            </T>
          </View>
          <View
            style={{
              ...s.row,
              backgroundColor: bg,
              borderRadius: 26,
              padding: 4,
            }}
          >
            {([-1, 1] as const)
              .map((step) => (
                <Tap
                  key={step}
                  disabled={count + step < 1 || count + step > 10}
                  style={{
                    ...s.circle,
                    width: 38,
                    height: 38,
                    backgroundColor: line,
                  }}
                  label={step < 0 ? "Fewer matches" : "More matches"}
                  onPress={() => {
                    setCount(count + step);
                    reset();
                  }}
                >
                  <Ionicons
                    name={step < 0 ? "remove" : "add"}
                    size={21}
                    color={white}
                  />
                </Tap>
              ))
              .reduce((a, b) => (
                <>
                  {a}
                  <Reveal
                    key={count}
                    kind="pop"
                    style={{ width: 32, alignItems: "center" }}
                  >
                    <T size={20} w={8}>
                      {count}
                    </T>
                  </Reveal>
                  {b}
                </>
              ))}
          </View>
        </View>
        <Tap
          label="Build slip"
          disabled={!ready || !!status}
          onPress={() => {
            Keyboard.dismiss();
            attempt(true);
            if (settings) build({ filter: settings, at: Date.now() });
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
        <View style={s.between}>
          <View style={{ flex: 1, gap: 2 }}>
            <T color={muted} size={12}>
              DraftKings via ESPN
            </T>
            <T size={11} color={muted}>
              {Number.isFinite(stamp)
                ? "As of " + new Date(stamp).toLocaleString()
                : "No cached prices"}
            </T>
          </View>
          <Tap
            label="Refresh prices"
            disabled={!ready || !!status}
            onPress={() => {
              Keyboard.dismiss();
              reset();
              void refreshPrices();
            }}
            style={{ ...s.row, paddingVertical: 9 }}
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
        {!!warning && (
          <T size={12} color="#FFCE86">
            {warning}
          </T>
        )}
      </View>
      {built ? (
        <Results key={built.at} filter={built.filter} />
      ) : (
        <Reveal style={s.box}>
          <T size={17} w={8}>
            How picks are ranked
          </T>
          <Note>
            Vision checks match results, goal totals and handicaps against your
            range. Wait and Abstain decisions are excluded. The highest model
            probability in each match qualifies for the top 10. Your chosen
            number of matches is selected automatically.
          </Note>
          <Note>
            Prices are snapshots and may change. The slip is a forecast only.
          </Note>
        </Reveal>
      )}
    </Page>
  );
}
