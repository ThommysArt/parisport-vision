import { useState } from "react";
import { ScrollView, View, useWindowDimensions } from "react-native";
import { playerTable } from "@vision/model/playerTable";
import type { PlayerRow, Board, RallyGame } from "@vision/model/courtDetail";
import { T, Note, Display, Tap } from "./ui";
import { useTheme } from "./theme";
export function PlayerTable({ players }: { players: PlayerRow[] }) {
  const [by, sort] = useState("");
  const { fontScale } = useWindowDimensions();
  const [expanded, expand] = useState(false);
  const { columns, sorted } = playerTable(players, by);
  const { mint, line, muted, white } = useTheme();
  if (!players.length) return null;
  const preview = sorted.length > 10;
  const rows = preview && !expanded ? sorted.slice(0, 6) : sorted;
  const cell = {
    height: Math.ceil(36 * Math.max(1, fontScale)),
    borderBottomWidth: 1,
    borderBottomColor: line,
    justifyContent: "center" as const,
  };
  return (
    <>
      <View style={{ flexDirection: "row" }}>
        {["Name", "stats"].map((k, i) => {
          const content = (i ? columns : [k]).map((c) => (
            <View
              key={c}
              style={{
                width: i
                  ? Math.max(46, c.length * 8 + 14) * Math.max(1, fontScale)
                  : 125,
              }}
            >
              <Tap
                selected={by === c}
                style={{ ...cell, minHeight: 44 }}
                onPress={() => sort(c === by ? "" : c)}
              >
                <T
                  size={11}
                  color={by === c ? mint : muted}
                  style={{ textAlign: i ? "center" : "left" }}
                >
                  {c}
                  {by === c ? (i ? " ↓" : " ↑") : ""}
                </T>
              </Tap>
              {rows.map((p, j) => (
                <View key={j} style={cell}>
                  {i ? (
                    <T
                      size={12}
                      color={by === c ? mint : white}
                      style={{ textAlign: "center" }}
                    >
                      {p.cells[c] ?? "—"}
                    </T>
                  ) : (
                    <>
                      <T size={12} lines={1}>
                        {p.name}
                      </T>
                      <T size={10} color={muted} lines={1}>
                        {p.role}
                      </T>
                    </>
                  )}
                </View>
              ))}
            </View>
          ));
          return i ? (
            <ScrollView key={k} horizontal style={{ flex: 1 }}>
              {content}
            </ScrollView>
          ) : (
            <View key={k}>{content}</View>
          );
        })}
      </View>
      {preview && (
        <Tap
          expanded={expanded}
          style={{ minHeight: 44, justifyContent: "center" }}
          onPress={() => expand(!expanded)}
        >
          <T color={mint}>
            {expanded
              ? "Show fewer players"
              : "Show all " + sorted.length + " players"}
          </T>
        </Tap>
      )}
    </>
  );
}
export function Tactics({
  boards,
  names,
}: {
  boards: Board[];
  names: string[];
}) {
  const { mint, other, line, muted, s, panel } = useTheme();
  return (
    <>
      {boards.map((b) => (
        <View key={b.title} style={{ gap: 7 }}>
          <Display size={21}>{b.title}</Display>
          <Note>{b.caption}</Note>
          <View style={s.between}>
            {names.map((n, i) => (
              <T
                key={n}
                size={13}
                style={{ flex: 1, textAlign: i ? "right" : "left" }}
                color={i ? other : mint}
              >
                {n}
              </T>
            ))}
          </View>
          {!!b.zones?.length && (
            <View style={s.row}>
              {b.zones.map((z) => (
                <View key={z.label} style={{ flex: 1, gap: 3 }}>
                  {z.values.map((n, i) => (
                    <View
                      key={i}
                      style={{
                        ...s.center,
                        backgroundColor: panel,
                        borderRadius: 6,
                        minHeight: 34,
                        justifyContent: "center",
                        overflow: "hidden",
                      }}
                    >
                      <View
                        style={{
                          position: "absolute",
                          width: "100%",
                          height: "100%",
                          backgroundColor: i ? other : mint,
                          opacity: 0.06 + n * 0.52,
                        }}
                      />
                      <T size={14}>{Math.round(n * 100)}%</T>
                    </View>
                  ))}
                  <T size={10} color={muted} style={{ textAlign: "center" }}>
                    {z.label}
                  </T>
                </View>
              ))}
            </View>
          )}
          {b.metrics.map((m, i) => (
            <View
              key={i}
              style={{
                ...s.between,
                borderBottomWidth: 1,
                borderBottomColor: line,
                paddingVertical: 4,
              }}
            >
              <T size={12} style={{ flex: 1 }}>
                {m.values[0]}
              </T>
              <T
                size={12}
                color={muted}
                style={{ flex: 1.24, textAlign: "center" }}
              >
                {m.label}
              </T>
              <T size={12} style={{ flex: 1, textAlign: "right" }}>
                {m.values[1]}
              </T>
            </View>
          ))}
        </View>
      ))}
    </>
  );
}
export function PointLog({ games }: { games: RallyGame[] }) {
  const [open, show] = useState(0);
  const { s, mint, line } = useTheme();
  return (
    <View>
      <Note>
        Tap a game for server, placement and finish. BP marks a break point.
      </Note>
      {games.map((g, i) => (
        <View key={i}>
          <Tap
            style={{
              ...s.between,
              minHeight: 44,
              borderBottomWidth: 1,
              borderBottomColor: line,
            }}
            expanded={open === i}
            onPress={() => show(i === open ? -1 : i)}
          >
            <T size={12} color={mint}>
              {g.label}
            </T>
            <T size={12} style={{ flex: 1, textAlign: "right" }}>
              {g.heading}
            </T>
            <T>{open === i ? "−" : "+"}</T>
          </Tap>
          {open === i &&
            g.points.map((p, j) => (
              <View key={j} style={{ paddingVertical: 5 }}>
                <Note>
                  {j + 1} · {p}
                </Note>
              </View>
            ))}
        </View>
      ))}
    </View>
  );
}
