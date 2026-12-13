"""Empirical five-minute rates from regulation games whose goals reconcile."""

from pathlib import Path
from collections import Counter
import json
from download import RAW


def build():
    inputs = json.loads(Path("ml/profile-sources.json").read_text())
    goals, reds, subs = Counter(), Counter(), Counter()
    opportunities, scored = Counter(), Counter()
    n = 0
    for url in inputs:
        if "event=" not in url:
            continue
        d = json.loads(
            (RAW / "events" / (url.split("event=")[1] + ".json")).read_bytes()
        )
        c = d["header"]["competitions"][0]
        events = d.get("keyEvents", [])
        if c["status"]["type"]["name"] != "STATUS_FULL_TIME" or not any(
            e["type"]["type"] == "end-regular-time" for e in events
        ):
            continue
        players = [t["id"] for t in c["competitors"]]
        buckets = [[] for i in range(18)]
        for e in events:
            if e.get("team", {}).get("id") not in players or e["period"]["number"] > 2:
                continue
            i = players.index(e["team"]["id"])
            minute = max(0, (e["clock"]["value"] - 1) // 300)
            bin = int(min(8 if e["period"]["number"] == 1 else 17, minute))
            typ = e["type"]["type"]
            if e.get("scoringPlay"):
                typ = "score"
            buckets[bin].append((i, typ))
        if any(
            sum(b.count((i, "score")) for b in buckets) != int(t["score"])
            for i, t in enumerate(c["competitors"])
        ):
            continue
        n += 1
        cards = [0, 0]
        for j, bucket in enumerate(buckets):
            state = [max(-1, min(1, cards[1 - i] - cards[i])) for i in range(2)]
            opportunities.update(state)
            for i, typ in bucket:
                if typ == "score":
                    goals[j] += 1
                    scored[state[i]] += 1
                if typ in ("red-card", "second-yellow-card"):
                    reds[j] += 1
                    cards[i] += 1
                if typ == "substitution":
                    subs[j] += 1
    total = sum(goals.values())
    base = scored[0] / opportunities[0]
    pack = dict(
        games=n,
        goals=total,
        intervals=[(goals[i] + 50) / (total + 900) for i in range(18)],
        cards=[reds[i] / (2 * n) for i in range(18)],
        substitutions=[subs[i] / (2 * n) for i in range(18)],
        strength=[
            (scored[i] + base * 500) / (opportunities[i] + 500) / base
            for i in (-1, 0, 1)
        ],
    )
    print(n, total, sum(reds.values()), sum(subs.values()), pack["strength"])
    Path("packages/model/timing.json").write_text(json.dumps(pack, indent=2) + "\n")


if __name__ == "__main__":
    build()
