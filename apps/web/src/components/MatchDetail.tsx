import { useMemo } from "react";
import { X, Pin, Star } from "lucide-react";
import type { EventGame } from "@vision/model/feeds";
import type { Absence } from "@vision/model/context";
import { projection, momentum } from "@vision/model/context";
import { simulate } from "@vision/model/specialists";
import { eventChoices } from "@vision/model/slip";
import {
  state,
  getData,
  notify,
  detailTarget,
  ensureLab,
  runLab,
  updateLab,
  resetLab,
  pinEvent,
  removeAbsence,
  applyAbsence,
  liveFeed,
  freshFor,
  leagueName,
  competitionLabel,
  type DetailTarget,
} from "../store";
import { cn } from "@/lib/utils";
import { pct, number, signed, dayLabel, timeLabel, initials, flags } from "../util";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Select, Tabs } from "./ui";

const marketRows = (r: any) => {
  const m = r?.m;
  if (!m) return [];
  const rows: [string, number][] = [
    ["Home win", m.result[0]],
    ["Draw", m.result[1]],
    ["Away win", m.result[2]],
    ["Over 2.5", m.goals[2]],
    ["Under 2.5", 1 - m.goals[2]],
    ["Both teams score", m.both],
    ["Home clean sheet", m.margin[4] ?? 0],
    ["Away clean sheet", m.margin[0] ?? 0],
  ];
  return rows;
};

