// Pure stats computation: normalized matches + players config -> stats.json object.
// Each game type (X01, Cricket, Bermuda) has its own per-match numbers, aggregates,
// leaderboard, Elo rating, head-to-head and records.

import { extras } from './extras.js';
import { tournaments } from './tournament.js';

const DAY = 24 * 3600 * 1000;
const round = (v, d = 1) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 10 ** d) / 10 ** d);
const ratio = (a, b, mul = 1, d = 1) => (b ? round((a / b) * mul, d) : null);
const dartValue = (d) => d.n * d.m;

/** A dart counts as a checkout attempt when the remaining score can be finished with one double. */
export const onDouble = (rem) => rem === 50 || (rem > 0 && rem <= 40 && rem % 2 === 0);

/** Per-player turns of a leg, with each player's own round number. */
function legTurns(leg, i) {
  return leg.turns.filter((t) => t.p === i);
}

// ================================================================ X01

export function x01Lines(match) {
  const lines = match.players.map(() => ({
    legsPlayed: 0, legsWon: 0, darts: 0, points: 0, f9Darts: 0, f9Points: 0,
    attempts: 0, checkouts: 0, highestCheckout: 0, t180: 0, t140: 0, t100: 0, bestLeg: null,
  }));
  for (const leg of match.legs) {
    lines.forEach((L, i) => {
      const turns = legTurns(leg, i);
      if (!turns.length) return;
      L.legsPlayed++;
      let legDarts = 0;
      turns.forEach((t, k) => {
        legDarts += t.darts.length;
        L.darts += t.darts.length;
        L.points += t.pts;
        if (k < 3) { L.f9Darts += t.darts.length; L.f9Points += t.pts; }
        if (t.pts === 180) L.t180++;
        else if (t.pts >= 140) L.t140++;
        else if (t.pts >= 100) L.t100++;
        if (match.outMode === 'Double') {
          let rem = t.before;
          for (const d of t.darts) {
            if (onDouble(rem)) L.attempts++;
            rem -= dartValue(d);
          }
        }
        if (t.out) {
          L.checkouts++;
          L.highestCheckout = Math.max(L.highestCheckout, t.before);
        }
      });
      if (leg.winner === i) {
        L.legsWon++;
        if (!L.bestLeg || legDarts < L.bestLeg) L.bestLeg = legDarts;
      }
    });
  }
  return lines.map((L) => ({ ...L, avg: L.darts ? (L.points / L.darts) * 3 : null }));
}
// Backwards-compatible name used by tests.
export const matchLines = x01Lines;

const X01 = {
  label: 'X01',
  lines: x01Lines,
  metric: (L) => L.avg, // charted per match
  // Raw totals per match for the progression chart (so averages over several matches are weighted right).
  raw: (L) => ({ pts: L.points, darts: L.darts, f9p: L.f9Points, f9d: L.f9Darts, co: L.checkouts, att: L.attempts }),
  summary: (L) => ({ legs: L.legsWon, stat: round(L.avg, 1) }),
  sums: ['legsPlayed', 'legsWon', 'darts', 'points', 'f9Darts', 'f9Points', 'attempts', 'checkouts', 't180', 't140', 't100'],
  extra: (A, L, m) => {
    A.highestCheckout = Math.max(A.highestCheckout ?? 0, L.highestCheckout);
    if (m.startScore === 501 && L.bestLeg && (!A.bestLeg501 || L.bestLeg < A.bestLeg501)) A.bestLeg501 = L.bestLeg;
    if (L.avg != null && (A.bestMatchAvg == null || L.avg > A.bestMatchAvg)) A.bestMatchAvg = L.avg;
  },
  finish: (A) => ({
    legsPlayed: A.legsPlayed,
    legsWon: A.legsWon,
    legWinRate: ratio(A.legsWon, A.legsPlayed, 100),
    avg: ratio(A.points, A.darts, 3, 2),
    first9: ratio(A.f9Points, A.f9Darts, 3, 2),
    checkoutPct: ratio(A.checkouts, A.attempts, 100),
    checkouts: A.checkouts,
    doubleAttempts: A.attempts,
    highestCheckout: A.highestCheckout || null,
    t180: A.t180,
    t140: A.t140,
    t100: A.t100,
    bestLeg501: A.bestLeg501 ?? null,
    bestMatchAvg: round(A.bestMatchAvg, 2),
    darts: A.darts,
  }),
  sortKey: 'avg',
  records: [
    { id: 'highestCheckout', value: (L) => L.highestCheckout || null },
    { id: 'bestLeg501', value: (L, m) => (m.startScore === 501 ? L.bestLeg : null), lower: true },
    { id: 'bestMatchAvg', value: (L) => (L.darts >= 9 ? round(L.avg, 2) : null) },
    { id: 'most180sMatch', value: (L) => L.t180 || null },
  ],
};

