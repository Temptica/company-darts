// Generates fake matches (in Autodarts-like raw format) for previewing the site
// and testing the pipeline without the real board.
// Usage: npm run sample [-- outDir count]   (default: data-sample, 200 matches)
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './config.js';
import { scoreTurn } from './normalize.js';
import { BERMUDA_TARGETS, bermudaDartPoints } from './stats.js';

const outDir = path.resolve(ROOT, process.argv[2] ?? 'data-sample');
const count = Number(process.argv[3] ?? 200);

// Deterministic RNG so previews are stable.
let seed = 42;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 2 ** 32) / 2 ** 32);
const choice = (a) => a[Math.floor(rnd() * a.length)];

const BOARD = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
const roster = [
  { name: 'Alex', userId: 'u-alex', skill: 0.42 },
  { name: 'Sam', userId: 'u-sam', skill: 0.35 },
  { name: 'Jordan', userId: 'u-jordan', skill: 0.3 },
  { name: 'Robin', userId: 'u-robin', skill: 0.25 },
  { name: 'Kim', userId: 'u-kim', skill: 0.22 },
  { name: 'Charlie', userId: null, skill: 0.2 }, // fixed-name regular without account
  { name: 'Lou', userId: 'u-lou', skill: 0.17 },
];
const visitors = [{ name: 'Guest Pete', userId: null, skill: 0.12 }, { name: 'Visitor', userId: null, skill: 0.1 }];

function aim(rem) {
  if (rem > 60) return { n: 20, m: 3 };
  if (rem === 50) return { n: 25, m: 2 };
  if (rem <= 40 && rem % 2 === 0) return { n: rem / 2, m: 2 };
  for (const leave of [32, 40, 16, 24, 36, 20, 8]) {
    const s = rem - leave;
    if (s >= 1 && s <= 20) return { n: s, m: 1 };
    if (s > 20 && s <= 60 && s % 3 === 0 && s / 3 <= 20) return { n: s / 3, m: 3 };
  }
  return { n: Math.min(20, rem - 2) || 1, m: 1 };
}

function throwDart(target, skill) {
  const r = rnd();
  if (r < skill) return target;
  if (target.n === 25) return r < skill + 0.4 ? { n: 25, m: 1 } : { n: choice(BOARD), m: 1 };
  const i = BOARD.indexOf(target.n);
  if (r < skill + 0.45) return { n: target.n, m: 1 };
  if (r < 0.93) return { n: BOARD[(i + (rnd() < 0.5 ? 1 : 19)) % 20], m: target.m === 2 ? 0 : target.m === 3 && rnd() < 0.3 ? 3 : 1 };
  return { n: 0, m: 0, b: rnd() < 0.15 ? 1 : 0 };
}

const segName = (d) => (d.b ? 'Bounceout' : d.m === 0 ? 'Miss' : d.n === 25 ? (d.m === 2 ? 'Bull' : '25') : `${['', 'S', 'D', 'T'][d.m]}${d.n}`);

function playLeg(players, startScore, starter) {
  const rem = players.map(() => startScore);
  const turns = [];
  for (let round = 0; round < 60; round++) {
    for (let k = 0; k < players.length; k++) {
      const p = (starter + k) % players.length;
      const darts = [];
      let cur = rem[p];
      for (let i = 0; i < 3 && cur > 0; i++) {
        const d = throwDart(aim(cur), players[p].skill);
        darts.push(d.m === 0 ? { n: 0, m: 0, b: d.b } : d);
        const r = scoreTurn(rem[p], darts);
        if (r.bust || r.out) break;
        cur = rem[p] - r.pts;
      }
      const r = scoreTurn(rem[p], darts);
      rem[p] -= r.pts;
      turns.push({ playerId: `p${p}`, throws: darts.map(toThrow) });
      if (r.out) return { winner: p, turns };
    }
  }
  return { winner: -1, turns };
}

// Fake board position for a dart, deliberately in a different unit and orientation than the site uses
// (mm / 200, y pointing down like screen coordinates) so the calibration in extras.js gets exercised.
const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
function coordsFor(d) {
  const between = (a, b) => a + Math.random() * (b - a);
  let r, deg;
  if (!d.m) { r = between(171, 200); deg = Math.random() * 360; }
  else if (d.n === 25) { r = d.m === 2 ? between(0, 6) : between(7, 15.5); deg = Math.random() * 360; }
  else {
    r = d.m === 3 ? between(100, 106) : d.m === 2 ? between(163, 169) : Math.random() < 0.45 ? between(17, 98) : between(108, 161);
    deg = 90 - ORDER.indexOf(d.n) * 18 + between(-8, 8);
  }
  const a = (deg * Math.PI) / 180;
  return { x: Math.round((r * Math.cos(a)) / 200 * 1e4) / 1e4, y: Math.round((-r * Math.sin(a)) / 200 * 1e4) / 1e4 };
}
const toThrow = (d) => ({ segment: { name: segName(d), number: d.n, multiplier: d.m }, coords: coordsFor(d) });

