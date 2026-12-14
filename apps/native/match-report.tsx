import { View } from "react-native";
import { useMatchReport } from "@vision/model/useMatchReport";
import type { Game } from "@vision/model/courts";
import type { EventGame } from "@vision/model/feeds";
import { T, Note, Display, Tap } from "./ui";
import { useTheme } from "./theme";
import { Segments } from "./intelligence";
export function MatchReport({ game }: { game: Game | EventGame }) {
  const { s, mint, other, line, muted } = useTheme();
  const {
    r,
    sections,
    section,
    change,
    maximum,
    expanded,
    expand,
    loading,
    failed,
    retry,
  } = useMatchReport(game);
  const row = {
    ...s.between,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: line,
  };
  return (
    <View style={"tour" in game ? { gap: 9 } : s.box}>
      <View style={s.between}>
        <T color={mint} style={s.eyebrow}>
          {r.headline}
        </T>
        <Note>Match report</Note>
      </View>
      <View style={s.between}>
        <T color={mint} size={13} style={{ flex: 1 }}>
          {r.names[0]}
        </T>
        <Display size={23} lines={2} style={{ maxWidth: "45%" }}>
          {r.score}
        </Display>
        <T size={13} color={other} style={{ flex: 1, textAlign: "right" }}>
          {r.names[1]}
        </T>
      </View>
      {!!r.flow.length && (
        <>
          <View style={{ flexDirection: "row", gap: 3 }}>
            {r.flow.map((x) => (
              <View
                style={{ flex: 1 }}
                key={x.label}
                accessible
                accessibilityLabel={x.label + " · " + x.values.join(" – ")}
              >
                {x.values.map((n, i) => (
                  <View
                    key={i}
                    style={{
                      height: 35,
                      backgroundColor: line,
                      justifyContent: i ? "flex-start" : "flex-end",
                    }}
                  >
                    <View
                      style={{
                        height: (35 * n) / maximum,
                        backgroundColor: i ? other : mint,
                        borderRadius: 3,
                      }}
                    />
                  </View>
                ))}
                <T size={9} color={muted} style={{ textAlign: "center" }}>
                  {x.label.replace(" · ", ".")}
                </T>
              </View>
            ))}
          </View>
          <Note>{r.flowTitle}</Note>
        </>
      )}
      {r.notes.map((t, i) => (
        <Note key={i}>{t}</Note>
      ))}
      {loading && <Note>Loading match data…</Note>}
      {failed && (
        <Tap onPress={retry}>
          <T size={12} color={mint}>
            Showing available scoreboard data · Retry
          </T>
        </Tap>
      )}
      {sections.length > 1 && (
        <Segments labels={sections} value={section} select={change} />
      )}
      {sections[section] === "Stats" && (
        <View>
          {r.stats.map((x, i) => (
            <View key={i} style={row}>
              <T size={12} style={{ flex: 1 }}>
                {x.values[0]}
              </T>
              <T
                color={muted}
                size={12}
                style={{ flex: 1.55, textAlign: "center" }}
              >
                {x.label}
              </T>
              <T size={12} style={{ flex: 1, textAlign: "right" }}>
                {x.values[1]}
              </T>
            </View>
          ))}
        </View>
      )}
      {sections[section] === "Players" &&
        r.players.map((team, i) => (
          <View key={i}>
            <Display size={19}>{r.names[i]}</Display>
            {team.map((p, j) => {
              const key = i + ":" + j;
              return (
                <Tap
                  key={key}
                  onPress={() => expand(key)}
                  style={{
                    paddingVertical: 8,
                    borderBottomWidth: 1,
                    borderBottomColor: line,
                  }}
                >
                  <View style={s.between}>
                    <View style={{ flex: 1 }}>
                      <T size={12}>{p.name}</T>
                      <T size={10} color={muted}>
                        {p.role}
                      </T>
                    </View>
                    <T size={11} style={{ flex: 1.3, textAlign: "right" }}>
                      {p.line}
                    </T>
                  </View>
                  {key === expanded && <Note>{p.extra}</Note>}
                </Tap>
              );
            })}
          </View>
        ))}
      {sections[section] === "Timeline" && (
        <View>
          {r.events.map((e, i) => (
            <View key={i} style={row}>
              <T size={11} color={mint} style={{ width: 57 }}>
                {e.time}
              </T>
              <T size={12} style={{ flex: 1 }}>
                {e.text}
              </T>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}
