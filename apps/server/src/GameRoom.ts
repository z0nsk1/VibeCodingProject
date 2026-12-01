import { randomBytes, randomUUID } from 'node:crypto';
import {
  COUNTDOWN_MS,
  DEFAULT_SETTINGS,
  LETTERS,
  MAX_PLAYERS,
  MIN_PLAYERS,
  RECONNECT_GRACE_MS,
  RESULTS_MS,
  REVIEW_MS,
  SUBMIT_GRACE_MS,
  applyVetoes,
  groupAnswers,
  scoreRound,
  type AnswerGroup,
  type Category,
  type ErrorCode,
  type Lang,
  type Phase,
  type PlayerRoundResult,
  type RoomSnapshot,
  type Settings,
} from '@catx/shared';
import type { CategoryPool } from './categories';

export type Result<T = undefined> = { ok: true; value: T } | { ok: false; code: ErrorCode };
const ok = <T>(value: T): Result<T> => ({ ok: true, value });
const done: Result = { ok: true, value: undefined };
const fail = (code: ErrorCode): { ok: false; code: ErrorCode } => ({ ok: false, code });

interface PlayerState {
  id: string;
  name: string;
  sessionToken: string;
  connected: boolean;
  score: number;
  /** Pending removal after a disconnect; cleared on reconnect. */
  removeTimer: ReturnType<typeof setTimeout> | null;
}

interface RoundState {
  id: string;
  category: Category;
  letter: string;
  /** The answering deadline shown to players. Submissions are accepted until endsAt + SUBMIT_GRACE_MS. */
  endsAt: number;
}

export interface GameRoomOptions {
  code: string;
  lang: Lang;
  categories: CategoryPool;
  /** Called after every state change. The network layer broadcasts snapshots from here. */
  onChange?: (room: GameRoom) => void;
  random?: () => number;
  now?: () => number;
}

/**
 * One room and its game. The server-side source of truth for players, phases, timers, answers
 * and scores. All mutations go through methods that validate the caller and the current phase.
 *
 * LOBBY → ROUND_COUNTDOWN → ANSWERING → REVIEW (if veto on) → ROUND_RESULTS → next round … → GAME_OVER → LOBBY
 */
export class GameRoom {
  readonly code: string;
  private readonly categories: CategoryPool;
  private readonly onChange: (room: GameRoom) => void;
  private readonly random: () => number;
  private readonly now: () => number;

  /** Insertion order is join order. */
  private readonly players = new Map<string, PlayerState>();
  private hostId = '';
  private settings: Settings;
  private _phase: Phase = 'LOBBY';
  private phaseEndsAt: number | null = null;
  private phaseTimer: ReturnType<typeof setTimeout> | null = null;
  private _lastActivityAt: number;

  private gameNumber = 0;
  private roundNumber = 0;
  private round: RoundState | null = null;
  private usedCategoryIds = new Set<string>();
  private lastLetter: string | null = null;

  /** Latest answer per player for the current round. */
  private answers = new Map<string, string>();
  private groups: AnswerGroup[] = [];
  /** answer key → ids of players who flagged it */
  private flags = new Map<string, Set<string>>();
  private reviewDone = new Set<string>();
  private results: PlayerRoundResult[] | null = null;

  constructor(options: GameRoomOptions) {
    this.code = options.code;
    this.categories = options.categories;
    this.onChange = options.onChange ?? (() => {});
    this.random = options.random ?? Math.random;
    this.now = options.now ?? Date.now;
    this.settings = { ...DEFAULT_SETTINGS, lang: options.lang };
    this._lastActivityAt = this.now();
  }

  get phase(): Phase {
    return this._phase;
  }
  get lastActivityAt(): number {
    return this._lastActivityAt;
  }
  get playerCount(): number {
    return this.players.size;
  }
  get isEmpty(): boolean {
    return this.players.size === 0;
  }
  get host(): string {
    return this.hostId;
  }
  hasPlayer(playerId: string): boolean {
    return this.players.has(playerId);
  }
  playerIds(): string[] {
    return [...this.players.keys()];
  }

