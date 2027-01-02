import { useTheme } from "../../theme";
import benchmark from "@vision/model/benchmark.json";
import { Reveal } from "../../motion";
import { useState } from "react";
import { View, ActivityIndicator } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Page, Leagues } from "../../shell";
import { useVision, manual, asOf, metrics } from "../../data";
import { report, reviewReport } from "@vision/model/audit";
import snapshot from "@vision/model/snapshot.json";
import { T, Tap, Note } from "../../ui";
function Report({ code }: { code: string }) {
  const { mint, muted, line, s } = useTheme();
  const {
    data: { context },
  } = useVision();
  const leagues: Record<string, { name: string; count: number }> =
    snapshot.leagues;
  const report = metrics[code as keyof typeof metrics];
  return (
    <>
      <View style={s.box}>
        <T size={20} w={8}>
          {code === "all" ? "Domestic leagues" : leagues[code].name}
        </T>
        <Note>
          Monthly backtest from August 2025 · {report.n.toLocaleString()}{" "}
          matches. Higher accuracy and lower losses are better.
        </Note>
        <View style={s.between}>
          <T color={muted}>1X2 accuracy</T>
          <T color={mint}>{(report.model.accuracy * 100).toFixed(1)}%</T>
        </View>
        <View style={s.between}>
          <T color={muted}>Previous model</T>
          <T>{(report.previous.accuracy * 100).toFixed(1)}%</T>
        </View>
        <View style={s.between}>
          <T color={muted}>Without chance data & form</T>
          <T>{(report.withoutPressureAndForm.accuracy * 100).toFixed(1)}%</T>
        </View>
        <View style={{ height: 1, backgroundColor: line }} />
        <View style={s.between}>
          <T color={muted}>Result · log loss</T>
          <T color={mint}>{report.model.logLoss.toFixed(4)}</T>
        </View>
        <View style={s.between}>
          <T color={muted}>League baseline</T>
          <T>{report.baseline.logLoss.toFixed(4)}</T>
        </View>
        <View style={{ height: 1, backgroundColor: line }} />
        <View style={s.between}>
          <T color={muted}>Over 2.5 · Brier score</T>
          <T color={mint}>{report.model.brier.toFixed(4)}</T>
        </View>
        <View style={s.between}>
          <T color={muted}>League baseline</T>
          <T>{report.baseline.brier.toFixed(4)}</T>
        </View>
      </View>
      <View style={s.box}>
        <T size={18} w={8}>
          Bookmaker comparison
        </T>
        <Note>
          {report.matched.n.toLocaleString()} matches with complete average
          odds, normalized to remove the margin.
        </Note>
        {["logLoss", "brier"].map((key, i) => (
          <View key={key} style={s.between}>
            <T color={muted}>{i ? "Over 2.5" : "Result"}</T>
            <T>
              {report.matched.model[key as "logLoss" | "brier"].toFixed(4)} vs{" "}
              {report.matched.market[key as "logLoss" | "brier"].toFixed(4)}
            </T>
          </View>
        ))}
        <Note>
          Model first, bookmakers second. These scores measure probability
          errors. They do not establish profitability.
        </Note>
      </View>
      <View style={s.box}>
        <T size={18} w={8}>
          Other markets
        </T>
        <Note>
          Binary Brier score over the same {report.n.toLocaleString()} fixtures.
        </Note>
        <View style={s.between}>
          <T>Both teams to score</T>
          <T color={mint}>{report.otherBrier.bothScore.toFixed(4)}</T>
        </View>
        <View style={s.between}>
          <T>Home −1.5</T>
          <T color={mint}>{report.otherBrier["homeHandicap-1.5"].toFixed(4)}</T>
        </View>
      </View>
      {code === "all" && (
        <View style={s.box}>
          <T size={18} w={8}>
            Over 2.5 calibration
          </T>
          <Note>
            Matches grouped by predicted probability. Compare each group’s
            average forecast with how often three or more goals were scored.
          </Note>
          <View style={s.between}>
            {["Matches", "Forecast", "Observed"].map((label) => (
              <T key={label} size={12} color={muted}>
                {label}
              </T>
            ))}
          </View>
          {metrics.all.calibration["over2.5"].map((bin) => (
            <View key={bin.lower} style={s.between}>
              <T style={{ flex: 1 }}>{bin.n}</T>
              <T style={{ flex: 1, textAlign: "center" }}>
                {(bin.mean * 100).toFixed(1)}%
              </T>
              <T color={mint} style={{ flex: 1, textAlign: "right" }}>
                {(bin.observed * 100).toFixed(1)}%
              </T>
            </View>
          ))}
        </View>
      )}
      <View style={s.box}>
        <T size={18} w={8}>
          Attack timing
        </T>
        <Note>
          Goal markers matched both final scores in{" "}
          {context.validation.validated} of {context.samples} event samples,
          covering {context.validation.goals} goals.
        </Note>
        {context.validation.loss !== null && (
          <Note>
            Five-minute timing log loss · {context.validation.loss.toFixed(4)}{" "}
            vs {context.validation.baseline?.toFixed(4)} for a fixed half split.
            The second week was used to tune weighting. This is a development
            check.
          </Note>
        )}
      </View>
      <View style={s.box}>
        <T size={18} w={8}>
          About this snapshot
        </T>
        <Note>
          Built {asOf} ·{" "}
          {Object.values(leagues)
            .reduce((a, l) => a + l.count, 0)
            .toLocaleString()}{" "}
          results across {Object.keys(leagues).length} leagues. From January
          2016 through the current season. Recent matches carry more weight.
        </Note>
        <Note>
          Attack and defence ratings plus home advantage determine the goal
          rates. Your device calculates all probabilities offline. Training
          refreshes fixtures and ratings. Event profiles and long-term scorer
          averages ship with releases.
        </Note>
        <Note>
          Sources include Football-Data.co.uk and Wikipedia club season tables.
          ESPN provides fixtures, cup results and event coverage. Player
          availability comes from FPL and Transfermarkt. Live context, player
          and early payout estimates are experimental and excluded from this
          backtest.
        </Note>
      </View>
    </>
  );
}
export default function History() {
  const { bg, mint, muted, danger, amber, other, s } = useTheme();
  const { data, status, background, warning, ready } = useVision();
  const tracking = report(data.audit);
  const { selected, target } = tracking.selection85;
  const review = reviewReport(data.audit);
  const [pool, select] = useState<"domestic" | "INT" | "CLUB">("domestic");
  const stats = benchmark[pool];
  const [code, setCode] = useState("all");
  const [limit, setLimit] = useState(4);
  const [open, details] = useState(false);
  const [journal, showJournal] = useState(false);
  const entries = data.audit
    .filter((e) => e.updates)
    .slice(-8)
    .reverse();
  return (
    <Page tab="history" title="History">
      <View style={s.box}>
        <T size={20} w={8}>
          Release benchmarks
        </T>
        <View style={s.row}>
          {(["domestic", "INT", "CLUB"] as const).map((key, i) => (
            <Tap
              key={key}
              selected={key === pool}
              style={{
                flex: 1,
                borderRadius: 10,
                minHeight: 44,
                justifyContent: "center",
                alignItems: "center",
                backgroundColor: key === pool ? mint : bg,
              }}
              onPress={() => select(key)}
            >
              <T size={12} color={key === pool ? bg : muted}>
                {["Domestic", "Nations", "Intl. clubs"][i]}
              </T>
            </Tap>
          ))}
        </View>
        <View style={s.between}>
          {[
            ["All games", stats.deployed],
            ["Risk below 40%", stats.selected],
          ].map(([label, v]) => {
            const m = v as typeof stats.blend;
            return (
              <View key={String(label)} style={{ gap: 3 }}>
                <T size={12} color={muted}>
                  {String(label)}
                </T>
                <T w={8} size={26} color={mint}>
                  {(100 * m.accuracy).toFixed(1)}%
                </T>
                <T size={12}>{m.n.toLocaleString()} forecasts</T>
              </View>
            );
          })}
        </View>
        <Note>
          Monthly forecasts from August 2025. The subset uses the reviewer’s
          risk that the form favorite fails to win. Coverage{" "}
          {Math.round((100 * stats.selected.n) / stats.blend.n)}%. No lineup,
          news or live inputs in this replay.
        </Note>
        {(["base", "form", "trees", "blend"] as const).map((k, i) => (
          <View key={k} style={s.between}>
            <T>{["Ratings", "Form specialist", "Boosted trees", "Blend"][i]}</T>
            <T>
              {(100 * stats[k].accuracy).toFixed(1)}% ·{" "}
              {stats[k].logLoss.toFixed(4)}
            </T>
          </View>
        ))}
        <Note>
          1X2 accuracy · log loss. Lower loss is better. Tree weights were
          frozen in August 2025 for this comparison.{" "}
          {pool === "INT"
            ? "National teams use ratings with separate score calibration. This table reflects the bundled evaluation."
            : pool === "CLUB"
              ? "Club forecasts combine boosted trees with scoring rates and opponent strength when domestic records are available."
              : "Domestic forecasts also use opponent-adjusted ratings where supported. This table reflects the bundled evaluation."}
        </Note>
      </View>
      <View style={s.box}>
        <View style={{ ...s.between, flexWrap: "wrap" }}>
          <T w={8} size={18}>
            On-device learning
          </T>
          <Tap
            label="Retrain now"
            disabled={!ready || !!status}
            onPress={() => {
              if (ready && !status) void manual();
            }}
            style={{
              ...s.row,
              backgroundColor: mint,
              justifyContent: "center",
              paddingHorizontal: 12,
              minHeight: 44,
              borderRadius: 16,
            }}
          >
            {status ? (
              <ActivityIndicator color={bg} />
            ) : (
              <Ionicons name="refresh" color={bg} size={19} />
            )}
            <T color={bg} w={8}>
              {status || "Retrain now"}
            </T>
          </Tap>
        </View>
        <View style={{ ...s.between, flexWrap: "wrap" }}>
          <T size={13}>Last fit · {new Date(data.last).toLocaleDateString()}</T>
          <T size={13}>
            Next due · {new Date(data.last + 7 * 86400000).toLocaleDateString()}
          </T>
        </View>
        <Note>
          {background
            ? "Runs when the OS permits. Overdue runs resume on app open."
            : "Checks for overdue training on app open."}
        </Note>
        {!!warning && <T color={amber}>{warning}</T>}
      </View>
      <View style={s.box}>
        <T size={19} w={8}>
          Before kickoff
        </T>
        <T color={mint}>
          {tracking.n} scored · {tracking.pending} awaiting results
        </T>
        <Note>
          First automatic forecasts recorded within three days of kickoff on
          this device. Compare the same games with and without squad and form
          adjustments. Manual edits are excluded.
        </Note>
        {!!tracking.n && (
          <>
            <View style={s.between}>
              <T size={12} color={muted}>
                90 days
              </T>
              <T size={12} color={muted}>
                Accuracy · Log loss
              </T>
            </View>
            {(["headline", "context", "base"] as const).map((key) => (
              <View style={s.between} key={key}>
                <T>
                  {key === "base"
                    ? "Base model"
                    : key === "headline"
                      ? "Headline"
                      : "With context"}
                </T>
                <T>
                  {(tracking[key].accuracy * 100).toFixed(1)}% ·{" "}
                  {tracking[key].loss.toFixed(4)}
                </T>
              </View>
            ))}
            {tracking.paired.n > 0 && (
              <Note>
                Same {tracking.paired.n} games with pre-match odds · Team model{" "}
                {(tracking.paired.team.accuracy * 100).toFixed(1)}% correct ·
                Price model {(tracking.paired.price.accuracy * 100).toFixed(1)}%
                correct
              </Note>
            )}
            <T size={15} w={8}>
              Match result by coverage
            </T>
            {[tracking.selection.selected, selected].map((row, i) => (
              <View style={s.between} key={i}>
                <T>Most confident {i ? "85%" : "80%"}</T>
                <T>
                  {row.hits} / {row.n} ·{" "}
                  {((row.accuracy ?? 0) * 100).toFixed(1)}%
                </T>
              </View>
            ))}
            <Note>
              The most confident {selected.n} picks averaged{" "}
              {((selected.meanConfidence ?? 0) * 100).toFixed(1)}% confidence.
              The 95% result goal requires {target} correct.
            </Note>
            <Note>
              {tracking.selection.all.draws} draws in all settled games,
              compared with {tracking.selection.all.expectedDraws.toFixed(1)}{" "}
              expected. Misses · {tracking.selection.all.misses.unexpectedDraw}{" "}
              unexpected draws, {tracking.selection.all.misses.drawPick}{" "}
              incorrect draw picks and{" "}
              {tracking.selection.all.misses.reversedWinner} opposite winners.
            </Note>
            {tracking.eventRows.length > 0 && (
              <>
                <T size={15} w={8}>
                  Football events · 85% coverage
                </T>
                <Note>
                  Correct / verified from the most confident forecasts in each
                  row. Target 95% correct with 85% verified. Player rows use the
                  first choice per team and require confirmed appearances.
                  Detection and average absolute error use all verified
                  forecasts. Detection counts events that happened or stats that
                  exceeded their line.
                </Note>
                {tracking.eventRows.map((row) => (
                  <View key={row.key}>
                    <T>{row.key}</T>
                    <Note>
                      {row.accuracy == null
                        ? "Insufficient coverage"
                        : row.correct +
                          " correct (" +
                          (row.accuracy * 100).toFixed(1) +
                          "%)"}{" "}
                      · {row.verifiedCount} of {row.tests} scored
                      {row.binary &&
                        row.binary.positives > 0 &&
                        " · Detected " +
                          row.binary.detected +
                          " of " +
                          row.binary.positives}
                      {row.mae != null &&
                        " · Average error " + row.mae.toFixed(2)}
                    </Note>
                  </View>
                ))}
              </>
            )}
            <T size={15} w={8}>
              Confidence and coverage
            </T>
            <Note>
              First headline forecast, including the team forecast when prices
              were unavailable. Each row includes all predictions at or above
              the threshold.
            </Note>
            <View style={s.between}>
              {["Minimum", "Games", "Predicted", "Correct"].map((title) => (
                <T key={title} size={12} color={muted}>
                  {title}
                </T>
              ))}
            </View>
            {tracking.confidence
              .slice(1)
              .map(({ threshold, n, mean, accuracy }) => (
                <View key={threshold} style={s.between}>
                  <T size={13}>{Math.round(threshold * 100)}%</T>
                  <T size={13}>
                    {n} / {tracking.n}
                  </T>
                  <T size={13}>
                    {mean === null ? "—" : (mean * 100).toFixed(1) + "%"}
                  </T>
                  <T size={13}>
                    {accuracy === null
                      ? "—"
                      : (accuracy * 100).toFixed(1) + "%"}
                  </T>
                </View>
              ))}
            <Note>
              Lower log loss means better probabilities. Small samples can be
              misleading.
            </Note>
          </>
        )}
      </View>
      {!!review.n && (
        <View style={s.box}>
          <T w={8} size={18}>
            Early warning results
          </T>
          <Note>
            The reviewer flagged {review.alerts} of {review.n} first forecasts
            as Reconsider, Wait or Abstain. Those alerts caught {review.caught}{" "}
            of {review.missed} missed results. The top choice was correct in{" "}
            {review.alerts - review.caught} flagged games.
          </Note>
          {review.keptAccuracy !== undefined && (
            <T color={mint}>
              {(100 * review.keptAccuracy).toFixed(1)}% correct on the other{" "}
              {review.kept} games
            </T>
          )}
          <Note>
            Each checkpoint compares its top choice to the first forecast on the
            same fixtures. Samples vary with app use.
          </Note>
          {review.stages.map((v) => (
            <View key={v.stage} style={s.between}>
              <T>
                {v.stage} · {v.n}
              </T>
              <T>
                {(100 * v.accuracy).toFixed(1)}% vs{" "}
                {(100 * v.initial).toFixed(1)}%
              </T>
            </View>
          ))}
        </View>
      )}
      {!!entries.length && (
        <View style={s.box}>
          <Tap
            label="Forecast journal"
            expanded={journal}
            onPress={() => showJournal(!journal)}
            style={{ ...s.between, minHeight: 44 }}
          >
            <T w={8} size={18}>
              Forecast journal · {entries.length} latest
            </T>
            <Ionicons
              name={journal ? "chevron-up" : "chevron-down"}
              color={mint}
              size={22}
            />
          </Tap>
          {journal &&
            entries.map((e) => (
              <View key={e.id} style={{ gap: 5 }}>
                <T>{e.match}</T>
                {!!e.warnings?.length && (
                  <Note>{e.warnings.slice(0, 3).join(" · ")}</Note>
                )}
                {e.updates?.map((u) => (
                  <T key={u.stage} color={muted} size={12}>
                    {u.stage} ·{" "}
                    {u.result.map((p) => Math.round(p * 100) + "%").join(" / ")}{" "}
                    · {u.decision}
                  </T>
                ))}
                {e.outcome !== undefined && (
                  <T color={mint} size={12}>
                    Result · {["Home", "Draw", "Away"][e.outcome]} ·{" "}
                    {(e.headline ?? e.context).indexOf(
                      Math.max(...(e.headline ?? e.context)),
                    ) === e.outcome
                      ? "Top choice correct"
                      : "Top choice missed"}
                  </T>
                )}
              </View>
            ))}
        </View>
      )}
      <T size={20} w={8}>
        Training log
      </T>
      {data.runs.slice(0, limit).map((run) => (
        <Reveal key={run.time} style={s.box}>
          <View style={s.between}>
            <T size={16} w={8}>
              {run.mode}
            </T>
            <T color={muted} size={12}>
              {new Date(run.time).toLocaleString()}
            </T>
          </View>
          <T color={run.failed ? danger : mint}>
            {run.failed
              ? "Failed · Previous ratings kept"
              : run.count.toLocaleString() + " training matches"}
          </T>
          {!!run.n && (
            <View style={s.between}>
              {[
                ["Accuracy", (100 * run.accuracy).toFixed(1) + "%"],
                ["Log loss", run.loss.toFixed(4)],
                ["Brier · 2.5", run.brier.toFixed(4)],
              ].map(([label, value]) => (
                <View key={label} style={{ gap: 3 }}>
                  <T size={12} color={muted}>
                    {label}
                  </T>
                  <T size={21} w={8}>
                    {value}
                  </T>
                </View>
              ))}
            </View>
          )}
          <Note>
            {run.note}
            {run.n ? " · " + run.n + " tested" : ""}
          </Note>
        </Reveal>
      ))}
      {data.runs.length > limit && (
        <Tap onPress={() => setLimit(limit + 10)}>
          <T color={mint}>Show earlier runs</T>
        </Tap>
      )}
      <Tap
        expanded={open}
        onPress={() => details(!open)}
        style={{ ...s.between, minHeight: 44 }}
      >
        <T size={20} w={8}>
          Release backtest
        </T>
        <Ionicons
          name={open ? "chevron-up" : "chevron-down"}
          color={mint}
          size={22}
        />
      </Tap>
      <Note>
        Fixed benchmark from {asOf}. Local runs evaluate the preceding 28 days
        using only earlier matches. Accuracy measures the most likely full-time
        result.
      </Note>
      {open && (
        <>
          <Leagues code={code} select={setCode} all />
          <Reveal key={code} style={{ gap: 8 }}>
            <Report code={code} />
          </Reveal>
        </>
      )}
    </Page>
  );
}
