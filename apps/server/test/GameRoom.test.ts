import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  COUNTDOWN_MS,
  MAX_PLAYERS,
  RECONNECT_GRACE_MS,
  RESULTS_MS,
  REVIEW_MS,
  SUBMIT_GRACE_MS,
} from '@catx/shared';
import type { GameRoom } from '../src/GameRoom';
import { setupRoom, unwrap } from './helpers';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const ANSWER_MS = 15_000; // default answerSeconds

/** Starts the game and runs the countdown. Returns the round id and letter. */
function startAndAnswer(room: GameRoom, host: string) {
  unwrap(room.startGame(host));
  vi.advanceTimersByTime(COUNTDOWN_MS);
  const round = room.snapshot(host).round;
  if (!round) throw new Error('no round');
  return round;
}

/** A word that fits the letter: e.g. "Bxx1" for B. */
const word = (letter: string, suffix: string) => `${letter}${suffix}`;

describe('joining', () => {
  it('makes the first player host', () => {
    const { room, host } = setupRoom(2);
    expect(room.snapshot(host).hostId).toBe(host);
  });

  it('allows at most 20 players', () => {
    const { room } = setupRoom(MAX_PLAYERS);
    expect(room.addPlayer('One too many')).toEqual({ ok: false, code: 'ROOM_FULL' });
  });

  it('rejects names that are already taken, ignoring case', () => {
    const { room } = setupRoom(1);
    expect(room.addPlayer('PLAYER 1')).toEqual({ ok: false, code: 'NAME_TAKEN' });
  });

  it('rejects new players once the game has started', () => {
    const { room, host } = setupRoom(2);
    unwrap(room.startGame(host));
    expect(room.addPlayer('Late')).toEqual({ ok: false, code: 'GAME_IN_PROGRESS' });
  });
});

describe('lobby', () => {
  it('only the host can change settings or start', () => {
    const { room, ids } = setupRoom(2);
    expect(room.updateSettings(ids[1]!, { rounds: 3 })).toEqual({ ok: false, code: 'NOT_HOST' });
    expect(room.startGame(ids[1]!)).toEqual({ ok: false, code: 'NOT_HOST' });
  });

  it('needs at least 2 players to start', () => {
    const { room, host } = setupRoom(1);
    expect(room.startGame(host)).toEqual({ ok: false, code: 'NOT_ENOUGH_PLAYERS' });
  });

  it('settings can only change in the lobby', () => {
    const { room, host } = setupRoom(2);
    unwrap(room.updateSettings(host, { rounds: 3, answerSeconds: 30 }));
    expect(room.snapshot(host).settings).toMatchObject({ rounds: 3, answerSeconds: 30 });
    unwrap(room.startGame(host));
    expect(room.updateSettings(host, { rounds: 5 })).toEqual({ ok: false, code: 'WRONG_PHASE' });
  });

  it('the host can kick players, but not themselves', () => {
    const { room, ids, host } = setupRoom(3);
    unwrap(room.kick(host, ids[2]!));
    expect(room.playerIds()).toEqual([ids[0], ids[1]]);
    expect(room.kick(host, host)).toEqual({ ok: false, code: 'NOT_IN_ROOM' });
    expect(room.kick(ids[1]!, host)).toEqual({ ok: false, code: 'NOT_HOST' });
  });
});

