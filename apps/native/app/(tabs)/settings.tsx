import { useTheme } from "../../theme";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Page } from "../../shell";
import { T, Note, Tap } from "../../ui";
import {
  preferences,
  storageUsage,
  clean,
  asOf,
  pack,
  useVision,
  type Cleanup,
} from "../../data";
const actions = [
  [
    "cache",
    "Restore bundled data",
    "cloud-offline-outline",
    "Replace downloaded results, lineups, schedules and local ratings with the release snapshot. Keep history and saved matches.",
  ],
  [
    "history",
    "Clear history",
    "time-outline",
    "Remove local training reports and before-kickoff forecasts. Keep the release benchmark and current ratings.",
  ],
  [
    "scenarios",
    "Clear squad edits",
    "people-outline",
    "Remove every manual availability change and recalculate affected forecasts.",
  ],
  [
    "all",
    "Reset app",
    "trash-outline",
    "Erase saved matches, edits, downloads, training history and forecasts. Restore the bundled model.",
  ],
] as const;
function size(n: number) {
  return n > 1048576
    ? (n / 1048576).toFixed(2) + " MB"
    : Math.ceil(n / 1024) + " KB";
}
export default function Settings() {
  const { bg, white, mint, muted, line, danger, other, s } = useTheme();
  const { data, prefs, ready, status, warning, revision } = useVision();
  const [bytes, set] = useState<number[]>(),
    [choice, choose] = useState<Cleanup>(),
    [message, notify] = useState("");
  useEffect(() => {
    let active = true;
    storageUsage()
      .then((n) => {
        if (active) set(n);
      })
      .catch(() => notify("Storage size unavailable."));
    return () => {
      active = false;
    };
  }, [data, prefs, revision, status]);
  const total = (bytes?.[0] ?? 0) + (bytes?.[1] ?? 0);
  return (
    <Page title="Settings">
      <View style={s.box}>
        <T size={18} w={8}>
          Appearance
        </T>
        <View style={s.row}>
          {(["system", "light", "dark"] as const).map((mode) => {
            const active = mode === (prefs.mode ?? "dark");
            return (
              <Tap
                key={mode}
                selected={active}
                onPress={() => preferences({ mode })}
                style={{
                  flex: 1,
                  borderRadius: 24,
                  alignItems: "center",
                  paddingVertical: 12,
                  backgroundColor: active ? mint : line,
                }}
              >
                <T color={active ? bg : white}>
                  {mode[0].toUpperCase() + mode.slice(1)}
                </T>
              </Tap>
            );
          })}
        </View>
        <Tap
          style={s.row}
          selected={!!prefs.material}
          onPress={() => preferences({ material: !prefs.material })}
        >
          <Ionicons
            size={22}
            color={mint}
            name={prefs.material ? "checkbox" : "square-outline"}
          />
          <T>Material 3 Expressive</T>
        </Tap>
        <Note>
          Use Android 12+ system colors and rounder cards. Other devices use a
          Material palette.
        </Note>
      </View>
      <View style={s.box}>
        <T style={s.eyebrow} color={mint}>
          Local storage
        </T>
        <T w={8} size={36}>
          {bytes ? size(total) : "Measuring…"}
        </T>
        <View
          style={{
            height: 8,
            backgroundColor: line,
            borderRadius: 6,
            overflow: "hidden",
            flexDirection: "row",
          }}
        >
          {!!total &&
            bytes?.map((b, i) => (
              <View
                key={i}
                style={{ flex: b, backgroundColor: i ? other : mint }}
              />
            ))}
        </View>
        {["Model updates & history", "Saved matches & edits"].map((key, i) => (
          <View key={key} style={s.between}>
            <T color={i ? other : mint}>{key}</T>
            <T>{bytes ? size(bytes[i]) : "—"}</T>
          </View>
        ))}
        <Note>
          App-managed files only. The bundled database, app code and system
          image cache are excluded. Web sizes are estimates.
        </Note>
      </View>
      <View style={s.box}>
        <T w={8} size={18}>
          Offline database
        </T>
        {[
          "Results since January 2016",
          "Recent team sheets",
          "Saved matches",
          "Manual edits",
          "Frozen forecasts",
        ].map((name, i) => (
          <View key={name} style={s.between}>
            <T color={muted}>{name}</T>
            <T>
              {[
                Object.values(data.results).reduce((a, r) => a + r.length, 0),
                pack.summaries * 2,
                prefs.favorites.length +
                  Object.keys(prefs.courts?.saved ?? {}).length,
                Object.values(prefs.changes).flat().length,
                data.audit.length,
              ][i].toLocaleString()}
            </T>
          </View>
        ))}
        <Note>Release {asOf} · v0.4.0</Note>
      </View>
      <T size={20} w={8}>
        Manage data
      </T>
      {actions.map(([key, title, icon, detail]) => (
        <View key={key} style={s.box}>
          <Tap
            disabled={!ready || !!status}
            onPress={() => {
              choose(choice === key ? undefined : key);
              notify("");
            }}
            style={s.row}
          >
            <Ionicons
              name={icon}
              size={21}
              color={key === "all" ? danger : mint}
            />
            <T
              w={7}
              style={{ flex: 1 }}
              color={key === "all" ? danger : undefined}
            >
              {title}
            </T>
            <Ionicons
              name={choice === key ? "chevron-up" : "chevron-down"}
              size={16}
              color={muted}
            />
          </Tap>
          {choice === key && (
            <>
              <Note>{detail} This cannot be undone.</Note>
              <View style={s.row}>
                <Tap
                  style={{
                    flex: 1,
                    padding: 12,
                    alignItems: "center",
                    backgroundColor: line,
                    borderRadius: 10,
                  }}
                  onPress={() => choose(undefined)}
                >
                  <T>Cancel</T>
                </Tap>
                <Tap
                  disabled={!!status}
                  style={{
                    flex: 1,
                    padding: 12,
                    alignItems: "center",
                    backgroundColor: danger,
                    borderRadius: 10,
                  }}
                  onPress={async () => {
                    const ok = await clean(key);
                    choose(undefined);
                    notify(
                      ok
                        ? "Done · " + title
                        : "Could not finish. Check storage and try again.",
                    );
                  }}
                >
                  <T color={bg} w={8}>
                    Confirm
                  </T>
                </Tap>
              </View>
            </>
          )}
        </View>
      ))}
      {!!(message || warning) && <Note>{message || warning}</Note>}
    </Page>
  );
}