  // ─── Players ──────────────────────────────────────────────────────────────

  /** Adds a new player. The first player becomes host. Joining is only allowed in the lobby. */
  addPlayer(name: string): Result<{ playerId: string; sessionToken: string }> {
    if (this._phase !== 'LOBBY') return fail('GAME_IN_PROGRESS');
    if (this.players.size >= MAX_PLAYERS) return fail('ROOM_FULL');
    const lower = name.toLocaleLowerCase();
    for (const p of this.players.values()) {
      if (p.name.toLocaleLowerCase() === lower) return fail('NAME_TAKEN');
    }
    const player: PlayerState = {
      id: randomUUID(),
      name,
      sessionToken: randomBytes(18).toString('base64url'),
      connected: true,
      score: 0,
      removeTimer: null,
    };
    this.players.set(player.id, player);
    if (!this.hostId) this.hostId = player.id;
    this.changed();
    return ok({ playerId: player.id, sessionToken: player.sessionToken });
  }

  /** Finds the player with this session token and marks them connected again. Works in any phase. */
  reconnect(sessionToken: string): Result<{ playerId: string }> {
    const player = [...this.players.values()].find((p) => p.sessionToken === sessionToken);
    if (!player) return fail('NOT_IN_ROOM');
    if (player.removeTimer) clearTimeout(player.removeTimer);
    player.removeTimer = null;
    player.connected = true;
    this.changed();
    return ok({ playerId: player.id });
  }

  /** Marks a player disconnected. They are removed if they don't reconnect within RECONNECT_GRACE_MS. */
  disconnect(playerId: string): void {
    const player = this.players.get(playerId);
    if (!player || !player.connected) return;
    player.connected = false;
    player.removeTimer = setTimeout(() => this.removePlayer(playerId), RECONNECT_GRACE_MS);
    this.changed();
    this.maybeFinishReviewEarly();
  }

  /** The player leaves for good (leave button, kick or reconnect timeout). */
  removePlayer(playerId: string): void {
    const player = this.players.get(playerId);
    if (!player) return;
    if (player.removeTimer) clearTimeout(player.removeTimer);
    this.players.delete(playerId);
    this.reviewDone.delete(playerId);

    if (this.hostId === playerId) {
      const next = [...this.players.values()];
      this.hostId = (next.find((p) => p.connected) ?? next[0])?.id ?? '';
    }
    if (this.players.size === 0) {
      this.clearPhaseTimer();
      this.changed();
      return;
    }
    if (this.isPlaying() && this.players.size < MIN_PLAYERS) {
      this.endGame();
      return;
    }
    this.changed();
    this.maybeFinishReviewEarly();
  }

  kick(byId: string, targetId: string): Result {
    if (byId !== this.hostId) return fail('NOT_HOST');
    if (targetId === byId || !this.players.has(targetId)) return fail('NOT_IN_ROOM');
    this.removePlayer(targetId);
    return done;
  }

  // ─── Lobby ────────────────────────────────────────────────────────────────

  updateSettings(byId: string, patch: Partial<Settings>): Result {
    if (byId !== this.hostId) return fail('NOT_HOST');
    if (this._phase !== 'LOBBY') return fail('WRONG_PHASE');
    this.settings = { ...this.settings, ...patch };
    this.changed();
    return done;
  }

  startGame(byId: string): Result {
    if (byId !== this.hostId) return fail('NOT_HOST');
    if (this._phase !== 'LOBBY') return fail('WRONG_PHASE');
    if (this.players.size < MIN_PLAYERS) return fail('NOT_ENOUGH_PLAYERS');
    this.gameNumber++;
    this.roundNumber = 0;
    this.usedCategoryIds.clear();
    this.lastLetter = null;
    this.results = null;
    for (const p of this.players.values()) p.score = 0;
    this.startRound();
    return done;
  }