// ================================================================ Cricket

const CRICKET_NUMBERS = new Set([15, 16, 17, 18, 19, 20, 25]);
/** Marks a dart scores on the cricket board (single 1, double 2, triple 3; outer bull 1, bull 2). */
export const cricketMarks = (d) => (d.m > 0 && CRICKET_NUMBERS.has(d.n) ? d.m : 0);

export function cricketLines(match) {
  const lines = match.players.map(() => ({
    legsPlayed: 0, legsWon: 0, rounds: 0, darts: 0, marks: 0, triples: 0, bullMarks: 0,
    r5: 0, r7: 0, r9: 0, bestRound: 0,
  }));
  for (const leg of match.legs) {
    lines.forEach((L, i) => {
      const turns = legTurns(leg, i);
      if (!turns.length) return;
      L.legsPlayed++;
      if (leg.winner === i) L.legsWon++;
      for (const t of turns) {
        L.rounds++;
        L.darts += t.darts.length;
        let marks = 0;
        for (const d of t.darts) {
          const mk = cricketMarks(d);
          marks += mk;
          if (mk && d.n === 25) L.bullMarks += mk;
          if (mk && d.m === 3) L.triples++;
        }
        L.marks += marks;
        L.bestRound = Math.max(L.bestRound, marks);
        if (marks === 9) L.r9++;
        if (marks >= 7) L.r7++;
        if (marks >= 5) L.r5++;
      }
    });
  }
  return lines.map((L) => ({ ...L, mpr: L.rounds ? L.marks / L.rounds : null }));
}

/**
 * Replays cricket scoring. Marks beyond 3 on a number score its value (bull 25 per mark)
 * while an opponent still has it open.
 * Standard: the thrower gets the points. Cut-throat: every opponent with it open gets them.
 * Returns per player { points (all legs), maxLegPoints, given (cut-throat points dealt out) }.
 */
export function cricketPoints(match) {
  const out = match.players.map(() => ({ points: 0, maxLegPoints: 0, given: 0 }));
  for (const leg of match.legs) {
    const marks = match.players.map(() => new Map());
    const pts = match.players.map(() => 0);
    for (const t of leg.turns) {
      for (const d of t.darts) {
        const mk = cricketMarks(d);
        if (!mk) continue;
        const before = marks[t.p].get(d.n) ?? 0;
        const extra = Math.max(0, mk - Math.max(0, 3 - before));
        marks[t.p].set(d.n, Math.min(3, before + mk));
        if (!extra) continue;
        const value = extra * d.n;
        const open = match.players.map((_, o) => o).filter((o) => o !== t.p && (marks[o].get(d.n) ?? 0) < 3);
        if (!open.length) continue;
        if (match.cutthroat) {
          for (const o of open) pts[o] += value;
          out[t.p].given += value * open.length;
        } else {
          pts[t.p] += value;
        }
      }
    }
    pts.forEach((v, i) => {
      out[i].points += v;
      out[i].maxLegPoints = Math.max(out[i].maxLegPoints, v);
    });
  }
  return out;
}

