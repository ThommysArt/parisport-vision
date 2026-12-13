export const newsSlugs: Record<string, string> = {
  E0: "eng.1",
  E1: "eng.2",
  D1: "ger.1",
  I1: "ita.1",
  F1: "fra.1",
  N1: "ned.1",
  B1: "bel.1",
  P1: "por.1",
  T1: "tur.1",
  SC0: "sco.1",
  SP1: "esp.1",
  INT: "fifa.world",
  CLUB: "uefa.champions",
};
export type Report = {
  id: string;
  published: string;
  observed: number;
  title: string;
  url: string;
  teams: string[];
  topic: string;
};
const topics = [
  [
    "Coach change",
    /\b(sacked|dismissed|appointed|resigns?|steps down|part ways|new (head coach|manager)|takes charge)\b/i,
  ],
  [
    "Availability",
    /\b(injury|injured|injuries|suspension|ruled out|returns? to training|banned|fitness)\b/i,
  ],
  [
    "Squad changes",
    /\b(signs|transfer|deal agreed|departure|on loan|contract)\b/i,
  ],
  [
    "Club developments",
    /\b(protest|points deduction|fine|financial|administration|resignation|dispute|strike|walkout|takeover)\b/i,
  ],
  [
    "Squad workload",
    /\b(fatigue|exhausted|rotation|rotate|rested|congestion)\b/i,
  ],
] as const;
export function news(payload: any, now: number) {
  const out: Report[] = [];
  for (const a of payload?.articles ?? []) {
    const date = Date.parse(a.published),
      url = a.links?.web?.href;
    if (
      !a.id ||
      !Number.isFinite(date) ||
      date > now ||
      now - date > 14 * 86400000 ||
      typeof a.headline !== "string" ||
      !/^https:\/\/(?:www\.)?espn\.com\//.test(url)
    )
      continue;
    const teams = (a.categories ?? [])
      .filter((c: any) => c.type === "team" && c.teamId)
      .map((c: any) => String(c.teamId));
    const topic = topics.find(([, re]) => re.test(a.headline))?.[0];
    if (topic && teams.length)
      out.push({
        id: String(a.id),
        published: a.published,
        observed: now,
        teams,
        topic,
        title: a.headline,
        url,
      });
  }
  return out;
}
