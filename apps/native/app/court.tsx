import { useLocalSearchParams, useRouter } from "expo-router";
import { useMemo } from "react";
import type { Game } from "@vision/model/courts";
import { CourtPage } from "../courts";
import { Page } from "../shell";
import { Back, Note } from "../ui";
export default function Court() {
  const { game } = useLocalSearchParams<{ game: string }>();
  const router = useRouter();
  const match = useMemo(() => {
    try {
      const g = JSON.parse(game) as Game;
      if (
        Array.isArray(g?.sides) &&
        g.sides.length === 2 &&
        g.sides.every(
          (s) =>
            typeof s?.name === "string" &&
            Array.isArray(s.periods) &&
            s.periods.every(Number.isFinite),
        ) &&
        typeof g.title === "string" &&
        Number.isFinite(Date.parse(g.at)) &&
        g.sport === (g.tour === "NBA" ? "Basketball" : "Tennis") &&
        typeof g.id === "string" &&
        ["NBA", "WTA", "ATP"].includes(g.tour) &&
        g.id
      )
        return g;
    } catch {}
  }, [game]);
  if (!match)
    return (
      <Page>
        <Back title="Match" onPress={() => router.replace("/")} />
        <Note>Match unavailable</Note>
      </Page>
    );
  return <CourtPage key={match.id} game={match} />;
}