describe('a full round', () => {
  it('goes countdown → answering → review → results and scores answers', () => {
    const { room, ids, host } = setupRoom(3);
    const [p1, p2, p3] = ids as [string, string, string];

    unwrap(room.startGame(host));
    expect(room.phase).toBe('ROUND_COUNTDOWN');
    expect(room.snapshot(host).round).toBeNull(); // category stays hidden during the countdown

    vi.advanceTimersByTime(COUNTDOWN_MS);
    expect(room.phase).toBe('ANSWERING');
    const { id: roundId, letter } = room.snapshot(host).round!;

    unwrap(room.submitAnswer(p1, roundId, word(letter, 'same')));
    unwrap(room.submitAnswer(p2, roundId, word(letter, 'SAME ')));
    unwrap(room.submitAnswer(p3, roundId, word(letter, 'unique')));

    vi.advanceTimersByTime(ANSWER_MS + SUBMIT_GRACE_MS);
    expect(room.phase).toBe('REVIEW');
    expect(room.snapshot(p1).review!.groups.map((g) => g.playerIds)).toEqual([[p1, p2], [p3]]);

    vi.advanceTimersByTime(REVIEW_MS);
    expect(room.phase).toBe('ROUND_RESULTS');
    const snap = room.snapshot(p1);
    expect(snap.results!.map((r) => [r.playerId, r.status, r.points])).toEqual([
      [p1, 'duplicate', 0],
      [p2, 'duplicate', 0],
      [p3, 'unique', 1],
    ]);
    expect(snap.players.map((p) => p.score)).toEqual([0, 0, 1]);
  });

  it('accepts answers until the grace period ends, then rejects them', () => {
    const { room, ids, host } = setupRoom(2);
    const { id: roundId, letter } = startAndAnswer(room, host);

    vi.advanceTimersByTime(ANSWER_MS + SUBMIT_GRACE_MS - 1);
    expect(room.submitAnswer(ids[1]!, roundId, word(letter, 'late'))).toEqual({
      ok: true,
      value: undefined,
    });

    vi.advanceTimersByTime(1);
    expect(room.submitAnswer(ids[0]!, roundId, word(letter, 'later'))).toEqual({
      ok: false,
      code: 'WRONG_PHASE',
    });
  });

  it('shows the real deadline, without the grace period', () => {
    const { room, host } = setupRoom(2);
    startAndAnswer(room, host);
    const snap = room.snapshot(host);
    expect(snap.phaseEndsAt! - snap.serverNow).toBe(ANSWER_MS);
  });

  it('rejects answers for another round', () => {
    const { room, host } = setupRoom(2);
    startAndAnswer(room, host);
    expect(room.submitAnswer(host, 'g1r99', 'x')).toEqual({ ok: false, code: 'WRONG_PHASE' });
  });

  it('counts only the last answer', () => {
    const { room, ids, host } = setupRoom(2);
    const { id, letter } = startAndAnswer(room, host);
    unwrap(room.submitAnswer(ids[0]!, id, word(letter, 'first')));
    unwrap(room.submitAnswer(ids[1]!, id, word(letter, 'first')));
    unwrap(room.submitAnswer(ids[0]!, id, word(letter, 'second')));
    vi.advanceTimersByTime(ANSWER_MS + SUBMIT_GRACE_MS + REVIEW_MS);
    expect(room.snapshot(host).results!.map((r) => r.status)).toEqual(['unique', 'unique']);
  });

  it('skips review when veto is off', () => {
    const { room, ids, host } = setupRoom(2);
    unwrap(room.updateSettings(host, { vetoEnabled: false }));
    const { id, letter } = startAndAnswer(room, host);
    unwrap(room.submitAnswer(ids[1]!, id, word(letter, 'x')));
    vi.advanceTimersByTime(ANSWER_MS + SUBMIT_GRACE_MS);
    expect(room.phase).toBe('ROUND_RESULTS');
  });

  it('skips review when nobody answered', () => {
    const { room, host } = setupRoom(2);
    startAndAnswer(room, host);
    vi.advanceTimersByTime(ANSWER_MS + SUBMIT_GRACE_MS);
    expect(room.phase).toBe('ROUND_RESULTS');
    expect(room.snapshot(host).results!.every((r) => r.status === 'no_answer')).toBe(true);
  });
});

describe('snapshot privacy', () => {
  it("hides other players' answers while answering", () => {
    const { room, ids, host } = setupRoom(2);
    const [p1, p2] = ids as [string, string];
    const { id, letter } = startAndAnswer(room, host);
    unwrap(room.submitAnswer(p2, id, word(letter, 'secret')));

    const forP1 = room.snapshot(p1);
    expect(forP1.me.answer).toBeNull();
    expect(forP1.submittedPlayerIds).toEqual([p2]);
    expect(forP1.review).toBeNull();
    expect(JSON.stringify(forP1)).not.toContain('secret');

    expect(room.snapshot(p2).me.answer).toBe(word(letter, 'secret'));
  });
});

