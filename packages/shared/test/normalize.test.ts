import { describe, expect, it } from 'vitest';
import { normalizeAnswer, normalizeLetter, startsWithLetter } from '../src';

describe('normalizeAnswer', () => {
  it.each([
    ['  Banana  ', 'banana'],
    ['BANANA', 'banana'],
    ['ice   cream', 'ice cream'],
    ['\tice\ncream ', 'ice cream'],
    ['Banana!', 'banana'],
    ['Jean-Paul', 'jean paul'],
    ["McDonald's", 'mcdonalds'],
    ['McDonald’s', 'mcdonalds'],
    ['Café', 'cafe'],
    ['Crème brûlée', 'creme brulee'],
    ['R2-D2', 'r2 d2'],
    ['!!!', ''],
    ['   ', ''],
    ['', ''],
  ])('en: %j → %j', (input, expected) => {
    expect(normalizeAnswer(input, 'en')).toBe(expected);
  });

  it('strips one leading English article', () => {
    expect(normalizeAnswer('The Beatles', 'en')).toBe('beatles');
    expect(normalizeAnswer('a dog', 'en')).toBe('dog');
    expect(normalizeAnswer('An apple', 'en')).toBe('apple');
    expect(normalizeAnswer('the the', 'en')).toBe('the');
  });

  it('keeps words that only start like an article', () => {
    expect(normalizeAnswer('Theatre', 'en')).toBe('theatre');
    expect(normalizeAnswer('Antelope', 'en')).toBe('antelope');
    expect(normalizeAnswer('A', 'en')).toBe('a');
  });

  it('does not strip English articles in Finnish', () => {
    expect(normalizeAnswer('a ja b', 'fi')).toBe('a ja b');
  });

  it('keeps å, ä and ö distinct in Finnish but folds other accents', () => {
    expect(normalizeAnswer('Äiti', 'fi')).toBe('äiti');
    expect(normalizeAnswer('Öljy', 'fi')).toBe('öljy');
    expect(normalizeAnswer('Åland', 'fi')).toBe('åland');
    expect(normalizeAnswer('Šakki', 'fi')).toBe('sakki');
    expect(normalizeAnswer('Äiti', 'fi')).not.toBe(normalizeAnswer('Aiti', 'fi'));
  });

  it('folds ä and ö in English', () => {
    expect(normalizeAnswer('Häagen-Dazs', 'en')).toBe('haagen dazs');
  });

  it('treats composed and decomposed characters the same', () => {
    const composed = 'äiti'; // ä as one code point
    const decomposed = 'äiti'; // a + combining diaeresis
    expect(normalizeAnswer(decomposed, 'fi')).toBe(normalizeAnswer(composed, 'fi'));
  });
});

describe('normalizeLetter', () => {
  it('lowercases and keeps Finnish letters', () => {
    expect(normalizeLetter('B', 'en')).toBe('b');
    expect(normalizeLetter('Ä', 'fi')).toBe('ä');
  });
});

describe('startsWithLetter', () => {
  it('ignores case and leading spaces', () => {
    expect(startsWithLetter('  banana', 'B', 'en')).toBe(true);
    expect(startsWithLetter('Apple', 'B', 'en')).toBe(false);
  });

  it('ignores English articles', () => {
    expect(startsWithLetter('The Beatles', 'B', 'en')).toBe(true);
    expect(startsWithLetter('The Beatles', 'T', 'en')).toBe(false);
  });

  it('treats Ä and Ö as separate letters in Finnish', () => {
    expect(startsWithLetter('Äiti', 'Ä', 'fi')).toBe(true);
    expect(startsWithLetter('Äiti', 'A', 'fi')).toBe(false);
    expect(startsWithLetter('Auto', 'Ä', 'fi')).toBe(false);
    expect(startsWithLetter('Öljy', 'Ö', 'fi')).toBe(true);
  });

  it('accepts accented letters as their base letter in English', () => {
    expect(startsWithLetter('Éclair', 'E', 'en')).toBe(true);
  });

  it('rejects empty and punctuation-only answers', () => {
    expect(startsWithLetter('', 'A', 'en')).toBe(false);
    expect(startsWithLetter('...', 'A', 'en')).toBe(false);
  });

  it('skips leading punctuation', () => {
    expect(startsWithLetter('"Banana"', 'B', 'en')).toBe(true);
  });
});
