import { z } from 'zod';
import {
  ANSWER_MAX_LENGTH,
  ANSWER_SECONDS_MAX,
  ANSWER_SECONDS_MIN,
  LANGS,
  NAME_MAX_LENGTH,
  NAME_MIN_LENGTH,
  ROOM_CODE_LENGTH,
  ROUNDS_MAX,
  ROUNDS_MIN,
} from './constants';

// ─── Building blocks ────────────────────────────────────────────────────────

export const langSchema = z.enum(LANGS);

export const phaseSchema = z.enum([
  'LOBBY',
  'ROUND_COUNTDOWN',
  'ANSWERING',
  'REVIEW',
  'ROUND_RESULTS',
  'GAME_OVER',
]);

/** Display name: trimmed, inner whitespace collapsed, 1–16 characters. */
export const playerNameSchema = z
  .string()
  .transform((s) => s.trim().replace(/\s+/g, ' '))
  .pipe(z.string().min(NAME_MIN_LENGTH).max(NAME_MAX_LENGTH));

/** Room code: case-insensitive on input, always uppercase after parsing. */
export const roomCodeSchema = z
  .string()
  .transform((s) => s.trim().toUpperCase())
  .pipe(z.string().regex(new RegExp(`^[A-Z]{${ROOM_CODE_LENGTH}}$`)));

export const idSchema = z.string().min(1).max(64);

export const settingsSchema = z.object({
  lang: langSchema,
  rounds: z.int().min(ROUNDS_MIN).max(ROUNDS_MAX),
  answerSeconds: z.int().min(ANSWER_SECONDS_MIN).max(ANSWER_SECONDS_MAX),
  vetoEnabled: z.boolean(),
});

export const categorySchema = z.object({
  id: z.string(),
  text: z.string(),
});

export const playerSchema = z.object({
  id: idSchema,
  name: z.string(),
  connected: z.boolean(),
  score: z.int(),
});

export const answerGroupSchema = z.object({
  key: z.string(),
  display: z.string(),
  playerIds: z.array(idSchema),
  letterOk: z.boolean(),
  /** Number of players who flagged this answer so far. */
  flagCount: z.int(),
});

export const playerRoundResultSchema = z.object({
  playerId: idSchema,
  text: z.string().nullable(),
  key: z.string().nullable(),
  status: z.enum(['unique', 'duplicate', 'wrong_letter', 'vetoed', 'no_answer']),
  points: z.int(),
});

/**
 * Full room state, sent to each player after every change. The server tailors it per player:
 * other players' answers are never sent before REVIEW, and `me` holds this player's own data.
 */
export const roomSnapshotSchema = z.object({
  code: z.string(),
  phase: phaseSchema,
  hostId: idSchema,
  settings: settingsSchema,
  players: z.array(playerSchema),
  /** 1-based number of the current round; 0 in the lobby. */
  roundNumber: z.int(),
  round: z
    .object({
      id: idSchema,
      category: categorySchema,
      letter: z.string(),
    })
    .nullable(),
  /** Epoch ms when the current phase ends (server clock), or null for phases without a timer. */
  phaseEndsAt: z.number().nullable(),
  /** Server clock when this snapshot was made, for computing the client's clock offset. */
  serverNow: z.number(),
  /** During ANSWERING: who has submitted an answer (without revealing it). */
  submittedPlayerIds: z.array(idSchema),
  /** During REVIEW and ROUND_RESULTS: all answers, grouped. */
  review: z
    .object({
      groups: z.array(answerGroupSchema),
      doneIds: z.array(idSchema),
    })
    .nullable(),
  /** During ROUND_RESULTS and GAME_OVER: the last round's results. */
  results: z.array(playerRoundResultSchema).nullable(),
  me: z.object({
    playerId: idSchema,
    answer: z.string().nullable(),
    /** Answer keys this player has flagged in the current review. */
    flags: z.array(z.string()),
  }),
});

// ─── Client → server payloads ───────────────────────────────────────────────

export const clientEventSchemas = {
  'room:create': z.object({ name: playerNameSchema, lang: langSchema }),
  'room:join': z.object({
    code: roomCodeSchema,
    name: playerNameSchema,
    /** Sent when rejoining after a disconnect, to keep the same seat and score. */
    sessionToken: z.string().max(128).optional(),
  }),
  'room:settings': settingsSchema.partial(),
  'room:leave': z.object({}),
  'room:kick': z.object({ playerId: idSchema }),
  'game:start': z.object({}),
  /** Host only, from GAME_OVER: back to the lobby with the same players and scores reset. */
  'game:restart': z.object({}),
  /** Can be sent again before the deadline; the last one counts. An empty text clears the answer. */
  'answer:submit': z.object({ roundId: idSchema, text: z.string().max(ANSWER_MAX_LENGTH) }),
  /** Flags (or unflags) an answer group in review. */
  'review:flag': z.object({ roundId: idSchema, answerKey: z.string(), flagged: z.boolean() }),
  'review:done': z.object({ roundId: idSchema }),
} as const;

export type ClientEventName = keyof typeof clientEventSchemas;
export type ClientEventPayload<E extends ClientEventName> = z.infer<(typeof clientEventSchemas)[E]>;

// ─── Server → client payloads ───────────────────────────────────────────────

export const errorCodeSchema = z.enum([
  'INVALID_PAYLOAD',
  'ROOM_NOT_FOUND',
  'ROOM_FULL',
  'NAME_TAKEN',
  'GAME_IN_PROGRESS',
  'NOT_IN_ROOM',
  'NOT_HOST',
  'WRONG_PHASE',
  'NOT_ENOUGH_PLAYERS',
  'RATE_LIMITED',
]);

export const serverEventSchemas = {
  'room:state': roomSnapshotSchema,
  'room:joined': z.object({ code: z.string(), playerId: idSchema, sessionToken: z.string() }),
  'room:kicked': z.object({}),
  error: z.object({ code: errorCodeSchema, message: z.string() }),
} as const;

export type ServerEventName = keyof typeof serverEventSchemas;
export type ServerEventPayload<E extends ServerEventName> = z.infer<(typeof serverEventSchemas)[E]>;

// ─── Typed Socket.IO maps ───────────────────────────────────────────────────
// Use as `Server<ClientToServerEvents, ServerToClientEvents>` and `Socket<ServerToClientEvents, ClientToServerEvents>`.
// Payloads arrive untyped from the network: always parse them with the schemas above.

export type ClientToServerEvents = {
  [E in ClientEventName]: (payload: unknown) => void;
};

export type ServerToClientEvents = {
  [E in ServerEventName]: (payload: ServerEventPayload<E>) => void;
};

/**
 * Validates an incoming client payload. Returns the parsed value, or null if it's invalid.
 * Socket.IO handlers should reply with an INVALID_PAYLOAD error when this returns null.
 */
export function parseClientEvent<E extends ClientEventName>(
  event: E,
  payload: unknown,
): ClientEventPayload<E> | null {
  const result = clientEventSchemas[event].safeParse(payload ?? {});
  return result.success ? (result.data as ClientEventPayload<E>) : null;
}
