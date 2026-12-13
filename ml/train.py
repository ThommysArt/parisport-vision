"""Fit separate regularized scoring models. No match odds in training."""

import csv
import subprocess
import json
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from feeds import context_sources, events
from hashlib import sha256
import numpy as np
from lxml import html
from scipy.optimize import minimize
from scipy.stats import poisson, skellam
from download import RAW, LEAGUES, SEASONS, CLUBS, sources


def rows(path):
    with (RAW / path).open(encoding="utf-8-sig", errors="replace") as file:
        for r in csv.DictReader(file):
            if r["Date"] and r["Div"] in LEAGUES:
                day = datetime.strptime(
                    r["Date"].strip(),
                    "%d/%m/%Y"
                    if len(r["Date"].strip().split("/")[-1]) == 4
                    else "%d/%m/%y",
                ).date()
                if day >= date(2016, 1, 1):
                    yield day, r["HomeTeam"].strip(), r["AwayTeam"].strip(), r


def history(code):
    matches = {}
    for year in SEASONS:
        for d, h, a, r in rows(f"{year}/{code}.csv"):
            if not r["FTHG"] and not r["FTAG"]:
                continue
            if (d, h, a) in matches or h == a or not h or not a or r["Div"] != code:
                raise ValueError((code, d, h, a))
            x, y = int(r["FTHG"]), int(r["FTAG"])
            if min(x, y) < 0 or r["FTR"] != ("H" if x > y else "A" if x < y else "D"):
                raise ValueError(r)
            matches[d, h, a] = (d, h, a, x, y)
    return sorted(matches.values())


def fit(matches, cutoff):
    sample = [m for m in matches if 0 < (cutoff - m[0]).days <= 730]
    teams = sorted({t for m in sample for t in m[1:3]})
    n = len(teams)
    design = np.zeros((2 * len(sample), 2 + 2 * n))
    goals, weights = [], []
    for i, (d, h, a, x, y) in enumerate(sample):
        for j, (t, o, g) in enumerate(((h, a, x), (a, h, y))):
            design[2 * i + j, [j, 2 + teams.index(t), 2 + n + teams.index(o)]] = 1
            goals.append(g)
            weights.append(2 ** (-(cutoff - d).days / 210))
    penalty = np.r_[0, 0, np.full(2 * n, 10.0)]

    def objective(b):
        log_rate = design @ b
        rate = np.exp(log_rate)
        return (
            weights @ (rate - goals * log_rate) + 0.5 * penalty @ (b * b),
            design.T @ (weights * (rate - goals)) + penalty * b,
        )

    res = minimize(objective, np.zeros(2 + 2 * n), jac=True, method="L-BFGS-B")
    if not res.success:
        raise RuntimeError(res.message)
    b = res.x
    return dict(
        base=b[:2].tolist(),
        count=len(sample),
        last=sample[-1][0].isoformat(),
        teams={t: [b[2 + i], b[2 + n + i]] for i, t in enumerate(teams)},
    )


def consensus():
    odds = {}
    for code in LEAGUES:
        for year in SEASONS:
            for d, h, a, r in rows(f"{year}/{code}.csv"):
                try:
                    inv = 1 / np.array(
                        [
                            float(r[k])
                            for k in ("AvgH", "AvgD", "AvgA", "Avg>2.5", "Avg<2.5")
                        ]
                    )
                except (KeyError, ValueError, TypeError):
                    continue
                if np.all((inv > 0) & (inv < 1)):
                    odds[code, d, h, a] = [
                        *list(inv[:3] / sum(inv[:3])),
                        inv[3] / sum(inv[3:]),
                    ]
    return odds


