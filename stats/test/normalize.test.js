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

// Double in: nothing counts until a double. The real case: "Miss T3 S3" scored 0, then D3 opened.
test('double in: darts only count after the opening double', () => {
  const m = normalizeMatch({
    match: {
      id: 'di', finishedAt: '2026-12-20T12:00:00Z', variant: 'X01', settings: { baseScore: 101, inMode: 'Double', outMode: 'Double' },
      players: [{ id: 'a', name: 'Ann' }, { id: 'b', name: 'Bob' }], winner: 0,
      games: [{ winner: 0, turns: [
        t('a', ['Miss', 'T3', 'S3']), // not open: 0
        t('b', ['S20', 'S20', 'S20']), // not open: 0
        t('a', ['Miss', 'D3', 'S20']), // opens with D3: 26 -> 75 left
        t('b', ['D10', 'S20', 'S20']), // opens: 60 -> 41 left
        t('a', ['T20', 'S15']), // 75 -> 0? no: 60 + 15 = 75 but S15 isn't a double -> bust
        t('b', ['S1', 'D20']), // 41 -> 0, checkout
      ] }],
    },
  });
  const [a1, b1, a2, b2, a3, b3] = m.legs[0].turns;
  assert.equal(m.inMode, 'Double');
  assert.equal(a1.pts, 0); assert.equal(a1.bust, false);
  assert.equal(b1.pts, 0);
  assert.equal(a2.pts, 26);
  assert.equal(b2.pts, 60);
  assert.equal(a3.bust, true);
  assert.equal(b3.out, true);
  assert.equal(m.legs[0].winner, 1);
});

test('double in: a bust in the opening turn undoes the opening', async () => {
  const { scoreTurn } = await import('../src/normalize.js');
  const r = scoreTurn(4, [{ n: 5, m: 2 }], 'Double', 'Double', false); // opens with D5 = 10 > 4: bust
  assert.equal(r.bust, true);
  assert.equal(r.open, false);
  assert.equal(scoreTurn(501, [{ n: 20, m: 3 }], 'Double', 'Master', false).pts, 60); // master in: treble opens
});
