import { useTheme } from "./theme";
import { Reveal } from "./motion";
import { useState } from "react";
import { View, TextInput } from "react-native";
import { type Absence, type adjusted, sameName } from "@vision/model/context";
import { day, preferences, useVision } from "./data";
import { T, Note, Tap } from "./ui";
const reasons = [
  "Injury",
  "Suspension",
  "International duty",
  "Other absence",
  "Available",
];
export function TeamNews({
  sides,
  matchKey,
}: {
  sides: ReturnType<typeof adjusted>["sides"];
  matchKey: string;
}) {
  const { bg, white, mint, muted, danger, s } = useTheme();
  const { prefs } = useVision();
  const [side, select] = useState(0),
    [name, edit] = useState(""),
    [reason, pick] = useState(reasons[0]),
    [defender, setDefender] = useState(false);
  const changes = prefs.changes[matchKey] || [];
  const save = (value: Absence[]) =>
    preferences({ changes: { ...prefs.changes, [matchKey]: value } });
  const [expanded, toggle] = useState(false);
  const current = sides[side];
  return (
    <View style={s.box}>
      <View style={s.between}>
        <T size={19} w={8}>
          Team news & form
        </T>
        <Tap
          expanded={expanded}
          style={{ minHeight: 44, justifyContent: "center" }}
          onPress={() => toggle(!expanded)}
        >
          <T color={mint}>{expanded ? "Done" : "Edit squad"}</T>
        </Tap>
      </View>
      <View style={s.row}>
        {sides.map(({ team }, i) => (
          <Tap
            key={team}
            selected={i === side}
            onPress={() => {
              select(i);
              edit("");
            }}
            style={{
              flex: 1,
              minHeight: 44,
              justifyContent: "center",
              alignItems: "center",
              borderRadius: 18,
              backgroundColor: side === i ? mint : bg,
            }}
          >
            <T color={side === i ? bg : white} lines={1}>
              {team}
            </T>
          </Tap>
        ))}
      </View>
      {expanded && (
        <Reveal style={{ gap: 12 }}>
          <T w={8}>Match-specific override</T>
          <TextInput
            value={name}
            onChangeText={edit}
            placeholder="Player name"
            placeholderTextColor={muted}
            style={{
              color: white,
              padding: 13,
              backgroundColor: bg,
              borderRadius: 14,
            }}
          />
          <View style={{ ...s.row, flexWrap: "wrap" }}>
            {reasons.map((r) => (
              <Tap
                key={r}
                selected={reason === r}
                onPress={() => pick(r)}
                style={{
                  backgroundColor: reason === r ? mint : bg,
                  paddingHorizontal: 10,
                  minHeight: 44,
                  justifyContent: "center",
                  borderRadius: 14,
                }}
              >
                <T color={reason === r ? bg : white} size={12}>
                  {r}
                </T>
              </Tap>
            ))}
          </View>
          {reason !== "Available" && (
            <Tap
              selected={defender}
              style={{ minHeight: 44, justifyContent: "center" }}
              onPress={() => setDefender(!defender)}
            >
              <T color={mint}>{defender ? "☑" : "☐"} Defender or goalkeeper</T>
            </Tap>
          )}
          <Tap
            disabled={!name.trim()}
            onPress={() => {
              if (!name.trim()) return;
              save([
                ...changes.filter(
                  (c) =>
                    c.team !== current.team || !sameName(c.name, name.trim()),
                ),
                {
                  team: current.team,
                  name: name.trim(),
                  defender,
                  reason,
                  available: reason === "Available",
                },
              ]);
              edit("");
            }}
            style={{
              backgroundColor: bg,
              padding: 13,
              alignItems: "center",
              borderRadius: 15,
            }}
          >
            <T color={name.trim() ? mint : muted}>Apply to forecast</T>
          </Tap>
          {changes
            .filter((c) => c.team === current.team)
            .map((c) => (
              <Tap
                key={c.name}
                onPress={() => save(changes.filter((x) => x !== c))}
              >
                <T color={danger}>Remove override · {c.name}</T>
              </Tap>
            ))}
        </Reveal>
      )}
      <Reveal key={side} kind="slide" style={{ gap: 12 }}>
        {!!current.recent.length && (
          <View style={{ gap: 6 }}>
            <T color={muted} size={12}>
              Latest first
            </T>
            {current.recent.slice(0, 5).map((g) => {
              const i = Number(g.away === current.team);
              const d = g.score![i] - g.score![1 - i];
              return (
                <View
                  key={g.id}
                  style={{
                    ...s.row,
                    backgroundColor: bg,
                    borderRadius: 8,
                    paddingHorizontal: 9,
                    paddingVertical: 6,
                  }}
                >
                  <T
                    size={12}
                    w={8}
                    color={d > 0 ? mint : d < 0 ? danger : muted}
                  >
                    {d > 0 ? "W" : d < 0 ? "L" : "D"}
                  </T>
                  <T size={12} style={{ flex: 1 }}>
                    {i ? g.home : g.away} · {g.neutral ? "N" : i ? "A" : "H"}
                  </T>
                  <T size={12}>
                    {g.score![i]} – {g.score![1 - i]}
                  </T>
                  <T size={11} color={muted}>
                    {day(g.at)}
                  </T>
                </View>
              );
            })}
          </View>
        )}
        {current.signals.map((sig, i) => (
          <View key={i} style={{ gap: 3 }}>
            <T>{sig.label}</T>
            <Note>{sig.detail}</Note>
          </View>
        ))}
        {!current.signals.length && (
          <Note>
            No extra signals for this match. Missing coverage does not confirm
            availability.
          </Note>
        )}
      </Reveal>
      <Note>
        Context adjustments are estimates. FPL covers the Premier League.
        Transfermarkt reports cover other leagues. News may be incomplete or
        change before kickoff.
      </Note>
    </View>
  );
}
