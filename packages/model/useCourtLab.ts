import { useState, useMemo } from "react";
import { opponents, hypothetical } from "./courtDetail.ts";
export function useCourtLab(basketball: boolean) {
  const [women, tour] = useState(0),
    [best, format] = useState(0);
  const league = basketball ? "NBA" : women ? "WTA" : "ATP";
  const options = useMemo(() => opponents(league), [league]);
  const [ids, set] = useState<string[]>([]);
  const selected = ids.length ? ids : options.slice(0, 2).map((p) => p.id);
  const sides = selected.map((id) => options.find((x) => x.id === id)!);
  return {
    options,
    labels: basketball ? ["Home", "Away"] : ["Player 1", "Player 2"],
    sides,
    women,
    tour: (n: number) => {
      tour(n);
      set([]);
      format(0);
    },
    best,
    format,
    choose: (i: number, id: string) =>
      set(selected.map((v, j) => (j === i ? id : v))),
    swap: () => set([...selected].reverse()),
    run: () => hypothetical(league, sides, best ? 5 : 3),
  };
}
