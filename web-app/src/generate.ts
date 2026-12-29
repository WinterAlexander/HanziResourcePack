import { strToU8, zipSync, type Zippable } from 'fflate';

import { fontName } from './font';
import {
  canvasToPng,
  decodeImage,
  disposeImage,
  ensureFonts,
  getTextureFrameLayout,
  renderBlockCanvas,
  resolveTextureSize,
} from './render';
import {
  resolvePackName,
  SCRIPT_DESCRIPTION_LABELS,
  shouldIncludeBlockForScript,
  textForScript,
} from './language';
import {
  pronunciationPlainText,
  resolvePronunciation,
  type RenderPronunciation,
} from './pronunciation';
import { applyTintMaskToPng } from './tga';
import type { AnalysisResult, Edition, GeneratedPack, Pronunciation, Settings } from './types';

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

const PRONUNCIATION_LABELS: Record<Pronunciation, string> = {
  pinyin: 'Pinyin',
  bopomofo: 'Bopomofo',
  romaji: 'Romaji',
  furigana: 'Furigana',
  none: 'No pronunciation',
};

function effectivePackName(settings: Settings): string {
  return resolvePackName(settings.packName, settings.script);
}

function packDescription(settings: Settings): string {
  const parts = [
    SCRIPT_DESCRIPTION_LABELS[settings.script],
    PRONUNCIATION_LABELS[settings.pronunciation],
    fontName(settings.script, settings.font),
  ];
  if (!settings.keepTextures) {
    parts.push('Challenge mode');
  }
  parts.push(`${settings.textureSize}px`);
  const opacity = Math.round(settings.textOpacity * 100);
  if (opacity !== 100) {
    parts.push(`Text opacity ${opacity}%`);
  }
  if (settings.maxFontSize > 0) {
    parts.push(`Max font ${settings.maxFontSize}px`);
  }
  return `${effectivePackName(settings)} - ${parts.join(', ')}`;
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

  const sourceBlocks =
    settings.transformBlocks && editionData.overlayBlocks
      ? [...editionData.blocks, ...editionData.overlayBlocks]
      : editionData.blocks;
  const blocks = sourceBlocks.filter((block) =>
    shouldIncludeBlockForScript(block, settings.script),
  );
  if (blocks.length === 0) {
    throw new Error('No matching blocks are available for this edition.');
  }
  const total = blocks.length;
  const texts = blocks.map((block) =>
    textForScript(block, settings.script, settings.stripBlockSuffix === true),
  );
  const pronunciationList: RenderPronunciation[] =
    settings.pronunciation === 'none'
      ? []
      : await Promise.all(
          texts.map((text) => resolvePronunciation(text, settings.pronunciation)),
        );
  const fontText =
    texts.join('') +
    ' ' +
    pronunciationList.map((value) => pronunciationPlainText(value)).join(' ');
  await ensureFonts(fontText, settings.script, settings.font);

  const files: Zippable = {};
  const icon = await loadPackIcon();
  if (icon) {
    files[edition === 'java' ? 'pack.png' : 'pack_icon.png'] = [icon, { level: 0 }];
  }

  let javaTextureFolder = 'block';
  if (edition === 'java') {
    if (editionData.packFormat === undefined) {
      throw new Error('Could not detect Java pack format from the selected installation.');
    }
    const packFormat = Math.max(1, Math.floor(editionData.packFormat));
    const description = packDescription(settings);
    const packSection =
      packFormat >= 65
        ? {
            description,
            min_format: packFormat,
            max_format: packFormat,
          }
        : {
            pack_format: packFormat,
            description,
          };
    const meta = { pack: packSection };
    files['pack.mcmeta'] = [strToU8(`${JSON.stringify(meta, null, 2)}\n`), { level: 6 }];
    javaTextureFolder = packFormat < 4 ? 'blocks' : 'block';
  } else {
    if (editionData.minEngineVersion === undefined) {
      throw new Error(
        'Could not detect Bedrock min engine version from the selected installation.',
      );
    }
    const manifest = {
      format_version: 2,
      header: {
        name: effectivePackName(settings),
        description: packDescription(settings),
        uuid: makeUuid(),
        version: [1, 0, 0],
        min_engine_version: editionData.minEngineVersion,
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

  if (
    edition === 'java' &&
    (editionData.packFormat ?? 0) >= 4 &&
    settings.transformBlocks
  ) {
    for (const override of editionData.modelOverrides ?? []) {
      const content =
        override.json ??
        JSON.stringify(
          override.template === 'cross'
            ? {
                parent: 'minecraft:block/cross',
                render_type: override.renderType ?? 'minecraft:cutout',
                textures: {
                  cross: `${override.textureNamespace}:block/${override.textureRelativePath}`,
                },
              }
            : {
                parent: 'minecraft:block/template_torch',
                ...(override.renderType ? { render_type: override.renderType } : {}),
                textures: {
                  torch: `${override.textureNamespace}:block/${override.textureRelativePath}`,
                },
              },
          null,
          2,
        ) + '\n';
      files[`assets/${override.namespace}/models/${override.relativePath}.json`] = [
        strToU8(content),
        { level: 6 },
      ];
    }
    for (const override of editionData.blockstateOverrides ?? []) {
      files[`assets/${override.namespace}/blockstates/${override.id}.json`] = [
        strToU8(override.json),
        { level: 6 },
      ];
    }
    for (const copy of editionData.textureCopies ?? []) {
      const copyPath = `assets/hanzi_vanilla/textures/${javaTextureFolder}/${copy.namespace}/${copy.relativePath}.png`;
      files[copyPath] = [copy.bytes, { level: 0 }];
      if (copy.metaBytes) {
        files[`${copyPath}.mcmeta`] = [copy.metaBytes, { level: 6 }];
      }
    }
  }

  const warnings: string[] = [];
  let decodedFailures = 0;

  for (let index = 0; index < blocks.length; index++) {
    const block = blocks[index];
    const text = texts[index];
    const pronunciation =
      settings.pronunciation === 'none' ? null : (pronunciationList[index] ?? null);
    let background: CanvasImageSource | null = null;

    if (settings.keepTextures && !block.textOnly) {
      try {
        background = await decodeImage(block.textureBytes);
      } catch {
        decodedFailures++;
        background = null;
      }
    }

    const outputSize =
      resolveTextureSize(block.textureBytes, settings.textureSize) *
      (block.textureScale ?? 1);
    const layout = getTextureFrameLayout(block.textureBytes);
    const textPadding =
      block.textPaddingX !== undefined || block.textPaddingY !== undefined
        ? {
            horizontal: block.textPaddingX ?? 0,
            vertical: block.textPaddingY ?? 0,
          }
        : (block.textPadding ?? 0);
    const canvas = renderBlockCanvas(
      text,
      pronunciation,
      background,
      settings,
      true,
      outputSize,
      textPadding,
      block.textOnly ?? false,
      layout,
      block.textureTextArea,
      block.textureTextRotation,
    );
    if (background) {
      disposeImage(background);
    }
    let png = await canvasToPng(canvas);
    if (edition === 'bedrock' && block.tintMask) {
      png = applyTintMaskToPng(png, block.tintMask) ?? png;
    }
    const outputPath =
      edition === 'java'
        ? `assets/${block.namespace}/textures/${block.textureFolder ?? javaTextureFolder}/${block.relativePath}.png`
        : `textures/blocks/${block.relativePath}.png`;
    files[outputPath] = [png, { level: 0 }];
    if (edition === 'java' && block.textureMetaBytes) {
      files[`${outputPath}.mcmeta`] = [block.textureMetaBytes, { level: 6 }];
    }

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
  const baseName = sanitizeFilename(effectivePackName(settings)) || 'HanziResourcePack';
  const editionLabel = edition === 'java' ? 'Java' : 'Bedrock';
  const version =
    edition === 'java'
      ? editionData.versionId
        ? sanitizeFilename(editionData.versionId)
        : ''
      : editionData.minEngineVersion?.join('.') ?? '';
  const filename = `${baseName}-${editionLabel}${version ? `-${version}` : ''}.${edition === 'java' ? 'zip' : 'mcpack'}`;

  return {
    edition,
    blob,
    filename,
    blockCount: total,
    warnings,
  };
}
