import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coordCalibration, extras } from '../src/extras.js';
import { x01Lines } from '../src/stats.js';

const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
// A dart at number n / ring m, in some foreign frame: scaled, rotated by `rot` degrees, optionally mirrored.
function dart(n, m, { scale = 1 / 200, rot = 0, mirror = false } = {}) {
  const r = m === 2 ? 166 : m === 3 ? 103 : 60;
  const deg = 90 - ORDER.indexOf(n) * 18 + rot;
  const a = (deg * Math.PI) / 180;
  const x = r * Math.cos(a) * scale;
  return { n, m, x: mirror ? -x : x, y: r * Math.sin(a) * scale };
}
const matchWith = (darts) => ({ type: 'x01', legs: [{ turns: [{ p: 0, darts }] }] });

for (const frame of [{}, { rot: 180 }, { rot: 73, scale: 1 / 340 }, { mirror: true }, { mirror: true, rot: -90 }]) {
  test(`coordinate calibration puts 20 on top and 6 on the right (${JSON.stringify(frame)})`, () => {
    const darts = [];
    for (const n of ORDER) for (let k = 0; k < 2; k++) darts.push(dart(n, 2, frame));
    for (let k = 0; k < 12; k++) darts.push(dart(20, 1, frame), dart(6, 1, frame));
    const cal = coordCalibration([matchWith(darts)]);
    const d20 = cal(dart(20, 2, frame)), d6 = cal(dart(6, 2, frame)), d3 = cal(dart(3, 3, frame));
    assert.ok(Math.abs(d20.x) < 0.01 && Math.abs(d20.y - 166 / 170) < 0.01, `20 at ${JSON.stringify(d20)}`);
    assert.ok(Math.abs(d6.y) < 0.01 && Math.abs(d6.x - 166 / 170) < 0.01, `6 at ${JSON.stringify(d6)}`);
    assert.ok(d3.y < 0, '3 is at the bottom');
  });
}

test('calibration needs enough darts with a position', () => {
  assert.equal(coordCalibration([matchWith([dart(20, 2), dart(6, 1)])]), null);
});

test('doubles, streaks and rivalries', () => {
  const A = { name: 'A', userId: 'a' }, B = { name: 'B', userId: 'b' };
  // A finishes 40 with D20 after missing it once (into S20 → 20 left, then D10); B never gets there.
  const mk = (id, winner, date) => ({
    id, type: 'x01', startScore: 501, outMode: 'Double', finishedAt: date, winner, players: [A, B],
    legs: [{ winner, turns: [
      { p: 0, before: 40, pts: 40, darts: [{ n: 20, m: 1 }, { n: 10, m: 2 }], out: winner === 0 },
    ] }],
  });
  const matches = [mk('1', 0, '2026-12-01T10:00:00Z'), mk('2', 0, '2026-12-02T10:00:00Z'), mk('3', 1, '2026-12-03T10:00:00Z')];
  const resolve = (p) => ({ key: `u:${p.userId}`, name: p.name, kind: 'member' });
  const people = new Map([['u:a', { key: 'u:a', kind: 'member', achievements: [], games: {} }], ['u:b', { key: 'u:b', kind: 'member', achievements: [], games: {} }]]);
  const ex = extras({ matches, resolve, people, x01Lines, now: Date.parse('2026-12-04T00:00:00Z') });
  const a = ex.players['u:a'];
  assert.deepEqual(a.doubles.list.find((d) => d.target === 'D20'), { target: 'D20', att: 3, hit: 0, pct: 0 });
  assert.deepEqual(a.doubles.list.find((d) => d.target === 'D10'), { target: 'D10', att: 3, hit: 3, pct: 100 });
  assert.equal(a.doubles.favourite.target, 'D10');
  assert.deepEqual(a.streak, { longestWin: 2, longestLoss: 1, current: { won: false, n: 1 } });
  const r = ex.office.rivalries[0];
  assert.deepEqual([r.games, r.a.wins, r.b.wins, r.streak.name], [3, 2, 1, 'B']);
});
