import { Platform } from "react-native";
import * as fs from "expo-file-system/legacy";
import { configureFeeds, useBrowserFeeds } from "@vision/model/feedCache";

const base = fs.cacheDirectory + "vision-feeds/";
function file(url: string) {
  let value = 0;
  for (let i = 0; i < url.length; i++)
    value = (Math.imul(value, 31) + url.charCodeAt(i)) | 0;
  return base + value + ".json";
}
let queue = Promise.resolve();
function serialize(work: () => Promise<void>) {
  queue = queue.then(work).catch(() => {});
  return queue;
}
let writes = 0;
if (Platform.OS === "web") useBrowserFeeds();
else if (fs.cacheDirectory)
  configureFeeds({
    async read(url) {
      const path = file(url);
      if (!(await fs.getInfoAsync(path)).exists) return;
      return JSON.parse(await fs.readAsStringAsync(path));
    },
    write(entry) {
      return serialize(async () => {
        await fs.makeDirectoryAsync(base, { intermediates: true });
        const path = file(entry.url);
        await fs.writeAsStringAsync(path, JSON.stringify(entry));
        if (writes++ % 12) return;
        const files = await fs.readDirectoryAsync(base);
        const rows = await Promise.all(
          files.map(async (name) => ({
            name,
            info: await fs.getInfoAsync(base + name),
          })),
        );
        rows.sort(
          (a, b) =>
            (b.info.exists ? b.info.modificationTime : 0) -
            (a.info.exists ? a.info.modificationTime : 0),
        );
        let bytes = 0;
        for (const { info, name } of rows)
          if (info.exists && (bytes += info.size) > 64 * 1024 * 1024)
            await fs.deleteAsync(base + name, { idempotent: true });
      });
    },
    clear() {
      return serialize(() => fs.deleteAsync(base, { idempotent: true }));
    },
  });