const CRICKET = {
  label: 'Cricket',
  lines: cricketLines,
  metric: (L) => L.mpr,
  raw: (L) => ({ marks: L.marks, rounds: L.rounds, triples: L.triples }),
  summary: (L) => ({ legs: L.legsWon, stat: round(L.mpr, 2) }),
  sums: ['legsPlayed', 'legsWon', 'rounds', 'darts', 'marks', 'triples', 'bullMarks', 'r5', 'r7', 'r9'],
  extra: (A, L) => {
    A.bestRound = Math.max(A.bestRound ?? 0, L.bestRound);
    if (L.mpr != null && (A.bestMatchMpr == null || L.mpr > A.bestMatchMpr)) A.bestMatchMpr = L.mpr;
  },
  finish: (A) => ({
    legsPlayed: A.legsPlayed,
    legsWon: A.legsWon,
    legWinRate: ratio(A.legsWon, A.legsPlayed, 100),
    mpr: ratio(A.marks, A.rounds, 1, 2),
    marks: A.marks,
    rounds: A.rounds,
    triples: A.triples,
    bullMarks: A.bullMarks,
    r5: A.r5,
    r7: A.r7,
    r9: A.r9,
    bestRound: A.bestRound || null,
    bestMatchMpr: round(A.bestMatchMpr, 2),
  }),
  sortKey: 'mpr',
  records: [
    { id: 'bestMatchMpr', value: (L) => (L.rounds >= 3 ? round(L.mpr, 2) : null) },
    { id: 'most9MarkRounds', value: (L) => L.r9 || null },
    { id: 'mostTriplesMatch', value: (L) => L.triples || null },
  ],
};

// ================================================================ Bermuda
// Rounds: 12, 13, 14, any double, 15, 16, 17, any triple, 18, 19, 20, outer bull (any bull), bullseye.
// Hits on the round's target add their value; a round without a hit halves the score.

export const BERMUDA_TARGETS = [12, 13, 14, 'D', 15, 16, 17, 'T', 18, 19, 20, 25, 50];
export const BERMUDA_LABELS = ['12', '13', '14', 'Double', '15', '16', '17', 'Triple', '18', '19', '20', '25', 'Bull'];

export function bermudaDartPoints(target, d) {
  if (!d.m) return 0;
  if (target === 'D') return d.m === 2 ? dartValue(d) : 0;
  if (target === 'T') return d.m === 3 ? dartValue(d) : 0;
  if (target === 50) return d.n === 25 && d.m === 2 ? 50 : 0;
  return d.n === target ? dartValue(d) : 0;
}

export function bermudaLines(match) {
  const lines = match.players.map(() => ({
    score: 0, rounds: 0, darts: 0, hits: 0, halvings: 0, bestRound: 0,
  }));
  for (const leg of match.legs) {
    lines.forEach((L, i) => {
      let score = 0;
      legTurns(leg, i).slice(0, BERMUDA_TARGETS.length).forEach((t, r) => {
        const target = BERMUDA_TARGETS[r];
        let pts = 0;
        for (const d of t.darts) {
          const p = bermudaDartPoints(target, d);
          if (p) { L.hits++; pts += p; }
        }
        L.rounds++;
        L.darts += t.darts.length;
        if (pts) {
          score += pts;
          L.bestRound = Math.max(L.bestRound, pts);
        } else {
          score = Math.floor(score / 2);
          L.halvings++;
        }
      });
      L.score += score;
    });
  }
  // Trust Autodarts' own final points when it provides them.
  if (match.finalScores) lines.forEach((L, i) => { L.score = match.finalScores[i]; });
  return lines;
}

