import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeMatch, scoreTurn } from '../src/normalize.js';
import { computeStats, matchLines, onDouble, cricketLines, cricketMarks, bermudaLines, bermudaDartPoints } from '../src/stats.js';

const t = (playerId, ...names) => ({ playerId, throws: names.map((name) => ({ segment: { name } })) });

// 101 double-out, one leg. Hand-checked:
//  Turn A1: T20 (101->41), S1 (->40), S20 at 40 = attempt (->20)   => 81 pts, 1 attempt
//  Turn B1: T20 (101->41), T20 -> below zero = bust on 2nd dart     => 2 darts, 0 pts
//  Turn A2: D5 at 20 = attempt (->10), S10 at 10 = attempt, finishes on single = bust
//                                                                    => 2 darts, 0 pts, 2 attempts
//  Turn B2: T20 (->41), S1 (->40), D20 at 40 = attempt, checkout 101 => 1 attempt, 1 checkout
//  Ann: 3 attempts / 0 checkouts; Bob: 1 / 1 (100%), avg 101/5*3 = 60.6
const rawLeg = {
  match: {
    id: 'm1', finishedAt: '2026-12-01T12:00:00Z', variant: 'X01',
    settings: { baseScore: 101, outMode: 'Double' },
    players: [{ id: 'a', name: 'Ann', userId: 'ua' }, { id: 'b', name: 'Bob', userId: null }],
    winner: 1,
    games: [{
      turns: [
        t('a', 'T20', 'S1', 'S20'),
        t('b', 'T20', 'T20', 'S1'),
        t('a', 'D5', 'S10', 'S1'),
        t('b', 'T20', 'S1', 'D20'),
      ],
    }],
  },
};

test('scoreTurn handles bust, double-out and leaving 1', () => {
  assert.deepEqual(scoreTurn(40, [{ n: 20, m: 2 }]).out, true);
  assert.equal(scoreTurn(40, [{ n: 20, m: 1 }, { n: 20, m: 1 }]).bust, true); // finish on single
  assert.equal(scoreTurn(3, [{ n: 2, m: 1 }]).bust, true); // leaves 1
  assert.equal(scoreTurn(10, [{ n: 20, m: 1 }]).bust, true); // below zero
  assert.equal(scoreTurn(301, [{ n: 20, m: 3 }, { n: 20, m: 3 }, { n: 20, m: 3 }]).pts, 180);
});

test('onDouble', () => {
  assert.ok(onDouble(40) && onDouble(2) && onDouble(50));
  assert.ok(!onDouble(41) && !onDouble(42) && !onDouble(1) && !onDouble(0));
});

test('normalize + matchLines on a hand-checked leg', () => {
  const m = normalizeMatch(rawLeg);
  assert.equal(m.legs[0].winner, 1);
  const [a1, b1, a2, b2] = m.legs[0].turns;
  assert.deepEqual([a1.pts, a1.bust, a1.darts.length], [81, false, 3]);
  assert.deepEqual([b1.pts, b1.bust, b1.darts.length], [0, true, 2]);
  assert.deepEqual([a2.pts, a2.bust, a2.darts.length], [0, true, 2]);
  assert.deepEqual([b2.pts, b2.out, b2.before], [101, true, 101]);

  const [A, B] = matchLines(m);
  assert.equal(A.darts, 5);
  assert.equal(A.points, 81);
  assert.equal(A.attempts, 3); // S20 at 40, D5 at 20, S10 at 10
  assert.equal(A.checkouts, 0);
  assert.equal(B.darts, 5);
  assert.equal(B.points, 101);
  assert.equal(B.attempts, 1); // D20 at 40
  assert.equal(B.checkouts, 1);
  assert.equal(B.highestCheckout, 101);
  assert.equal(B.bestLeg, 5);
  assert.ok(Math.abs(B.avg - 60.6) < 1e-9);
});

test('computeStats: winrate, checkout %, identity merge and visitors', () => {
  const second = structuredClone(rawLeg);
  second.match.id = 'm2';
  second.match.players[1].name = 'bobby'; // alias of Bob
  const visitorMatch = structuredClone(rawLeg);
  visitorMatch.match.id = 'm3';
  visitorMatch.match.players[1].name = 'Random Guest';

  const cfg = {
    minMatchesForRanking: 1,
    guestMinMatches: 3,
    players: [{ id: 'bob', name: 'Bob', aliases: ['bobby'] }],
  };
  const s = computeStats([rawLeg, second, visitorMatch].map(normalizeMatch), cfg, { now: Date.parse('2026-12-07T00:00:00Z') });

  const bob = s.players['m:bob'].games.x01;
  assert.equal(bob.all.matches, 2);
  assert.equal(bob.all.winRate, 100);
  assert.equal(bob.all.checkoutPct, 100);
  assert.equal(bob.all.highestCheckout, 101);

  const ann = s.players['u:ua'].games.x01;
  assert.equal(ann.all.matches, 3);
  assert.equal(ann.all.wins, 0);
  assert.equal(ann.all.checkoutPct, 0);
  assert.equal(ann.h2h.find((h) => h.name === 'Visitors').losses, 1);

  assert.ok(!Object.values(s.players).some((p) => p.name === 'Random Guest'));
  assert.equal(s.recentMatches[0].players[1].name, 'Visitor');
  assert.equal(s.records.x01.highestCheckout.value, 101);
  assert.equal(s.leaderboard.x01.all[0].key, 'm:bob');
  assert.ok(bob.rating > 1500 && ann.rating < 1500);
  assert.equal(s.players['u:ua'].games.cricket, undefined);
});

