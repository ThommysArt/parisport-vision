import { leadRiskNote } from "@vision/model/leadPaths";
import { priceNote } from "@vision/model/priceModel";
import { PlayerTable } from "./data-views";
import { footballRows } from "@vision/model/playerTable";
import { Pitch } from "./pitch";
import { useTheme } from "./theme";
import { useState, useMemo, useEffect } from "react";
import { View, Linking, useWindowDimensions } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { type adjusted } from "@vision/model/context";
import { halftimeScenarios } from "@vision/model/halftime";
import { analogues, simulate } from "@vision/model/specialists";
import { DAY } from "@vision/model/fit";
import { type Fixture } from "@vision/model";
import { Reveal } from "./motion";
import { T, Note, Tap, Kit, Stepper } from "./ui";
import { pct, day } from "./data";
type Report = ReturnType<typeof adjusted> & {
  price?: number[];
  combined?: number[];
};

export function Segments({
  labels,
  prefix,
  value,
  select,
}: {
  labels: readonly string[];
  prefix?: string;
  value: number;
  select: (i: number) => void;
}) {
  const { bg, white, mint, line, s } = useTheme();
  return (
    <View
      style={{
        ...s.row,
        gap: 2,
        backgroundColor: line,
        borderRadius: 30,
        padding: 2,
      }}
    >
      {labels.map((t, i) => (
        <Tap
          key={t}
          label={prefix ? prefix + " · " + t : undefined}
          selected={i === value}
          style={{
            flex: 1,
            minHeight: 44,
            paddingVertical: 4,
            justifyContent: "center",
            borderRadius: 24,
            alignItems: "center",
            backgroundColor: i === value ? mint : line,
          }}
          onPress={() => select(i)}
        >
          <T
            size={labels.length > 4 ? 11 : 12}
            w={8}
            style={{ textAlign: "center" }}
            color={i === value ? bg : white}
          >
            {t}
          </T>
        </Tap>
      ))}
    </View>
  );
}
function ScenarioSetting({
  label,
  labels,
  value,
  select,
}: {
  label: string;
  labels: string[];
  value: number;
  select: (i: number) => void;
}) {
  const { muted } = useTheme();
  const { fontScale } = useWindowDimensions();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        flexWrap: "wrap",
        gap: 4,
      }}
    >
      <T size={12} color={muted} style={{ width: 66 * fontScale }}>
        {label}
      </T>
      <View
        style={{ flexGrow: 1, flexBasis: 198 * fontScale, maxWidth: "100%" }}
      >
        <Segments labels={labels} value={value} select={select} />
      </View>
    </View>
  );
}