def paired_intervals(dates, actual, model, previous):
    """Resample whole ISO weeks, keeping forecasts paired on the same fixtures."""

    def scores(p):
        return np.column_stack(
            (
                p[:, :3].argmax(axis=1) == actual[:, :3].argmax(axis=1),
                -np.log(np.clip(p[:, :3][actual[:, :3]], 1e-15, 1)),
                (p[:, 3] - actual[:, 3]) ** 2,
            )
        )

    _, weeks = np.unique([(d.toordinal() - 1) // 7 for d in dates], return_inverse=True)
    count = np.bincount(weeks)
    sums = np.zeros((len(count), 3))
    np.add.at(sums, weeks, scores(model) - scores(previous))
    rng = np.random.default_rng(20261212)
    draws = rng.multinomial(len(count), np.full(len(count), 1 / len(count)), size=10000)
    delta = (draws @ sums) / (draws @ count)[:, None]
    bounds = np.quantile(delta, [0.025, 0.975], axis=0).T
    return {
        label: [round(float(x), 6) for x in pair]
        for label, pair in zip(("accuracy", "logLoss", "brier"), bounds, strict=True)
    }


def evaluate(games, end, folds=None, intervals=False):
    odds = consensus()
    # Frozen monthly forecasts. Refit before each month using earlier dates only.
    records = []
    start = date(2025, 8, 1)
    while start < end:
        stop = min(end, (start.replace(day=28) + timedelta(days=4)).replace(day=1))
        for code, matches in games.items():
            test = [m for m in matches if start <= m[0] < stop]
            if not test:
                continue
            previous = fit(matches, start)
            model, plain = folds[str(start)][code] if folds else (previous, previous)

            def rates(mod, h, a):
                u, w = mod["teams"].get(h, (0, 0))
                v, z = mod["teams"].get(a, (0, 0))
                return np.exp(np.array(mod["base"]) + [u + z, v + w])

            prior = [m for m in matches if 0 < (start - m[0]).days <= 730]
            base = np.mean(
                [[x > y, x == y, x < y, x + y >= 3] for _, _, _, x, y in prior], axis=0
            )
            for d, h, a, x, y in test:
                att, weak = model["teams"].get(h, (0, 0))
                opp, defence = model["teams"].get(a, (0, 0))
                u, v = np.exp(np.array(model["base"]) + [att + defence, opp + weak])
                records.append(
                    (
                        code,
                        u,
                        v,
                        [x > y, x == y, x < y, x + y >= 3],
                        base,
                        odds.get((code, d, h, a), [np.nan] * 4),
                        x,
                        y,
                        rates(previous, h, a),
                        rates(plain, h, a),
                        d,
                    )
                )
        start = stop
    u, v = np.array([r[1:3] for r in records]).T
    pred = np.column_stack(
        (
            skellam.sf(0, u, v),
            skellam.pmf(0, u, v),
            skellam.cdf(-1, u, v),
            poisson.sf(2, u + v),
        )
    )

    def predictions(index):
        a, b = np.array([r[index] for r in records]).T
        return np.column_stack(
            (
                skellam.sf(0, a, b),
                skellam.pmf(0, a, b),
                skellam.cdf(-1, a, b),
                poisson.sf(2, a + b),
            )
        )

    old, plain = predictions(8), predictions(9)
    actual = np.array([r[3] for r in records])
    baseline = np.array([r[4] for r in records])
    if intervals:
        print(
            "Paired weekly 95% intervals (model minus previous)",
            paired_intervals([r[10] for r in records], actual, pred, old),
        )

    def metrics(p, mask):
        q, truth = p[mask], actual[mask]
        return dict(
            accuracy=round(
                float(
                    np.mean(
                        np.argmax(q[:, :3], axis=1) == np.argmax(truth[:, :3], axis=1)
                    )
                ),
                5,
            ),
            logLoss=round(
                float(-np.mean(np.log(np.clip(q[:, :3][truth[:, :3]], 1e-15, 1)))), 5
            ),
            brier=round(float(np.mean((q[:, 3] - truth[:, 3]) ** 2)), 5),
        )

    x, y = np.array([r[6:8] for r in records]).T
    additional = {
        "bothScore": ((1 - np.exp(-u)) * (1 - np.exp(-v)), (x > 0) & (y > 0)),
        **{
            f"homeHandicap{i + 0.5:+}": (skellam.sf(-1 - i, u, v), x - y + i + 0.5 > 0)
            for i in range(-3, 2)
        },
        **{f"over{i + 0.5}": (poisson.sf(i, u + v), x + y > i) for i in range(5)},
    }
    result = {}
    market = np.array([r[5] for r in records])
    for code in ["all", *games]:
        mask = np.array([code == "all" or code == r[0] for r in records])
        result[code] = dict(
            n=int(mask.sum()),
            model=metrics(pred, mask),
            previous=metrics(old, mask),
            withoutPressureAndForm=metrics(plain, mask),
            baseline=metrics(baseline, mask),
        )
        result[code]["otherBrier"] = {
            key: round(float(np.mean((p[mask] - truth[mask]) ** 2)), 5)
            for key, (p, truth) in additional.items()
        }
        subset = mask & np.isfinite(market[:, 0])
        if subset.any():
            result[code]["matched"] = dict(
                n=int(subset.sum()),
                model=metrics(pred, subset),
                market=metrics(market, subset),
            )
    result["all"]["calibration"] = {}
    for i, name in enumerate(["home", "draw", "away", "over2.5"]):
        bins = []
        for j in range(10):
            mask = (pred[:, i] >= j / 10) & (pred[:, i] < (j + 1) / 10)
            if mask.any():
                bins.append(
                    dict(
                        lower=j / 10,
                        n=int(mask.sum()),
                        mean=round(float(pred[mask, i].mean()), 5),
                        observed=round(float(actual[mask, i].mean()), 5),
                    )
                )
        result["all"]["calibration"][name] = bins
    return result


def scorers(games):
    players = {}
    for slug, (team, _) in CLUBS.items():
        stats = defaultdict(lambda: [0, 0])
        current = set()
        league = "SP1" if slug in ("barca", "madrid") else "E0"
        team_games = [
            m for m in games[league] if team in m[1:3] and m[0] >= date(2024, 7, 1)
        ]
        total = sum(x if h == team else y for _, h, a, x, y in team_games)
        for year in (24, 25, 26):
            page = html.fromstring((RAW / f"players/{slug}{year}.html").read_text())

            def is_stats(t):
                text = " ".join(t.text_content().split())
                if slug == "city":
                    return text.startswith("No. Player Pos. Premier League")
                return all(
                    k in text for k in ("Apps", "Goals", "Player", LEAGUES[league])
                )

            table = next(t for t in page.xpath("//table") if is_stats(t))
            for row in table.xpath(".//tr"):
                cells = [
                    " ".join(c.text_content().split()) for c in row.xpath("./td|./th")
                ]
                if len(cells) < 8 or cells[2 if slug == "city" else 1] not in (
                    "FW",
                    "MF",
                    "DF",
                ):
                    continue
                i = {"city": 3, "barca": 4, "madrid": 6, "liverpool": 6}[slug]
                apps = sum(map(int, (cells[i] or "0").split("+")))
                goals = int(cells[i + 1] or "0")
                name = cells[1 if slug == "city" else 3]
                if apps > 38 or goals < 0 or (not apps and goals):
                    raise ValueError((team, year, name, apps, goals))
                stats[name][0] += apps
                stats[name][1] += goals
                if year == 26 and apps >= 4:
                    current.add(name)
        # Shrunken per-appearance scoring rate relative to team goals per match.
        leaders = [
            dict(
                name=t,
                apps=a,
                goals=g,
                share=(g + 1) / (a + 10) * len(team_games) / total,
            )
            for t, (a, g) in stats.items()
            if t in current and a >= 10 and g >= 3
        ]
        if not leaders:
            raise ValueError(team)
        players[team] = sorted(leaders, key=lambda p: -p["share"])[:5]
    return players


def build(today, intervals=False):
    from world import worldwide

    games = {k: [m for m in history(k) if m[0] < today] for k in LEAGUES}
    if any((today - m[-1][0]).days > 75 for m in games.values()):
        raise ValueError("Stale results. Update the source seasons.")
    start = date(2025, 8, 1)
    dates = []
    while start < today:
        dates.append(str(start))
        start = (start.replace(day=28) + timedelta(days=4)).replace(day=1)
    dates.append(str(today))
    output = json.loads(
        subprocess.check_output(
            ["node", "ml/fit.mjs"],
            input=json.dumps(
                dict(seasons=SEASONS, leagues=LEAGUES, dates=dates)
            ).encode(),
        )
    )
    models = {k: m[0] for k, m in output["models"][str(today)].items()}
    days = [path for path, _ in context_sources(today) if path.startswith("days/")]
    context = json.loads(
        subprocess.check_output(
            ["node", "ml/context.mjs"],
            input=json.dumps(dict(days=days, today=str(today))).encode(),
        )
    )
    fixtures = [
        {k: g[k] for k in ("league", "home", "away", "at", "id", "homeId", "awayId")}
        for g in context["games"]
        if g["at"][:10] >= str(today)
        and g["league"] in models
        and g["home"] in models[g["league"]]["teams"]
        and g["away"] in models[g["league"]]["teams"]
    ]
    if not fixtures:
        raise ValueError("No forthcoming fixtures")
    bundle = dict(
        asOf=str(today),
        leagues=models,
        fixtures=fixtures,
        context=json.dumps(context, separators=(",", ":"), ensure_ascii=False),
        players=scorers(games),
        metrics=evaluate(games, today, output["models"], intervals=intervals),
        training=json.dumps(output["history"], separators=(",", ":")),
        world=json.dumps(worldwide(today), separators=(",", ":"), ensure_ascii=False),
    )
    return bundle


def main():
    import os

    bundle = build(
        date.fromisoformat(
            os.environ.get("RELEASE_DAY", str(datetime.now(timezone.utc).date()))
        ),
        intervals=True,
    )
    print(sum(m["count"] for m in bundle["leagues"].values()), "training matches")
    print(len(bundle["fixtures"]), "fixtures")
    print("Backtest", bundle["metrics"]["all"]["model"])
    Path("packages/model/snapshot.json").write_text(
        json.dumps(bundle, ensure_ascii=False, indent=2, allow_nan=False) + "\n"
    )
    Path("ml/sources.json").write_text(
        json.dumps(
            {
                url: sha256((RAW / path).read_bytes()).hexdigest()
                for path, url in [
                    *sources(),
                    *context_sources(date.fromisoformat(bundle["asOf"])),
                    *events(date.fromisoformat(bundle["asOf"])),
                ]
                if (RAW / path).exists()
            },
            indent=2,
        )
        + "\n"
    )


if __name__ == "__main__":
    main()
