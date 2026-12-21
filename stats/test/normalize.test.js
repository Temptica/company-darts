import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeMatch } from '../src/normalize.js';

const t = (playerId, names, extra = {}) => ({ playerId, throws: names.map((name) => ({ segment: { name } })), ...extra });
const match = (turns, legWinner = 0) => ({
  match: {
    id: 'm', finishedAt: '2026-12-01T12:00:00Z', variant: 'X01', settings: { baseScore: 101, outMode: 'Double' },
    players: [{ id: 'a', name: 'Ann' }, { id: 'b', name: 'Bob' }], winner: legWinner,
    games: [{ winner: legWinner, turns }],
  },
});

// A dart corrected on the board: the throws still say S20 + S20 + S1 (41), Autodarts scored the turn 61.
test("Autodarts' own turn points win over the darts", () => {
  const m = normalizeMatch(match([
    t('a', ['S20', 'S20', 'S1'], { points: 61 }), // 101 -> 40
    t('b', ['S5', 'S5', 'S5'], { points: 15 }),
    t('a', ['D20'], { points: 40 }), // checkout from 40
  ]));
  const [a1, , a2] = m.legs[0].turns;
  assert.equal(a1.pts, 61);
  assert.equal(a2.before, 40);
  assert.equal(a2.out, true);
  assert.equal(a2.bust, false);
  assert.equal(m.legs[0].winner, 0);
});

test('busted flag and bust replay still work with points', () => {
  const m = normalizeMatch(match([
    t('a', ['T20', 'T20'], { points: 0, busted: true }),
    t('b', ['T20', 'S1', 'D20'], { points: 101 }),
  ], 1));
  assert.equal(m.legs[0].turns[0].bust, true);
  assert.equal(m.legs[0].turns[1].out, true);
});

// No points in the data and the score drifted: the declared leg winner's last turn is the checkout.
test('declared leg winner without a checkout in the replay gets their last turn as checkout', () => {
  const m = normalizeMatch(match([
    t('a', ['T20', 'S1', 'S20']), // 101 -> 20 by the darts (really 40 on the board)
    t('b', ['S5']),
    t('a', ['D20']), // bust from 20 by our replay
  ]));
  const last = m.legs[0].turns[2];
  assert.equal(last.out, true);
  assert.equal(last.bust, false);
  assert.equal(last.pts, 20);
  assert.equal(m.legs[0].winner, 0);
});
