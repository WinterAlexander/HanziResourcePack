import type { FontChoice, Script } from './types';

export interface FontChoiceOption {
  value: FontChoice;
  label: string;
}

const FONT_NAMES: Record<Script, Record<FontChoice, string>> = {
  simplified: {
    sans: 'Noto Sans SC',
    classic: 'Arial',
    serif: 'Noto Serif SC',
    handwriting: 'LXGW WenKai',
  },
  traditional: {
    sans: 'Noto Sans TC',
    classic: 'Arial',
    serif: 'Noto Serif TC',
    handwriting: 'Iansui',
  },
  japanese: {
    sans: 'Noto Sans JP',
    classic: 'Arial',
    serif: 'Noto Serif JP',
    handwriting: 'Klee One',
  },
};

export const FONT_CHOICES: Record<Script, FontChoiceOption[]> = {
  simplified: [
    { value: 'sans', label: `${FONT_NAMES.simplified.sans} (Current)` },
    { value: 'classic', label: `${FONT_NAMES.simplified.classic} (Classic)` },
    { value: 'serif', label: FONT_NAMES.simplified.serif },
    { value: 'handwriting', label: `${FONT_NAMES.simplified.handwriting} (Handwritten)` },
  ],
  traditional: [
    { value: 'sans', label: `${FONT_NAMES.traditional.sans} (Current)` },
    { value: 'classic', label: `${FONT_NAMES.traditional.classic} (Classic)` },
    { value: 'serif', label: FONT_NAMES.traditional.serif },
    { value: 'handwriting', label: `${FONT_NAMES.traditional.handwriting} (Handwritten)` },
  ],
  japanese: [
    { value: 'sans', label: `${FONT_NAMES.japanese.sans} (Current)` },
    { value: 'classic', label: `${FONT_NAMES.japanese.classic} (Classic)` },
    { value: 'serif', label: FONT_NAMES.japanese.serif },
    { value: 'handwriting', label: `${FONT_NAMES.japanese.handwriting} (Handwritten)` },
  ],
};

export function fontName(script: Script, choice: FontChoice): string {
  return FONT_NAMES[script][choice];
}

export function isFontChoice(value: string): value is FontChoice {
  return (
    value === 'sans' ||
    value === 'classic' ||
    value === 'serif' ||
    value === 'handwriting'
  );
}

const SANS_FAMILIES: Record<Script, string> = {
  simplified:
    '"Noto Sans SC Variable", "Noto Sans SC", "Noto Sans CJK SC", "Source Han Sans SC", "Microsoft YaHei", "PingFang SC", sans-serif',
  traditional:
    '"Noto Sans TC Variable", "Noto Sans TC", "Noto Sans CJK TC", "Source Han Sans TC", "Microsoft JhengHei", "PingFang TC", sans-serif',
  japanese:
    '"Noto Sans JP Variable", "Noto Sans JP", "Noto Sans CJK JP", "Source Han Sans JP", "Yu Gothic", "Hiragino Sans", "Meiryo", sans-serif',
};

const SERIF_FAMILIES: Record<Script, string> = {
  simplified:
    '"Noto Serif SC Variable", "Noto Serif SC", "Noto Serif CJK SC", "Source Han Serif SC", "Songti SC", "STSong", "SimSun", serif',
  traditional:
    '"Noto Serif TC Variable", "Noto Serif TC", "Noto Serif CJK TC", "Source Han Serif TC", "Songti TC", "PMingLiU", "MingLiU", serif',
  japanese:
    '"Noto Serif JP Variable", "Noto Serif JP", "Noto Serif CJK JP", "Source Han Serif JP", "Yu Mincho", "Hiragino Mincho ProN", serif',
};

const REGION_SANS: Record<Script, string> = {
  simplified: 'Noto Sans SC Variable',
  traditional: 'Noto Sans TC Variable',
  japanese: 'Noto Sans JP Variable',
};

const REGION_SERIF: Record<Script, string> = {
  simplified: 'Noto Serif SC Variable',
  traditional: 'Noto Serif TC Variable',
  japanese: 'Noto Serif JP Variable',
};

const HANDWRITING: Record<Script, { family: string; hanziWeight: number }> = {
  simplified: { family: 'LXGW WenKai', hanziWeight: 500 },
  traditional: { family: 'Iansui', hanziWeight: 400 },
  japanese: { family: 'Klee One', hanziWeight: 600 },
};

export interface FontLoadTarget {
  family: string;
  weights: number[];
}

export interface ResolvedFont {
  family: string;
  hanziWeight: number;
  pronunciationWeight: number;
  loads: FontLoadTarget[];
}

export function resolveFont(script: Script, choice: FontChoice): ResolvedFont {
  if (choice === 'sans') {
    return {
      family: SANS_FAMILIES[script],
      hanziWeight: 700,
      pronunciationWeight: 400,
      loads: [{ family: REGION_SANS[script], weights: [700, 400] }],
    };
  }
  if (choice === 'classic') {
    return {
      family: `"Arial", "Arimo Variable", "Liberation Sans", ${SANS_FAMILIES[script]}`,
      hanziWeight: 700,
      pronunciationWeight: 400,
      loads: [
        { family: 'Arimo Variable', weights: [700, 400] },
        { family: REGION_SANS[script], weights: [700, 400] },
      ],
    };
  }
  if (choice === 'serif') {
    return {
      family: SERIF_FAMILIES[script],
      hanziWeight: 700,
      pronunciationWeight: 400,
      loads: [{ family: REGION_SERIF[script], weights: [700, 400] }],
    };
  }
  const handwriting = HANDWRITING[script];
  return {
    family: `"${handwriting.family}", ${SANS_FAMILIES[script]}`,
    hanziWeight: handwriting.hanziWeight,
    pronunciationWeight: handwriting.hanziWeight,
    loads: [
      { family: handwriting.family, weights: [handwriting.hanziWeight] },
      { family: REGION_SANS[script], weights: [handwriting.hanziWeight] },
    ],
  };
}