describe('review', () => {
  function toReview(playerCount: number) {
    const setup = setupRoom(playerCount);
    const { room, ids, host } = setup;
    const { id, letter } = startAndAnswer(room, host);
    ids.forEach((p, i) => unwrap(room.submitAnswer(p, id, word(letter, `answer${i}`))));
    vi.advanceTimersByTime(ANSWER_MS + SUBMIT_GRACE_MS);
    const keys = room.snapshot(host).review!.groups.map((g) => g.key);
    return { ...setup, roundId: id, keys };
  }

  it('vetoes an answer flagged by more than half of the other players', () => {
    const { room, ids, roundId, keys } = toReview(4);
    // p1's answer: others are p2, p3, p4 → 2 flags > 1.5
    unwrap(room.flagAnswer(ids[1]!, roundId, keys[0]!, true));
    unwrap(room.flagAnswer(ids[2]!, roundId, keys[0]!, true));
    vi.advanceTimersByTime(REVIEW_MS);
    expect(room.snapshot(ids[0]!).results!.map((r) => r.status)).toEqual([
      'vetoed',
      'unique',
      'unique',
      'unique',
    ]);
  });

  it('flags can be withdrawn', () => {
    const { room, ids, roundId, keys } = toReview(4);
    unwrap(room.flagAnswer(ids[1]!, roundId, keys[0]!, true));
    unwrap(room.flagAnswer(ids[2]!, roundId, keys[0]!, true));
    unwrap(room.flagAnswer(ids[2]!, roundId, keys[0]!, false));
    expect(room.snapshot(ids[1]!).review!.groups[0]!.flagCount).toBe(1);
    vi.advanceTimersByTime(REVIEW_MS);
    expect(room.snapshot(ids[0]!).results![0]!.status).toBe('unique');
  });

  it("players can't flag their own answer or a missing one", () => {
    const { room, ids, roundId, keys } = toReview(2);
    expect(room.flagAnswer(ids[0]!, roundId, keys[0]!, true)).toEqual({
      ok: false,
      code: 'INVALID_PAYLOAD',
    });
    expect(room.flagAnswer(ids[0]!, roundId, 'nope', true)).toEqual({
      ok: false,
      code: 'INVALID_PAYLOAD',
    });
  });

  it('shows each player their own flags', () => {
    const { room, ids, roundId, keys } = toReview(3);
    unwrap(room.flagAnswer(ids[1]!, roundId, keys[0]!, true));
    expect(room.snapshot(ids[1]!).me.flags).toEqual([keys[0]]);
    expect(room.snapshot(ids[2]!).me.flags).toEqual([]);
  });

  it('ends early when every connected player is done', () => {
    const { room, ids, roundId } = toReview(3);
    room.disconnect(ids[2]!);
    unwrap(room.markReviewDone(ids[0]!, roundId));
    expect(room.phase).toBe('REVIEW');
    unwrap(room.markReviewDone(ids[1]!, roundId));
    expect(room.phase).toBe('ROUND_RESULTS');
  });

  it('ends early when the last player not done disconnects', () => {
    const { room, ids, roundId } = toReview(3);
    unwrap(room.markReviewDone(ids[0]!, roundId));
    unwrap(room.markReviewDone(ids[1]!, roundId));
    room.disconnect(ids[2]!);
    expect(room.phase).toBe('ROUND_RESULTS');
  });
});