// ---- Cricket: close 20..15 and bull; extra marks score while an opponent is still open.
const CRICKET = [20, 19, 18, 17, 16, 15, 25];
function playCricketLeg(players, starter, cut = false) {
  const marks = players.map(() => Object.fromEntries(CRICKET.map((n) => [n, 0])));
  const points = players.map(() => 0);
  const turns = [];
  const closedAll = (p) => CRICKET.every((n) => marks[p][n] >= 3);
  for (let round = 0; round < 40; round++) {
    for (let k = 0; k < players.length; k++) {
      const p = (starter + k) % players.length;
      const darts = [];
      for (let i = 0; i < 3; i++) {
        const open = CRICKET.find((n) => marks[p][n] < 3);
        const scoring = CRICKET.find((n) => players.some((_, o) => o !== p && marks[o][n] < 3));
        const tgt = open ?? scoring ?? 20;
        const d = throwDart(tgt === 25 ? { n: 25, m: 2 } : { n: tgt, m: 3 }, players[p].skill + 0.1);
        darts.push(d.m === 0 ? { n: 0, m: 0, b: d.b } : d);
        if (d.m && CRICKET.includes(d.n)) {
          const before = marks[p][d.n];
          marks[p][d.n] = Math.min(3, before + d.m);
          const extra = before + d.m - marks[p][d.n];
          if (extra) {
            const open = players.map((_, o) => o).filter((o) => o !== p && marks[o][d.n] < 3);
            if (cut) open.forEach((o) => { points[o] += extra * d.n; });
            else if (open.length) points[p] += extra * d.n;
          }
        }
        if (closedAll(p) && (cut ? points[p] <= Math.min(...points) : points[p] >= Math.max(...points))) {
          turns.push({ playerId: `p${p}`, throws: darts.map(toThrow) });
          return { winner: p, turns };
        }
      }
      turns.push({ playerId: `p${p}`, throws: darts.map(toThrow) });
    }
  }
  return { winner: points.indexOf(cut ? Math.min(...points) : Math.max(...points)), turns };
}

// ---- Bermuda: one leg of 13 rounds.
function playBermuda(players) {
  const aimFor = (t) => (t === 'D' ? { n: 20, m: 2 } : t === 'T' ? { n: 20, m: 3 } : t === 25 ? { n: 25, m: 1 } : t === 50 ? { n: 25, m: 2 } : { n: t, m: 3 });
  const scores = players.map(() => 0);
  const turns = [];
  BERMUDA_TARGETS.forEach((t) => {
    players.forEach((pl, p) => {
      const darts = [0, 1, 2].map(() => { const d = throwDart(aimFor(t), pl.skill + 0.15); return d.m === 0 ? { n: 0, m: 0, b: d.b } : d; });
      const pts = darts.reduce((s, d) => s + bermudaDartPoints(t, d), 0);
      scores[p] = pts ? scores[p] + pts : Math.floor(scores[p] / 2);
      turns.push({ playerId: `p${p}`, throws: darts.map(toThrow) });
    });
  });
  const winner = scores.indexOf(Math.max(...scores));
  return { winner, games: [{ winnerPlayerId: `p${winner}`, turns }] };
}

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(path.join(outDir, 'matches'), { recursive: true });
const start = Date.now() - 90 * 24 * 3600 * 1000;
for (let i = 0; i < count; i++) {
  const pool = rnd() < 0.08 ? [...roster, ...visitors] : roster;
  const n = rnd() < 0.8 ? 2 : 3;
  const players = [];
  while (players.length < n) { const c = choice(pool); if (!players.includes(c)) players.push(c); }
  const kind = rnd();
  const legsToWin = rnd() < 0.5 ? 1 : 2;
  let variant, settings, games = [], winner;

  if (kind < 0.25) {
    variant = 'Cricket';
    const cut = rnd() < 0.4;
    settings = { mode: cut ? 'Cut Throat' : 'Standard' };
    const won = players.map(() => 0);
    while (Math.max(...won) < legsToWin) {
      const leg = playCricketLeg(players, games.length % n, cut);
      won[leg.winner]++;
      games.push({ winnerPlayerId: `p${leg.winner}`, turns: leg.turns });
    }
    winner = won.indexOf(Math.max(...won));
  } else if (kind < 0.4) {
    variant = 'Bermuda';
    settings = {};
    ({ winner, games } = playBermuda(players));
  } else {
    variant = 'X01';
    const startScore = rnd() < 0.75 ? 501 : 301;
    settings = { baseScore: startScore, inMode: 'Straight', outMode: 'Double' };
    const won = players.map(() => 0);
    while (Math.max(...won) < legsToWin) {
      const leg = playLeg(players, startScore, games.length % n);
      if (leg.winner < 0) break;
      won[leg.winner]++;
      games.push({ winnerPlayerId: `p${leg.winner}`, turns: leg.turns });
    }
    winner = won.indexOf(Math.max(...won));
  }

  const finishedAt = new Date(start + (i / count) * 90 * 24 * 3600 * 1000 + rnd() * 3600e3).toISOString();
  const match = {
    id: `sample-${String(i).padStart(4, '0')}`,
    finishedAt,
    variant,
    settings,
    players: players.map((p, j) => ({ id: `p${j}`, name: p.name, userId: p.userId })),
    winner,
    games,
  };
  fs.writeFileSync(path.join(outDir, 'matches', `${match.id}.json`), JSON.stringify({ fetchedAt: finishedAt, match }));
}
console.log(`Wrote ${count} sample matches to ${outDir}`);