const BERMUDA = {
  label: 'Bermuda',
  lines: bermudaLines,
  metric: (L) => L.score,
  raw: (L) => ({ score: L.score, hits: L.hits, darts: L.darts }),
  summary: (L) => ({ legs: null, stat: L.score }),
  sums: ['score', 'rounds', 'darts', 'hits', 'halvings'],
  extra: (A, L) => {
    A.bestRound = Math.max(A.bestRound ?? 0, L.bestRound);
    A.bestScore = Math.max(A.bestScore ?? 0, L.score);
  },
  finish: (A) => ({
    avgScore: ratio(A.score, A.matches, 1, 0),
    bestScore: A.bestScore ?? null,
    hitRate: ratio(A.hits, A.darts, 100),
    halvingsPerGame: ratio(A.halvings, A.matches, 1, 1),
    bestRound: A.bestRound || null,
    hits: A.hits,
    darts: A.darts,
  }),
  sortKey: 'avgScore',
  records: [
    { id: 'bestScore', value: (L) => L.score || null },
    { id: 'bestRound', value: (L) => L.bestRound || null },
  ],
};

export const GAMES = { x01: X01, cricket: CRICKET, bermuda: BERMUDA };

// ================================================================ fun stats & achievements (all game types)

export const segName = (d) => (d.b ? 'Bounce-out' : !d.m ? 'Miss' : d.n === 25 ? (d.m === 2 ? 'Bull' : '25') : `${'SDT'[d.m - 1]}${d.n}`);

/** 0 = no classic; 1/2/3 = classic / double classic / triple classic (20, 1 and 5 in one turn, same ring). */
export function classicLevel(darts) {
  if (darts.length !== 3) return 0;
  const nums = darts.map((d) => d.n).sort((a, b) => a - b).join(',');
  const m = darts[0].m;
  return nums === '1,5,20' && m > 0 && darts.every((d) => d.m === m) ? m : 0;
}

/** Shanghai: single, double and triple of the same number (1–20) in one turn. Returns the number or 0. */
export function shanghaiNumber(darts) {
  if (darts.length !== 3) return 0;
  const n = darts[0].n;
  const ms = darts.map((d) => d.m).sort().join('');
  return n >= 1 && n <= 20 && darts.every((d) => d.n === n) && ms === '123' ? n : 0;
}

export function funLines(match) {
  const lines = match.players.map(() => ({
    darts: 0, misses: 0, bounces: 0, t1: 0, classics: 0, doubleClassics: 0, tripleClassics: 0, shanghais: 0,
  }));
  for (const leg of match.legs) {
    for (const t of leg.turns) {
      const L = lines[t.p];
      if (!L) continue;
      for (const d of t.darts) {
        L.darts++;
        if (!d.m) L.misses++;
        if (d.b) L.bounces++;
        if (d.n === 1 && d.m === 3) L.t1++;
      }
      const c = classicLevel(t.darts);
      if (c === 1) L.classics++;
      if (c === 2) L.doubleClassics++;
      if (c === 3) L.tripleClassics++;
      if (shanghaiNumber(t.darts)) L.shanghais++;
    }
  }
  return lines;
}

