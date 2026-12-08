import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tournaments } from '../src/tournament.js';
import { x01Lines } from '../src/stats.js';

const resolve = (p) => ({ key: `u:${p.name.toLowerCase()}`, name: p.name, kind: 'member' });
let n = 0;
// A best-of-3 501 match on a given day; winner gets 2 legs, loser `lost` legs.
const m = (a, b, winner, day, lost = 0) => ({
  id: `m${++n}`, type: 'x01', startScore: 501, outMode: 'Double', finishedAt: `2027-06-${String(day).padStart(2, '0')}T12:00:00Z`,
  players: [{ name: a }, { name: b }], winner: winner === a ? 0 : 1,
  legs: [...Array(2 + lost)].map((_, i) => ({ winner: i < lost ? (winner === a ? 1 : 0) : (winner === a ? 0 : 1), turns: [] })),
});

const T = { id: 'open', name: 'Open', from: '2027-06-01', to: '2027-06-30', groups: { A: ['P1', 'P2', 'P3'], B: ['P4', 'P5', 'P6'] }, advance: 2 };

test('groups, cross-seeded knockout, rematch in the final, friendlies ignored', () => {
  const matches = [
    m('P1', 'P2', 'P1', 2, 1), m('P1', 'P3', 'P1', 3), m('P2', 'P3', 'P2', 4),
    m('P1', 'P3', 'P3', 5), // friendly: P1 and P3 already played their group match
    m('P4', 'P5', 'P4', 2), m('P4', 'P6', 'P4', 3), m('P5', 'P6', 'P5', 4),
    m('P1', 'P5', 'P1', 10), m('P2', 'P4', 'P2', 10), // semis: A1 v B2, B1 v A2
    m('P2', 'P1', 'P2', 12, 1), // final (P1 and P2 also met in the group)
    m('P1', 'P2', 'P1', 20), // after the final: doesn't count
    m('P1', 'P5', 'P5', 3), // cross-group friendly during the groups (P1 and P5 meet later in the semi): ignored
  ];
  const [t] = tournaments([T], { matches, resolve, x01Lines, now: Date.parse('2027-06-25T00:00:00Z') });
  const A = t.groups.find((g) => g.name === 'A');
  assert.deepEqual(A.table.map((r) => [r.name, r.w, r.l, r.lf, r.la, r.q]), [['P1', 2, 0, 4, 1, true], ['P2', 1, 1, 3, 2, true], ['P3', 0, 2, 0, 4, false]]);
  assert.equal(A.done, true);
  assert.deepEqual(t.knockout.map((r) => r.name), ['Semi-finals', 'Final']);
  assert.deepEqual(t.knockout[0].ties.map((x) => [x.a.name, x.b.name, x.winner]), [['P1', 'P5', 'u:p1'], ['P4', 'P2', 'u:p2']]);
  assert.deepEqual(t.knockout[1].ties[0].result.legs, [1, 2]); // P1 v P2, P2 won 2–1
  assert.equal(t.champion.name, 'P2');
  assert.equal(t.status, 'finished');
  assert.equal(t.uncounted, 3);
});

test('unfinished groups: bracket shows placeholders, manual results count', () => {
  const matches = [m('P1', 'P2', 'P2', 2)];
  const withManual = { ...T, results: [{ players: ['P1', 'P3'], winner: 'P3', legs: [0, 2], date: '2027-06-03' }] };
  const [t] = tournaments([withManual], { matches, resolve, x01Lines, now: Date.parse('2027-06-05T00:00:00Z') });
  assert.equal(t.status, 'groups');
  const A = t.groups.find((g) => g.name === 'A');
  assert.equal(A.played, 2);
  assert.deepEqual(A.table.map((r) => r.name), ['P2', 'P3', 'P1']);
  assert.equal(t.knockout[0].ties[0].a.label, '1st group A');
  assert.equal(t.knockout[0].ties[0].a.key, null);
});