test('hidden players are excluded', () => {
  const cfg = { minMatchesForRanking: 1, players: [{ id: 'bob', name: 'Bob', hidden: true }] };
  const s = computeStats([normalizeMatch(rawLeg)], cfg);
  assert.equal(s.players['m:bob'], undefined);
  assert.equal(s.recentMatches[0].players[1].name, 'Anonymous');
});

// ---------------------------------------------------------------- Cricket

// A1: T20 T20 S19 = 3+3+1 = 7 marks     B1: S5 Miss D25(bull) = 0+0+2 = 2
// A2: T19 D18 Bull = 3+2+2 = 7           B2: T20 T20 T20 = 9
// A: 14 marks / 2 rounds = 7.00 MPR, 2x 5+/7+ rounds, 3 triples, 2 bull marks
// B: 11 marks / 2 rounds = 5.50 MPR, one 9-mark round
const cricket = {
  match: {
    id: 'c1', finishedAt: '2026-12-02T12:00:00Z', variant: 'Cricket',
    players: [{ id: 'a', name: 'Ann', userId: 'ua' }, { id: 'b', name: 'Bob', userId: 'ub' }],
    winner: 0,
    games: [{ winnerPlayerId: 'a', turns: [
      t('a', 'T20', 'T20', 'S19'), t('b', 'S5', 'Miss', 'Bull'),
      t('a', 'T19', 'D18', 'Bull'), t('b', 'T20', 'T20', 'T20'),
    ] }],
  },
};

test('cricket: marks per round and mark rounds', () => {
  const m = normalizeMatch(cricket);
  assert.equal(m.type, 'cricket');
  const [A, B] = cricketLines(m);
  assert.deepEqual([A.marks, A.rounds, A.mpr, A.r5, A.r7, A.r9, A.triples, A.bullMarks, A.bestRound], [14, 2, 7, 2, 2, 0, 3, 2, 7]);
  assert.deepEqual([B.marks, B.rounds, B.mpr, B.r5, B.r7, B.r9, B.triples, B.bullMarks, B.bestRound], [11, 2, 5.5, 1, 1, 1, 3, 2, 9]);
  assert.equal(cricketMarks({ n: 14, m: 3 }), 0);
  assert.equal(cricketMarks({ n: 25, m: 1 }), 1);

  const s = computeStats([m], { minMatchesForRanking: 1 });
  assert.equal(s.leaderboard.cricket.all[0].name, 'Ann');
  assert.equal(s.leaderboard.cricket.all[0].mpr, 7);
  assert.equal(s.records.cricket.most9MarkRounds.name, 'Bob');
  assert.equal(s.leaderboard.x01.all.length, 0);
});

// ---------------------------------------------------------------- Bermuda

// Rounds 12, 13, 14:
// A: S12 T12 Miss = 48 -> 48 | Miss S1 S2 = 0 -> halve 24 | D14 = 28 -> 52
// B: S20 = 0 -> 0 (halving)  | T13 = 39 -> 39             | S14 S14 = 28 -> 67
const bermuda = {
  match: {
    id: 'b1', finishedAt: '2026-12-03T12:00:00Z', variant: 'Bermuda',
    players: [{ id: 'a', name: 'Ann', userId: 'ua' }, { id: 'b', name: 'Bob', userId: 'ub' }],
    winner: 1,
    games: [{ turns: [
      t('a', 'S12', 'T12', 'Miss'), t('b', 'S20'),
      t('a', 'Miss', 'S1', 'S2'), t('b', 'T13'),
      t('a', 'D14'), t('b', 'S14', 'S14'),
    ] }],
  },
};

test('bermuda: scoring, halving and hit rate', () => {
  const m = normalizeMatch(bermuda);
  assert.equal(m.type, 'bermuda');
  const [A, B] = bermudaLines(m);
  assert.deepEqual([A.score, A.hits, A.darts, A.halvings, A.bestRound], [52, 3, 7, 1, 48]);
  assert.deepEqual([B.score, B.hits, B.darts, B.halvings, B.bestRound], [67, 3, 4, 1, 39]);

  assert.equal(bermudaDartPoints('D', { n: 25, m: 2 }), 50);
  assert.equal(bermudaDartPoints('T', { n: 20, m: 3 }), 60);
  assert.equal(bermudaDartPoints('T', { n: 20, m: 1 }), 0);
  assert.equal(bermudaDartPoints(25, { n: 25, m: 1 }), 25);
  assert.equal(bermudaDartPoints(50, { n: 25, m: 1 }), 0);

  const s = computeStats([m], { minMatchesForRanking: 1 });
  const bob = s.leaderboard.bermuda.all[0];
  assert.deepEqual([bob.name, bob.avgScore, bob.hitRate, bob.bestScore], ['Bob', 67, 75, 67]);
  assert.equal(s.records.bermuda.bestScore.value, 67);
  assert.equal(s.recentMatches[0].players[0].stat, 52);
});

test('bermuda: Autodarts final scores override the computed ones', () => {
  const raw = structuredClone(bermuda);
  raw.match.scores = [{ points: 60 }, { points: 70 }];
  const [A, B] = bermudaLines(normalizeMatch(raw));
  assert.deepEqual([A.score, B.score], [60, 70]);
});
