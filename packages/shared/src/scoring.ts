import type { Lang } from './constants';
import { normalizeAnswer, startsWithLetter } from './normalize';

/** One accepted (on-time) answer. Later submissions from the same player replace earlier ones before scoring. */
export interface SubmittedAnswer {
  playerId: string;
  text: string;
}

/** Answers that normalize to the same key, i.e. count as the same answer. */
export interface AnswerGroup {
  /** normalizeAnswer() of the answers in this group. */
  key: string;
  /** How the answer is shown: the first player's original text, trimmed. */
  display: string;
  playerIds: string[];
  /** False if the answer doesn't start with the round's letter. */
  letterOk: boolean;
}

/** Per answer key, the ids of the players who flagged it as not fitting the category. */
export type Flags = Record<string, readonly string[]>;

export type ResultStatus = 'unique' | 'duplicate' | 'wrong_letter' | 'vetoed' | 'no_answer';

export interface PlayerRoundResult {
  playerId: string;
  /** The player's original answer, or null if they gave none. */
  text: string | null;
  key: string | null;
  status: ResultStatus;
  points: number;
}

/**
 * Groups answers by their normalized form. Empty answers (nothing but spaces or punctuation)
 * are dropped and count as "no answer". Groups keep the order in which answers were given.
 */
export function groupAnswers(
  answers: readonly SubmittedAnswer[],
  letter: string,
  lang: Lang,
): AnswerGroup[] {
  const groups = new Map<string, AnswerGroup>();
  for (const { playerId, text } of answers) {
    const key = normalizeAnswer(text, lang);
    if (!key) continue;
    const group = groups.get(key);
    if (group) {
      if (!group.playerIds.includes(playerId)) group.playerIds.push(playerId);
    } else {
      groups.set(key, {
        key,
        display: text.trim().replace(/\s+/g, ' '),
        playerIds: [playerId],
        letterOk: startsWithLetter(text, letter, lang),
      });
    }
  }
  return [...groups.values()];
}

/**
 * Returns the keys of answers rejected in review. An answer is rejected when more than half of the
 * eligible voters who did NOT give that answer flagged it. Players can't veto their own answer,
 * and flags from non-voters (e.g. disconnected players) are ignored. With no one to vote, nothing is rejected.
 */
export function applyVetoes(
  groups: readonly AnswerGroup[],
  flags: Flags,
  voterIds: readonly string[],
): Set<string> {
  const rejected = new Set<string>();
  for (const group of groups) {
    const others = voterIds.filter((id) => !group.playerIds.includes(id));
    if (others.length === 0) continue;
    const flaggers = new Set((flags[group.key] ?? []).filter((id) => others.includes(id)));
    if (flaggers.size > others.length / 2) rejected.add(group.key);
  }
  return rejected;
}

export interface ScoreRoundInput {
  /** Everyone in the game this round, in display order. */
  playerIds: readonly string[];
  answers: readonly SubmittedAnswer[];
  letter: string;
  lang: Lang;
  /** Keys rejected by applyVetoes(); empty when veto is off. */
  vetoed?: ReadonlySet<string>;
}

/**
 * Scores one round. A valid answer (non-empty, right letter, not vetoed) scores 1 point
 * if no other player gave the same answer. Everything else scores 0.
 * If a status could have several reasons, the first applies: no_answer, wrong_letter, vetoed, duplicate.
 */
export function scoreRound({
  playerIds,
  answers,
  letter,
  lang,
  vetoed = new Set(),
}: ScoreRoundInput): PlayerRoundResult[] {
  const latest = new Map<string, string>();
  for (const a of answers) latest.set(a.playerId, a.text);

  const groups = groupAnswers(
    [...latest].map(([playerId, text]) => ({ playerId, text })),
    letter,
    lang,
  );
  const groupOf = new Map<string, AnswerGroup>();
  for (const g of groups) for (const id of g.playerIds) groupOf.set(id, g);

  return playerIds.map((playerId): PlayerRoundResult => {
    const group = groupOf.get(playerId);
    const text = latest.get(playerId)?.trim() ?? null;
    if (!group) return { playerId, text: text || null, key: null, status: 'no_answer', points: 0 };

    let status: ResultStatus;
    if (!group.letterOk) status = 'wrong_letter';
    else if (vetoed.has(group.key)) status = 'vetoed';
    else if (group.playerIds.length > 1) status = 'duplicate';
    else status = 'unique';

    return { playerId, text, key: group.key, status, points: status === 'unique' ? 1 : 0 };
  });
}

/** Adds a round's points to the running totals. Returns a new object. */
export function addToTotals(
  totals: Readonly<Record<string, number>>,
  results: readonly PlayerRoundResult[],
): Record<string, number> {
  const next = { ...totals };
  for (const r of results) next[r.playerId] = (next[r.playerId] ?? 0) + r.points;
  return next;
}

export interface Ranking {
  playerId: string;
  score: number;
  /** 1-based place. Tied players share a place, and the next place is skipped (1, 1, 3). */
  rank: number;
}

/** Sorts players by score, highest first. Ties keep the given order and share a rank. */
export function rankPlayers(scores: readonly { playerId: string; score: number }[]): Ranking[] {
  const sorted = [...scores].sort((a, b) => b.score - a.score);
  return sorted.map((s, i) => {
    const firstWithScore = sorted.findIndex((o) => o.score === s.score);
    return {
      playerId: s.playerId,
      score: s.score,
      rank: (firstWithScore === -1 ? i : firstWithScore) + 1,
    };
  });
}