function Bar({ value, className }: { value: number; className?: string }) {
  return (
    <div className={cn("h-2 w-full overflow-hidden rounded-full bg-muted", className)}>
      <div className="h-full bg-primary" style={{ width: `${Math.max(0, Math.min(100, value * 100))}%` }} />
    </div>
  );
}
function ProbRow({ label, value, accent }: { label: string; value: number; accent?: boolean }) {
  return (
    <div className="grid grid-cols-[1fr_auto] items-center gap-3 text-sm">
      <span className="truncate">{label}</span>
      <span className={cn("w-12 text-right font-medium tabular-nums", accent && "text-primary")}>{pct(value)}</span>
      <Bar value={value} className="col-span-2" />
    </div>
  );
}
function TeamMark({ name, size = "md" }: { name: string; size?: "sm" | "md" }) {
  return (
    <div className={cn("grid shrink-0 place-items-center rounded-2xl bg-primary/10 font-semibold text-primary", size === "sm" ? "h-9 w-9 text-xs" : "h-12 w-12 text-sm")}>
      {initials(name)}
    </div>
  );
}
function WarningList({ warnings }: { warnings: any[] }) {
  if (!warnings?.length) return <p className="text-sm text-muted-foreground">No warnings.</p>;
  return (
    <div className="space-y-2">
      {warnings.map((w, i) => (
        <div key={i} className="rounded-2xl border p-3">
          <div className="flex items-center gap-2">
            <Badge className={cn(w.level === "High" && "border-destructive/40 text-destructive", w.level === "Watch" && "border-amber-500/40 text-amber-600 dark:text-amber-400", w.level === "Info" && "border-border text-muted-foreground")}>{w.level}</Badge>
            <span className="font-medium">{w.title}</span>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">{w.detail}</p>
        </div>
      ))}
    </div>
  );
}
function TeamNews({ team, changesKey }: { team: string; changesKey: string }) {
  const data = getData();
  const overrides = state.changes[changesKey] ?? [];
  const squads = data?.context.squads[team] ?? [];
  const kick = Date.now();
  const listed = squads.filter((p) => {
    const days = p.date ? (kick - Date.parse(p.date)) / 86400000 : 99;
    return days >= 0 && days < 10 && (p.risk || p.impact > 0.05 || p.form > 2);
  });
  const add = (p: any) => {
    applyAbsence(changesKey, { team, name: p.name, reason: p.news || "Availability uncertain", available: false, defender: p.attack === false });
    notify();
  };
  return (
    <div className="space-y-2">
      <h4 className="text-sm font-semibold">{team} · team news</h4>
      {listed.length === 0 && <p className="text-sm text-muted-foreground">No recent availability signals.</p>}
      {listed.map((p) => (
        <div key={p.name} className="flex items-center justify-between gap-3 rounded-2xl border p-3">
          <div className="min-w-0">
            <div className="truncate text-sm font-medium">{p.name}</div>
            <div className="truncate text-xs text-muted-foreground">{p.news || "Availability uncertain"}{p.risk ? ` · risk ${pct(p.risk)}` : ""}</div>
          </div>
          <Button size="sm" variant="outline" onClick={() => add(p)}>Mark out</Button>
        </div>
      ))}
      {overrides.length > 0 && (
        <div className="space-y-2 pt-2">
          <h5 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Manual overrides</h5>
          {overrides.map((c, i) => (
            <div key={i} className="flex items-center justify-between gap-3 rounded-2xl border border-primary/30 p-3">
              <div className="min-w-0 text-sm">
                <span className="font-medium">{c.name}</span>
                <span className="text-muted-foreground"> · {c.reason}</span>
              </div>
              <Button size="sm" variant="ghost" onClick={() => removeAbsence(changesKey, i)}>Remove</Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
function Review({ target }: { target: DetailTarget }) {
  const r = target.forecast as any;
  const data = getData();
  const match = target.kind === "game" ? target.game : { league: target.league, home: target.home, away: target.away, neutral: target.neutral, at: new Date(state.now).toISOString() } as any;
  const comparison = r.m && r.challenger ? r.m.result.map((p: number, i: number) => ({ i, a: p, b: r.challenger.result[i], d: p - r.challenger.result[i] })) : [];
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="p-4"><div className="text-xs text-muted-foreground">Decision</div><div className="mt-1 text-lg font-semibold">{r.decision ?? "—"}</div></Card>
        <Card className="p-4"><div className="text-xs text-muted-foreground">Risk</div><div className="mt-1 text-lg font-semibold">{r.risk == null ? "—" : pct(r.risk)}</div></Card>
        <Card className="p-4"><div className="text-xs text-muted-foreground">Trees / expert</div><div className="mt-1 text-lg font-semibold">{r.useTrees ? "Trees" : r.ratingsOnly ? "Ratings" : "Blend"}{r.expert ? ` · ${pct(r.expert.risk ?? 0)}` : ""}</div></Card>
      </div>
      <Card><CardHeader><CardTitle>Warnings</CardTitle></CardHeader><CardContent><WarningList warnings={r.warnings} /></CardContent></Card>
      {comparison.length > 0 && (
        <Card><CardHeader><CardTitle>Model comparison</CardTitle></CardHeader><CardContent className="space-y-2">
          {comparison.map((c: any) => <ProbRow key={c.i} label={["Home", "Draw", "Away"][c.i]} value={c.a} accent={Math.abs(c.d) < 0.03} />)}
          <p className="text-xs text-muted-foreground">Challenger: {comparison.map((c: any) => pct(c.b)).join(" · ")}</p>
        </CardContent></Card>
      )}
      {r.standings && (
        <Card><CardHeader><CardTitle>Standings sensitivity</CardTitle></CardHeader><CardContent className="space-y-2 text-sm">
          {Object.entries(r.standings).slice(0, 4).map(([team, v]: any) => <div key={team} className="flex justify-between"><span>{team}</span><span className="text-muted-foreground">{String(v)}</span></div>)}
        </CardContent></Card>
      )}
      {r.reports?.length > 0 && (
        <Card><CardHeader><CardTitle>Press</CardTitle></CardHeader><CardContent className="space-y-2">
          {r.reports.slice(0, 5).map((p: any, i: number) => <div key={i} className="text-sm"><span className="font-medium">{p.team ?? p.name ?? ""}</span> <span className="text-muted-foreground">{p.title ?? p.summary ?? ""}</span></div>)}
        </CardContent></Card>
      )}
    </div>
  );
}
function Teams({ target }: { target: DetailTarget }) {
  const r = target.forecast as any;
  const data = getData();
  const key = target.kind === "game" ? target.game.id : [target.league, target.home, target.away].join("|");
  return (
    <div className="space-y-4">
      {r.sides?.map((s: any, i: number) => {
        const team = s.team;
        const profile = s.profile ?? data?.context.profiles[team];
        const p = profile as any;
        return (
          <Card key={team}>
            <CardHeader className="flex-row items-center gap-3"><TeamMark name={team} /><div><CardTitle>{team}</CardTitle><div className="text-sm text-muted-foreground">{p?.formation ?? "—"}{p?.possession != null ? ` · poss ${pct(p.possession)}` : ""}</div></div></CardHeader>
            <CardContent className="space-y-3">
              {s.out?.length > 0 && <div><div className="text-xs font-semibold uppercase text-muted-foreground">Unavailable</div><div className="mt-1 flex flex-wrap gap-1">{s.out.map((n: string) => <Badge key={n} className="border-destructive/30 text-destructive">{n}</Badge>)}</div></div>}
              {s.signals?.length > 0 && <div><div className="text-xs font-semibold uppercase text-muted-foreground">Signals</div><div className="mt-1 space-y-1">{s.signals.slice(0, 6).map((sig: any, j: number) => <div key={j} className="text-sm"><span className="font-medium">{sig.label}</span> <span className="text-muted-foreground">{sig.detail}</span></div>)}</div></div>}
              {s.candidates?.length > 0 && <div><div className="text-xs font-semibold uppercase text-muted-foreground">Scoring candidates</div><div className="mt-1 space-y-1">{s.candidates.slice(0, 5).map((c: any) => <div key={c.name} className="flex justify-between text-sm"><span>{c.name}</span><span className="text-muted-foreground">{c.goals}g · {pct(c.share)}</span></div>)}</div></div>}
              <TeamNews team={team} changesKey={key} />
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
function Simulate({ target }: { target: DetailTarget }) {
  const data = getData();
  const r = target.forecast as any;
  const match = target.kind === "game" ? target.game : { league: target.league, home: target.home, away: target.away, neutral: target.neutral, at: new Date(state.now).toISOString() } as any;
  const rates: [number, number] = [r.m?.home ?? 1.3, r.m?.away ?? 1.1];
  const fatigue: [number, number] = r.fatigue ?? [0, 0];
  const projected = useMemo(() => (data ? projection(match, data.context, rates) : undefined), [data, match.league, match.home, match.away, match.at]);
  const sim = useMemo(() => {
    if (!projected) return undefined;
    return simulate(rates, 20000, 0, [0, 0], fatigue, 0, [0, 0], 424242, projected);
  }, [projected, rates[0], rates[1]]);
  const lab = state.lab;
  const p = lab?.params;
  return (
    <div className="space-y-4">
      {sim && (
        <Card><CardHeader><CardTitle>Projected 15-minute windows</CardTitle></CardHeader><CardContent className="space-y-3">
          <div className="grid grid-cols-7 gap-2 text-center text-xs text-muted-foreground">
            {["0–15", "15–30", "30–45", "45–60", "60–75", "75–90"].map((l) => <div key={l}>{l}</div>)}
            <div>Pressure</div>
          </div>
          {sim.windows.map((w, i) => (
            <div key={i} className="grid grid-cols-7 items-center gap-2 text-sm">
              <div className="text-primary">{pct(w[0])}</div>
              <div className="text-muted-foreground">{pct(w[1])}</div>
              <div className="text-destructive">{pct(w[2])}</div>
              <div className="col-span-3 h-2 rounded-full bg-muted"><div className="h-full rounded-full bg-primary/60" style={{ width: `${Math.abs(sim.pressure[i] ?? 0) * 100}%` }} /></div>
              <div className="text-right text-xs text-muted-foreground">{signed(sim.pressure[i] ?? 0)}</div>
            </div>
          ))}
          <div className="grid grid-cols-3 gap-2 pt-2 text-sm">
            <div className="rounded-2xl bg-muted p-3"><div className="text-xs text-muted-foreground">Home</div><div className="font-semibold">{pct(sim.results[0])}</div></div>
            <div className="rounded-2xl bg-muted p-3"><div className="text-xs text-muted-foreground">Draw</div><div className="font-semibold">{pct(sim.results[1])}</div></div>
            <div className="rounded-2xl bg-muted p-3"><div className="text-xs text-muted-foreground">Away</div><div className="font-semibold">{pct(sim.results[2])}</div></div>
          </div>
        </CardContent></Card>
      )}
      <Card><CardHeader><CardTitle>Scenario lab</CardTitle></CardHeader><CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-sm"><span>Minute {p?.minute ?? 0}</span><input type="range" min={0} max={90} step={5} value={p?.minute ?? 0} onChange={(e) => updateLab({ minute: Number(e.target.value) })} className="w-full" /></label>
          <label className="space-y-1 text-sm"><span>Home goals {p?.score?.[0] ?? 0}</span><input type="range" min={0} max={5} value={p?.score?.[0] ?? 0} onChange={(e) => updateLab({ score: [Number(e.target.value), p?.score?.[1] ?? 0] })} className="w-full" /></label>
          <label className="space-y-1 text-sm"><span>Away goals {p?.score?.[1] ?? 0}</span><input type="range" min={0} max={5} value={p?.score?.[1] ?? 0} onChange={(e) => updateLab({ score: [p?.score?.[0] ?? 0, Number(e.target.value)] })} className="w-full" /></label>
          <label className="space-y-1 text-sm"><span>Red cards {p?.red ?? 0}</span><input type="range" min={0} max={2} value={p?.red ?? 0} onChange={(e) => updateLab({ red: Number(e.target.value) })} className="w-full" /></label>
          <label className="space-y-1 text-sm"><span>Pulse {number(p?.pulse ?? 1, 2)}</span><input type="range" min={0} max={2} step={0.1} value={p?.pulse ?? 1} onChange={(e) => updateLab({ pulse: Number(e.target.value) })} className="w-full" /></label>
          <label className="space-y-1 text-sm"><span>Load {p?.load ?? 1}</span><select className="w-full rounded-xl border bg-background px-3 py-2 text-sm" value={p?.load ?? 1} onChange={(e) => updateLab({ load: Number(e.target.value) })}><option value={0}>Fresh</option><option value={1}>Normal</option><option value={2}>Tired</option></select></label>
          <label className="space-y-1 text-sm"><span>Pace home</span><select className="w-full rounded-xl border bg-background px-3 py-2 text-sm" value={p?.pace?.[0] ?? 1} onChange={(e) => updateLab({ pace: [Number(e.target.value), p?.pace?.[1] ?? 1] })}><option value={0}>Slow</option><option value={1}>Normal</option><option value={2}>Fast</option></select></label>
          <label className="space-y-1 text-sm"><span>Pace away</span><select className="w-full rounded-xl border bg-background px-3 py-2 text-sm" value={p?.pace?.[1] ?? 1} onChange={(e) => updateLab({ pace: [p?.pace?.[0] ?? 1, Number(e.target.value)] })}><option value={0}>Slow</option><option value={1}>Normal</option><option value={2}>Fast</option></select></label>
          <label className="space-y-1 text-sm"><span>Depth</span><select className="w-full rounded-xl border bg-background px-3 py-2 text-sm" value={p?.depth ?? 0} onChange={(e) => updateLab({ depth: Number(e.target.value) })}>{["2k", "10k", "50k", "100k"].map((v, i) => <option key={v} value={i}>{v}</option>)}</select></label>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={resetLab}>Reset</Button>
          <Button onClick={() => { ensureLab(target); runLab(target); }}>Run scenario</Button>
        </div>
        {lab?.result && (
          <div className="grid grid-cols-3 gap-2 text-sm">
            <div className="rounded-2xl bg-muted p-3"><div className="text-xs text-muted-foreground">Home</div><div className="font-semibold">{pct(lab.result.results[0])}</div></div>
            <div className="rounded-2xl bg-muted p-3"><div className="text-xs text-muted-foreground">Draw</div><div className="font-semibold">{pct(lab.result.results[1])}</div></div>
            <div className="rounded-2xl bg-muted p-3"><div className="text-xs text-muted-foreground">Away</div><div className="font-semibold">{pct(lab.result.results[2])}</div></div>
            <div className="rounded-2xl bg-muted p-3"><div className="text-xs text-muted-foreground">Over 2.5</div><div className="font-semibold">{pct(lab.result.over)}</div></div>
            <div className="rounded-2xl bg-muted p-3"><div className="text-xs text-muted-foreground">BTTS</div><div className="font-semibold">{pct(lab.result.both)}</div></div>
            <div className="rounded-2xl bg-muted p-3"><div className="text-xs text-muted-foreground">Comeback</div><div className="font-semibold">{pct(lab.result.comeBack[0])} / {pct(lab.result.comeBack[1])}</div></div>
          </div>
        )}
        {lab?.pending && <p className="text-sm text-muted-foreground">Simulating…</p>}
      </CardContent></Card>
    </div>
  );
}
function Markets({ target }: { target: DetailTarget }) {
  const r = target.forecast as any;
  const game = target.kind === "game" ? target.game : undefined;
  const fresh = game ? freshFor(game) : false;
  const choices = useMemo(() => (game ? eventChoices(game, r, fresh) : []), [game?.id, r]);
  return (
    <div className="space-y-4">
      <Card><CardHeader><CardTitle>Market probabilities</CardTitle></CardHeader><CardContent className="space-y-2">
        {marketRows(r).map(([label, value]) => <ProbRow key={label} label={label} value={value} />)}
        {r.m?.scores?.map((s: any) => <ProbRow key={s.x + "-" + s.y} label={`Score ${s.x}–${s.y}`} value={s.p} />)}
      </CardContent></Card>
      {game && (
        <Card><CardHeader><CardTitle>Pin a market</CardTitle></CardHeader><CardContent className="space-y-2">
          <p className="text-sm text-muted-foreground">Pinned events stay on the slip even without a fresh price. One pin per game.</p>
          <div className="grid max-h-80 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
            {choices.slice(0, 60).map((c) => {
              const pinned = state.pinned[game.id] === c.label;
              return (
                <button key={c.label} onClick={() => pinEvent(game.id, pinned ? undefined : c.label)} className={cn("flex items-center justify-between gap-2 rounded-2xl border p-3 text-left text-sm transition-colors", pinned ? "border-primary bg-primary/10" : "hover:bg-accent")}>
                  <span className="min-w-0"><span className="block truncate font-medium">{c.label}</span><span className="text-xs text-muted-foreground">{pct(c.probability)}{c.price ? ` · ${c.price.toFixed(2)}` : ""}</span></span>
                  {pinned ? <Pin className="h-4 w-4 text-primary" /> : <Pin className="h-4 w-4 text-muted-foreground" />}
                </button>
              );
            })}
          </div>
        </CardContent></Card>
      )}
    </div>
  );
}
export function MatchDetail({ target }: { target: DetailTarget }) {
  const r = target.forecast as any;
  const game = target.kind === "game" ? target.game : undefined;
  const title = target.kind === "game" ? `${target.game.home} vs ${target.game.away}` : `${target.home} vs ${target.away}`;
  const subtitle = target.kind === "game" ? competitionLabel(target.game) : leagueName(target.league);
  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-background/80 p-4 backdrop-blur-sm" onClick={() => { state.selected = ""; state.matchup = undefined; notify(); }}>
      <div className="mx-auto max-w-4xl rounded-3xl border bg-card shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 z-10 border-b bg-card/90 p-4 backdrop-blur">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs text-muted-foreground">{subtitle}{game ? ` · ${dayLabel(game.at)} ${timeLabel(game.at)}` : ""}</div>
              <h2 className="text-xl font-semibold">{title}</h2>
              {game?.score && <div className="mt-1 text-2xl font-bold">{game.score[0]} – {game.score[1]}</div>}
            </div>
            <Button size="icon" variant="ghost" onClick={() => { state.selected = ""; state.matchup = undefined; notify(); }}><X className="h-5 w-5" /></Button>
          </div>
          <div className="mt-3"><Tabs tabs={["Review", "Teams", "Simulate", "Markets"]} value={state.matchTab} onChange={(i) => { state.matchTab = i; notify(); }} /></div>
        </div>
        <div className="p-4">
          {state.matchTab === 0 && <Review target={target} />}
          {state.matchTab === 1 && <Teams target={target} />}
          {state.matchTab === 2 && <Simulate target={target} />}
          {state.matchTab === 3 && <Markets target={target} />}
        </div>
      </div>
    </div>
  );
}