/** Everything worth shouting about in one match: [{ p, type, value, detail }] in throw order. */
export function matchAchievements(match) {
  const out = [];
  const push = (p, type, value = null, darts = null) => out.push({ p, type, value, detail: darts ? darts.map(segName).join(' ') : null });
  for (const leg of match.legs) {
    const legDarts = match.players.map(() => 0);
    for (const t of leg.turns) {
      legDarts[t.p] += t.darts.length;
      const last = t.darts[t.darts.length - 1];
      const shanghai = shanghaiNumber(t.darts);
      let shanghaiUsed = false;

      if (match.type === 'x01') {
        if (t.pts === 180) push(t.p, '180');
        if (t.out) {
          if (t.before === 170) push(t.p, 'bigFish', 170, t.darts);
          else if (t.before >= 100 && shanghai) { push(t.p, 'shanghaiOut', t.before, t.darts); shanghaiUsed = true; }
          else if (t.before >= 100) push(t.p, 'tonOut', t.before, t.darts);
          if (last?.n === 25 && last.m === 2) push(t.p, 'bullFinish', t.before, t.darts);
          if (last?.n === 1 && last.m === 2) push(t.p, 'madhouse', t.before, t.darts);
        }
      }
      if (match.type === 'cricket' && t.darts.reduce((s, d) => s + cricketMarks(d), 0) === 9) push(t.p, 'nineMarks', 9, t.darts);
      if (shanghai && !shanghaiUsed) push(t.p, 'shanghai', shanghai, t.darts);
      const c = classicLevel(t.darts);
      if (c === 2) push(t.p, 'doubleClassic', 52, t.darts);
      if (c === 3) push(t.p, 'tripleClassic', 78, t.darts);
      if (t.darts.length === 3 && t.darts.every((d) => d.n === 25 && d.m > 0)) push(t.p, 'hatTrick', null, t.darts);
    }
    if (match.type === 'x01' && match.startScore === 501 && leg.winner >= 0 && legDarts[leg.winner] === 9) push(leg.winner, 'nineDarter', 9);
  }
  if (match.type === 'bermuda') {
    bermudaLines(match).forEach((L, i) => {
      if (L.rounds === BERMUDA_TARGETS.length && L.halvings === 0) push(i, 'bermudaClean', L.score);
    });
  }
  return out;
}

// ================================================================ identity

export function makeResolver(matches, cfg = {}) {
  const members = cfg.players ?? [];
  const byUser = new Map();
  const byName = new Map();
  for (const m of members) {
    for (const u of m.userIds ?? []) byUser.set(u, m);
    for (const n of [m.name, ...(m.aliases ?? [])]) if (n) byName.set(n.toLowerCase(), m);
  }
  const guestMin = cfg.guestMinMatches ?? 3;
  const publishAccounts = cfg.publishUnconfiguredAccounts ?? true;

  // Count appearances of unconfigured guest names, to tell regulars from one-off visitors.
  const guestCounts = new Map();
  for (const mt of matches) {
    for (const p of mt.players) {
      if (p.userId || byName.has(p.name.toLowerCase())) continue;
      const k = p.name.toLowerCase();
      guestCounts.set(k, (guestCounts.get(k) ?? 0) + 1);
    }
  }

  return (p) => {
    const member = (p.userId && byUser.get(p.userId)) || byName.get(p.name.toLowerCase());
    if (member) {
      return member.hidden
        ? { key: `m:${member.id}`, name: 'Anonymous', kind: 'hidden' }
        : { key: `m:${member.id}`, name: member.name, kind: 'member' };
    }
    if (p.userId) {
      return publishAccounts
        ? { key: `u:${p.userId}`, name: p.name, kind: 'member' }
        : { key: `u:${p.userId}`, name: 'Anonymous', kind: 'hidden' };
    }
    const k = p.name.toLowerCase();
    if ((guestCounts.get(k) ?? 0) >= guestMin) return { key: `g:${k}`, name: p.name, kind: 'member' };
    return { key: `v:${k}`, name: 'Visitor', kind: 'visitor' };
  };
}

// ================================================================ main

function emptyAgg() {
  return { matches: 0, wins: 0 };
}

const FUN_KEYS = ['darts', 'misses', 'bounces', 't1', 'classics', 'doubleClassics', 'tripleClassics', 'shanghais'];
const emptyFun = () => ({ ...Object.fromEntries(FUN_KEYS.map((k) => [k, 0])), ach: {} });
const emptyCt = () => ({ games: 0, wins: 0, total: 0, high: 0, given: 0 });

