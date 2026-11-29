import type { Lang } from './constants';

/** Letters that are distinct letters of the Finnish alphabet and must not be folded to a/o. */
const FI_KEEP = new Set(['å', 'ä', 'ö']);
const EN_ARTICLES = /^(the|an|a) (?=\S)/;
const APOSTROPHES = /['’‘`´]/g;
const NON_WORD = /[^\p{L}\p{N}]+/gu;
const COMBINING_MARKS = /\p{M}+/gu;

/** Removes accents (é → e), but keeps å, ä and ö in Finnish. Input must be lowercase. */
function foldDiacritics(text: string, lang: Lang): string {
  let out = '';
  for (const ch of text) {
    out += lang === 'fi' && FI_KEEP.has(ch) ? ch : ch.normalize('NFD').replace(COMBINING_MARKS, '');
  }
  return out;
}

/**
 * Canonical form of an answer, used to decide whether two answers are "the same".
 * Ignores case, accents (except Finnish å/ä/ö), punctuation, extra spaces and
 * leading English articles. Returns '' for answers with no letters or digits.
 *
 * "  The Beatles! " → "beatles", "Café" → "cafe", "Äiti" (fi) → "äiti", "Rock'n'roll" → "rocknroll"
 */
export function normalizeAnswer(text: string, lang: Lang): string {
  let s = text.normalize('NFC').toLocaleLowerCase(lang);
  s = s.replace(APOSTROPHES, '');
  s = s.replace(NON_WORD, ' ').trim();
  if (lang === 'en') s = s.replace(EN_ARTICLES, '');
  return foldDiacritics(s, lang);
}

/** Normalizes a drawn letter the same way answers are normalized ("Ä" → "ä"). */
export function normalizeLetter(letter: string, lang: Lang): string {
  return foldDiacritics(letter.normalize('NFC').toLocaleLowerCase(lang), lang);
}

/**
 * True if the answer starts with the letter, after normalization.
 * In Finnish "Äiti" starts with Ä, not A. In English "The Beatles" starts with B.
 */
export function startsWithLetter(text: string, letter: string, lang: Lang): boolean {
  const normalized = normalizeAnswer(text, lang);
  const target = normalizeLetter(letter, lang);
  return target.length > 0 && normalized.startsWith(target);
}
