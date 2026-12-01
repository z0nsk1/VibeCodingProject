import { CategoryPool, type CategoryPacks } from '../src/categories';
import { GameRoom, type Result } from '../src/GameRoom';

/** Deterministic pseudo-random numbers in [0, 1), so tests are repeatable. */
export function seededRandom(seed = 42): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

export function testPacks(size = 40): CategoryPacks {
  const make = (lang: string) =>
    Array.from({ length: size }, (_, i) => ({
      id: `${lang}-${i}`,
      text: `${lang} category ${i}`,
      difficulty: 1,
    }));
  return { fi: make('fi'), en: make('en') };
}

export function unwrap<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(`Expected ok, got ${result.code}`);
  return result.value;
}

export function setupRoom(
  playerCount = 3,
  options: { packSize?: number; onChange?: (r: GameRoom) => void } = {},
) {
  const room = new GameRoom({
    code: 'TEST',
    lang: 'en',
    categories: new CategoryPool(testPacks(options.packSize)),
    random: seededRandom(),
    ...(options.onChange ? { onChange: options.onChange } : {}),
  });
  const ids = Array.from(
    { length: playerCount },
    (_, i) => unwrap(room.addPlayer(`Player ${i + 1}`)).playerId,
  );
  const host = ids[0]!;
  return { room, ids, host };
}
