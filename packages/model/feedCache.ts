// Feed bodies are immutable strings. Each consumer parses its own copy.
export type Entry = { url: string; until: number; text: string };
type Store = {
  read: (url: string) => Promise<Entry | undefined>;
  write: (entry: Entry) => Promise<void>;
  clear: () => Promise<void>;
};
const HOUR = 3600000;
const scoreboardRetention = 7 * 24 * HOUR;
const courtScoreboard =
  /\/sports\/(basketball\/nba|tennis\/(atp|wta))\/scoreboard\?/;
const memory = new Map<string, Entry>();
let bytes = 0,
  generation = 0;
type FeedResult = { text: string; stale: boolean };
const pending = new Map<string, Promise<FeedResult>>();
const cooldown = new Map<string, number>();
let store: Store | undefined;
export function configureFeeds(adapter: Store) {
  store = adapter;
}
export async function clearFeeds() {
  generation++;
  memory.clear();
  pending.clear();
  cooldown.clear();
  bytes = 0;
  await store?.clear().catch(() => {});
}
function remember(item: Entry) {
  const old = memory.get(item.url);
  bytes += item.text.length - (old?.text.length || 0);
  memory.delete(item.url);
  memory.set(item.url, item);
  while (bytes > 16 * 1024 * 1024) {
    const first = memory.values().next().value!;
    bytes -= first.text.length;
    memory.delete(first.url);
  }
}
export function lifetime(url: string, data: any, now: number) {
  if (url.includes("/scoreboard?")) {
    if (!Array.isArray(data?.events)) return 0;
    let ttl = HOUR;
    for (const e of data.events) {
      const competitions = e.competitions ??
        e.groupings?.flatMap((g: any) => g.competitions ?? []) ?? [e];
      for (const c of competitions) {
        const status = c.status?.type ?? e.status?.type;
        if (status?.state === "in") return 20000;
        if (status?.state === "pre" && c.timeValid !== false) {
          const delta = Date.parse(c.date ?? e.date) - now;
          if (delta > 0) ttl = Math.min(ttl, delta);
          else if (delta >= -6 * HOUR) ttl = Math.min(ttl, 20000);
        }
      }
    }
    return ttl;
  }
  if (url.includes("/summary?")) {
    const event = data.header?.competitions?.[0];
    if (event?.status?.type?.completed) return 7 * 24 * HOUR;
    if (event?.status?.type?.state === "pre")
      return Math.max(0, Math.min(3 * 60000, Date.parse(event.date) - now));
    return 0;
  }
  if (url.includes("/rankings"))
    return Array.isArray(data?.rankings) ? 12 * HOUR : 0;
  if (url.includes("/injuries"))
    return Array.isArray(data?.injuries) ? 15 * 60000 : 0;
  if (url.includes("/news"))
    return Array.isArray(data?.articles) ? 30 * 60000 : 0;
  return HOUR;
}
async function readEntry(url: string) {
  const hit =
    memory.get(url) ?? (await store?.read(url).catch(() => undefined));
  if (hit?.url === url) return hit;
}
async function load(url: string, revision: number): Promise<FeedResult> {
  const hit = await readEntry(url);
  const now = Date.now();
  if (revision === generation && hit && hit.until > now) {
    remember(hit);
    return { text: hit.text, stale: false };
  }
  const retain = courtScoreboard.test(url);
  const host = url.split("/")[2];
  const controller = new AbortController(),
    timer = setTimeout(() => controller.abort(), 17000);
  try {
    if ((cooldown.get(host) ?? 0) > now)
      throw Error("Feed temporarily rate limited");
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) {
      if (response.status === 429) {
        const header = response.headers?.get("retry-after");
        const seconds = Number(header);
        cooldown.set(
          host,
          now +
            (seconds > 0
              ? seconds * 1000
              : Math.max(60000, (Date.parse(header ?? "") || now) - now)),
        );
      }
      throw Error("Feed error " + response.status);
    }
    const text = await response.text();
    const data = JSON.parse(text);
    if (!data || data.error || data.errors?.length) throw Error("Invalid feed");
    if (retain && !Array.isArray(data.events))
      throw Error("Missing scoreboard");
    const received = Date.now();
    const ttl = lifetime(url, data, received);
    if (ttl > 0 && revision === generation) {
      const item = { url, until: received + ttl, text };
      remember(item);
      if (retain || ttl >= 60000) void store?.write(item).catch(() => {});
    }
    return { text, stale: false };
  } catch (error) {
    if (
      retain &&
      hit &&
      revision === generation &&
      hit.until + scoreboardRetention > Date.now()
    ) {
      remember(hit);
      return { text: hit.text, stale: true };
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
function feed(url: string, signal?: AbortSignal): Promise<FeedResult> {
  if (signal?.aborted) return Promise.reject(Error("Canceled"));
  let task = pending.get(url);
  if (!task) {
    const next = load(url, generation).finally(() => {
      if (pending.get(url) === next) pending.delete(url);
    });
    pending.set(url, next);
    task = next;
  }
  if (!signal) return task;
  // A shared fetch can still be needed by another tab or match.
  return new Promise((resolve, reject) => {
    const cancel = () => reject(Error("Canceled"));
    signal.addEventListener("abort", cancel, { once: true });
    task
      .then(resolve, reject)
      .finally(() => signal.removeEventListener("abort", cancel));
  });
}
export async function feedText(url: string, signal?: AbortSignal) {
  return (await feed(url, signal)).text;
}
export async function feedJson(url: string, signal?: AbortSignal) {
  return JSON.parse(await feedText(url, signal));
}
export async function boardJson(
  url: string,
  signal: AbortSignal,
  cachedOnly: boolean,
) {
  if (!cachedOnly) {
    const { text, stale } = await feed(url, signal);
    return { data: JSON.parse(text), stale };
  }
  const revision = generation;
  const hit = await readEntry(url);
  const now = Date.now();
  const retention = courtScoreboard.test(url) ? scoreboardRetention : 0;
  if (
    signal.aborted ||
    revision !== generation ||
    !hit ||
    hit.until + retention <= now
  )
    throw Error("No cached feed");
  return { data: JSON.parse(hit.text), stale: hit.until <= now };
}
const bucket = "pv-feeds-v1";
export function useBrowserFeeds() {
  if (typeof caches === "undefined") return;
  configureFeeds({
    async read(url) {
      const cache = await caches.open(bucket);
      const response = await cache.match(url);
      if (!response) return;
      const until = Number(response.headers.get("x-pv-expiry"));
      return { url, until, text: await response.text() };
    },
    async write({ url, until, text }) {
      const cache = await caches.open(bucket);
      await cache.put(
        url,
        new Response(text, { headers: { "x-pv-expiry": String(until) } }),
      );
      const keys = await cache.keys();
      await Promise.all(
        keys
          .slice(0, Math.max(0, keys.length - 100))
          .map((k) => cache.delete(k)),
      );
    },
    async clear() {
      await caches.delete(bucket);
    },
  });
}
