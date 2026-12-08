// Tournaments: groups (round robin) then a knockout bracket, filled in from matches played on the board.
// A tournament is a JSON file in tournaments/ (see tournaments/README.md). Pure: computeStats calls tournaments().
//
// Which board match counts for what:
// - only matches of the tournament's game (and X01 start score), inside its dates, between exactly two
//   tournament players, and not listed in "exclude";
// - the first match between two players of the same group is their group match;
// - after the groups, a match between the two players of an open knockout tie decides that tie;
// - anything else (a rematch, a friendly) doesn't count. "results" in the file adds results by hand.

const round = (v, d = 1) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 10 ** d) / 10 ** d);

/** Standard bracket order for n (power of 2) seeds: 1 v n, then the halves are kept apart. */
function seedOrder(n) {
  let order = [1];
  while (order.length < n) {
    const size = order.length * 2;
    order = order.flatMap((s) => [s, size + 1 - s]);
  }
  return order;
}

export function tournaments(list, { matches, resolve, x01Lines, now = Date.now() }) {
  // Names in the file → player keys, via the same identity rules as the rest of the site.
  const byName = new Map();
  for (const m of matches) for (const p of m.players) {
    const id = resolve(p);
    if (id.kind === 'member') byName.set(p.name.toLowerCase(), id);
  }
  const lookup = (name) => {
    const id = byName.get(String(name).toLowerCase()) ?? resolve({ name: String(name) });
    return id.kind === 'member' ? id : { key: `t:${String(name).toLowerCase()}`, name: String(name), kind: 'member' };
  };

  return list.map((T) => one(T)).sort((a, b) => String(b.from).localeCompare(String(a.from)));

  function one(T) {
    const from = Date.parse(`${T.from}T00:00:00`);
    const to = Date.parse(`${T.to ?? T.from}T23:59:59`);
    const advance = T.advance ?? 2;
    const groups = Object.entries(T.groups ?? {}).map(([name, names]) => ({ name, players: names.map(lookup) }));
    const groupOf = new Map();
    groups.forEach((g) => g.players.forEach((p) => groupOf.set(p.key, g)));
    const exclude = new Set(T.exclude ?? []);
    const pairKey = (a, b) => [a, b].sort().join('|');

    // Candidate results in time order: board matches + manual results.
    const results = [];
    for (const m of matches) {
      const t = Date.parse(m.finishedAt);
      if (t < from || t > to || exclude.has(m.id) || m.players.length !== 2) continue;
      if ((T.game ?? 'x01') !== m.type) continue;
      if (T.variant && m.type === 'x01' && String(m.startScore) !== String(T.variant)) continue;
      const ids = m.players.map(resolve);
      if (!ids.every((x) => groupOf.has(x.key)) || ids[0].key === ids[1].key) continue;
      const legs = m.legs.length ? ids.map((_, i) => m.legs.filter((l) => l.winner === i).length) : [m.winner === 0 ? 1 : 0, m.winner === 1 ? 1 : 0];
      results.push({ keys: ids.map((x) => x.key), winner: ids[m.winner].key, legs, date: m.finishedAt, matchId: m.id, match: m, ids });
    }
    for (const r of T.results ?? []) {
      const ids = r.players.map(lookup);
      results.push({ keys: ids.map((x) => x.key), winner: lookup(r.winner).key, legs: r.legs ?? [null, null], date: r.date ?? T.from, manual: true, stage: r.stage, ids });
    }
    results.sort((a, b) => String(a.date).localeCompare(String(b.date)));

    // ---- groups
    const groupGames = new Map(); // pair -> result
    const used = new Set();
    for (const r of results) {
      const [a, b] = r.keys;
      if (r.stage === 'knockout' || groupOf.get(a) !== groupOf.get(b)) continue;
      const k = pairKey(a, b);
      if (groupGames.has(k)) continue;
      groupGames.set(k, r);
      used.add(r);
    }
    const groupOut = groups.map((g) => {
      const rows = new Map(g.players.map((p) => [p.key, { key: p.key, name: p.name, p: 0, w: 0, l: 0, lf: 0, la: 0 }]));
      const fixtures = [];
      for (let i = 0; i < g.players.length; i++) for (let j = i + 1; j < g.players.length; j++) {
        const a = g.players[i], b = g.players[j];
        const r = groupGames.get(pairKey(a.key, b.key));
        fixtures.push({ a: { key: a.key, name: a.name }, b: { key: b.key, name: b.name }, result: r ? resultFor(r, a.key, b.key) : null });
        if (!r) continue;
        for (const [k, idx] of r.keys.map((key, n) => [key, n])) {
          const row = rows.get(k);
          row.p++;
          if (r.winner === k) row.w++; else row.l++;
          if (r.legs[idx] != null) { row.lf += r.legs[idx]; row.la += r.legs[1 - idx]; }
        }
      }
      const h2h = (x, y) => { const r = groupGames.get(pairKey(x.key, y.key)); return r ? (r.winner === x.key ? -1 : 1) : 0; };
      const table = [...rows.values()].map((r) => ({ ...r, diff: r.lf - r.la }))
        .sort((x, y) => y.w - x.w || y.diff - x.diff || y.lf - x.lf || h2h(x, y) || x.name.localeCompare(y.name));
      const done = fixtures.every((f) => f.result);
      table.forEach((r, i) => { r.q = done && i < advance; });
      return { name: g.name, table, fixtures, done, played: fixtures.filter((f) => f.result).length };
    });
    const groupsDone = groupOut.length > 0 && groupOut.every((g) => g.done);

    // ---- knockout: seeds = all group winners (in group order), then all runners-up, …
    const seeds = [];
    for (let rank = 0; rank < advance; rank++) for (const g of groupOut) {
      const row = g.done ? g.table[rank] : null;
      seeds.push({ label: `${ordinal(rank + 1)} group ${g.name}`, slot: `${g.name}${rank + 1}`, key: row?.key ?? null, name: row?.name ?? null });
    }
    let first;
    if (Array.isArray(T.knockout) && T.knockout.length) {
      const bySlot = new Map(seeds.map((s) => [s.slot.toUpperCase(), s]));
      first = T.knockout.map(([x, y]) => [bySlot.get(String(x).toUpperCase()) ?? null, bySlot.get(String(y).toUpperCase()) ?? null]);
    } else {
      let size = 1;
      while (size < seeds.length) size *= 2;
      const order = seedOrder(size);
      first = [];
      for (let i = 0; i < order.length; i += 2) first.push([seeds[order[i] - 1] ?? null, seeds[order[i + 1] - 1] ?? null]);
    }

    const rounds = [];
    let current = first.map(([a, b]) => ({ a, b }));
    // Knockout matches come after the last group match (a cross-group friendly during the groups doesn't count).
    const groupsEnd = Math.max(0, ...[...groupGames.values()].map((r) => Date.parse(r.date)));
    const koResults = results.filter((r) => !used.has(r) && r.stage !== 'group' && (r.stage === 'knockout' || Date.parse(r.date) > groupsEnd));
    while (current.length) {
      for (const tie of current) {
        if (tie.a && !tie.b) { tie.bye = true; tie.winner = tie.a.key; continue; }
        if (tie.b && !tie.a) { tie.bye = true; tie.winner = tie.b.key; continue; }
        if (!tie.a?.key || !tie.b?.key) continue;
        const r = koResults.find((x) => !used.has(x) && pairKey(...x.keys) === pairKey(tie.a.key, tie.b.key));
        if (r) { used.add(r); tie.result = resultFor(r, tie.a.key, tie.b.key); tie.winner = r.winner; }
      }
      rounds.push(current);
      if (current.length === 1) break;
      const next = [];
      for (let i = 0; i < current.length; i += 2) {
        const side = (tie) => {
          if (!tie.winner) return { label: tie.a && tie.b ? `Winner ${tie.a.name ?? tie.a.label} / ${tie.b.name ?? tie.b.label}` : 'TBD', key: null, name: null };
          const p = tie.a?.key === tie.winner ? tie.a : tie.b;
          return { label: p.label, key: p.key, name: p.name };
        };
        next.push({ a: side(current[i]), b: current[i + 1] ? side(current[i + 1]) : null });
      }
      current = next;
    }
    const final = rounds[rounds.length - 1]?.[0];
    const champion = final?.winner ? (final.a.key === final.winner ? final.a : final.b) : null;

    // ---- tournament stats (board matches that counted)
    const counted = results.filter((r) => used.has(r) && r.match);
    const per = new Map();
    const best = { avg: null, co: null };
    let t180 = 0;
    for (const r of counted) {
      if (r.match.type !== 'x01') continue;
      const lines = x01Lines(r.match);
      r.ids.forEach((id, i) => {
        const L = lines[i];
        const s = per.get(id.key) ?? { key: id.key, name: id.name, pts: 0, darts: 0, t180: 0, co: 0, matches: 0 };
        per.set(id.key, s);
        s.pts += L.points; s.darts += L.darts; s.t180 += L.t180; s.co = Math.max(s.co, L.highestCheckout); s.matches++;
        t180 += L.t180;
        if (L.avg != null && (!best.avg || L.avg > best.avg.value)) best.avg = { key: id.key, name: id.name, value: round(L.avg, 2) };
        if (L.highestCheckout && (!best.co || L.highestCheckout > best.co.value)) best.co = { key: id.key, name: id.name, value: L.highestCheckout };
      });
    }
    const players = [...per.values()].map((s) => ({ key: s.key, name: s.name, matches: s.matches, avg: s.darts ? round((s.pts / s.darts) * 3, 2) : null, t180: s.t180, co: s.co || null }))
      .sort((a, b) => (b.avg ?? 0) - (a.avg ?? 0));

    const status = now < from ? 'upcoming' : champion ? 'finished' : groupsDone ? 'knockout' : 'groups';
    return {
      id: T.id, name: T.name ?? T.id, game: T.game ?? 'x01', variant: T.variant ?? null, from: T.from, to: T.to ?? T.from,
      advance, status, groups: groupOut, knockout: rounds.map((r, i) => ({ name: roundName(rounds.length - i, r.length), ties: r.map(pub) })),
      champion: champion ? { key: champion.key, name: champion.name } : null,
      stats: { players, bestAvg: best.avg, highCo: best.co, t180, matches: counted.length },
      uncounted: results.filter((r) => !used.has(r) && r.match).length,
    };
  }

  function resultFor(r, aKey, bKey) {
    const flip = r.keys[0] !== aKey;
    return { winner: r.winner, legs: flip ? [r.legs[1], r.legs[0]] : r.legs, date: r.date, matchId: r.matchId ?? null, manual: !!r.manual };
  }
  function pub(t) {
    const side = (s) => (s ? { key: s.key ?? null, name: s.name ?? null, label: s.label ?? null } : null);
    return { a: side(t.a), b: side(t.b), winner: t.winner ?? null, bye: !!t.bye, result: t.result ?? null };
  }
}

const ordinal = (n) => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;
function roundName(fromEnd, ties) {
  if (fromEnd === 1) return 'Final';
  if (fromEnd === 2) return 'Semi-finals';
  if (fromEnd === 3) return 'Quarter-finals';
  return `Round of ${ties * 2}`;
}

