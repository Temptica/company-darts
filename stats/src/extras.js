// Extra stats on top of the leaderboards: doubles, streaks, personal bests, scoring bands, checkout per
// score, dart heatmaps, rivalries, monthly champions, most improved, activity by hour, weekly recap.
// Pure functions over normalized matches; computeStats (stats.js) calls extras() once per build.

const DAY = 24 * 3600 * 1000;
const round = (v, d = 1) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 10 ** d) / 10 ** d);
const dartValue = (d) => d.n * d.m;
const onDouble = (rem) => rem === 50 || (rem > 0 && rem <= 40 && rem % 2 === 0);
const doubleName = (rem) => (rem === 50 ? 'Bull' : `D${rem / 2}`);
const avg3 = (pts, darts) => (darts ? round((pts / darts) * 3, 2) : null);
const pctOf = (a, b) => (b ? round((a / b) * 100, 1) : null);
const HEAT_POINTS = 600; // most recent X01 darts with a position, per player

// Board geometry (mm). Segment order clockwise from the top.
const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
const R_DOUBLE_MID = 166; // middle of the double ring
const R_OUTER = 170;

/**
 * Turns Autodarts' dart positions into board coordinates (r = 1 at the outer double wire, +y = up, 20 on top),
 * whatever unit/orientation Autodarts uses: scale from where doubles land, rotation from where 20s land,
 * mirror check with 6 (must be on the right). Returns null when there isn't enough data.
 */
export function coordCalibration(matches) {
  const darts = matches.flatMap((m) => (m.type === 'x01' ? m.legs.flatMap((l) => l.turns.flatMap((t) => t.darts)) : []))
    .filter((d) => Number.isFinite(d.x) && Number.isFinite(d.y) && d.m);
  const dbl = darts.filter((d) => d.m === 2 && d.n !== 25).map((d) => Math.hypot(d.x, d.y)).sort((a, b) => a - b);
  const twenties = darts.filter((d) => d.n === 20);
  if (dbl.length < 10 || twenties.length < 10) return null;
  const scale = (R_DOUBLE_MID / R_OUTER) / dbl[Math.floor(dbl.length / 2)];
  const meanAngle = (ds) => Math.atan2(ds.reduce((s, d) => s + Math.sin(Math.atan2(d.y, d.x)), 0), ds.reduce((s, d) => s + Math.cos(Math.atan2(d.y, d.x)), 0));
  const rot = Math.PI / 2 - meanAngle(twenties);
  const apply = (d, mirror) => {
    const x = d.x * Math.cos(rot) - d.y * Math.sin(rot), y = d.x * Math.sin(rot) + d.y * Math.cos(rot);
    return { x: (mirror ? -x : x) * scale, y: y * scale };
  };
  const sixes = darts.filter((d) => d.n === 6);
  const mirror = sixes.length >= 3 && sixes.reduce((s, d) => s + apply(d, false).x, 0) < 0;
  return (d) => apply(d, mirror);
}

/** Longest and current streak of W/L in a result list (true = win). */
function streaks(results) {
  let best = { win: 0, loss: 0 }, run = 0, last = null;
  for (const w of results) {
    run = w === last ? run + 1 : 1;
    last = w;
    if (w) best.win = Math.max(best.win, run); else best.loss = Math.max(best.loss, run);
  }
  return { longestWin: best.win, longestLoss: best.loss, current: last == null ? null : { won: last, n: run } };
}