  /** From GAME_OVER back to the lobby with the same players. Scores are reset when the next game starts. */
  restart(byId: string): Result {
    if (byId !== this.hostId) return fail('NOT_HOST');
    if (this._phase !== 'GAME_OVER') return fail('WRONG_PHASE');
    this.clearRound();
    this.results = null;
    this.roundNumber = 0;
    for (const p of this.players.values()) p.score = 0;
    this.setPhase('LOBBY', null);
    return done;
  }

  // ─── Rounds ───────────────────────────────────────────────────────────────

  submitAnswer(playerId: string, roundId: string, text: string): Result {
    if (!this.players.has(playerId)) return fail('NOT_IN_ROOM');
    if (this._phase !== 'ANSWERING' || !this.round || this.round.id !== roundId)
      return fail('WRONG_PHASE');
    if (this.now() > this.round.endsAt + SUBMIT_GRACE_MS) return fail('WRONG_PHASE');
    this.answers.set(playerId, text);
    this.changed();
    return done;
  }

  flagAnswer(playerId: string, roundId: string, answerKey: string, flagged: boolean): Result {
    if (!this.players.has(playerId)) return fail('NOT_IN_ROOM');
    if (this._phase !== 'REVIEW' || this.round?.id !== roundId) return fail('WRONG_PHASE');
    const group = this.groups.find((g) => g.key === answerKey);
    // Can't flag a missing answer or your own.
    if (!group || group.playerIds.includes(playerId)) return fail('INVALID_PAYLOAD');
    let flaggers = this.flags.get(answerKey);
    if (!flaggers) this.flags.set(answerKey, (flaggers = new Set()));
    if (flagged) flaggers.add(playerId);
    else flaggers.delete(playerId);
    this.changed();
    return done;
  }

  markReviewDone(playerId: string, roundId: string): Result {
    if (!this.players.has(playerId)) return fail('NOT_IN_ROOM');
    if (this._phase !== 'REVIEW' || this.round?.id !== roundId) return fail('WRONG_PHASE');
    this.reviewDone.add(playerId);
    this.changed();
    this.maybeFinishReviewEarly();
    return done;
  }

  private startRound(): void {
    this.clearRound();
    this.roundNumber++;
    const lang = this.settings.lang;
    const category = this.categories.draw(lang, this.usedCategoryIds, this.random);
    const pool = LETTERS[lang].filter((l) => l !== this.lastLetter);
    const letter = pool[Math.floor(this.random() * pool.length)] ?? pool[0] ?? 'A';
    this.lastLetter = letter;
    this.round = {
      id: `g${this.gameNumber}r${this.roundNumber}`,
      category,
      letter,
      endsAt: 0,
    };
    this.setPhase('ROUND_COUNTDOWN', COUNTDOWN_MS, () => this.startAnswering());
  }

  private startAnswering(): void {
    if (!this.round) return;
    const ms = this.settings.answerSeconds * 1000;
    this.round.endsAt = this.now() + ms;
    // Players see the real deadline; the timer waits for the grace period before closing.
    this.setPhase('ANSWERING', ms, () => this.endAnswering(), ms + SUBMIT_GRACE_MS);
  }

  private endAnswering(): void {
    if (!this.round) return;
    const answers = [...this.answers].map(([playerId, text]) => ({ playerId, text }));
    this.groups = groupAnswers(answers, this.round.letter, this.settings.lang);
    if (this.settings.vetoEnabled && this.groups.length > 0) {
      this.setPhase('REVIEW', REVIEW_MS, () => this.finishRound());
    } else {
      this.finishRound();
    }
  }

  private maybeFinishReviewEarly(): void {
    if (this._phase !== 'REVIEW') return;
    const connected = [...this.players.values()].filter((p) => p.connected);
    if (connected.length > 0 && connected.every((p) => this.reviewDone.has(p.id)))
      this.finishRound();
  }

