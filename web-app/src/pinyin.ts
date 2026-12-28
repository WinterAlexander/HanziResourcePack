import { pinyin } from 'pinyin-pro';

import type { Pronunciation } from './types';

const pinyinCache = new Map<string, string>();
const bopomofoCache = new Map<string, string>();

const INITIALS: Record<string, string> = {
  b: 'ㄅ',
  p: 'ㄆ',
  m: 'ㄇ',
  f: 'ㄈ',
  d: 'ㄉ',
  t: 'ㄊ',
  n: 'ㄋ',
  l: 'ㄌ',
  g: 'ㄍ',
  k: 'ㄎ',
  h: 'ㄏ',
  j: 'ㄐ',
  q: 'ㄑ',
  x: 'ㄒ',
  zh: 'ㄓ',
  ch: 'ㄔ',
  sh: 'ㄕ',
  r: 'ㄖ',
  z: 'ㄗ',
  c: 'ㄘ',
  s: 'ㄙ',
};

const FINALS: Record<string, string> = {
  a: 'ㄚ',
  o: 'ㄛ',
  e: 'ㄜ',
  ê: 'ㄝ',
  ai: 'ㄞ',
  ei: 'ㄟ',
  ao: 'ㄠ',
  ou: 'ㄡ',
  an: 'ㄢ',
  en: 'ㄣ',
  ang: 'ㄤ',
  eng: 'ㄥ',
  er: 'ㄦ',
  i: 'ㄧ',
  ia: 'ㄧㄚ',
  io: 'ㄧㄛ',
  ie: 'ㄧㄝ',
  iao: 'ㄧㄠ',
  iu: 'ㄧㄡ',
  ian: 'ㄧㄢ',
  in: 'ㄧㄣ',
  iang: 'ㄧㄤ',
  ing: 'ㄧㄥ',
  iong: 'ㄩㄥ',
  u: 'ㄨ',
  ua: 'ㄨㄚ',
  uo: 'ㄨㄛ',
  uai: 'ㄨㄞ',
  ui: 'ㄨㄟ',
  uei: 'ㄨㄟ',
  uan: 'ㄨㄢ',
  un: 'ㄨㄣ',
  uen: 'ㄨㄣ',
  uang: 'ㄨㄤ',
  ong: 'ㄨㄥ',
  ueng: 'ㄨㄥ',
  ü: 'ㄩ',
  üe: 'ㄩㄝ',
  üan: 'ㄩㄢ',
  ün: 'ㄩㄣ',
};

const TONE_MARKS: Record<string, string> = {
  '1': '',
  '2': 'ˊ',
  '3': 'ˇ',
  '4': 'ˋ',
};

const APICAL_INITIALS = new Set(['zh', 'ch', 'sh', 'r', 'z', 'c', 's']);

function syllableToBopomofo(syllable: string): string {
  const match = syllable.match(/^([a-züê]+)([0-5])$/);
  if (!match) {
    return syllable;
  }
  let remainder = match[1];
  const tone = match[2];

  if (remainder.startsWith('yu')) {
    remainder = 'ü' + remainder.slice(2);
  } else if (remainder.startsWith('y')) {
    const rest = remainder.slice(1);
    if (rest === 'i' || rest === 'in' || rest === 'ing') {
      remainder = rest;
    } else if (rest === 'ou') {
      remainder = 'iu';
    } else {
      remainder = 'i' + rest;
    }
  } else if (remainder === 'wu') {
    remainder = 'u';
  } else if (remainder.startsWith('w')) {
    remainder = 'u' + remainder.slice(1);
  } else if (/^[jqx]/.test(remainder) && remainder[1] === 'u') {
    remainder = remainder[0] + 'ü' + remainder.slice(2);
  }

  let initial = '';
  if (
    remainder.startsWith('zh') ||
    remainder.startsWith('ch') ||
    remainder.startsWith('sh')
  ) {
    initial = remainder.slice(0, 2);
    remainder = remainder.slice(2);
  } else if ('bpmfdtnlgkhjqxrzcs'.includes(remainder[0] ?? '')) {
    initial = remainder[0];
    remainder = remainder.slice(1);
  }

  const apical = remainder === 'i' && APICAL_INITIALS.has(initial);
  const finalSymbols = apical ? '' : FINALS[remainder];
  if (finalSymbols === undefined) {
    return syllable;
  }
  const symbols = `${INITIALS[initial] ?? ''}${finalSymbols}`;
  if (tone === '5' || tone === '0') {
    return `˙${symbols}`;
  }
  return `${symbols}${TONE_MARKS[tone] ?? ''}`;
}

export function toPinyin(text: string): string {
  const cached = pinyinCache.get(text);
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
  pinyinCache.set(text, result);
  return result;
}

export function toBopomofo(text: string): string {
  const cached = bopomofoCache.get(text);
  if (cached !== undefined) {
    return cached;
  }
  let result: string;
  try {
    const parts = pinyin(text, {
      toneType: 'num',
      type: 'array',
      nonZh: 'consecutive',
    }) as string[];
    result = parts
      .map((part) => {
        const trimmed = part.trim();
        if (!trimmed) {
          return '';
        }
        return trimmed
          .split(/\s+/)
          .map((token) => (/^[a-züê]+[0-5]$/.test(token) ? syllableToBopomofo(token) : token))
          .join(' ');
      })
      .filter(Boolean)
      .join(' ');
  } catch {
    result = text;
  }
  result = result
    .replace(/[\u200b-\u200d\ufeff]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  bopomofoCache.set(text, result);
  return result;
}

export function toPronunciation(text: string, pronunciation: Pronunciation): string | null {
  if (pronunciation === 'none' || pronunciation === 'romaji' || pronunciation === 'furigana') {
    return null;
  }
  return pronunciation === 'bopomofo' ? toBopomofo(text) : toPinyin(text);
}
