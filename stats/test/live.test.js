import { test } from 'node:test';
import assert from 'node:assert/strict';
import { liveFromState } from '../src/live.js';
import { makeResolver } from '../src/stats.js';

// Shaped like an Autodarts match-state message (same field names the normalizer reads).
const state = {
  id: 'm1', variant: 'X01', settings: { baseScore: 501 }, round: 5, leg: 2, player: 1,
  players: [{ id: 'pa', name: 'Ann', userId: 'ua' }, { id: 'pb', name: 'Random Guest' }],
  gameScores: [141, 206], scores: [{ legs: 1, sets: 0 }, { legs: 0, sets: 0 }],
  stats: [{ legStats: { average: 78.4 } }, { legStats: { average: 61.234 } }],
  turns: [{ playerId: 'pa', points: 60, throws: [{ segment: { number: 20, multiplier: 1 } }, { segment: { number: 20, multiplier: 3 } }, { segment: { name: 'Miss' } }] }],
};

test('live object from an Autodarts state; visitors stay anonymous', () => {
  const resolve = makeResolver([], { players: [{ id: 'ann', name: 'Ann', userIds: ['ua'] }] });
  const L = liveFromState(state, (p) => resolve(p).name);
  assert.equal(L.variant, '501');
  assert.equal(L.status, 'playing');
  assert.equal(L.current, 1);
  assert.deepEqual(L.players.map((p) => [p.name, p.score, p.legs, p.avg]), [['Ann', 141, 1, 78.4], ['Visitor', 206, 0, 61.23]]);
  assert.deepEqual(L.lastTurn, { player: 0, darts: ['S20', 'T20', 'Miss'], points: 60 });
});

test('finished state', () => {
  const L = liveFromState({ ...state, winner: 0, finished: true }, (p) => p.name);
  assert.deepEqual([L.status, L.winner, L.current], ['finished', 0, -1]);
});