export function extras({ matches, resolve, people, x01Lines, now = Date.now(), timeZone = 'Europe/Brussels' }) {
  const calib = coordCalibration(matches);
  const tzParts = new Intl.DateTimeFormat('en-GB', { timeZone, year: 'numeric', month: '2-digit', weekday: 'short', hour: '2-digit', hourCycle: 'h23' });
  const when = (iso) => {
    const p = Object.fromEntries(tzParts.formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
    return { month: `${p.year}-${p.month}`, weekday: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(p.weekday), hour: Number(p.hour) };
  };
  const nowMonth = when(new Date(now).toISOString()).month;

  // ---- per player
  const P = new Map();
  const pl = (id) => {
    if (!P.has(id.key)) {
      P.set(id.key, {
        id, results: [], dbl: new Map(), co: new Map(),
        bands: { all: newBands(), d30: newBands(), prev30: newBands() },
        phase: { early: [0, 0], late: [0, 0] }, seg: {}, coords: [],
        unlucky: 0, pbs: [], best: {},
        x01: { d30: [0, 0, 0], before: [0, 0, 0] }, // pts, darts, matches
      });
    }
    return P.get(id.key);
  };
  function newBands() { return { visits: 0, b60: 0, b100: 0, b140: 0, b180: 0 }; }
  const pb = (A, stat, value, date, better = (a, b) => a > b, label = stat) => {
    if (value == null) return;
    const cur = A.best[stat];
    if (cur == null || better(value, cur)) {
      if (cur != null) A.pbs.push({ stat: label, value, prev: cur, date });
      A.best[stat] = value;
    }
  };

  // ---- global
  const rivals = new Map();
  const months = new Map();
  const grid = Array.from({ length: 7 }, () => Array(24).fill(0));
  const week = { matches: 0, darts: 0, per: new Map(), bestAvg: null, highCo: null };
  const weekStart = now - 7 * DAY;

  for (const m of matches) {
    const ids = m.players.map(resolve);
    const t = Date.parse(m.finishedAt);
    const age = now - t;
    const w = when(m.finishedAt);
    if (w.weekday >= 0) grid[w.weekday][w.hour]++;

    const mo = months.get(w.month) ?? { month: w.month, matches: 0, darts: 0, per: new Map() };
    months.set(w.month, mo);
    mo.matches++;
    const inWeek = t >= weekStart;
    if (inWeek) week.matches++;

    const lines = m.type === 'x01' ? x01Lines(m) : null;
    const dartsOf = (i) => m.legs.reduce((s, l) => s + l.turns.filter((x) => x.p === i).reduce((u, x) => u + x.darts.length, 0), 0);

    ids.forEach((id, i) => {
      const nDarts = dartsOf(i);
      mo.darts += nDarts;
      if (inWeek) week.darts += nDarts;
      if (id.kind !== 'member') return;
      const A = pl(id);
      const won = i === m.winner;
      A.results.push(won);

      const mp = mo.per.get(id.key) ?? { id, matches: 0, wins: 0, pts: 0, darts: 0, x01: 0 };
      mo.per.set(id.key, mp);
      mp.matches++;
      if (won) mp.wins++;
      if (inWeek) {
        const wp = week.per.get(id.key) ?? { id, matches: 0, wins: 0, t180: 0, bounces: 0 };
        week.per.set(id.key, wp);
        wp.matches++;
        if (won) wp.wins++;
        for (const l of m.legs) for (const x of l.turns) if (x.p === i) {
          if (m.type === 'x01' && x.pts === 180) wp.t180++;
          wp.bounces += x.darts.filter((d) => d.b).length;
        }
      }

      if (m.type === 'x01') {
        const L = lines[i];
        mp.pts += L.points; mp.darts += L.darts; mp.x01++;
        const bucket = age <= 30 * DAY ? A.x01.d30 : A.x01.before;
        bucket[0] += L.points; bucket[1] += L.darts; bucket[2]++;
        if (L.darts >= 9) {
          pb(A, 'avg', round(L.avg, 2), m.finishedAt, undefined, '3-dart average');
          if (inWeek && (!week.bestAvg || L.avg > week.bestAvg.value)) week.bestAvg = { id, value: round(L.avg, 2), date: m.finishedAt };
        }
        if (L.highestCheckout) {
          pb(A, 'co', L.highestCheckout, m.finishedAt, undefined, 'Highest checkout');
          if (inWeek && (!week.highCo || L.highestCheckout > week.highCo.value)) week.highCo = { id, value: L.highestCheckout, date: m.finishedAt };
        }
        if (m.startScore === 501 && L.bestLeg) pb(A, 'leg501', L.bestLeg, m.finishedAt, (a, b) => a < b, 'Fewest darts, 501 leg');
        if (!won && L.avg != null && lines[m.winner]?.avg != null && L.avg > lines[m.winner].avg) A.unlucky++;

        for (const leg of m.legs) {
          const turns = leg.turns.filter((x) => x.p === i);
          const scoring = turns.filter((x) => x.before > 170);
          scoring.forEach((x, k) => {
            const half = k < scoring.length / 2 ? A.phase.early : A.phase.late;
            half[0] += x.pts; half[1] += x.darts.length;
          });
          for (const x of turns) {
            if (x.darts.length === 3 && !x.bust) {
              for (const [name, ok] of [['all', true], ['d30', age <= 30 * DAY], ['prev30', age > 30 * DAY && age <= 60 * DAY]]) {
                if (!ok) continue;
                const B = A.bands[name];
                B.visits++;
                if (x.pts >= 60) B.b60++;
                if (x.pts >= 100) B.b100++;
                if (x.pts >= 140) B.b140++;
                if (x.pts === 180) B.b180++;
              }
            }
            if (m.outMode === 'Double' && x.before <= 170) {
              const c = A.co.get(x.before) ?? [0, 0];
              c[0]++;
              if (x.out) c[1]++;
              A.co.set(x.before, c);
            }
            let rem = x.before;
            for (const d of x.darts) {
              if (m.outMode === 'Double' && onDouble(rem)) {
                const k = doubleName(rem);
                const c = A.dbl.get(k) ?? { att: 0, hit: 0 };
                c.att++;
                if (d.m === 2 && dartValue(d) === rem) c.hit++;
                A.dbl.set(k, c);
              }
              rem -= dartValue(d);
              const key = d.m ? `${d.n}-${d.m}` : 'miss';
              A.seg[key] = (A.seg[key] ?? 0) + 1;
              if (calib && Number.isFinite(d.x) && Number.isFinite(d.y) && !d.b) {
                const c = calib(d);
                if (Math.hypot(c.x, c.y) < 1.35) A.coords.push([round(c.x, 3), round(c.y, 3)]);
              }
            }
          }
        }
      } else if (m.type === 'cricket') {
        const rounds = m.legs.reduce((s, l) => s + l.turns.filter((x) => x.p === i).length, 0);
        const marks = m.legs.reduce((s, l) => s + l.turns.filter((x) => x.p === i)
          .reduce((u, x) => u + x.darts.reduce((v, d) => v + ((d.n >= 15 && d.n <= 20) || d.n === 25 ? d.m : 0), 0), 0), 0);
        if (rounds >= 5) pb(A, 'mpr', round(marks / rounds, 2), m.finishedAt, undefined, 'Cricket MPR');
      } else if (m.type === 'bermuda' && m.finalScores) {
        pb(A, 'bermuda', m.finalScores[i], m.finishedAt, undefined, 'Bermuda score');
      }
    });

    // Rivalries: 1-on-1 matches between two named players.
    if (m.players.length === 2 && ids.every((x) => x.kind === 'member') && ids[0].key !== ids[1].key) {
      const [a, b] = [...ids].sort((x, y) => x.key.localeCompare(y.key));
      const k = `${a.key}|${b.key}`;
      const r = rivals.get(k) ?? { a, b, results: [], byType: {} };
      rivals.set(k, r);
      r.results.push({ winner: ids[m.winner].key, date: m.finishedAt });
      r.byType[m.type] = (r.byType[m.type] ?? 0) + 1;
    }
  }

  // ---- per-player output
  const players = {};
  for (const [key, A] of P) {
    const person = people.get(key);
    const dbl = [...A.dbl.entries()].map(([target, c]) => ({ target, att: c.att, hit: c.hit, pct: pctOf(c.hit, c.att) }))
      .sort((a, b) => b.att - a.att);
    const enough = dbl.filter((d) => d.att >= 5);
    const favourite = [...dbl].filter((d) => d.hit).sort((a, b) => b.hit - a.hit || (b.pct ?? 0) - (a.pct ?? 0))[0] ?? null;
    const nemesis = [...enough].sort((a, b) => a.pct - b.pct || b.att - a.att)[0] ?? null;
    const band = (B) => ({ visits: B.visits, p60: pctOf(B.b60, B.visits), p100: pctOf(B.b100, B.visits), p140: pctOf(B.b140, B.visits), n180: B.b180 });
    const badges = {};
    for (const a of person?.achievements ?? []) {
      const b = badges[a.type] ?? (badges[a.type] = { count: 0, first: a.date, last: a.date });
      b.count++;
      b.last = a.date;
    }
    const x01avg = (b) => (b[2] ? avg3(b[0], b[1]) : null);
    players[key] = {
      streak: streaks(A.results),
      badges,
      doubles: { list: dbl, favourite, nemesis },
      bands: { all: band(A.bands.all), d30: band(A.bands.d30), prev30: band(A.bands.prev30) },
      checkout: [...A.co.entries()].filter(([s]) => s >= 2).map(([score, [visits, outs]]) => ({ score, visits, outs }))
        .sort((a, b) => a.score - b.score),
      phase: { early: avg3(...A.phase.early), late: avg3(...A.phase.late) },
      heat: { seg: A.seg, coords: A.coords.slice(-HEAT_POINTS) },
      unlucky: A.unlucky,
      pbs: A.pbs.slice(-12).reverse(),
      x01Form: { d30: x01avg(A.x01.d30), d30Matches: A.x01.d30[2], before: x01avg(A.x01.before), beforeMatches: A.x01.before[2] },
    };
  }

  // ---- rivalries
  const rivalries = [...rivals.values()].filter((r) => r.results.length >= 3).map((r) => {
    const s = (key) => streaks(r.results.map((x) => x.winner === key));
    const sa = s(r.a.key), sb = s(r.b.key);
    const last = r.results[r.results.length - 1];
    const cur = sa.current.won ? { key: r.a.key, name: r.a.name, n: sa.current.n } : { key: r.b.key, name: r.b.name, n: sb.current.n };
    return {
      a: { key: r.a.key, name: r.a.name, wins: r.results.filter((x) => x.winner === r.a.key).length, longest: sa.longestWin },
      b: { key: r.b.key, name: r.b.name, wins: r.results.filter((x) => x.winner === r.b.key).length, longest: sb.longestWin },
      games: r.results.length, byType: r.byType, last: { date: last.date, winner: last.winner }, streak: cur,
    };
  }).sort((x, y) => y.games - x.games).slice(0, 12);

  // ---- monthly
  const MIN_MONTH_X01 = 5;
  const monthly = [...months.values()].sort((a, b) => b.month.localeCompare(a.month)).slice(0, 12).map((mo) => {
    const per = [...mo.per.values()];
    const top = (arr, f) => arr.filter((x) => f(x) != null).sort((a, b) => f(b) - f(a))[0];
    const champ = top(per.filter((x) => x.x01 >= MIN_MONTH_X01), (x) => x.pts / x.darts);
    const wins = top(per, (x) => x.wins);
    const active = top(per, (x) => x.matches);
    const who = (x, value) => (x ? { key: x.id.key, name: x.id.name, value } : null);
    return {
      month: mo.month, current: mo.month === nowMonth, matches: mo.matches, darts: mo.darts, players: per.length,
      champion: who(champ, champ && avg3(champ.pts, champ.darts)),
      mostWins: who(wins, wins?.wins), mostActive: who(active, active?.matches),
      table: mo.month === nowMonth ? per.map((x) => ({ key: x.id.key, name: x.id.name, matches: x.matches, wins: x.wins, x01: x.x01, avg: avg3(x.pts, x.darts) }))
        .sort((a, b) => (b.x01 >= MIN_MONTH_X01) - (a.x01 >= MIN_MONTH_X01) || (b.avg ?? 0) - (a.avg ?? 0)) : null,
    };
  });

  // ---- most improved (X01 average, last 30 days vs before) and Elo gained in the last 30 days
  const MIN_IMPROVE = 5;
  const improved = [...P.entries()].map(([key, A]) => {
    const x = players[key].x01Form;
    return x.d30Matches >= MIN_IMPROVE && x.beforeMatches >= MIN_IMPROVE ? { key, name: A.id.name, now: x.d30, before: x.before, delta: round(x.d30 - x.before, 2) } : null;
  }).filter(Boolean).sort((a, b) => b.delta - a.delta).slice(0, 5);
  const eloGain = (since) => [...people.values()].filter((p) => p.kind === 'member').map((p) => {
    const h = p.games.x01?.history ?? [];
    const inside = h.filter((e) => Date.parse(e.date) >= since);
    if (!inside.length) return null;
    const before = h.length > inside.length ? h[h.length - inside.length - 1].rating : 1500;
    return { key: p.key, name: p.name, delta: inside[inside.length - 1].rating - before, matches: inside.length };
  }).filter(Boolean).sort((a, b) => b.delta - a.delta);

  // ---- weekly recap
  const wper = [...week.per.values()];
  const best = (f, min = 1) => { const x = wper.filter((p) => f(p) >= min).sort((a, b) => f(b) - f(a))[0]; return x ? { key: x.id.key, name: x.id.name, value: f(x) } : null; };
  const weekElo = eloGain(weekStart)[0];
  const recap = {
    matches: week.matches, darts: week.darts, players: wper.length,
    items: [
      weekElo && weekElo.delta > 0 ? { id: 'pow', label: 'Player of the week', key: weekElo.key, name: weekElo.name, value: `+${weekElo.delta} X01 rating` } : null,
      week.bestAvg ? { id: 'avg', label: 'Best match average', key: week.bestAvg.id.key, name: week.bestAvg.id.name, value: week.bestAvg.value.toFixed(2) } : null,
      week.highCo ? { id: 'co', label: 'Highest checkout', key: week.highCo.id.key, name: week.highCo.id.name, value: week.highCo.value } : null,
      (() => { const x = best((p) => p.t180); return x && { id: '180', label: 'Most 180s', ...x }; })(),
      (() => { const x = best((p) => p.wins); return x && { id: 'wins', label: 'Most wins', ...x }; })(),
      (() => { const x = best((p) => p.matches); return x && { id: 'active', label: 'Most matches', ...x }; })(),
      (() => { const x = best((p) => p.bounces); return x && { id: 'bounce', label: 'Most bounce-outs', ...x }; })(),
    ].filter(Boolean),
  };

  const unlucky = [...P.entries()].map(([key, A]) => ({ key, name: A.id.name, value: A.unlucky })).filter((x) => x.value > 0)
    .sort((a, b) => b.value - a.value).slice(0, 5);

  return {
    players,
    office: {
      rivalries, monthly, improved, eloGain30: eloGain(now - 30 * DAY).slice(0, 5), unlucky, recap,
      activity: { grid, timeZone }, hasCoords: !!calib,
    },
  };
}
