import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { LANGS, type Category, type Lang } from '@catx/shared';

export const packCategorySchema = z.object({
  id: z.string().min(1),
  text: z.string().min(1),
  difficulty: z.int().min(1).max(3),
});
export const categoryPackSchema = z.array(packCategorySchema).min(1);

export type PackCategory = z.infer<typeof packCategorySchema>;
export type CategoryPacks = Record<Lang, readonly PackCategory[]>;

const DATA_DIR = new URL('../data/', import.meta.url);

/** Loads and validates data/categories.<lang>.json for every language. Throws on invalid data. */
export function loadCategoryPacks(dir: URL = DATA_DIR): CategoryPacks {
  const packs = {} as Record<Lang, PackCategory[]>;
  for (const lang of LANGS) {
    const file = new URL(`categories.${lang}.json`, dir);
    const parsed = categoryPackSchema.safeParse(JSON.parse(readFileSync(file, 'utf8')));
    if (!parsed.success) throw new Error(`Invalid ${file.pathname}: ${parsed.error.message}`);
    const ids = new Set(parsed.data.map((c) => c.id));
    if (ids.size !== parsed.data.length)
      throw new Error(`Duplicate category ids in ${file.pathname}`);
    packs[lang] = parsed.data;
  }
  return packs;
}

/** Draws categories for a game. */
export class CategoryPool {
  constructor(private readonly packs: CategoryPacks) {}

  /**
   * Picks a random category that isn't in `used`. If every category has been used,
   * starts over from the full pack. Adds the drawn id to `used`.
   */
  draw(lang: Lang, used: Set<string>, random: () => number): Category {
    const pack = this.packs[lang];
    let options = pack.filter((c) => !used.has(c.id));
    if (options.length === 0) {
      used.clear();
      options = [...pack];
    }
    const pick = options[Math.floor(random() * options.length)] ?? options[0];
    if (!pick) throw new Error(`No categories for ${lang}`);
    used.add(pick.id);
    return { id: pick.id, text: pick.text };
  }
}
