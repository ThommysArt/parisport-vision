import { useEffect, useMemo, useState } from "react";
import {
  CalendarDays,
  ChevronDown,
  GitCompareArrows,
  History as HistoryIcon,
  Home,
  ListOrdered,
  RefreshCw,
  Search,
  Settings as SettingsIcon,
  Star,
  Pin,
  X,
} from "lucide-react";
import { assess } from "@vision/model/slip";
import type { EventGame } from "@vision/model/feeds";
import { loadModel, type ModelData } from "./model";
import {
  setData,
  restoreChecked,
  state,
  notify,
  useStoreVersion,
  getData,
  loadPreferences,
  savePreferences,
  applyTheme,
  refreshFixtures,
  leagueName,
  competitionLabel,
  eligibleGames,
  forecastsFor,
  filteredGames,
  slipModel,
  slipSelection,
  toggleFavorite,
  pinEvent,
  runMatchup,
  matchupForecast,
  ensureLab,
  detailTarget,
  safeForecast,
  enrichGame,
  scheduleDays,
  slipDays,
} from "./store";
import { cn } from "@/lib/utils";
import { pct, number, dayLabel, shortDay, timeLabel, flags, initials } from "./util";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Select, Switch, Tabs } from "./components/ui";
import { MatchDetail } from "./components/MatchDetail";

const nav = [
  { id: "matches", label: "Matches", icon: Home },
  { id: "slip", label: "Slip", icon: ListOrdered },
  { id: "matchup", label: "Matchup", icon: GitCompareArrows },
  { id: "history", label: "History", icon: HistoryIcon },
  { id: "settings", label: "Settings", icon: SettingsIcon },
] as const;

