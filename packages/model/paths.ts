// Independent scenario expert. Team and player counts are settled from
// the same play. Inputs describe pre-match expectations conditional on play.
type Random = () => number;
const bound = (x: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, x));

export function scenarioRandom(key: string): Random {
  let state = 2166136261;
  for (let i = 0; i < key.length; i++)
    state = Math.imul(state ^ key.charCodeAt(i), 16777619);
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export type AttackPlan = {
  goals: number;
  shots: number;
  possession: number;
  accuracy: number;
  red: number;
  player: {
    minutes: number;
    goals: number;
    assists: number;
    shots: number;
    target: number;
  };
};

export function footballPath(plans: AttackPlan[], random: Random) {
  const sides = plans.map((s) => ({
    goals: 0,
    shots: 0,
    onTarget: 0,
    red: false,
    passes: 0,
    off: bound(s.player.minutes + 30 * (random() - 0.5), 12, 90),
    player: [0, 0, 0, 0],
  }));
  const pace = 0.82 + 0.36 * random();
  // One build-up per side per minute on average. A red card affects
  // both possession and finishing. Chasing teams commit more players.
  for (let minute = 1; minute <= 90; minute++) {
    for (let i = 0; i < 2; i++) {
      const s = sides[i],
        o = sides[1 - i],
        plan = plans[i];
      if (!s.red && random() < plan.red / 90) s.red = true;
      const urgency = minute < 60 ? 0 : Math.sign(o.goals - s.goals);
      const attacks = bound(
        1 + 0.12 * urgency + (o.red ? 0.19 : 0) - (s.red ? 0.27 : 0),
        0.55,
        1.5,
      );
      const possession = bound(
        (plan.possession - plans[1 - i].possession) / 100 + 1,
        0.65,
        1.35,
      );
      const passes = 1 + Math.floor(6 * random() * possession);
      s.passes += passes;
      const build = bound((0.68 + 0.08 * passes) * pace * attacks, 0.4, 1.9);
      if (random() >= (plan.shots * build) / 90) continue;
      s.shots++;
      const member = minute <= s.off;
      const perMatch = 90 / Math.max(20, plan.player.minutes);
      const shotShare = bound(
        (plan.player.shots * perMatch) / plan.shots,
        0,
        0.7,
      );
      const shooter = member && random() < shotShare;
      if (shooter) s.player[2]++;
      const shooting = bound(
        (plan.player.target + 2 * plan.accuracy) / (plan.player.shots + 2),
        0.12,
        0.8,
      );
      const accuracy = shooter
        ? shooting
        : bound(
            (plan.accuracy - shotShare * shooting) / (1 - shotShare),
            0.15,
            0.7,
          );
      if (random() >= accuracy) continue;
      s.onTarget++;
      if (shooter) s.player[3]++;
      const conversion = plan.goals / (plan.shots * plan.accuracy);
      const finish = shooter
        ? (plan.player.goals + 2 * conversion) / (plan.player.target + 2)
        : conversion;
      if (random() >= bound(finish * (1 - 0.05 * urgency), 0.015, 0.95))
        continue;
      s.goals++;
      if (shooter) s.player[0]++;
      else if (
        member &&
        random() <
          bound(
            (plan.player.assists * perMatch) /
              Math.max(0.4, plan.goals - plan.player.goals),
            0,
            0.7,
          )
      )
        s.player[1]++;
    }
  }
  return sides;
}

export type RotationPlan = {
  points: number;
  assists: number;
  threes: number;
  rest: number;
  player: {
    minutes: number;
    points: number;
    assists: number;
    rebounds: number;
    threes: number;
  };
};

export function basketballPath(plans: RotationPlan[], random: Random) {
  const sides = plans.map((s) => ({
    points: 0,
    assists: 0,
    threes: 0,
    fouls: 0,
    rebounds: 0,
    player: [0, 0, 0, 0],
    minutes: bound(s.player.minutes + 10 * (random() - 0.5), 4, 47),
  }));
  const trips = Math.round(99 + (random() + random() - 1) * 12);
  for (let period = 0; period < 10; period++) {
    const count =
      period < 4
        ? Math.floor((trips * (period + 1)) / 4) -
          Math.floor((trips * period) / 4)
        : 10;
    for (let j = 0; j < count; j++) {
      for (let i = 0; i < 2; i++) {
        const s = sides[i],
          o = sides[1 - i],
          plan = plans[i],
          p = plan.player;
        const late = period >= 3 && j >= count - 5;
        const close = late && Math.abs(s.points - o.points) <= 6;
        const active = s.fouls < 6 && (close || random() < s.minutes / 48);
        const load = 48 / Math.max(12, p.minutes);
        // Keep league-average trips fixed in the denominator so a fast
        // game raises both teams' totals. Two made free throws count as
        // a separate scoring trip with no assist.
        const fouled = random() < (close && s.points > o.points ? 0.24 : 0.1);
        const three = plan.threes / 99;
        const fatigue = period >= 3 && plan.rest < 1.5 ? 0.012 : 0;
        const two = bound(
          (plan.points / 99 - 3 * three - 0.16) / 2 - fatigue,
          0.08,
          0.54,
        );
        const draw = random() * 0.9;
        let points = 0;
        if (fouled) {
          points = Number(random() < 0.8) + Number(random() < 0.8);
          if (o.fouls < 6 && random() < o.minutes / 240) o.fouls++;
        } else if (draw < three) points = 3;
        else if (draw < three + two) points = 2;
        else if (random() < 0.8) {
          o.rebounds++;
          const opposite = plans[1 - i].player;
          if (o.fouls < 6 && random() < opposite.rebounds / 35) o.player[2]++;
        }
        if (!points) continue;
        s.points += points;
        const triple = points === 3;
        if (triple) s.threes++;
        const fraction = triple
          ? p.threes / Math.max(1, plan.threes)
          : (p.points - 3 * p.threes) /
            Math.max(1, plan.points - 3 * plan.threes);
        const shooter = active && random() < bound(load * fraction, 0, 0.85);
        if (shooter) {
          s.player[0] += points;
          if (triple) s.player[3]++;
        }
        if (
          !fouled &&
          random() < bound(plan.assists / (99 * (two + three)), 0, 1)
        ) {
          s.assists++;
          if (
            active &&
            !shooter &&
            random() <
              bound(
                (load * p.assists) / Math.max(1, plan.assists * (1 - fraction)),
                0,
                1,
              )
          )
            s.player[1]++;
        }
      }
    }
    if (period >= 3 && sides[0].points !== sides[1].points) break;
  }
  if (sides[0].points === sides[1].points)
    sides[random() < 0.5 ? 0 : 1].points++;
  return sides;
}
