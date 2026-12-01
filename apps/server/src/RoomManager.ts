import {
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  ROOM_IDLE_TIMEOUT_MS,
  type Lang,
} from '@catx/shared';
import type { CategoryPool } from './categories';
import { GameRoom, type Result } from './GameRoom';

export interface RoomManagerOptions {
  categories: CategoryPool;
  /** Called after any room's state changes. */
  onRoomChange?: (room: GameRoom) => void;
  /** Called after a room is deleted (empty or idle). */
  onRoomDeleted?: (code: string) => void;
  random?: () => number;
  now?: () => number;
  /** How often to look for idle rooms. */
  sweepIntervalMs?: number;
}

/** Creates, finds and expires rooms. Rooms live in memory only. */
export class RoomManager {
  private readonly rooms = new Map<string, GameRoom>();
  private readonly random: () => number;
  private readonly now: () => number;
  private sweepTimer: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly options: RoomManagerOptions) {
    this.random = options.random ?? Math.random;
    this.now = options.now ?? Date.now;
  }

  get size(): number {
    return this.rooms.size;
  }

  get(code: string): GameRoom | undefined {
    return this.rooms.get(code.toUpperCase());
  }

  /** Creates a room with the creator as its host. */
  createRoom(
    hostName: string,
    lang: Lang,
  ): Result<{ room: GameRoom; playerId: string; sessionToken: string }> {
    const code = this.generateCode();
    const room = new GameRoom({
      code,
      lang,
      categories: this.options.categories,
      random: this.random,
      now: this.now,
      onChange: (r) => this.handleChange(r),
    });
    this.rooms.set(code, room);
    const joined = room.addPlayer(hostName);
    if (!joined.ok) {
      this.delete(code);
      return joined;
    }
    return { ok: true, value: { room, ...joined.value } };
  }

  /** Deletes empty rooms and rooms with no activity for ROOM_IDLE_TIMEOUT_MS. */
  sweep(): void {
    const cutoff = this.now() - ROOM_IDLE_TIMEOUT_MS;
    for (const room of [...this.rooms.values()]) {
      if (room.isEmpty || room.lastActivityAt < cutoff) this.delete(room.code);
    }
  }

  start(): void {
    this.sweepTimer ??= setInterval(() => this.sweep(), this.options.sweepIntervalMs ?? 60_000);
  }

  stop(): void {
    if (this.sweepTimer) clearInterval(this.sweepTimer);
    this.sweepTimer = null;
    for (const code of [...this.rooms.keys()]) this.delete(code);
  }

  private delete(code: string): void {
    const room = this.rooms.get(code);
    if (!room) return;
    this.rooms.delete(code);
    room.dispose();
    this.options.onRoomDeleted?.(code);
  }

  private handleChange(room: GameRoom): void {
    if (!this.rooms.has(room.code)) return;
    this.options.onRoomChange?.(room);
    if (room.isEmpty) this.delete(room.code);
  }

  private generateCode(): string {
    for (let attempt = 0; attempt < 1000; attempt++) {
      let code = '';
      for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
        code += ROOM_CODE_ALPHABET[Math.floor(this.random() * ROOM_CODE_ALPHABET.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
    throw new Error('Could not generate a free room code');
  }
}