describe('a whole game', () => {
  it('plays the set number of rounds, then GAME_OVER, then back to the lobby', () => {
    const { room, ids, host } = setupRoom(2);
    unwrap(room.updateSettings(host, { rounds: 3, vetoEnabled: false }));
    unwrap(room.startGame(host));

    for (let round = 1; round <= 3; round++) {
      vi.advanceTimersByTime(COUNTDOWN_MS);
      const { id, letter } = room.snapshot(host).round!;
      expect(room.snapshot(host).roundNumber).toBe(round);
      unwrap(room.submitAnswer(ids[1]!, id, word(letter, `r${round}`)));
      vi.advanceTimersByTime(ANSWER_MS + SUBMIT_GRACE_MS);
      expect(room.phase).toBe('ROUND_RESULTS');
      vi.advanceTimersByTime(RESULTS_MS);
    }

    expect(room.phase).toBe('GAME_OVER');
    const final = room.snapshot(host);
    expect(final.players.map((p) => p.score)).toEqual([0, 3]);
    expect(final.phaseEndsAt).toBeNull();
    expect(final.results).not.toBeNull();

    expect(room.restart(ids[1]!)).toEqual({ ok: false, code: 'NOT_HOST' });
    unwrap(room.restart(host));
    expect(room.phase).toBe('LOBBY');
    expect(room.snapshot(host).players.map((p) => p.score)).toEqual([0, 0]);
  });

  it('never repeats a category and never draws the same letter twice in a row', () => {
    const { room, host } = setupRoom(2, { packSize: 30 });
    unwrap(room.updateSettings(host, { rounds: 30, vetoEnabled: false }));
    unwrap(room.startGame(host));
    const categories: string[] = [];
    const letters: string[] = [];
    for (let i = 0; i < 30; i++) {
      vi.advanceTimersByTime(COUNTDOWN_MS);
      const round = room.snapshot(host).round!;
      categories.push(round.category.id);
      letters.push(round.letter);
      vi.advanceTimersByTime(ANSWER_MS + SUBMIT_GRACE_MS + RESULTS_MS);
    }
    expect(new Set(categories).size).toBe(30);
    letters.slice(1).forEach((l, i) => expect(l).not.toBe(letters[i]));
    expect(room.phase).toBe('GAME_OVER');
  });

  it('round ids differ between games', () => {
    const { room, host } = setupRoom(2);
    unwrap(room.updateSettings(host, { rounds: 1, vetoEnabled: false }));
    const first = startAndAnswer(room, host).id;
    vi.advanceTimersByTime(ANSWER_MS + SUBMIT_GRACE_MS + RESULTS_MS);
    unwrap(room.restart(host));
    expect(startAndAnswer(room, host).id).not.toBe(first);
  });
});

describe('disconnects', () => {
  it('a player who reconnects within the grace period keeps their seat and score', () => {
    const { room, ids, host } = setupRoom(2);
    const token = unwrap(room.addPlayer('Third')).sessionToken;
    const third = room.playerIds()[2]!;
    room.disconnect(third);
    expect(room.snapshot(host).players[2]!.connected).toBe(false);

    vi.advanceTimersByTime(RECONNECT_GRACE_MS - 1);
    expect(unwrap(room.reconnect(token)).playerId).toBe(third);
    vi.advanceTimersByTime(RECONNECT_GRACE_MS);
    expect(room.playerIds()).toEqual([...ids, third]);
    expect(room.snapshot(host).players[2]!.connected).toBe(true);
  });

  it('removes a player who does not reconnect in time', () => {
    const { room, ids } = setupRoom(3);
    room.disconnect(ids[2]!);
    vi.advanceTimersByTime(RECONNECT_GRACE_MS);
    expect(room.playerIds()).toEqual([ids[0], ids[1]]);
  });

  it('rejects unknown session tokens', () => {
    const { room } = setupRoom(1);
    expect(room.reconnect('nope')).toEqual({ ok: false, code: 'NOT_IN_ROOM' });
  });

  it('passes host to the next connected player when the host leaves', () => {
    const { room, ids, host } = setupRoom(3);
    room.disconnect(ids[1]!);
    room.removePlayer(host);
    expect(room.host).toBe(ids[2]);
  });

  it('ends the game if fewer than 2 players remain', () => {
    const { room, ids, host } = setupRoom(2);
    startAndAnswer(room, host);
    room.removePlayer(ids[1]!);
    expect(room.phase).toBe('GAME_OVER');
  });

  it('the game keeps running while players are disconnected', () => {
    const { room, ids, host } = setupRoom(2);
    startAndAnswer(room, host);
    room.disconnect(ids[1]!);
    vi.advanceTimersByTime(ANSWER_MS + SUBMIT_GRACE_MS);
    expect(room.phase).toBe('ROUND_RESULTS');
  });
});

describe('change notifications', () => {
  it('calls onChange for every state change', () => {
    const onChange = vi.fn();
    const { room, host } = setupRoom(2, { onChange });
    onChange.mockClear();
    unwrap(room.startGame(host));
    vi.advanceTimersByTime(COUNTDOWN_MS);
    expect(onChange).toHaveBeenCalledTimes(2); // countdown, answering
  });
});