function TeamMark({ name, size = "md" }: { name: string; size?: "sm" | "md" }) {
  return (
    <div className={cn("grid shrink-0 place-items-center rounded-2xl bg-primary/10 font-semibold text-primary", size === "sm" ? "h-9 w-9 text-xs" : "h-12 w-12 text-sm")}>
      {initials(name)}
    </div>
  );
}
function MatchCard({ game, forecast }: { game: EventGame; forecast: any }) {
  const fav = state.favorites.has(game.id);
  const pinned = !!state.pinned[game.id];
  const live = !!game.score;
  const kick = Date.parse(game.at);
  const soon = kick - state.now < 48 * 3600000 && kick > state.now;
  return (
    <Card className="cursor-pointer transition-shadow hover:shadow-md" onClick={() => { state.selected = game.id; state.matchTab = 0; notify(); }}>
      <CardContent className="flex items-center gap-3 p-4">
        <TeamMark name={game.home} size="sm" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate font-medium">{game.home}</span>
            {pinned && <Pin className="h-3 w-3 text-primary" />}
          </div>
          <div className="truncate text-xs text-muted-foreground">{competitionLabel(game)}</div>
          <div className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
            <span>{live ? "FT" : soon ? "Soon" : dayLabel(game.at)} {timeLabel(game.at)}</span>
            {game.weather && <span>· {Math.round(game.weather.temp)}° {game.weather.rain > 0.4 ? "rain" : "dry"}</span>}
          </div>
        </div>
        <div className="text-center">
          {live ? <div className="text-xl font-bold">{game.score![0]}–{game.score![1]}</div> : forecast?.m ? (
            <div className="text-sm font-semibold">{pct(forecast.m.result[0])} / {pct(forecast.m.result[2])}</div>
          ) : <div className="text-xs text-muted-foreground">—</div>}
          <div className="text-[11px] text-muted-foreground">{forecast?.decision ?? ""}</div>
        </div>
        <TeamMark name={game.away} size="sm" />
        <div className="flex flex-col gap-1">
          <Button size="icon" variant="ghost" onClick={(e) => { e.stopPropagation(); toggleFavorite(game.id); }}><Star className={cn("h-4 w-4", fav && "fill-amber-400 text-amber-400")} /></Button>
        </div>
      </CardContent>
    </Card>
  );
}
function Matches() {
  useStoreVersion();
  const data = getData();
  const games = useMemo(() => filteredGames(), [state.query, state.league, state.day, state.mode, state.favorites, state.now]);
  const forecasts = useMemo(() => forecastsFor(games.slice(0, 80)), [games]);
  useEffect(() => {
    for (const g of games.slice(0, 12)) enrichGame(g);
  }, [games]);
  const modes: [typeof state.mode, string][] = [["games", "Fixtures"], ["leagues", "Leagues"], ["warnings", "Warnings"], ["shortlist", "Shortlist"], ["saved", "Saved"]];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="pl-9" placeholder="Search teams or competitions" value={state.query} onChange={(e) => { state.query = e.target.value; notify(); }} />
        </div>
        <Select className="w-40" value={state.league} onChange={(e) => { state.league = e.target.value; notify(); }}>
          <option value="">All leagues</option>
          {data && Object.entries(data.leagues).map(([code, l]) => <option key={code} value={code}>{l.name}</option>)}
        </Select>
        <Select className="w-36" value={state.day} onChange={(e) => { state.day = e.target.value; notify(); }}>
          <option value="">All days</option>
          {scheduleDays().map((d) => <option key={d} value={d}>{shortDay(d)}</option>)}
        </Select>
      </div>
      <Tabs tabs={modes.map((m) => m[1])} value={modes.findIndex((m) => m[0] === state.mode)} onChange={(i) => { state.mode = modes[i][0]; notify(); }} />
      <div className="space-y-2">
        {games.slice(0, 120).map((g) => <MatchCard key={g.id + g.at} game={g} forecast={forecasts.get(g.id)} />)}
        {!games.length && <Card className="p-8 text-center text-muted-foreground">No fixtures match these filters.</Card>}
      </div>
    </div>
  );
}
function Slip() {
  useStoreVersion();
  const model = slipModel();
  const selection = model?.ranked && model.filter ? slipSelection(model.ranked, model.filter) : undefined;
  const report = useMemo(() => selection ? assess(selection.picks) : undefined, [selection?.picks.length, state.slip.chosen]);
  const s = state.slip;
  const set = (patch: Partial<typeof s>) => { Object.assign(s, patch); notify(); };
  return (
    <div className="space-y-4">
      <Card><CardHeader><CardTitle>Slip builder</CardTitle></CardHeader><CardContent className="grid gap-3 sm:grid-cols-3">
        <label className="space-y-1 text-sm"><span>Min odds</span><Input value={s.min} onChange={(e) => set({ min: e.target.value })} /></label>
        <label className="space-y-1 text-sm"><span>Max odds</span><Input value={s.max} onChange={(e) => set({ max: e.target.value })} /></label>
        <label className="space-y-1 text-sm"><span>Selections</span><Input type="number" min={1} value={s.count} onChange={(e) => set({ count: Number(e.target.value) })} /></label>
        <label className="space-y-1 text-sm"><span>From</span><Select value={model?.from ?? ""} onChange={(e) => { s.range = [e.target.value, s.range[1] || e.target.value]; notify(); }}>{model?.days.map((d) => <option key={d} value={d}>{shortDay(d)}</option>)}</Select></label>
        <label className="space-y-1 text-sm"><span>Through</span><Select value={model?.through ?? ""} onChange={(e) => { s.range = [s.range[0] || e.target.value, e.target.value]; notify(); }}>{model?.days.map((d) => <option key={d} value={d}>{shortDay(d)}</option>)}</Select></label>
        <div className="flex items-end"><Switch label="Major teams only" checked={s.major} onChange={(v) => set({ major: v })} /></div>
        <div className="sm:col-span-3"><Button onClick={() => { const { days, from, through } = slipDays(); s.range = [from, through]; s.built = { filter: slipModel()?.settings ?? ({} as any), at: state.now }; s.chosen = undefined; s.attempted = true; notify(); }}>Build slip</Button></div>
      </CardContent></Card>
      {report && (
        <Card className="border-primary/30"><CardContent className="p-4">
          <div className="text-xs text-muted-foreground">Slip assessment</div>
          <div className="text-lg font-semibold">{report.verdict}</div>
          <div className="mt-1 text-sm text-muted-foreground">Combined chance {pct(report.chance)}{report.comparison ? ` · model comparison ${pct(report.comparison)}` : ""}</div>
          {report.repeated.length > 0 && <div className="mt-2 text-sm">Repeated teams: {report.repeated.join(", ")}</div>}
          {report.disputed.length > 0 && <div className="mt-1 text-sm">Model disputes: {report.disputed.length}</div>}
          <div className="mt-2 text-xs text-muted-foreground">Selections are not independent; shared teams and markets can fail together.</div>
        </CardContent></Card>
      )}
      {selection && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold">Ranked picks</h3>
            <Button size="sm" variant="outline" onClick={() => { s.chosen = undefined; notify(); }}>Auto</Button>
          </div>
          {[...selection.pins, ...selection.top].slice(0, 40).map((p: any) => {
            const chosen = selection.chosen.includes(p.game.id);
            const pinned = p.pinned;
            return (
              <Card key={p.game.id + p.label} className={cn(chosen && "border-primary/50")}>
                <CardContent className="flex items-center gap-3 p-3">
                  <input type="checkbox" checked={chosen} onChange={(e) => { s.chosen = e.target.checked ? [...selection.chosen, p.game.id] : selection.chosen.filter((id) => id !== p.game.id); notify(); }} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{p.game.home} vs {p.game.away} · {p.label}</div>
                    <div className="text-xs text-muted-foreground">{pct(p.probability)}{p.alternative != null ? ` vs ${pct(p.alternative)}` : ""}{p.price ? ` · ${p.price.toFixed(2)}` : ""}{p.major ? " · major" : ""}</div>
                  </div>
                  {pinned && <Badge>pinned</Badge>}
                  <Button size="sm" variant="ghost" onClick={() => pinEvent(p.game.id)}>Unpin</Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
      {!s.built && <Card className="p-8 text-center text-muted-foreground">Set odds, dates and count, then build the slip.</Card>}
    </div>
  );
}
function Matchup() {
  useStoreVersion();
  const data = getData();
  const league = data?.leagues[state.custom.league];
  const teams = useMemo(() => Object.keys(league?.teams ?? {}).sort(), [state.custom.league, data]);
  const forecast = matchupForecast();
  return (
    <div className="space-y-4">
      <Card><CardHeader><CardTitle>Custom matchup</CardTitle></CardHeader><CardContent className="grid gap-3 sm:grid-cols-4">
        <Select value={state.custom.league} onChange={(e) => { state.custom.league = e.target.value; state.custom.home = ""; state.custom.away = ""; runMatchup(); notify(); }}>{data && Object.entries(data.leagues).map(([c, l]) => <option key={c} value={c}>{l.name}</option>)}</Select>
        <Select value={state.custom.home} onChange={(e) => { state.custom.home = e.target.value; notify(); }}><option value="">Home team</option>{teams.map((t) => <option key={t}>{t}</option>)}</Select>
        <Select value={state.custom.away} onChange={(e) => { state.custom.away = e.target.value; notify(); }}><option value="">Away team</option>{teams.map((t) => <option key={t}>{t}</option>)}</Select>
        <div className="flex items-center gap-3"><Switch label="Neutral" checked={state.custom.neutral} onChange={(v) => { state.custom.neutral = v; notify(); }} /><Button onClick={runMatchup}>Run</Button></div>
      </CardContent></Card>
      {forecast && state.matchup && (
        <Card><CardContent className="p-4">
          <div className="flex items-center justify-between">
            <div><div className="text-xs text-muted-foreground">{leagueName(state.matchup.league)}</div><div className="text-lg font-semibold">{state.matchup.home} vs {state.matchup.away}</div></div>
            <Button variant="outline" onClick={() => { const t = detailTarget(); if (t) { ensureLab(t); state.selected = ""; state.matchup = state.matchup; notify(); } }}>Open detail</Button>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-2xl bg-muted p-3"><div className="text-xs text-muted-foreground">Home</div><div className="text-xl font-bold">{pct(forecast.m.result[0])}</div></div>
            <div className="rounded-2xl bg-muted p-3"><div className="text-xs text-muted-foreground">Draw</div><div className="text-xl font-bold">{pct(forecast.m.result[1])}</div></div>
            <div className="rounded-2xl bg-muted p-3"><div className="text-xs text-muted-foreground">Away</div><div className="text-xl font-bold">{pct(forecast.m.result[2])}</div></div>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">Custom matchup uses the same adjusted model but is not a priced market.</p>
        </CardContent></Card>
      )}
    </div>
  );
}
function History() {
  useStoreVersion();
  const data = getData();
  const pool = state.historyPool;
  const games = useMemo(() => {
    if (!data) return [];
    return data.context.games.filter((g) => g.score && (pool === "domestic" ? ["E0","SP1","D1","I1","F1","P1","N1","B1","T1","SC0","E1"].includes(g.league) : g.league === pool)).sort((a,b) => b.at.localeCompare(a.at)).slice(0, 80);
  }, [data, pool]);
  return (
    <div className="space-y-4">
      <Tabs tabs={["Domestic", "INT", "CLUB"]} value={pool === "domestic" ? 0 : pool === "INT" ? 1 : 2} onChange={(i) => { state.historyPool = i === 0 ? "domestic" : i === 1 ? "INT" : "CLUB"; notify(); }} />
      <div className="space-y-2">
        {games.map((g) => (
          <Card key={g.id + g.at}>
            <CardContent className="flex items-center gap-3 p-3">
              <div className="w-24 text-xs text-muted-foreground">{dayLabel(g.at)}</div>
              <div className="min-w-0 flex-1"><div className="truncate text-sm font-medium">{g.home} {g.score![0]}–{g.score![1]} {g.away}</div><div className="text-xs text-muted-foreground">{leagueName(g.league)}{g.tournament ? ` · ${g.tournament}` : ""}</div></div>
              {g.goals.length > 0 && <div className="text-xs text-muted-foreground">{g.goals.slice(0, 3).map((x) => x[1]).filter(Boolean).join(", ")}</div>}
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
function Settings() {
  useStoreVersion();
  const data = getData();
  return (
    <div className="space-y-4">
      <Card><CardHeader><CardTitle>Appearance</CardTitle></CardHeader><CardContent className="space-y-3">
        <Select value={state.appearance} onChange={(e) => { state.appearance = e.target.value as any; applyTheme(); notify(); }}><option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option></Select>
        <Switch label="Material styling" checked={state.material} onChange={(v) => { state.material = v; applyTheme(); notify(); }} />
      </CardContent></Card>
      <Card><CardHeader><CardTitle>Data</CardTitle></CardHeader><CardContent className="space-y-3">
        <div className="text-sm text-muted-foreground">Model as of {data?.asOf ?? "—"} · {data ? Object.keys(data.leagues).length : 0} competitions · {data?.trainingRows.toLocaleString() ?? "—"} training rows</div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={refreshFixtures} disabled={state.refreshing}><RefreshCw className={cn("h-4 w-4", state.refreshing && "animate-spin")} /> Refresh fixtures</Button>
          <Button variant="outline" onClick={() => { state.favorites.clear(); state.pinned = {}; state.changes = {}; savePreferences(); notify(); }}>Clear saved & overrides</Button>
        </div>
        {state.status && <p className="text-sm text-muted-foreground">{state.status}</p>}
        {state.warning && <p className="text-sm text-destructive">{state.warning}</p>}
      </CardContent></Card>
      <Card><CardHeader><CardTitle>About</CardTitle></CardHeader><CardContent className="text-sm text-muted-foreground">
        Paris Sport Vision runs the shared football model locally in your browser. Prices are checked within 48 hours where available; pins preserve manual markets. Forecasts are probabilistic and can be wrong.
      </CardContent></Card>
    </div>
  );
}
export default function App() {
  useStoreVersion();
  const data = getData();
  const [ready, setReady] = useState(!!data);
  useEffect(() => {
    loadPreferences();
    applyTheme();
    let alive = true;
    loadModel((message) => { state.status = message; notify(); })
      .then((model) => { if (!alive) return; setData(model as ModelData); restoreChecked(); state.status = "Model ready"; notify(); setReady(true); })
      .catch((e) => { state.warning = String(e); notify(); });
    const timer = setInterval(() => { state.now = Date.now(); notify(); }, 60000);
    return () => { alive = false; clearInterval(timer); };
  }, []);
  const target = detailTarget();
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
          <div>
            <div className="text-lg font-semibold tracking-tight">Paris Sport Vision</div>
            <div className="text-xs text-muted-foreground">Browser model · {data?.asOf ?? "loading"}</div>
          </div>
          <Button size="sm" variant="outline" onClick={refreshFixtures} disabled={state.refreshing}><RefreshCw className={cn("h-4 w-4", state.refreshing && "animate-spin")} /> Refresh</Button>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 pb-28 pt-4">
        {!ready ? (
          <Card className="p-10 text-center"><div className="text-lg font-semibold">Loading model…</div><div className="mt-2 text-sm text-muted-foreground">{state.status || "Preparing data"}</div></Card>
        ) : (
          <>
            {state.view === "matches" && <Matches />}
            {state.view === "slip" && <Slip />}
            {state.view === "matchup" && <Matchup />}
            {state.view === "history" && <History />}
            {state.view === "settings" && <Settings />}
          </>
        )}
      </main>
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/90 backdrop-blur">
        <div className="mx-auto grid max-w-5xl grid-cols-5">
          {nav.map((item) => {
            const Icon = item.icon;
            const active = state.view === item.id;
            return (
              <button key={item.id} onClick={() => { state.view = item.id; notify(); }} className={cn("flex flex-col items-center gap-1 py-2 text-xs", active ? "text-primary" : "text-muted-foreground")}>
                <Icon className="h-5 w-5" />{item.label}
              </button>
            );
          })}
        </div>
      </nav>
      {target && <MatchDetail target={target} />}
    </div>
  );
}