function ResultRow({ label, p }: { label: string; p: number[] }) {
  const { mint, muted, s } = useTheme();
  return (
    <View style={s.row}>
      <T size={13} style={{ flex: 1 }}>
        {label}
      </T>
      {p.map((n, i) => (
        <T
          key={i}
          size={13}
          color={n === Math.max(...p) ? mint : muted}
          style={{ width: 44, textAlign: "right" }}
        >
          {pct(n)}
        </T>
      ))}
    </View>
  );
}
export function Review({ report: r }: { report: Report }) {
  const { price, combined } = r;
  const { mint, muted, line, danger, amber, other, s } = useTheme();
  const [all, show] = useState(false);
  const leadNote = r.expert?.league.dynamic
    ? leadRiskNote(
        r.m,
        r.sides.map((s) => s.team),
      )
    : undefined;
  return (
    <>
      <View style={s.box}>
        <View style={s.between}>
          <T style={s.eyebrow} color={mint}>
            Specialist review
          </T>
          <T w={8} size={18} color={r.decision === "Publish" ? mint : amber}>
            {r.decision}
          </T>
        </View>
        <Note>
          {
            {
              Publish:
                "The checks found no blocking issue. Outcomes remain uncertain.",
              Qualify: "Read the caveats before using this forecast.",
              Wait: "Check again when starting lineups arrive. Excluded from automatic picks.",
              Reconsider:
                "Material risk detected. Compare alternative scenarios.",
              Abstain:
                "Conflicting or incomplete evidence. Excluded from automatic picks.",
            }[r.decision]
          }
        </Note>
        {r.clubMargin !== undefined && (
          <Note>
            The club forecast combines boosted trees, scoring rates and opponent
            strength across domestic and international games.
          </Note>
        )}
        {price && (
          <>
            <ResultRow label="Price · 1 / X / 2" p={price} />
            {combined && (
              <ResultRow label="Combined · 1 / X / 2" p={combined} />
            )}
            <Note>{priceNote(r.m.result, price, combined)}</Note>
          </>
        )}
        {leadNote && <Note>{leadNote}</Note>}
        {r.warnings.slice(0, all ? undefined : 3).map((w, i) => (
          <View
            key={i}
            style={{
              gap: 4,
              borderTopWidth: 1,
              borderColor: line,
              paddingTop: 8,
            }}
          >
            <View style={s.row}>
              <Ionicons
                name={
                  w.level === "Info"
                    ? "information-circle-outline"
                    : "alert-circle-outline"
                }
                size={17}
                color={
                  w.level === "High"
                    ? danger
                    : w.level === "Info"
                      ? mint
                      : amber
                }
              />
              <T w={7} style={{ flex: 1 }}>
                {w.title}
              </T>
              <T color={muted} size={11}>
                {w.market}
              </T>
            </View>
            <Note>{w.detail}</Note>
          </View>
        ))}
        {r.warnings.length > 3 && (
          <Tap
            expanded={all}
            style={{ minHeight: 44, justifyContent: "center" }}
            onPress={() => show(!all)}
          >
            <T color={mint}>
              {all ? "Show less" : "All " + r.warnings.length + " signals"}
            </T>
          </Tap>
        )}
      </View>
      <View style={s.box}>
        <View style={s.row}>
          <T w={8} size={17} style={{ flex: 1 }}>
            Forecasts
          </T>
          {["Home", "Draw", "Away"].map((k) => (
            <T
              key={k}
              color={muted}
              size={11}
              style={{ width: 44, textAlign: "right" }}
            >
              {k}
            </T>
          ))}
        </View>
        <ResultRow label="Team ratings" p={r.base.result} />
        {r.challenger && (
          <ResultRow label="Form & strength" p={r.challenger.result} />
        )}
        {r.trees && <ResultRow label="Boosted trees" p={r.trees.result} />}
        <View style={{ height: 1, backgroundColor: line }} />
        <ResultRow label="With context" p={r.m.result} />
        {r.trees && (
          <Note>
            {r.useTrees
              ? "International clubs use boosted trees with context. The other models provide independent checks."
              : "Boosted trees compare patterns across competitions. This model is being evaluated separately here."}
          </Note>
        )}
        {r.ratingsOnly && (
          <Note>
            National teams use ratings with context. Form is an independent
            check.
          </Note>
        )}
        {r.risk !== undefined && (
          <Note>
            Estimated risk that the form model’s favored side fails to win ·{" "}
            {pct(r.risk)}. Experimental, learned from earlier matches.
          </Note>
        )}
      </View>
      {!!r.reports.length && (
        <View style={s.box}>
          <T size={17} w={8}>
            Club news
          </T>
          <Note>
            Recent ESPN reports tagged to either team. Headlines can include
            speculation. They have no direct effect on probabilities.
          </Note>
          {r.reports.map((item) => (
            <Tap
              key={item.id}
              style={{ gap: 4 }}
              onPress={() => void Linking.openURL(item.url).catch(() => {})}
            >
              <T size={12} color={muted}>
                {day(item.published)} · {item.topic}
              </T>
              <T color={mint}>{item.title} ↗</T>
            </Tap>
          ))}
        </View>
      )}
      {r.venue && (
        <View style={s.box}>
          <T size={17} w={8}>
            {r.venue.city}
          </T>
          {r.venue.distance !== undefined && (
            <Note>
              Approx. {r.venue.distance.toLocaleString()} km from the away
              team’s usual home city. Actual travel can differ.
            </Note>
          )}
          <Note>
            {r.weather
              ? "Kickoff forecast · " +
                r.weather.temp +
                " °C · " +
                r.weather.rain +
                " mm rain · " +
                r.weather.wind +
                " km/h wind · Open-Meteo"
              : "Kickoff weather unavailable"}
          </Note>
        </View>
      )}
    </>
  );
}
export function Teams({
  report: r,
  match,
}: {
  report: Report;
  match: Fixture;
}) {
  const { bg, mint, muted, line, danger, other, selectedSurface, s } =
    useTheme();
  const [i, select] = useState(0),
    [open, expand] = useState("");
  const profile = r.profiles[i],
    form = r.expert?.teams[i],
    xi = r.xi[i];
  return (
    <>
      <Segments
        labels={[match.home, match.away]}
        value={i}
        select={(n) => {
          select(n);
          expand("");
        }}
      />
      <Pitch key={i} xi={xi} confirmed={!!match.lineups} />
      {form && (
        <View style={s.box}>
          <T w={8} size={18}>
            Recent form
          </T>
          <View style={{ ...s.row, gap: 4 }}>
            {form.recent.map(([d, x, y], k) => (
              <View
                key={k}
                style={{
                  alignItems: "center",
                  flex: 1,
                  backgroundColor:
                    x > y ? selectedSurface : x < y ? line : line,
                  borderRadius: 6,
                  paddingVertical: 8,
                }}
              >
                <T size={11} color={x > y ? mint : x < y ? danger : muted}>
                  {x > y ? "W" : x < y ? "L" : "D"}
                </T>
              </View>
            ))}
          </View>
          <Note>Newest first · H home · A away · N neutral</Note>
          {form.recent.map(([d, x, y, q, against, real, known], k) => (
            <Reveal
              key={d + "-" + k}
              delay={Math.min(k, 5) * 28}
              kind="slide"
              style={{ ...s.row, gap: 6 }}
            >
              <Kit name={form.opponents[k].name} size={23} />
              <View style={{ flex: 1 }}>
                <T size={13} lines={1} w={7}>
                  {form.opponents[k].name}
                </T>
                <T size={11} color={muted}>
                  {form.opponents[k].venue} ·{" "}
                  {day(new Date(d * DAY + 12 * 3600000).toISOString())}
                </T>
              </View>
              <T size={14} w={8} color={x > y ? mint : x < y ? danger : muted}>
                {x}–{y}
              </T>
              <T size={11} color={muted}>
                {known
                  ? (real ? "xG " : "Proxy ") +
                    q.toFixed(2) +
                    "–" +
                    against.toFixed(2)
                  : "No chance data"}
              </T>
            </Reveal>
          ))}
        </View>
      )}
      {r.standings && (
        <View style={s.box}>
          <T w={8} size={18}>
            Points scenarios
          </T>
          <Note>
            {r.standings[i].points} points from {r.standings[i].played} matches.
            Points rank with every other team held fixed.
          </Note>
          <View style={s.between}>
            {["Current", "Draw", "Win"].map((k, j) => (
              <View key={k}>
                <T color={muted}>{k}</T>
                <T w={8} size={22}>
                  #
                  {
                    [
                      r.standings![i].rank,
                      r.standings![i].drawRank,
                      r.standings![i].winRank,
                    ][j]
                  }
                </T>
              </View>
            ))}
          </View>
          <Note>
            Calculated from results. Excludes deductions, tiebreakers and
            split-stage rules.
          </Note>
        </View>
      )}
      {profile && (
        <View style={s.box}>
          <T w={8} size={18}>
            Tactical profile
          </T>
          <Note>
            {profile.matches} sampled games through {profile.last} · last shape{" "}
            {profile.formation || "unknown"}
          </Note>
          {(
            [
              ["Possession", profile.possession],
              ["Shots", profile.shots],
              ["Long balls", profile.direct],
              ["Crosses", profile.crosses],
              ["Corners", profile.corners],
              ["Saves", profile.saves],
              ["XI changes", profile.rotation],
            ] as const
          ).map(([label, v]) => (
            <View key={label} style={s.between}>
              <T color={muted}>{label}</T>
              <T>
                {v == null
                  ? "—"
                  : v.toFixed(1) + (label === "Possession" ? "%" : "")}
              </T>
            </View>
          ))}
          {profile.coach && (
            <Note>
              Manager on {profile.coach.date} · {profile.coach.name}. Historical
              record only.
            </Note>
          )}
        </View>
      )}
      {!!profile?.roster.length && (
        <View style={s.box}>
          <T size={17} w={8}>
            Player stats
          </T>
          <Note>Recent appearances · tap a column to sort</Note>
          <PlayerTable key={i} players={footballRows(profile.roster)} />
        </View>
      )}
      <View style={s.box}>
        <T w={8} size={18}>
          {match.lineups ? "Confirmed XI" : "Projected starters"}
        </T>
        <Note>
          {!xi.length
            ? "No current lineup evidence."
            : match.lineups
              ? "Official team sheet from the match feed."
              : "Weighted recent starts, positions and availability. Tap a player to inspect their record."}
        </Note>
        {xi.map((p) => (
          <View key={p.name} style={{ gap: 8 }}>
            <Tap
              style={{ ...s.row, minHeight: 44 }}
              expanded={open === p.name}
              onPress={() => expand(open === p.name ? "" : p.name)}
            >
              <T size={11} color={mint} style={{ width: 38 }}>
                {p.position}
              </T>
              <T style={{ flex: 1 }}>{p.name}</T>
              <T size={12} color={muted}>
                {match.lineups ? "XI" : pct(p.chance)}
              </T>
              <Ionicons
                name={open === p.name ? "chevron-up" : "chevron-down"}
                color={muted}
                size={14}
              />
            </Tap>
            {open === p.name && (
              <View
                style={{
                  backgroundColor: bg,
                  borderRadius: 12,
                  padding: 12,
                  gap: 6,
                }}
              >
                <Note>
                  {p.games} appearances · {p.starts} starts · {p.minutes}{" "}
                  estimated minutes · {p.goals} goals · {p.assists} assists ·{" "}
                  {p.shots} shots
                </Note>
                {!!p.links?.length && (
                  <Note>Frequent co-starters · {p.links.join(", ")}</Note>
                )}
                {p.career && (
                  <Note>
                    Historical sample since 2016 · {p.career[0]} appearances,{" "}
                    {p.career[1]} goals and {p.career[2]} assists. May overlap
                    the recent sample.
                  </Note>
                )}
              </View>
            )}
          </View>
        ))}
      </View>
    </>
  );
}
export function Lab({ report: r, match }: { report: Report; match: Fixture }) {
  const { mint, muted, s, line } = useTheme();
  const { fontScale } = useWindowDimensions();
  const [minute, setMinute] = useState(0),
    [score, setScore] = useState([0, 0]),
    [depth, choose] = useState(0),
    [pace, setPace] = useState([1, 1]),
    [pulse, setPulse] = useState(1),
    [load, setLoad] = useState(1),
    [red, setRed] = useState(0);
  const [result, set] = useState<ReturnType<typeof simulate>>();
  const { home, away } = r.m;
  const n = [2000, 10000, 50000, 100000][depth];
  const [a, b] = r.fatigue;
  useEffect(() => {
    set(undefined);
    let total: ReturnType<typeof simulate> | undefined;
    let timer: ReturnType<typeof setTimeout>;
    function run() {
      const batch = simulate(
        [home * [0.75, 1, 1.25][pace[0]], away * [0.75, 1, 1.25][pace[1]]],
        2000,
        minute,
        score,
        load === 1 ? [a, b] : load === 0 ? [0, 0] : [0.22, 0.22],
        1 - pulse,
        [Number(red === 1), Number(red === 2)],
        71921 + (total?.count ?? 0),
      );
      if (!total) total = batch;
      else {
        const f = batch.count / (total.count + batch.count);
        for (const key of ["results", "first", "comeBack"] as const) {
          const old = total[key];
          total[key] = old.map((v, i) => v * (1 - f) + batch[key][i] * f);
        }
        total.both = total.both * (1 - f) + batch.both * f;
        total.over = total.over * (1 - f) + batch.over * f;
        total.count += batch.count;
      }
      if (total.count < n) timer = setTimeout(run, 0);
      else set(total);
    }
    timer = setTimeout(run, 20);
    return () => clearTimeout(timer);
  }, [home, away, n, minute, score, a, b, red, pace, pulse, load]);
  const similar = useMemo(
    () =>
      analogues(
        r.expert,
        Math.floor((Date.parse(match.at) || Date.now()) / DAY),
      ),
    [r.expert, match.at],
  );
  function changeMinute(value: number) {
    setMinute(value);
    if (!value) setScore([0, 0]);
  }
  const presets = [0, 30, 45, 60, 75];
  return (
    <>
      <View style={s.box}>
        <View style={{ ...s.between, flexWrap: "wrap" }}>
          <T w={8} size={19}>
            What if?
          </T>
          <Stepper
            value={minute}
            min={0}
            max={90}
            decrease="Previous minute"
            increase="Next minute"
            onChange={changeMinute}
          >
            <T
              w={8}
              style={{
                textAlign: "center",
                minWidth: 83,
                fontVariant: ["tabular-nums"],
              }}
            >
              Minute {minute}′
            </T>
          </Stepper>
        </View>
        <Segments
          labels={["Kickoff", "30′", "HT", "60′", "75′"]}
          value={presets.indexOf(minute)}
          select={(i) => changeMinute(presets[i])}
        />
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {[match.home, match.away].map((team, i) => (
            <View
              key={team}
              style={{
                flexGrow: 1,
                flexBasis: 130 * fontScale,
                maxWidth: "100%",
                gap: 6,
                justifyContent: "flex-end",
              }}
            >
              <T w={8} size={13} style={{ textAlign: "center" }}>
                {team}
              </T>
              <Stepper
                value={score[i]}
                min={0}
                max={minute ? 10 : 0}
                decrease={"Remove goal " + team}
                increase={"Add goal " + team}
                onChange={(v) =>
                  setScore(score.map((n, k) => (k === i ? v : n)))
                }
              />
              <T color={muted} size={12} style={{ textAlign: "center" }}>
                {i ? "Away" : "Home"} scoring rate
              </T>
              <Segments
                prefix={team + " scoring rate"}
                labels={["−25%", "Base", "+25%"]}
                value={pace[i]}
                select={(v) => setPace(pace.map((n, j) => (i === j ? v : n)))}
              />
            </View>
          ))}
        </View>
        {!minute && (
          <Note>Choose a minute after kickoff to edit the score.</Note>
        )}
        <View style={{ height: 1, backgroundColor: line }} />
        <View style={{ ...s.between, flexWrap: "wrap" }}>
          <T size={17} w={8}>
            Scenario results
          </T>
          <Tap
            style={{ minHeight: 44, justifyContent: "center" }}
            onPress={() => {
              changeMinute(0);
              setPace([1, 1]);
              setPulse(1);
              setLoad(1);
              setRed(0);
              choose(0);
            }}
          >
            <T color={mint} size={13}>
              Reset scenario
            </T>
          </Tap>
        </View>
        <View style={{ gap: 8, minHeight: 110 }}>
          {result ? (
            <>
              <ResultRow label="Home / draw / away" p={result.results} />
              <ResultRow label="Next · 1 / none / 2" p={result.first} />
              <Note>
                Over 2.5 · {pct(result.over)} · Both score · {pct(result.both)}
              </Note>
              <Note>
                Win after trailing from this point · home{" "}
                {pct(result.comeBack[0])}, away {pct(result.comeBack[1])}
              </Note>
            </>
          ) : (
            <Note>Simulating…</Note>
          )}
        </View>
        <ScenarioSetting
          label="Red card"
          labels={["None", "Home red", "Away red"]}
          value={red}
          select={setRed}
        />
        <ScenarioSetting
          label="Pressure"
          labels={["Home", "Balanced", "Away"]}
          value={pulse}
          select={setPulse}
        />
        <ScenarioSetting
          label="Fatigue"
          labels={["Fresh", "Forecast", "Heavy"]}
          value={load}
          select={setLoad}
        />
        <ScenarioSetting
          label="Runs"
          labels={["2k", "10k", "50k", "100k"]}
          value={depth}
          select={choose}
        />
        <Note>
          Late fatigue applies to both teams. Paths adapt to the score, clock,
          dismissals and substitutions. Scenarios leave the published forecast
          unchanged.
        </Note>
      </View>
      {match.league !== "CLUB" &&
        match.league !== "INT" &&
        (minute === 0 || minute === 45) && (
          <Halftime
            key={minute}
            rates={r.m}
            combined={r.combined}
            score={minute === 45 ? score : undefined}
          />
        )}
      {!!similar.length && (
        <View style={s.box}>
          <T w={8} size={18}>
            Similar situations
          </T>
          <Note>Similar strength, form, recovery and venue.</Note>
          {similar.map((f, i) => (
            <Reveal
              key={i}
              delay={i * 28}
              kind="slide"
              style={{ ...s.row, gap: 5, minHeight: 28 }}
            >
              <T color={muted} size={10}>
                {new Date(f.day * DAY).toLocaleDateString("en-GB", {
                  day: "numeric",
                  month: "short",
                  year: "2-digit",
                  timeZone: "UTC",
                })}
              </T>
              <T size={12} lines={1} style={{ flex: 1, textAlign: "right" }}>
                {f.home}
              </T>
              <Kit name={f.home} size={21} />
              <T w={8} size={14}>
                {f.score.join("–")}
              </T>
              <Kit name={f.away} size={21} />
              <T size={12} lines={1} style={{ flex: 1 }}>
                {f.away}
              </T>
            </Reveal>
          ))}
        </View>
      )}
    </>
  );
}

function Halftime({
  rates,
  score,
  combined,
}: {
  rates: Report["m"];
  score?: number[];
  combined?: number[];
}) {
  const { s, mint } = useTheme();
  const [open, toggle] = useState(!!score);
  return (
    <View style={s.box}>
      <Tap onPress={() => toggle(!open)}>
        <View style={s.between}>
          <T w={8}>Halftime scenarios</T>
          <T color={mint}>{open ? "Hide" : "Show"}</T>
        </View>
      </Tap>
      {open && (
        <>
          <Note>
            Full-time chances in home, draw and away order. Only the halftime
            score changes here.
          </Note>
          <ResultRow
            label={combined ? "Combined · kickoff" : "Team model"}
            p={combined ?? rates.result}
          />
          {halftimeScenarios(
            rates,
            score,
            combined ? { team: rates.result, combined } : undefined,
          ).map(({ label, p }, i) => (
            <ResultRow
              key={label}
              label={(i === 0 && score ? "Selected · " : "") + label}
              p={p}
            />
          ))}
        </>
      )}
    </View>
  );
}
