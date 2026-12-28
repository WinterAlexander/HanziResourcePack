import { toJapaneseFurigana, toJapaneseRomaji } from './japanese';
import { toBopomofo, toPinyin } from './pinyin';
import type { FuriganaSegment, Pronunciation } from './types';

export type RenderPronunciation = string | FuriganaSegment[] | null;

export async function resolvePronunciation(
  text: string,
  pronunciation: Pronunciation,
): Promise<RenderPronunciation> {
  switch (pronunciation) {
    case 'none':
      return null;
    case 'pinyin':
      return toPinyin(text);
    case 'bopomofo':
      return toBopomofo(text);
    case 'romaji':
      return toJapaneseRomaji(text);
    case 'furigana':
      return toJapaneseFurigana(text);
  }
}

export function pronunciationPlainText(value: RenderPronunciation): string {
  if (value === null) {
    return '';
  }
  if (typeof value === 'string') {
    return value;
  }
  return value
    .map((segment) => `${segment.base}${segment.reading ?? ''}`)
    .join('');
}
