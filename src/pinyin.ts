import { pinyin } from 'pinyin-pro';

const cache = new Map<string, string>();

export function toPinyin(text: string): string {
  const cached = cache.get(text);
  if (cached !== undefined) {
    return cached;
  }
  let result: string;
  try {
    result = pinyin(text, { toneType: 'symbol', type: 'string', nonZh: 'consecutive' });
  } catch {
    result = text;
  }
  result = result
    .replace(/[\u200b-\u200d\ufeff]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  cache.set(text, result);
  return result;
}
