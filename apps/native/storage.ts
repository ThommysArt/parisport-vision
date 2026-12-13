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
async function writeNow(key: string, data: unknown) {
  if (Platform.OS === "web") {
    localStorage.setItem(key, JSON.stringify(data));
    return;
  }
  const path = fs.documentDirectory + key;
  const times = await Promise.all(
    [0, 1].map(async (i) => {
      try {
        return Number(JSON.parse(await fs.readAsStringAsync(path + i)).at) || 0;
      } catch {
        return 0;
      }
    }),
  );
  await fs.writeAsStringAsync(
    path + (times[0] <= times[1] ? 0 : 1),
    JSON.stringify({
      at: Math.max(Date.now(), ...times.map((n) => n + 1)),
      data,
    }),
  );
}

let pending = Promise.resolve();
function sequence(work: () => Promise<void>) {
  const job = pending.then(work);
  pending = job.catch(() => {});
  return job;
}
export function write(key: string, data: unknown) {
  return sequence(() => writeNow(key, data));
}
export function remove(key: string) {
  return sequence(async () => {
    if (Platform.OS === "web") {
      localStorage.removeItem(key);
      return;
    }
    await Promise.all(
      [0, 1].map((i) =>
        fs.deleteAsync(fs.documentDirectory + key + i, { idempotent: true }),
      ),
    );
  });
}
export async function usage(key: string) {
  await pending;
  if (Platform.OS === "web")
    return (localStorage.getItem(key)?.length ?? 0) * 2;
  const bytes = await Promise.all(
    [0, 1].map(async (i) => {
      const f = await fs.getInfoAsync(fs.documentDirectory + key + i);
      return f.exists ? f.size : 0;
    }),
  );
  return bytes[0] + bytes[1];
}
