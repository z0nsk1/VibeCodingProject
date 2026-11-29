import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  LETTERS,
  MAX_PLAYERS,
  parseClientEvent,
  roomSnapshotSchema,
  settingsSchema,
} from '../src';

describe('parseClientEvent', () => {
  it('trims and validates player names', () => {
    expect(parseClientEvent('room:create', { name: '  Anna   Liisa ', lang: 'fi' })).toEqual({
      name: 'Anna Liisa',
      lang: 'fi',
    });
    expect(parseClientEvent('room:create', { name: '   ', lang: 'fi' })).toBeNull();
    expect(parseClientEvent('room:create', { name: 'x'.repeat(17), lang: 'fi' })).toBeNull();
    expect(parseClientEvent('room:create', { name: 'Anna', lang: 'de' })).toBeNull();
  });

  it('uppercases room codes and rejects bad ones', () => {
    expect(parseClientEvent('room:join', { code: 'abcd', name: 'Anna' })).toEqual({
      code: 'ABCD',
      name: 'Anna',
    });
    expect(parseClientEvent('room:join', { code: 'AB1D', name: 'Anna' })).toBeNull();
    expect(parseClientEvent('room:join', { code: 'ABCDE', name: 'Anna' })).toBeNull();
  });

  it('validates settings ranges', () => {
    expect(parseClientEvent('room:settings', { answerSeconds: 30 })).toEqual({ answerSeconds: 30 });
    expect(parseClientEvent('room:settings', { answerSeconds: 4 })).toBeNull();
    expect(parseClientEvent('room:settings', { answerSeconds: 61 })).toBeNull();
    expect(parseClientEvent('room:settings', { rounds: 2.5 })).toBeNull();
    expect(settingsSchema.parse(DEFAULT_SETTINGS)).toEqual(DEFAULT_SETTINGS);
  });

  it('limits answer length and allows empty answers', () => {
    expect(parseClientEvent('answer:submit', { roundId: 'r1', text: '' })).toEqual({
      roundId: 'r1',
      text: '',
    });
    expect(parseClientEvent('answer:submit', { roundId: 'r1', text: 'x'.repeat(41) })).toBeNull();
  });

  it('accepts missing payloads for empty events and rejects garbage', () => {
    expect(parseClientEvent('game:start', undefined)).toEqual({});
    expect(parseClientEvent('answer:submit', 'hello')).toBeNull();
    expect(parseClientEvent('answer:submit', null)).toBeNull();
  });
});

describe('roomSnapshotSchema', () => {
  it('accepts a lobby snapshot with 20 players', () => {
    const players = Array.from({ length: MAX_PLAYERS }, (_, i) => ({
      id: `p${i}`,
      name: `Player ${i}`,
      connected: true,
      score: 0,
    }));
    const snapshot = {
      code: 'ABCD',
      phase: 'LOBBY',
      hostId: 'p0',
      settings: DEFAULT_SETTINGS,
      players,
      roundNumber: 0,
      round: null,
      phaseEndsAt: null,
      serverNow: Date.now(),
      submittedPlayerIds: [],
      review: null,
      results: null,
      me: { playerId: 'p0', answer: null, flags: [] },
    };
    expect(roomSnapshotSchema.safeParse(snapshot).success).toBe(true);
    expect(roomSnapshotSchema.safeParse({ ...snapshot, phase: 'PAUSED' }).success).toBe(false);
  });
});

describe('letter pools', () => {
  it('contain the agreed letters', () => {
    expect(LETTERS.fi).toHaveLength(21);
    expect(LETTERS.fi).toContain('Ä');
    expect(LETTERS.fi).toContain('Ö');
    for (const l of ['C', 'Q', 'W', 'X', 'Z', 'Å']) expect(LETTERS.fi).not.toContain(l);
    expect(LETTERS.en).toHaveLength(20);
    for (const l of ['Q', 'U', 'V', 'X', 'Y', 'Z']) expect(LETTERS.en).not.toContain(l);
  });
});
