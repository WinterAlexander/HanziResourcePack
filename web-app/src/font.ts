import type { FontChoice, Script } from './types';

export interface FontChoiceOption {
  value: FontChoice;
  label: string;
}

export const FONT_CHOICES: Record<Script, FontChoiceOption[]> = {
  simplified: [
    { value: 'sans', label: 'Noto Sans SC (Current)' },
    { value: 'classic', label: 'Arial (Classic)' },
    { value: 'serif', label: 'Noto Serif SC' },
    { value: 'handwriting', label: 'LXGW WenKai (Handwritten)' },
  ],
  traditional: [
    { value: 'sans', label: 'Noto Sans TC (Current)' },
    { value: 'classic', label: 'Arial (Classic)' },
    { value: 'serif', label: 'Noto Serif TC' },
    { value: 'handwriting', label: 'LXGW WenKai TC (Handwritten)' },
  ],
  japanese: [
    { value: 'sans', label: 'Noto Sans JP (Current)' },
    { value: 'classic', label: 'Arial (Classic)' },
    { value: 'serif', label: 'Noto Serif JP' },
    { value: 'handwriting', label: 'Klee One (Handwritten)' },
  ],
};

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

const HANDWRITING: Record<
  Script,
  { family: string; cssFamily: string; hanziWeight: number }
> = {
  simplified: { family: 'LXGW WenKai', cssFamily: 'LXGW WenKai', hanziWeight: 500 },
  traditional: { family: 'LXGW WenKai TC', cssFamily: 'LXGW WenKai TC', hanziWeight: 700 },
  japanese: { family: 'Klee One', cssFamily: 'Klee One', hanziWeight: 600 },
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
    family: `"${handwriting.cssFamily}", ${SANS_FAMILIES[script]}`,
    hanziWeight: handwriting.hanziWeight,
    pronunciationWeight: 400,
    loads: [
      {
        family: handwriting.family,
        weights: [...new Set([handwriting.hanziWeight, 400])],
      },
      { family: REGION_SANS[script], weights: [handwriting.hanziWeight, 400] },
    ],
  };
}
