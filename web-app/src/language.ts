import type { BlockEntry, Pronunciation, Script } from './types';

export const SCRIPT_MARKS: Record<Script, string> = {
  simplified: '汉字',
  traditional: '漢字',
  japanese: '漢字',
};

export const SCRIPT_LANGS: Record<Script, string> = {
  simplified: 'zh-Hans',
  traditional: 'zh-Hant',
  japanese: 'ja',
};

export const SCRIPT_LABELS: Record<Script, string> = {
  simplified: 'Chinese Simplified',
  traditional: 'Chinese Traditional',
  japanese: 'Japanese',
};

export const SCRIPT_DESCRIPTION_LABELS: Record<Script, string> = {
  simplified: 'Simplified Chinese',
  traditional: 'Traditional Chinese',
  japanese: 'Japanese',
};

export interface PronunciationOption {
  value: Pronunciation;
  label: string;
}

export const CHINESE_PRONUNCIATION_OPTIONS: PronunciationOption[] = [
  { value: 'pinyin', label: 'Pinyin' },
  { value: 'bopomofo', label: 'Bopomofo (Zhuyin)' },
  { value: 'none', label: 'No pronunciation' },
];

export const JAPANESE_PRONUNCIATION_OPTIONS: PronunciationOption[] = [
  { value: 'none', label: 'No pronunciation' },
  { value: 'romaji', label: 'Romaji' },
  { value: 'furigana', label: 'Furigana' },
];

export function isScript(value: string): value is Script {
  return value === 'simplified' || value === 'traditional' || value === 'japanese';
}

export const JAPANESE_BLOCK_SUFFIX = 'ブロック';

export function stripJapaneseBlockSuffix(text: string): string {
  if (!text.endsWith(JAPANESE_BLOCK_SUFFIX)) {
    return text;
  }
  const stripped = text.slice(0, -JAPANESE_BLOCK_SUFFIX.length).trim();
  return stripped || text;
}

export function textForScript(
  block: BlockEntry,
  script: Script,
  stripJapaneseSuffix = false,
): string {
  if (script === 'japanese') {
    const text = block.hanziJapanese || block.hanziTraditional || block.hanzi;
    return stripJapaneseSuffix ? stripJapaneseBlockSuffix(text) : text;
  }
  return script === 'traditional' ? block.hanziTraditional : block.hanzi;
}

export function resolvePackName(packName: string, script: Script): string {
  if (script === 'japanese' && packName === 'HanziResourcePack') {
    return 'KanjiResourcePack';
  }
  if (script !== 'japanese' && packName === 'KanjiResourcePack') {
    return 'HanziResourcePack';
  }
  return packName;
}
