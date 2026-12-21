// Per-match detail for the match page (site/matches/<id>.json): per-player stats, leg by leg
// throws and the match's achievements. Names follow the same privacy rules as stats.json.
import {
  x01Lines, cricketLines, cricketPoints, bermudaLines, bermudaDartPoints, cricketMarks,
  matchAchievements, segName, BERMUDA_TARGETS, BERMUDA_LABELS,
} from './stats.js';

const round = (v, d = 1) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 10 ** d) / 10 ** d);
const ratio = (a, b, mul = 1, d = 1) => (b ? round((a / b) * mul, d) : null);

function playerStats(m) {
  if (m.type === 'x01') {
    return x01Lines(m).map((L) => ({
      legs: L.legsWon, avg: round(L.avg, 2), first9: ratio(L.f9Points, L.f9Darts, 3, 2),
      checkoutPct: m.outMode === 'Double' ? ratio(L.checkouts, L.attempts, 100) : null,
      checkouts: L.checkouts, attempts: L.attempts, highestCheckout: L.highestCheckout || null,
      t180: L.t180, t140: L.t140, t100: L.t100, bestLeg: L.bestLeg, darts: L.darts,
    }));
  }
  if (m.type === 'cricket') {
    const pts = cricketPoints(m);
    return cricketLines(m).map((L, i) => ({
      legs: L.legsWon, mpr: round(L.mpr, 2), marks: L.marks, rounds: L.rounds, triples: L.triples,
      bullMarks: L.bullMarks, r5: L.r5, r7: L.r7, r9: L.r9, bestRound: L.bestRound || null,
      points: pts[i].points, darts: L.darts,
    }));
  }
  if (m.type === 'bermuda') {
    return bermudaLines(m).map((L) => ({
      score: L.score, hits: L.hits, darts: L.darts, hitRate: ratio(L.hits, L.darts, 100),
      halvings: L.halvings, bestRound: L.bestRound || null,
    }));
  }
  return m.players.map((_, i) => ({ score: m.finalScores?.[i] ?? null }));
}

/** Throws of one leg in order: { p, d: ['T20', ...], pts, left?, bust?, out?, marks?, target? }. */
function legDetail(m, leg) {
  const rounds = m.players.map(() => 0);
  const bermudaScore = m.players.map(() => 0);
  const darts = m.players.map(() => 0);
  const points = m.players.map(() => 0);
  const turns = leg.turns.map((t) => {
    const r = rounds[t.p]++;
    darts[t.p] += t.darts.length;
    const out = { p: t.p, d: t.darts.map(segName) };
    if (m.type === 'x01') {
      out.pts = t.pts;
      points[t.p] += t.pts;
      out.left = t.bust ? t.before : t.before - t.pts;
      if (t.bust) out.bust = true;
      if (t.out) out.out = true;
    } else if (m.type === 'cricket') {
      out.marks = t.darts.reduce((s, d) => s + cricketMarks(d), 0);
    } else if (m.type === 'bermuda') {
      if (r >= BERMUDA_TARGETS.length) return null;
      const pts = t.darts.reduce((s, d) => s + bermudaDartPoints(BERMUDA_TARGETS[r], d), 0);
      bermudaScore[t.p] = pts ? bermudaScore[t.p] + pts : Math.floor(bermudaScore[t.p] / 2);
      Object.assign(out, { target: BERMUDA_LABELS[r], pts, left: bermudaScore[t.p] });
    }
    return out;
  }).filter(Boolean);
  const players = m.players.map((_, i) => ({
    darts: darts[i],
    ...(m.type === 'x01' ? { avg: darts[i] ? round((points[i] / darts[i]) * 3, 2) : null } : {}),
  }));
  return { winner: leg.winner, players, turns };
}

/**
 * @param m normalized match
 * @param resolve identity resolver from makeResolver (same match list as computeStats)
 * @param ratings optional Map key -> { after, delta } for this match
 */
export function matchDetail(m, resolve, ratings = null) {
  const ids = m.players.map(resolve);
  const stats = playerStats(m);
  return {
    id: m.id,
    date: m.finishedAt,
    type: ['x01', 'cricket', 'bermuda'].includes(m.type) ? m.type : 'other',
    variant: m.type === 'x01' ? String(m.startScore) : m.variant ?? null,
    startScore: m.startScore ?? null,
    inMode: m.inMode ?? null,
    outMode: m.outMode ?? null,
    cutthroat: m.cutthroat || undefined,
    winner: m.winner,
    players: ids.map((id, i) => ({
      key: id.kind === 'member' ? id.key : null,
      name: id.name,
      stats: stats[i],
      rating: (id.kind === 'member' && ratings?.get(id.key)) || null,
    })),
    legs: m.legs.map((leg) => legDetail(m, leg)),
    achievements: matchAchievements(m)
      .filter((a) => ids[a.p]?.kind !== 'hidden')
      .map((a) => ({ p: a.p, type: a.type, value: a.value, detail: a.detail })),
  };
}

/** Elo after each match per player, from stats.json history: Map matchId -> Map key -> { after, delta }. */
export function ratingsByMatch(stats) {
  const out = new Map();
  for (const [key, p] of Object.entries(stats.players ?? {})) {
    for (const g of Object.values(p.games ?? {})) {
      let prev = 1500;
      for (const h of g.history ?? []) {
        if (!out.has(h.matchId)) out.set(h.matchId, new Map());
        out.get(h.matchId).set(key, { after: h.rating, delta: h.rating - prev });
        prev = h.rating;
      }
    }
  }
  return out;
}