  private finishRound(): void {
    if (!this.round) return;
    const voters = [...this.players.values()].filter((p) => p.connected).map((p) => p.id);
    const flags = Object.fromEntries([...this.flags].map(([key, ids]) => [key, [...ids]]));
    const vetoed = this.settings.vetoEnabled
      ? applyVetoes(this.groups, flags, voters)
      : new Set<string>();
    this.results = scoreRound({
      playerIds: this.playerIds(),
      answers: [...this.answers].map(([playerId, text]) => ({ playerId, text })),
      letter: this.round.letter,
      lang: this.settings.lang,
      vetoed,
    });
    for (const r of this.results) {
      const player = this.players.get(r.playerId);
      if (player) player.score += r.points;
    }
    this.setPhase('ROUND_RESULTS', RESULTS_MS, () => {
      if (this.roundNumber < this.settings.rounds) this.startRound();
      else this.endGame();
    });
  }

  private endGame(): void {
    this.setPhase('GAME_OVER', null);
  }

  private clearRound(): void {
    this.round = null;
    this.answers.clear();
    this.groups = [];
    this.flags.clear();
    this.reviewDone.clear();
  }

  private isPlaying(): boolean {
    return this._phase !== 'LOBBY' && this._phase !== 'GAME_OVER';
  }

  // ─── Phases & timers ──────────────────────────────────────────────────────

  /**
   * Switches phase. `durationMs` sets the deadline shown to clients (null = no timer).
   * `next` runs after `timerMs` (defaults to durationMs).
   */
  private setPhase(
    phase: Phase,
    durationMs: number | null,
    next?: () => void,
    timerMs = durationMs,
  ): void {
    this.clearPhaseTimer();
    this._phase = phase;
    this.phaseEndsAt = durationMs === null ? null : this.now() + durationMs;
    if (next && timerMs !== null) {
      this.phaseTimer = setTimeout(() => {
        this.phaseTimer = null;
        next();
      }, timerMs);
    }
    this.changed();
  }

  private clearPhaseTimer(): void {
    if (this.phaseTimer) clearTimeout(this.phaseTimer);
    this.phaseTimer = null;
  }

  private changed(): void {
    this._lastActivityAt = this.now();
    this.onChange(this);
  }

  /** Stops all timers. Call when the room is deleted. */
  dispose(): void {
    this.clearPhaseTimer();
    for (const p of this.players.values()) if (p.removeTimer) clearTimeout(p.removeTimer);
  }

  // ─── Snapshot ─────────────────────────────────────────────────────────────

  /**
   * The room as one player sees it. Other players' answers are only included from REVIEW on,
   * and the category and letter stay hidden during the countdown.
   */
  snapshot(forPlayerId: string): RoomSnapshot {
    const phase = this._phase;
    const showRound = this.round !== null && phase !== 'ROUND_COUNTDOWN' && phase !== 'GAME_OVER';
    const showReview = phase === 'REVIEW' || phase === 'ROUND_RESULTS';
    const inRound = phase === 'ANSWERING' || phase === 'REVIEW' || phase === 'ROUND_RESULTS';

    return {
      code: this.code,
      phase,
      hostId: this.hostId,
      settings: { ...this.settings },
      players: [...this.players.values()].map((p) => ({
        id: p.id,
        name: p.name,
        connected: p.connected,
        score: p.score,
      })),
      roundNumber: this.roundNumber,
      round:
        showRound && this.round
          ? { id: this.round.id, category: { ...this.round.category }, letter: this.round.letter }
          : null,
      phaseEndsAt: this.phaseEndsAt,
      serverNow: this.now(),
      submittedPlayerIds:
        phase === 'ANSWERING'
          ? [...this.answers].filter(([, text]) => text.trim() !== '').map(([id]) => id)
          : [],
      review: showReview
        ? {
            groups: this.groups.map((g) => ({
              ...g,
              playerIds: [...g.playerIds],
              flagCount: this.flags.get(g.key)?.size ?? 0,
            })),
            doneIds: [...this.reviewDone],
          }
        : null,
      results:
        (phase === 'ROUND_RESULTS' || phase === 'GAME_OVER') && this.results
          ? [...this.results]
          : null,
      me: {
        playerId: forPlayerId,
        answer: inRound ? (this.answers.get(forPlayerId) ?? null) : null,
        flags: showReview
          ? [...this.flags].filter(([, ids]) => ids.has(forPlayerId)).map(([key]) => key)
          : [],
      },
    };
  }
}
