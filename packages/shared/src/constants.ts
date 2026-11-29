/** Hard limits, timings and letter pools shared by server and client. */

export const LANGS = ['fi', 'en'] as const;
export type Lang = (typeof LANGS)[number];

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 20;

export const NAME_MIN_LENGTH = 1;
export const NAME_MAX_LENGTH = 16;
export const ANSWER_MAX_LENGTH = 40;

/** Room codes avoid I and O so they can't be confused with 1 and 0. */
export const ROOM_CODE_LENGTH = 4;
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

export const ROUNDS_MIN = 1;
export const ROUNDS_MAX = 30;
export const ANSWER_SECONDS_MIN = 5;
export const ANSWER_SECONDS_MAX = 60;

export const DEFAULT_SETTINGS = {
  lang: 'fi' as Lang,
  rounds: 10,
  answerSeconds: 15,
  vetoEnabled: true,
};

/** Phase durations in milliseconds. */
export const COUNTDOWN_MS = 3_000;
export const REVIEW_MS = 15_000;
export const RESULTS_MS = 5_000;
/** Submissions are accepted this long after the deadline, to absorb network latency. */
export const SUBMIT_GRACE_MS = 500;
/** A disconnected player keeps their seat and score this long. */
export const RECONNECT_GRACE_MS = 60_000;
/** Rooms with no activity are removed after this long. */
export const ROOM_IDLE_TIMEOUT_MS = 30 * 60_000;

/**
 * Letters that can be drawn. Rare starting letters are left out.
 * Finnish: no C, Q, W, X, Z, Å. English: no Q, U, V, X, Y, Z.
 */
export const LETTERS: Record<Lang, readonly string[]> = {
  fi: [...'ABDEHIJKLMNOPRSTUVYÄÖ'],
  en: [...'ABCDEFGHIJKLMNOPRSTW'],
};
