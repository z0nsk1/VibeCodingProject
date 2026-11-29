import type { z } from 'zod';
import type {
  answerGroupSchema,
  categorySchema,
  errorCodeSchema,
  phaseSchema,
  playerSchema,
  roomSnapshotSchema,
  settingsSchema,
} from './events';

// Types are inferred from the zod schemas in events.ts, so the two can't drift apart.
export type Phase = z.infer<typeof phaseSchema>;
export type Settings = z.infer<typeof settingsSchema>;
export type Category = z.infer<typeof categorySchema>;
export type Player = z.infer<typeof playerSchema>;
export type ReviewGroup = z.infer<typeof answerGroupSchema>;
export type RoomSnapshot = z.infer<typeof roomSnapshotSchema>;
export type ErrorCode = z.infer<typeof errorCodeSchema>;

export type { Lang } from './constants';
export type {
  AnswerGroup,
  Flags,
  PlayerRoundResult,
  Ranking,
  ResultStatus,
  SubmittedAnswer,
} from './scoring';
