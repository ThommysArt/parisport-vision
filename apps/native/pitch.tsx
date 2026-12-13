import { View, StyleSheet } from "react-native";
import Svg, { Path, Circle } from "react-native-svg";
import { formationRows } from "@vision/model/formation";
import type { Athlete } from "@vision/model/review";
import { Display, T, Tap } from "./ui";
import { useTheme } from "./theme";
import { useState } from "react";
import { Ionicons } from "@expo/vector-icons";

export function Pitch({
  xi,
  confirmed,
}: {
  xi: Athlete[];
  confirmed: boolean;
}) {
  const rows = formationRows(xi);
  const { s, mint } = useTheme();
  const [chosen, set] = useState("");
  const current = xi.find((p) => p.name === chosen);
  if (!rows.length) return null;
  return (
    <View style={s.box}>
      <View style={s.between}>
        <Display size={26}>Tactics</Display>
        <T size={12} color={mint}>
          {confirmed ? "Confirmed XI" : "Projected XI"} · by role
        </T>
      </View>
      <View
        style={{
          backgroundColor: "#10120F",
          borderRadius: 22,
          paddingVertical: 20,
          borderWidth: 1,
          borderColor: "#393C34",
          gap: 21,
        }}
      >
        <Svg
          style={StyleSheet.absoluteFill}
          height="100%"
          width="100%"
          preserveAspectRatio="none"
          viewBox="0 0 300 380"
          fill="none"
          stroke="#363A2F"
        >
          <Path d="M0 190H300 M72 0V58H228V0 M72 380V322H228V380 M111 0V22H189V0 M111 380V358H189V380 M126 58Q150 85 174 58 M126 322Q150 295 174 322" />
          <Circle cx={150} cy={190} r={39} />
          <Circle cx={150} cy={190} r={2} fill="#44493B" />
        </Svg>
        {rows.map((row, i) => (
          <View
            key={i}
            style={{ flexDirection: "row", justifyContent: "space-evenly" }}
          >
            {row.map((p) => (
              <Tap
                key={p.name}
                label={p.name}
                selected={chosen === p.name}
                onPress={() => set(chosen === p.name ? "" : p.name)}
                style={{
                  alignItems: "center",
                  gap: 4,
                  width: (100 / Math.max(3, row.length) + "%") as `${number}%`,
                }}
              >
                <Ionicons
                  name="shirt"
                  size={29}
                  color={
                    chosen === p.name || p.position === "G"
                      ? "white"
                      : "#BCFF00"
                  }
                />
                <T lines={1} size={10} color="#fff">
                  {p.name.split(" ").at(-1)}
                </T>
              </Tap>
            ))}
          </View>
        ))}
      </View>
      {current && (
        <T size={13}>
          {current.name} · {current.position} · {current.starts} starts ·{" "}
          {current.goals} goals
        </T>
      )}
    </View>
  );
}
