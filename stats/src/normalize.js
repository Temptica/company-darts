// Converts a raw Autodarts match into one small internal format, so the stats code
// never depends on Autodarts' field names. If the real API uses different names,
// only this file needs to change (see the `pick` fallbacks).
//
// Normalized match:
// {
//   id, finishedAt (ISO), variant (Autodarts name, e.g. 'X01', 'Cricket', 'Bermuda'),
//   type ('x01' | 'cricket' | 'bermuda' | 'other'),
//   cutthroat: boolean,                         (Cricket: points go to the opponents, lowest score wins)
//   startScore, inMode/outMode ('Double'|'Straight'|'Master'),          (X01 only)
//   players: [{ name, userId|null }],
//   winner: playerIndex | -1,
//   finalScores: [number per player] | null,   (points shown by Autodarts at the end, if provided)
//   legs: [{ winner, turns: [{ p, darts: [{n, m}], pts, before, bust, out }] }]
//   (pts/before/bust/out are only meaningful for X01; other games use the darts)
// }

export function gameType(variant) {
  const v = String(variant).toLowerCase();
  if (v.includes('x01') || /^\d{3}$/.test(v)) return 'x01';
  if (v.includes('cricket')) return 'cricket';
  if (v.includes('bermuda')) return 'bermuda';
  return 'other';
}

export const pick = (obj, ...keys) => {
  for (const k of keys) {
    const v = k.split('.').reduce((o, part) => (o == null ? undefined : o[part]), obj);
    if (v !== undefined && v !== null) return v;
  }
  return undefined;
};

export function dartFromRaw(t) {
  // Bounce-outs: Autodarts may flag them in the segment name/bed or a separate field.
  // We look for "bounce" anywhere on the dart; check with `npm run probe` how it is really marked.
  if (/bounce/i.test(JSON.stringify(t))) return { n: 0, m: 0, b: 1 };
  const seg = t.segment ?? t;
  let n = Number(pick(seg, 'number', 'n') ?? 0);
  let m = Number(pick(seg, 'multiplier', 'm') ?? 0);
  const name = String(pick(seg, 'name') ?? '').toUpperCase();
  if (!pick(seg, 'number', 'n') && name) {
    // Parse names like "T20", "D16", "S5", "25", "BULL", "Miss"
    if (name === 'BULL' || name === 'DB' || name === 'D25') { n = 25; m = 2; }
    else if (name === '25' || name === 'SB' || name === 'S25') { n = 25; m = 1; }
    else {
      const mm = name.match(/^([SDT]?)(\d+)$/);
      if (mm) { n = Number(mm[2]); m = { '': 1, S: 1, D: 2, T: 3 }[mm[1]]; }
    }
  }
  if (n === 50) { n = 25; m = 2; }
  // Position on the board, when Autodarts sends it (units/orientation are calibrated later, see extras.js).
  const c = t.coords ?? t.coordinates ?? t.position;
  const xy = c && Number.isFinite(Number(c.x)) && Number.isFinite(Number(c.y)) ? { x: Number(c.x), y: Number(c.y) } : {};
  if (!n || !m) return { n: 0, m: 0, ...xy }; // miss / outside
  return { n, m, ...xy };
}

const isDouble = (d) => d.m === 2;

/**
 * Applies X01 rules to a turn; returns { pts, bust, out, used, open }.
 * inMode 'Double'/'Master': darts only count once the player has opened with a double (Master: double or treble);
 * `open` says whether the player had opened before this turn, and the result whether they have after it.
 */
export function scoreTurn(before, darts, outMode = 'Double', inMode = 'Straight', open = true) {
  let rem = before;
  let opened = open || !/^(double|master)$/i.test(inMode);
  for (let i = 0; i < darts.length; i++) {
    const d = darts[i];
    if (!opened) {
      opened = /^master$/i.test(inMode) ? d.m >= 2 : d.m === 2;
      if (!opened) continue; // doesn't count yet
    }
    const v = d.n * d.m;
    const after = rem - v;
    const needsSpecial = outMode === 'Double' || outMode === 'Master';
    const okFinish = outMode === 'Double' ? isDouble(d) : outMode === 'Master' ? d.m >= 2 : true;
    if (after < 0 || (needsSpecial && after === 1) || (after === 0 && !okFinish)) {
      return { pts: 0, bust: true, out: false, used: i + 1, open }; // a bust also undoes opening this turn
    }
    rem = after;
    if (rem === 0) return { pts: before, bust: false, out: true, used: i + 1, open: true };
  }
  return { pts: before - rem, bust: false, out: false, used: darts.length, open: opened };
}

