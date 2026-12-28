import Kuroshiro from 'kuroshiro';
import KuromojiAnalyzer from 'kuroshiro-analyzer-kuromoji';

import type { FuriganaSegment } from './types';

let analyzerPromise: Promise<Kuroshiro> | null = null;
const romajiCache = new Map<string, string>();
const furiganaCache = new Map<string, FuriganaSegment[]>();

function dictionaryPath(): string | undefined {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return undefined;
  }
  return new URL('kuromoji-dict/', document.baseURI).pathname;
}

function getAnalyzer(): Promise<Kuroshiro> {
  if (!analyzerPromise) {
    const promise = (async () => {
      const kuroshiro = new Kuroshiro();
      const options = dictionaryPath();
      await kuroshiro.init(new KuromojiAnalyzer(options ? { dictPath: options } : undefined));
      return kuroshiro;
    })();
    analyzerPromise = promise;
    promise.catch(() => {
      if (analyzerPromise === promise) {
        analyzerPromise = null;
      }
    });
  }
  return analyzerPromise;
}

export async function ensureJapaneseReady(): Promise<void> {
  await getAnalyzer();
}

export async function toJapaneseRomaji(text: string): Promise<string> {
  const cached = romajiCache.get(text);
  if (cached !== undefined) {
    return cached;
  }
  const kuroshiro = await getAnalyzer();
  const result = (await kuroshiro.convert(text, { to: 'romaji', mode: 'spaced' }))
    .replace(/\s+/g, ' ')
    .trim();
  romajiCache.set(text, result);
  return result;
}

const RUBY_PATTERN =
  /<ruby>([\s\S]*?)<rp>\(<\/rp><rt>([\s\S]*?)<\/rt><rp>\)<\/rp><\/ruby>/g;

export function parseFuriganaHtml(html: string): FuriganaSegment[] {
  const segments: FuriganaSegment[] = [];
  let cursor = 0;
  for (const match of html.matchAll(RUBY_PATTERN)) {
    const index = match.index ?? 0;
    if (index > cursor) {
      segments.push({ base: html.slice(cursor, index) });
    }
    segments.push({ base: match[1], reading: match[2] });
    cursor = index + match[0].length;
  }
  if (cursor < html.length) {
    segments.push({ base: html.slice(cursor) });
  }
  return segments;
}

export async function toJapaneseFurigana(text: string): Promise<FuriganaSegment[]> {
  const cached = furiganaCache.get(text);
  if (cached !== undefined) {
    return cached;
  }
  const kuroshiro = await getAnalyzer();
  const html = await kuroshiro.convert(text, { to: 'hiragana', mode: 'furigana' });
  const result = parseFuriganaHtml(html);
  furiganaCache.set(text, result);
  return result;
}