function finishFun(A) {
  const total = Object.values(A.ach).reduce((a, b) => a + b, 0);
  return {
    ...Object.fromEntries(FUN_KEYS.map((k) => [k, A[k]])),
    missPct: ratio(A.misses, A.darts, 100),
    t180: A.ach['180'] ?? 0,
    tonOuts: (A.ach.tonOut ?? 0) + (A.ach.shanghaiOut ?? 0) + (A.ach.bigFish ?? 0),
    bullFinishes: A.ach.bullFinish ?? 0,
    achievements: total,
    ach: A.ach,
  };
}

function finishCt(A) {
  return { games: A.games, wins: A.wins, highScore: A.high, avgScore: ratio(A.total, A.games, 1, 0), given: A.given, avgGiven: ratio(A.given, A.games, 1, 0) };
}

function addLine(G, A, L, won, match) {
  A.matches++;
  if (won) A.wins++;
  for (const k of G.sums) A[k] = (A[k] ?? 0) + L[k];
  G.extra(A, L, match);
}

function finishAgg(G, A) {
  return {
    matches: A.matches,
    wins: A.wins,
    losses: A.matches - A.wins,
    winRate: ratio(A.wins, A.matches, 100),
    ...G.finish(A),
  };
}

export function computeStats(normalized, cfg = {}, { now = Date.now() } = {}) {
  const matches = normalized
    .filter((m) => m.players.length >= 2 && m.winner >= 0)
    .sort((a, b) => String(a.finishedAt).localeCompare(String(b.finishedAt)));
  const resolve = makeResolver(matches, cfg);
  const minMatches = cfg.minMatchesForRanking ?? 3;
  // Elo needs more games than the leaderboard before it means much; below this it's "provisional".
  const minRated = cfg.minMatchesForRating ?? 20;
  const periods = { all: () => true, d30: (m) => now - Date.parse(m.finishedAt) <= 30 * DAY };
  const types = Object.keys(GAMES);

  // key -> { name, kind, lastPlayed, overall:{all,d30}, games: { type: { agg:{all,d30}, rating, history, h2h } } }
  const people = new Map();
  const person = (id) => {
    if (!people.has(id.key)) {
      const games = Object.fromEntries(types.map((t) => [t, { agg: { all: emptyAgg(), d30: emptyAgg() }, rating: 1500, history: [], h2h: new Map() }]));
      people.set(id.key, {
        ...id, lastPlayed: null, overall: { all: emptyAgg(), d30: emptyAgg() }, games,
        fun: { all: emptyFun(), d30: emptyFun() }, ct: { all: emptyCt(), d30: emptyCt() }, achievements: [],
      });
    }
    return people.get(id.key);
  };

  const recent = [];
  const records = Object.fromEntries(types.map((t) => [t, {}]));
  const counts = Object.fromEntries([...types, 'other'].map((t) => [t, 0]));
  const feed = [];

  for (const m of matches) {
    const ids = m.players.map(resolve);
    const ps = ids.map(person);
    const G = GAMES[m.type];
    counts[G ? m.type : 'other']++;

    ps.forEach((p, i) => {
      p.lastPlayed = m.finishedAt;
      for (const [name, test] of Object.entries(periods)) {
        if (!test(m)) continue;
        p.overall[name].matches++;
        if (i === m.winner) p.overall[name].wins++;
      }
    });

    // Fun counters + achievements: every game type counts.
    const inPeriods = Object.entries(periods).filter(([, test]) => test(m)).map(([name]) => name);
    funLines(m).forEach((L, i) => {
      for (const per of inPeriods) for (const k of FUN_KEYS) ps[i].fun[per][k] += L[k];
    });
    for (const a of matchAchievements(m)) {
      const p = ps[a.p];
      if (!p || p.kind === 'hidden') continue;
      const entry = {
        type: a.type, value: a.value, detail: a.detail, date: m.finishedAt, matchId: m.id,
        game: m.type, variant: m.type === 'x01' ? String(m.startScore) : m.variant,
        key: p.kind === 'member' ? p.key : null, name: p.name,
      };
      feed.push(entry);
      p.achievements.push(entry);
      for (const per of inPeriods) p.fun[per].ach[a.type] = (p.fun[per].ach[a.type] ?? 0) + 1;
    }
    if (m.type === 'cricket' && m.cutthroat) {
      cricketPoints(m).forEach((c, i) => {
        for (const per of inPeriods) {
          const A = ps[i].ct[per];
          A.games++;
          if (i === m.winner) A.wins++;
          A.total += c.points;
          A.high = Math.max(A.high, c.maxLegPoints);
          A.given += c.given;
        }
      });
    }

    let lines = null;
    if (G) {
      lines = G.lines(m);
      const g = ps.map((p) => p.games[m.type]);

      // Elo per game type: winner vs every other player, K split over opponents.
      const K = 32 / (ps.length - 1);
      const w = g[m.winner];
      const deltas = g.map(() => 0);
      g.forEach((x, i) => {
        if (i === m.winner || x === w) return;
        const d = K * (1 - 1 / (1 + 10 ** ((x.rating - w.rating) / 400)));
        deltas[m.winner] += d;
        deltas[i] -= d;
      });
      g.forEach((x, i) => { x.rating += deltas[i]; });

      ps.forEach((p, i) => {
        const won = i === m.winner;
        const x = g[i];
        for (const [name, test] of Object.entries(periods)) if (test(m)) addLine(G, x.agg[name], lines[i], won, m);
        const metric = G.metric(lines[i]);
        x.history.push({ date: m.finishedAt, matchId: m.id, won, value: metric == null ? null : round(metric, 2), rating: Math.round(x.rating), s: G.raw(lines[i]) });
        ps.forEach((o, j) => {
          if (j === i || o.key === p.key) return;
          const h = x.h2h.get(o.key) ?? { key: o.key, name: o.name, kind: o.kind, wins: 0, losses: 0 };
          if (won) h.wins++;
          else if (j === m.winner) h.losses++;
          x.h2h.set(o.key, h);
        });

        if (p.kind === 'member') {
          for (const r of G.records) {
            const v = r.value(lines[i], m);
            if (v == null) continue;
            const cur = records[m.type][r.id];
            if (!cur || (r.lower ? v < cur.value : v > cur.value)) {
              records[m.type][r.id] = { value: v, name: p.name, key: p.key, date: m.finishedAt, matchId: m.id };
            }
          }
        }
      });
    }

    recent.push({
      id: m.id,
      date: m.finishedAt,
      type: G ? m.type : 'other',
      variant: m.type === 'x01' ? String(m.startScore) : m.variant,
      winner: m.winner,
      players: ps.map((p, i) => ({
        key: p.kind === 'member' ? p.key : null,
        name: p.name,
        ...(G ? G.summary(lines[i]) : { legs: null, stat: m.finalScores?.[i] ?? null }),
      })),
    });
  }

  const visible = [...people.values()].filter((p) => p.kind === 'member');
  const anonymizeH2h = (list) => list
    .map((h) => (h.kind === 'member' ? h : { ...h, key: null, name: h.kind === 'visitor' ? 'Visitors' : 'Anonymous' }))
    .reduce((acc, h) => {
      const same = acc.find((a) => a.key === h.key && a.name === h.name);
      if (same) { same.wins += h.wins; same.losses += h.losses; } else acc.push({ ...h });
      return acc;
    }, [])
    .map(({ kind, ...h }) => h)
    .sort((a, b) => b.wins + b.losses - (a.wins + a.losses));

  const ex = extras({ matches, resolve, people, x01Lines, now, timeZone: cfg.timeZone ?? 'Europe/Brussels' });

  const players = {};
  for (const p of visible) {
    const overallFinish = (A) => ({ matches: A.matches, wins: A.wins, losses: A.matches - A.wins, winRate: ratio(A.wins, A.matches, 100) });
    players[p.key] = {
      key: p.key,
      name: p.name,
      lastPlayed: p.lastPlayed,
      overall: { all: overallFinish(p.overall.all), d30: overallFinish(p.overall.d30) },
      games: Object.fromEntries(types.filter((t) => p.games[t].agg.all.matches).map((t) => {
        const x = p.games[t];
        return [t, {
          rating: Math.round(x.rating),
          rated: x.agg.all.matches >= minRated,
          all: finishAgg(GAMES[t], x.agg.all),
          d30: finishAgg(GAMES[t], x.agg.d30),
          form: x.history.slice(-10).map((h) => (h.won ? 'W' : 'L')),
          history: x.history,
          h2h: anonymizeH2h([...x.h2h.values()]),
        }];
      })),
      fun: { all: finishFun(p.fun.all), d30: finishFun(p.fun.d30), achievements: p.achievements.slice(-50).reverse() },
      cutthroat: p.ct.all.games ? { all: finishCt(p.ct.all), d30: finishCt(p.ct.d30) } : null,
      x: ex.players[p.key] ?? null,
    };
  }

  const leaderboard = {};
  for (const t of types) {
    const G = GAMES[t];
    leaderboard[t] = {};
    for (const period of Object.keys(periods)) {
      leaderboard[t][period] = visible
        .filter((p) => p.games[t].agg[period].matches > 0)
        .map((p) => ({
          key: p.key,
          name: p.name,
          rating: Math.round(p.games[t].rating),
          rated: p.games[t].agg.all.matches >= minRated,
          ranked: p.games[t].agg[period].matches >= minMatches,
          form: p.games[t].history.slice(-5).map((h) => (h.won ? 'W' : 'L')),
          ...finishAgg(G, p.games[t].agg[period]),
        }))
        .sort((a, b) => (b.ranked - a.ranked) || (b.winRate - a.winRate) || ((b[G.sortKey] ?? 0) - (a[G.sortKey] ?? 0)));
    }
  }

  // Activity in the last 7 days (relative to when stats.json is built, i.e. right after a match).
  const week = matches.filter((m) => now - Date.parse(m.finishedAt) <= 7 * DAY);
  const activity = {
    days: 7,
    matches: week.length,
    legs: week.reduce((n, m) => n + (m.legs.length || 1), 0),
    players: new Set(week.flatMap((m) => m.players.map((p) => resolve(p).key))).size,
    byType: Object.fromEntries([...types, 'other'].map((t) => {
      const ms = week.filter((m) => (GAMES[m.type] ? m.type : 'other') === t);
      return [t, { matches: ms.length, legs: ms.reduce((n, m) => n + (m.legs.length || 1), 0) }];
    })),
  };

  const fun = { leaderboard: {}, cutthroat: {}, achievements: feed.slice(-100).reverse() };
  for (const period of Object.keys(periods)) {
    fun.leaderboard[period] = visible
      .filter((p) => p.fun[period].darts > 0)
      .map((p) => ({ key: p.key, name: p.name, ...finishFun(p.fun[period]) }))
      .sort((a, b) => b.misses - a.misses);
    fun.cutthroat[period] = visible
      .filter((p) => p.ct[period].games > 0)
      .map((p) => ({ key: p.key, name: p.name, ...finishCt(p.ct[period]) }))
      .sort((a, b) => b.highScore - a.highScore);
  }

  return {
    generatedAt: new Date(now).toISOString(),
    minMatchesForRanking: minMatches,
    minMatchesForRating: minRated,
    totals: {
      matches: matches.length,
      byType: counts,
      darts: matches.reduce((s, m) => s + m.legs.reduce((t, l) => t + l.turns.reduce((u, x) => u + x.darts.length, 0), 0), 0),
      players: visible.length,
    },
    leaderboard,
    activity,
    office: ex.office,
    tournaments: tournaments(cfg.tournaments ?? [], { matches, resolve, x01Lines, now }),
    fun,
    records,
    players,
    recentMatches: recent.slice(-40).reverse(),
  };
}
