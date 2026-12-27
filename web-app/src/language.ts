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

export const BLOCK_SUFFIXES: Record<Script, string> = {
  simplified: '方块',
  traditional: '方塊',
  japanese: 'ブロック',
};

export function stripBlockSuffix(text: string, script: Script): string {
  const suffixes = [
    BLOCK_SUFFIXES[script],
    ...Object.values(BLOCK_SUFFIXES).filter((suffix) => suffix !== BLOCK_SUFFIXES[script]),
  ];
  for (const suffix of suffixes) {
    if (!text.endsWith(suffix)) {
      continue;
    }
    const stripped = text.slice(0, -suffix.length).trim();
    return stripped || text;
  }
  return text;
}

export function stripJapaneseBlockSuffix(text: string): string {
  return stripBlockSuffix(text, 'japanese');
}

export function textForScript(
  block: BlockEntry,
  script: Script,
  stripSuffix = false,
): string {
  let text: string;
  if (script === 'japanese') {
    text = block.hanziJapanese || block.hanziTraditional || block.hanzi;
  } else {
    text = script === 'traditional' ? block.hanziTraditional : block.hanzi;
  }
  return stripSuffix ? stripBlockSuffix(text, script) : text;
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
