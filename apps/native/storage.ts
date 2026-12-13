import * as fs from "expo-file-system/legacy";
import { Platform } from "react-native";
// Alternate complete files so an interrupted write leaves one valid generation.
export async function read<T>(key: string): Promise<T | undefined> {
  if (Platform.OS === "web") {
    try {
      return JSON.parse(localStorage.getItem(key) ?? "null") ?? undefined;
    } catch {
      return;
    }
  }
  const records = await Promise.all(
    [0, 1].map(async (slot) => {
      try {
        return JSON.parse(
          await fs.readAsStringAsync(fs.documentDirectory + key + slot),
        ) as { at: number; data: T };
      } catch {
        return undefined;
      }
    }),
  );
  return records.sort((a, b) => (b?.at ?? 0) - (a?.at ?? 0))[0]?.data;
}
export async function write(key: string, data: unknown) {
  if (Platform.OS === "web") {
    localStorage.setItem(key, JSON.stringify(data));
    return;
  }
  const path = fs.documentDirectory + key;
  const times = await Promise.all(
    [0, 1].map(async (i) => {
      const stat = await fs.getInfoAsync(path + i);
      return stat.exists ? stat.modificationTime : 0;
    }),
  );
  await fs.writeAsStringAsync(
    path + (times[0] <= times[1] ? 0 : 1),
    JSON.stringify({ at: Date.now(), data }),
  );
}
