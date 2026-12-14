import {analyze, scenarios,surfaces} from "./courtModel.ts";
import {history,scout,type Report,asOf} from "./courtSources.ts";
import { useEffect, useState, useMemo } from "react";
import {
  type CourtSport,
  type Library,
  type Game,
  dateKey,
  gameDay,
  dayRange,
  schedule,
  toggleSaved,
  pickWinner, pickEvent,
  upcoming,
  describe,
} from "./courts.ts";

export const filters = ["Schedule", "Results", "Saved"];
export function useCourts(
  sport: CourtSport,
  library: Library,
  save: (next: Library) => void,
  refresh = 0,
) {
  const [now, tick] = useState(Date.now);
  const [retry, reload] = useState(0);
  const [filter, setFilter] = useState(0);
  const [date, setDate] = useState("");
  const [query, search] = useState("");
  const [open, expand] = useState("");
  const [feed, setFeed] = useState<{
    games: Game[];
    warning: string;
    loading: boolean;
  }>({ games: [], warning: "", loading: true });
  const today = dateKey(new Date(now));
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    setFeed((prev) => ({ ...prev, loading: true, warning: "" }));
    schedule(sport, today, controller.signal).then((result) => {
      if (!controller.signal.aborted) setFeed({ ...result, loading: false });
    });
    return () => controller.abort();
  }, [today, retry, sport, refresh]);
  const index = new Map(feed.games.map((g) => [g.id, g]));
  const saved = Object.values(library.saved)
    .filter((g) => g.sport === sport)
    .map((g) => index.get(g.id) ?? g);
  const list =
    filter === 2
      ? saved
      : feed.games.filter((g) =>
          filter === 1 ? g.state === "final" : g.state !== "final",
        );
  const days =
    filter === 2 ? [...new Set(saved.map(gameDay))].sort() : dayRange(today);
  const selected = days.includes(date) ? date : "";
  const games = list.filter(
    (g) =>
      (!selected || gameDay(g) === selected) &&
      [g.title, ...g.sides.map((p) => p.name)]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  if (filter === 1) games.reverse();
  const selectedGame=index.get(open);
  const [report,setReport]=useState<{game:Game;data:Report}>();
  const [section,changeSection]=useState(0);
  const [scenario,simulate]=useState(0);
  const active=selectedGame&&upcoming(selectedGame,now)?selectedGame:undefined;
  useEffect(()=>{
    if(!active||active.tour!=="NBA")return;
    const controller=new AbortController();
    scout(active,history(active,feed.games,Date.now()),controller.signal).then(data=>{
      if(!controller.signal.aborted)setReport({game:active,data})
    });
    return ()=>controller.abort()
  },[active,feed.games]);
  const scouting=active&&report?.game===active?report.data:undefined;
  const analysis=useMemo(()=>active?analyze(active,feed.games,Date.now(),scenario,scouting,1200):undefined,[active,feed.games,scenario,scouting]);
  function details(g: Game) {
    const snapshot = !index.has(g.id);
    const fallback=describe(g,feed.games,now);
    const prediction=analysis?.wins.length?analysis:undefined;
    return {
      ...fallback,
      analysis,section,changeSection,scenario,simulate,asOf,
      loadingPlayers:active?.tour==="NBA"&&!scouting,
      sections:["Overview","Stats","Events","Simulate"],
      options:g.tour==="NBA"?scenarios:surfaces,
      percent:prediction?prediction.wins.map(v=>Math.round(v*100)):fallback.percent,
      explanation:prediction?prediction.trials+" simulations · Experimental · Central 80% ranges · Data through "+asOf:fallback.explanation,
      event:(label:string)=>save(pickEvent(library,g,label)),
      selectedEvent:library.picks[g.id]?.market?library.picks[g.id].winner:undefined,
      snapshot,
      canPick: !snapshot && !feed.loading && upcoming(g, now),
      winner: library.picks[g.id]?.winner,
      pick: (name: string) => save(pickWinner(library, g, name)),
    };
  }
  return {
    ...feed,
    games,
    now,
    days,
    date: selected,
    setDate,
    query,
    search,
    open,
    expand:(id:string)=>{simulate(0);changeSection(0);expand(id)},
    filter,
    change: (i: number) => {
      setFilter(i);
      setDate("");
      expand("");
    },
    retry: () => reload((n) => n + 1),
    details,
    saved: (g: Game) => !!library.saved[g.id],
    toggle: (g: Game) => save(toggleSaved(library, g)),
    empty:
      filter === 2
        ? "No saved matches for this selection."
        : filter === 1
          ? "No completed matches for this selection."
          : "No fixtures for this selection. Check results or try another date.",
  };
}
