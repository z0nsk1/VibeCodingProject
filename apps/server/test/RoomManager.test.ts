import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ROOM_IDLE_TIMEOUT_MS } from '@catx/shared';
import { CategoryPool, loadCategoryPacks } from '../src/categories';
import { RoomManager } from '../src/RoomManager';
import { seededRandom, testPacks, unwrap } from './helpers';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

function makeManager(random = seededRandom()) {
  const onRoomDeleted = vi.fn();
  const manager = new RoomManager({
    categories: new CategoryPool(testPacks()),
    random,
    onRoomDeleted,
  });
  return { manager, onRoomDeleted };
}

describe('RoomManager', () => {
  it('creates rooms with 4-letter codes and the creator as host', () => {
    const { manager } = makeManager();
    const { room, playerId } = unwrap(manager.createRoom('Anna', 'fi'));
    expect(room.code).toMatch(/^[A-HJ-NP-Z]{4}$/);
    expect(room.host).toBe(playerId);
    expect(room.snapshot(playerId).settings.lang).toBe('fi');
    expect(manager.get(room.code.toLowerCase())).toBe(room);
  });

  it('never hands out a code that is in use', () => {
    // Returns the same numbers twice, then different ones: the second room must not reuse the first code.
    const values = [0, 0, 0, 0, 0, 0, 0, 0, 0.5, 0.5, 0.5, 0.5];
    const { manager } = makeManager(() => values.shift() ?? 0.9);
    const a = unwrap(manager.createRoom('A', 'en')).room.code;
    const b = unwrap(manager.createRoom('B', 'en')).room.code;
    expect(a).toBe('AAAA');
    expect(b).not.toBe(a);
  });

  it('deletes a room as soon as its last player leaves', () => {
    const { manager, onRoomDeleted } = makeManager();
    const { room, playerId } = unwrap(manager.createRoom('Anna', 'en'));
    room.removePlayer(playerId);
    expect(manager.get(room.code)).toBeUndefined();
    expect(onRoomDeleted).toHaveBeenCalledWith(room.code);
  });

  it('deletes rooms idle for 30 minutes when sweeping', () => {
    const { manager } = makeManager();
    const { room } = unwrap(manager.createRoom('Anna', 'en'));
    manager.start();
    vi.advanceTimersByTime(ROOM_IDLE_TIMEOUT_MS - 60_000);
    expect(manager.get(room.code)).toBe(room);
    vi.advanceTimersByTime(2 * 60_000);
    expect(manager.get(room.code)).toBeUndefined();
    manager.stop();
  });

  it('stop() removes all rooms and their timers', () => {
    const { manager } = makeManager();
    const { room, playerId } = unwrap(manager.createRoom('Anna', 'en'));
    unwrap(room.addPlayer('Ben'));
    unwrap(room.startGame(playerId));
    manager.stop();
    expect(manager.size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('category packs', () => {
  it('load and validate from data/', () => {
    const packs = loadCategoryPacks();
    expect(packs.fi.length).toBeGreaterThan(0);
    expect(packs.en.length).toBeGreaterThan(0);
  });

  it('draws without repeats until the pack runs out, then starts over', () => {
    const pool = new CategoryPool(testPacks(3));
    const used = new Set<string>();
    const random = seededRandom();
    const ids = Array.from({ length: 3 }, () => pool.draw('en', used, random).id);
    expect(new Set(ids).size).toBe(3);
    pool.draw('en', used, random);
    expect(used.size).toBe(1);
  });
});
