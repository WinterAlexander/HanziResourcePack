import { strToU8, zipSync, type Zippable } from 'fflate';

import { toPronunciation } from './pinyin';
import {
  canvasToPng,
  decodeImage,
  disposeImage,
  ensureFonts,
  renderBlockCanvas,
  resolveTextureSize,
} from './render';
import type { AnalysisResult, Edition, GeneratedPack, Settings } from './types';

type GenerateProgress = (current: number, total: number, name: string) => void;

let iconPromise: Promise<Uint8Array | null> | null = null;

async function loadPackIcon(): Promise<Uint8Array | null> {
  if (!iconPromise) {
    iconPromise = (async () => {
      try {
        const response = await fetch(new URL('pack.png', document.baseURI));
        if (!response.ok) {
          return null;
        }
        return new Uint8Array(await response.arrayBuffer());
      } catch {
        return null;
      }
    })();
  }
  return iconPromise;
}

function sanitizeFilename(name: string): string {
  return name
    .replace(/[^\p{L}\p{N}._ -]+/gu, '_')
    .replace(/\s+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 96);
}

function makeUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((value) => value.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function parseEngineVersion(input: string): [number, number, number] {
  const numbers = (input.match(/\d+/g) ?? []).map((value) => Math.max(0, Math.floor(Number(value))));
  return [numbers[0] ?? 1, numbers[1] ?? 20, numbers[2] ?? 0];
}

function yieldToMain(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

export async function generatePack(
  analysis: AnalysisResult,
  edition: Edition,
  settings: Settings,
  onProgress?: GenerateProgress,
): Promise<GeneratedPack> {
  const editionData = analysis.editions[edition];
  if (!editionData || editionData.blocks.length === 0) {
    throw new Error('No matching blocks are available for this edition.');
  }

  const blocks = editionData.blocks;
  const total = blocks.length;
  const texts = blocks.map((block) =>
    settings.script === 'traditional' ? block.hanziTraditional : block.hanzi,
  );
  const pronunciationList =
    settings.pronunciation === 'none'
      ? []
      : texts.map((text) => toPronunciation(text, settings.pronunciation) ?? '');
  const fontText = texts.join('') + ' ' + pronunciationList.join(' ');
  await ensureFonts(fontText);

  const files: Zippable = {};
  const icon = await loadPackIcon();
  if (icon) {
    files[edition === 'java' ? 'pack.png' : 'pack_icon.png'] = [icon, { level: 0 }];
  }

  if (edition === 'java') {
    const packFormat = Math.max(
      1,
      Math.floor(Number.isFinite(settings.javaPackFormat) ? settings.javaPackFormat : 42),
    );
    const packSection =
      packFormat >= 65
        ? {
            description: settings.packName,
            min_format: packFormat,
            max_format: packFormat,
          }
        : {
            pack_format: packFormat,
            description: settings.packName,
          };
    const meta = { pack: packSection };
    files['pack.mcmeta'] = [strToU8(`${JSON.stringify(meta, null, 2)}\n`), { level: 6 }];
  } else {
    const manifest = {
      format_version: 2,
      header: {
        name: settings.packName,
        description: settings.packName,
        uuid: makeUuid(),
        version: [1, 0, 0],
        min_engine_version: parseEngineVersion(settings.bedrockMinEngine),
      },
      modules: [
        {
          type: 'resources',
          uuid: makeUuid(),
          version: [1, 0, 0],
        },
      ],
    };
    files['manifest.json'] = [strToU8(`${JSON.stringify(manifest, null, 2)}\n`), { level: 6 }];
  }

  const warnings: string[] = [];
  let decodedFailures = 0;

  for (let index = 0; index < blocks.length; index++) {
    const block = blocks[index];
    const text = texts[index];
    const pronunciation = settings.pronunciation === 'none' ? null : pronunciationList[index];
    let background: CanvasImageSource | null = null;

    if (settings.keepTextures) {
      try {
        background = await decodeImage(block.textureBytes);
      } catch {
        decodedFailures++;
        background = null;
      }
    }

    const outputSize = resolveTextureSize(block.textureBytes, settings.textureSize);
    const canvas = renderBlockCanvas(text, pronunciation, background, settings, true, outputSize);
    if (background) {
      disposeImage(background);
    }
    const png = await canvasToPng(canvas);
    const outputPath =
      edition === 'java'
        ? `assets/${block.namespace}/textures/block/${block.relativePath}.png`
        : `textures/blocks/${block.relativePath}.png`;
    files[outputPath] = [png, { level: 0 }];

    onProgress?.(index + 1, total, block.baseName);
    if (index % 8 === 7) {
      await yieldToMain();
    }
  }

  if (decodedFailures > 0) {
    warnings.push(
      `${decodedFailures} texture${decodedFailures === 1 ? '' : 's'} could not be decoded and used a plain background.`,
    );
  }

  const archive = zipSync(files, { level: 6 });
  const blob = new Blob([archive], { type: 'application/zip' });
  const baseName = sanitizeFilename(settings.packName) || 'HanziResourcePack';
  const filename = edition === 'java' ? `${baseName}-Java.zip` : `${baseName}-Bedrock.mcpack`;

  return {
    edition,
    blob,
    filename,
    blockCount: total,
    warnings,
  };
}
