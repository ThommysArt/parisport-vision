import { Reveal } from "../../motion";
import { useState } from "react";
import { View, ActivityIndicator } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Page, Leagues } from "../../shell";
import { useVision, manual, asOf, metrics } from "../../data";
import { report } from "@vision/model/audit";
import snapshot from "@vision/model/snapshot.json";
import { T, Tap, Note, s, mint, muted, bg, line } from "../../ui";
function Report({ code }: { code: string }) {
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
          {code === "all" ? "All competitions" : leagues[code].name}
        </T>
        <Note>
          Monthly backtest from August 2025 · {report.n.toLocaleString()}{" "}
          matches. Lower scores are better.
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
          <T color={muted}>Without pressure & form</T>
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
          results across {Object.keys(leagues).length} leagues. Four full
          seasons plus this season. Recent matches carry more weight.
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
  const { data, status, background, warning, ready } = useVision();
  const tracking = report(data.audit);
  const [code, setCode] = useState("all");
  const [limit, setLimit] = useState(4);
  const [open, details] = useState(false);
  return (
    <Page title="History">
      <View style={s.box}>
        <View style={s.between}>
          <T w={8} size={20}>
            Weekly training
          </T>
          <Ionicons name="refresh-circle" color={mint} size={26} />
        </View>
        <Note>
          Last fit · {new Date(data.last).toLocaleDateString()}
          {"\n"}Next due ·{" "}
          {new Date(data.last + 7 * 86400000).toLocaleDateString()}
          {"\n"}
          {background
            ? "Runs when the OS permits. Overdue runs resume on app open."
            : "Checks for overdue training on app open."}
        </Note>
        <Tap
          label="Retrain now"
          onPress={() => {
            if (ready && !status) void manual();
          }}
          style={{
            ...s.row,
            backgroundColor: mint,
            justifyContent: "center",
            padding: 14,
            borderRadius: 16,
            opacity: ready && !status ? 1 : 0.7,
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
        {!!warning && <T color="#FFCE86">{warning}</T>}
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
            {(["context", "base"] as const).map((key) => (
              <View style={s.between} key={key}>
                <T>{key === "base" ? "Base model" : "With context"}</T>
                <T>
                  {(tracking[key].accuracy * 100).toFixed(1)}% ·{" "}
                  {tracking[key].loss.toFixed(4)}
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
          <T color={run.failed ? "#ff9887" : mint}>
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
      <Tap onPress={() => details(!open)} style={s.between}>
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
          <Reveal key={code} style={{ gap: 16 }}>
            <Report code={code} />
          </Reveal>
        </>
      )}
    </Page>
  );
}
