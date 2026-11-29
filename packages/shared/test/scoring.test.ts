import { describe, expect, it } from 'vitest';
import { addToTotals, applyVetoes, groupAnswers, rankPlayers, scoreRound } from '../src';

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i + 1}`);

describe('groupAnswers', () => {
  it('groups answers that normalize to the same key', () => {
    const groups = groupAnswers(
      [
        { playerId: 'p1', text: 'Banana' },
        { playerId: 'p2', text: ' banana! ' },
        { playerId: 'p3', text: 'Bear' },
      ],
      'B',
      'en',
    );
    expect(groups).toEqual([
      { key: 'banana', display: 'Banana', playerIds: ['p1', 'p2'], letterOk: true },
      { key: 'bear', display: 'Bear', playerIds: ['p3'], letterOk: true },
    ]);
  });

  it('drops empty answers and marks wrong letters', () => {
    const groups = groupAnswers(
      [
        { playerId: 'p1', text: '   ' },
        { playerId: 'p2', text: 'Apple' },
      ],
      'B',
      'en',
    );
    expect(groups).toEqual([
      { key: 'apple', display: 'Apple', playerIds: ['p2'], letterOk: false },
    ]);
  });
});

describe('applyVetoes', () => {
  const groups = groupAnswers(
    [
      { playerId: 'p1', text: 'Bxqz' },
      { playerId: 'p2', text: 'Bear' },
    ],
    'B',
    'en',
  );
  const voters = ['p1', 'p2', 'p3', 'p4', 'p5'];

  it('rejects an answer flagged by more than half of the other voters', () => {
    // 4 others; 3 flags > 2
    expect(applyVetoes(groups, { bxqz: ['p2', 'p3', 'p4'] }, voters)).toEqual(new Set(['bxqz']));
  });

  it('keeps an answer flagged by exactly half', () => {
    expect(applyVetoes(groups, { bxqz: ['p2', 'p3'] }, voters)).toEqual(new Set());
  });

  it("ignores the answer's own players, non-voters and repeated flags", () => {
    // p1 flags own answer, p9 is not a voter (e.g. disconnected): only p2 counts
    expect(applyVetoes(groups, { bxqz: ['p1', 'p2', 'p2', 'p9'] }, voters)).toEqual(new Set());
  });

  it('rejects nothing when there is no one else to vote', () => {
    const solo = groupAnswers([{ playerId: 'p1', text: 'Bxqz' }], 'B', 'en');
    expect(applyVetoes(solo, { bxqz: ['p1'] }, ['p1'])).toEqual(new Set());
  });

  it('players who share an answer cannot vote on it', () => {
    const shared = groupAnswers(
      [
        { playerId: 'p1', text: 'Bxqz' },
        { playerId: 'p2', text: 'bxqz' },
      ],
      'B',
      'en',
    );
    // others = p3, p4, p5 → 2 flags > 1.5
    expect(applyVetoes(shared, { bxqz: ['p3', 'p4'] }, voters)).toEqual(new Set(['bxqz']));
  });
});

describe('scoreRound', () => {
  it('gives 1 point to unique valid answers and 0 to duplicates', () => {
    const results = scoreRound({
      playerIds: ['p1', 'p2', 'p3'],
      answers: [
        { playerId: 'p1', text: 'Banana' },
        { playerId: 'p2', text: 'BANANA' },
        { playerId: 'p3', text: 'Bear' },
      ],
      letter: 'B',
      lang: 'en',
    });
    expect(results.map((r) => [r.playerId, r.status, r.points])).toEqual([
      ['p1', 'duplicate', 0],
      ['p2', 'duplicate', 0],
      ['p3', 'unique', 1],
    ]);
  });

  it('scores 0 for no answer, empty answers and wrong letters', () => {
    const results = scoreRound({
      playerIds: ['p1', 'p2', 'p3'],
      answers: [
        { playerId: 'p2', text: '  ' },
        { playerId: 'p3', text: 'Apple' },
      ],
      letter: 'B',
      lang: 'en',
    });
    expect(results).toEqual([
      { playerId: 'p1', text: null, key: null, status: 'no_answer', points: 0 },
      { playerId: 'p2', text: null, key: null, status: 'no_answer', points: 0 },
      { playerId: 'p3', text: 'Apple', key: 'apple', status: 'wrong_letter', points: 0 },
    ]);
  });

  it('scores 0 for vetoed answers', () => {
    const results = scoreRound({
      playerIds: ['p1', 'p2'],
      answers: [
        { playerId: 'p1', text: 'Bxqz' },
        { playerId: 'p2', text: 'Bear' },
      ],
      letter: 'B',
      lang: 'en',
      vetoed: new Set(['bxqz']),
    });
    expect(results.map((r) => r.status)).toEqual(['vetoed', 'unique']);
  });

  it('uses only the last submission from each player', () => {
    const results = scoreRound({
      playerIds: ['p1', 'p2'],
      answers: [
        { playerId: 'p1', text: 'Banana' },
        { playerId: 'p2', text: 'Bear' },
        { playerId: 'p1', text: 'Bread' },
      ],
      letter: 'B',
      lang: 'en',
    });
    expect(results.map((r) => [r.text, r.status])).toEqual([
      ['Bread', 'unique'],
      ['Bear', 'unique'],
    ]);
  });

  it('an earlier answer does not make a later changed answer a duplicate', () => {
    const results = scoreRound({
      playerIds: ['p1', 'p2'],
      answers: [
        { playerId: 'p1', text: 'Bear' },
        { playerId: 'p2', text: 'Bear' },
        { playerId: 'p1', text: 'Bread' },
      ],
      letter: 'B',
      lang: 'en',
    });
    expect(results.map((r) => r.status)).toEqual(['unique', 'unique']);
  });

  it('clearing an answer counts as no answer', () => {
    const [r] = scoreRound({
      playerIds: ['p1'],
      answers: [
        { playerId: 'p1', text: 'Banana' },
        { playerId: 'p1', text: '' },
      ],
      letter: 'B',
      lang: 'en',
    });
    expect(r?.status).toBe('no_answer');
  });

  it('a duplicate with a wrong letter is reported as wrong_letter', () => {
    const results = scoreRound({
      playerIds: ['p1', 'p2'],
      answers: [
        { playerId: 'p1', text: 'Apple' },
        { playerId: 'p2', text: 'apple' },
      ],
      letter: 'B',
      lang: 'en',
    });
    expect(results.map((r) => r.status)).toEqual(['wrong_letter', 'wrong_letter']);
  });

  it('20 players all giving the same answer score 0 each', () => {
    const players = ids(20);
    const results = scoreRound({
      playerIds: players,
      answers: players.map((playerId, i) => ({
        playerId,
        text: i % 2 ? 'banaani' : '  Banaani! ',
      })),
      letter: 'B',
      lang: 'fi',
    });
    expect(results).toHaveLength(20);
    expect(results.every((r) => r.status === 'duplicate' && r.points === 0)).toBe(true);
  });

  it('20 players all giving different answers score 1 each', () => {
    const players = ids(20);
    const results = scoreRound({
      playerIds: players,
      answers: players.map((playerId, i) => ({ playerId, text: `Bat${i}` })),
      letter: 'B',
      lang: 'en',
    });
    expect(results.reduce((sum, r) => sum + r.points, 0)).toBe(20);
  });

  it('Finnish: Äiti and Aiti are different answers, and only Äiti fits Ä', () => {
    const results = scoreRound({
      playerIds: ['p1', 'p2', 'p3'],
      answers: [
        { playerId: 'p1', text: 'Äiti' },
        { playerId: 'p2', text: 'äiti' },
        { playerId: 'p3', text: 'Aiti' },
      ],
      letter: 'Ä',
      lang: 'fi',
    });
    expect(results.map((r) => r.status)).toEqual(['duplicate', 'duplicate', 'wrong_letter']);
  });

  it('answers from players who left still make others duplicates', () => {
    const [r] = scoreRound({
      playerIds: ['p1'],
      answers: [
        { playerId: 'p1', text: 'Bear' },
        { playerId: 'gone', text: 'bear' },
      ],
      letter: 'B',
      lang: 'en',
    });
    expect(r?.status).toBe('duplicate');
  });
});

describe('addToTotals', () => {
  it('adds points without mutating the input', () => {
    const totals = { p1: 2 };
    const next = addToTotals(totals, [
      { playerId: 'p1', text: 'x', key: 'x', status: 'unique', points: 1 },
      { playerId: 'p2', text: null, key: null, status: 'no_answer', points: 0 },
    ]);
    expect(next).toEqual({ p1: 3, p2: 0 });
    expect(totals).toEqual({ p1: 2 });
  });
});

describe('rankPlayers', () => {
  it('sorts by score and shares ranks on ties', () => {
    expect(
      rankPlayers([
        { playerId: 'a', score: 3 },
        { playerId: 'b', score: 5 },
        { playerId: 'c', score: 3 },
        { playerId: 'd', score: 1 },
      ]),
    ).toEqual([
      { playerId: 'b', score: 5, rank: 1 },
      { playerId: 'a', score: 3, rank: 2 },
      { playerId: 'c', score: 3, rank: 2 },
      { playerId: 'd', score: 1, rank: 4 },
    ]);
  });
});
