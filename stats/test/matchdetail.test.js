import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchDetail, ratingsByMatch } from '../src/matchdetail.js';
import { computeStats, makeResolver } from '../src/stats.js';

const d = (n, m) => ({ n, m });
// 101, double out: A scores 60 then busts, then checks out 41; B scores 45 twice.
const x01 = {
  id: 'm1', finishedAt: '2026-03-02T12:00:00Z', type: 'x01', startScore: 101, outMode: 'Double',
  players: [{ name: 'Ann', userId: 'u-ann' }, { name: 'Bob' }], winner: 0,
  legs: [{
    winner: 0,
    turns: [
      { p: 0, darts: [d(20, 3)], pts: 60, before: 101, bust: false, out: false },
      { p: 1, darts: [d(15, 3)], pts: 45, before: 101, bust: false, out: false },
      { p: 0, darts: [d(20, 3)], pts: 0, before: 41, bust: true, out: false },
      { p: 1, darts: [d(15, 3)], pts: 45, before: 56, bust: false, out: false },
      { p: 0, darts: [d(1, 1), d(20, 2)], pts: 41, before: 41, bust: false, out: true },
    ],
  }],
};

test('x01 match detail: stats, throws and remaining score', () => {
  const det = matchDetail(x01, makeResolver([x01], {}));
  assert.equal(det.type, 'x01');
  assert.equal(det.variant, '101');
  assert.equal(det.players[0].name, 'Ann');
  assert.equal(det.players[0].stats.legs, 1);
  assert.equal(det.players[0].stats.highestCheckout, 41);
  assert.equal(det.players[1].name, 'Visitor'); // one-off guest stays anonymous
  assert.equal(det.players[1].key, null);
  const t = det.legs[0].turns;
  assert.deepEqual(t[0], { p: 0, d: ['T20'], pts: 60, left: 41 });
  assert.deepEqual(t[2], { p: 0, d: ['T20'], pts: 0, left: 41, bust: true });
  assert.equal(t[4].out, true);
  assert.equal(t[4].left, 0);
  assert.deepEqual(det.legs[0].players.map((p) => p.darts), [4, 2]);
});

test('hidden players are anonymous and their highlights are left out', () => {
  const m = { ...x01, legs: [{ winner: 0, turns: [{ p: 0, darts: [d(20, 3), d(20, 3), d(20, 3)], pts: 180, before: 501, bust: false, out: false }] }] };
  const det = matchDetail(m, makeResolver([m], { players: [{ id: 'ann', name: 'Ann', userIds: ['u-ann'], hidden: true }] }));
  assert.equal(det.players[0].name, 'Anonymous');
  assert.equal(det.players[0].key, null);
  assert.deepEqual(det.achievements, []);
});

test('rating change per match comes from the stats history', () => {
  const m2 = { ...x01, id: 'm2', finishedAt: '2026-03-03T12:00:00Z' };
  const stats = computeStats([x01, m2], { guestMinMatches: 1 });
  const r = ratingsByMatch(stats);
  const ann = r.get('m1').get('u:u-ann');
  assert.equal(ann.after - ann.delta, 1500);
  assert.ok(ann.delta > 0);
  assert.equal(r.get('m2').get('u:u-ann').after - r.get('m2').get('u:u-ann').delta, ann.after);
});