function rawLegs(match) {
  const games = pick(match, 'games', 'legs') ?? [];
  // Some formats nest legs inside sets: flatten anything that has turns.
  const out = [];
  const walk = (g) => {
    if (Array.isArray(g)) return g.forEach(walk);
    if (g?.turns) out.push(g);
    else if (g?.legs) walk(g.legs);
    else if (g?.games) walk(g.games);
  };
  walk(games);
  return out;
}

export function normalizeMatch(stored) {
  const match = stored.match ?? stored;
  const settings = match.settings ?? {};
  const variant = String(pick(match, 'variant', 'settings.variant', 'gameMode') ?? 'X01');
  const type = gameType(variant);
  const cutthroat = type === 'cricket' && /cut[\s_-]*throat/i.test(JSON.stringify(settings) + variant);
  const startScore = Number(pick(settings, 'baseScore', 'startScore') ?? pick(match, 'baseScore') ?? 501);
  const outMode = String(pick(settings, 'outMode') ?? pick(match, 'outMode') ?? 'Double');
  const inMode = String(pick(settings, 'inMode') ?? pick(match, 'inMode') ?? 'Straight');

  const rawPlayers = match.players ?? [];
  const players = rawPlayers.map((p) => ({
    name: String(pick(p, 'name', 'user.name', 'displayName') ?? 'Unknown').trim(),
    userId: pick(p, 'userId', 'user.id') ?? null,
  }));
  const idToIndex = new Map(rawPlayers.map((p, i) => [p.id ?? i, i]));
  const playerIndex = (v) => {
    if (v === undefined || v === null) return -1;
    if (idToIndex.has(v)) return idToIndex.get(v);
    return typeof v === 'number' && v < players.length ? v : -1;
  };

  const legs = rawLegs(match).map((g) => {
    const remaining = players.map(() => startScore);
    const opened = players.map(() => false); // double/master in: has the player opened this leg?
    const turns = [];
    let legWinner = -1;
    for (const t of g.turns ?? []) {
      const p = playerIndex(pick(t, 'playerId', 'player', 'playerIndex'));
      if (p < 0 || legWinner >= 0) continue;
      const darts = (t.throws ?? t.darts ?? []).map(dartFromRaw);
      const before = remaining[p];
      if (type !== 'x01') {
        turns.push({ p, darts, pts: Number(t.points ?? 0), before, bust: false, out: false });
        continue;
      }
      let r = scoreTurn(before, darts, outMode, inMode, opened[p]);
      // Autodarts' own points for the turn win over our replay: a dart corrected on the board can leave the
      // throws list and the score out of step, and then every later "remaining" would be off.
      const given = Number(t.points);
      if (t.points != null && Number.isFinite(given) && given >= 0 && given <= before) {
        const bust = t.busted === true || t.bust === true || (given === 0 && r.bust && t.busted !== false);
        const pts = bust ? 0 : given;
        r = { pts, bust, out: !bust && pts === before && pts > 0, used: darts.length, open: pts > 0 || r.open };
      }
      opened[p] = r.open;
      remaining[p] = before - r.pts;
      turns.push({ p, darts: darts.slice(0, r.used), pts: r.pts, before, bust: r.bust, out: r.out });
      if (r.out) legWinner = p;
    }
    const declared = playerIndex(pick(g, 'winnerPlayerId', 'winner'));
    // Safety net: Autodarts says who won the leg. If our replay doesn't end with that player checking out,
    // their last turn was the checkout (the score drifted somewhere, e.g. a corrected dart without points).
    if (type === 'x01' && declared >= 0 && legWinner < 0) {
      const last = turns.findLast((x) => x.p === declared);
      if (last && last.darts.length) {
        Object.assign(last, { pts: last.before, bust: false, out: true });
        legWinner = declared;
      }
    }
    return { winner: legWinner >= 0 ? legWinner : declared, turns };
  });

  let winner = playerIndex(pick(match, 'winnerPlayerId', 'winner'));
  if (winner < 0 && legs.length) {
    // Fall back to most legs won.
    const won = players.map((_, i) => legs.filter((l) => l.winner === i).length);
    const max = Math.max(...won);
    if (max > 0 && won.filter((w) => w === max).length === 1) winner = won.indexOf(max);
  }

  // Final points per player, if Autodarts provides them (array of numbers or of {points|score}).
  const rawScores = pick(match, 'gameScores', 'scores');
  let finalScores = null;
  if (Array.isArray(rawScores) && rawScores.length === players.length) {
    const vals = rawScores.map((s) => (typeof s === 'number' ? s : Number(pick(s ?? {}, 'points', 'score'))));
    if (vals.every(Number.isFinite)) finalScores = vals;
  }

  return {
    id: String(match.id),
    finishedAt: pick(match, 'finishedAt', 'finished_at', 'updatedAt', 'createdAt') ?? stored.fetchedAt ?? null,
    variant,
    type,
    cutthroat,
    finalScores,
    startScore,
    outMode,
    inMode,
    players,
    winner,
    legs,
  };
}
