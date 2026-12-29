import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { analyzeSources } from './analyze';
import { generatePack } from './generate';
import { toJapaneseFurigana, toJapaneseRomaji, parseFuriganaHtml } from './japanese';
import {
  hasChineseCharacters,
  hasJapaneseCharacters,
  stripBlockSuffix,
  textForScript,
} from './language';
import { resolvePronunciation } from './pronunciation';
import { renderBlockCanvas } from './render';
import type { AnalysisResult, Settings, SourceFile } from './types';

const TEXTURE = strToU8('not-a-real-png');
const JA_JAVA_LANG = JSON.stringify({
  'block.minecraft.stone': '石',
  'block.minecraft.dirt': '土',
});
const ZH_JAVA_LANG = JSON.stringify({
  'block.minecraft.stone': '石头',
  'block.minecraft.dirt': '泥土',
});
const JA_BEDROCK_LANG = 'tile.stone.name=石\ntile.dirt.name=土\n';

const SETTINGS: Settings = {
  packName: 'Test Pack',
  script: 'japanese',
  pronunciation: 'furigana',
  font: 'sans',
  keepTextures: false,
  textureSize: 64,
  maxFontSize: 0,
  textOpacity: 1,
  transformBlocks: false,
};

function makeZip(files: Record<string, string | Uint8Array>): Uint8Array {
  const entries: Record<string, Uint8Array> = {};
  for (const [path, content] of Object.entries(files)) {
    entries[path] = typeof content === 'string' ? strToU8(content) : content;
  }
  return zipSync(entries, { level: 0 });
}

function fileSource(path: string, content: string | Uint8Array): SourceFile {
  const bytes = typeof content === 'string' ? strToU8(content) : content;
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return {
    path,
    file: new File([buffer], path.slice(path.lastIndexOf('/') + 1)),
    fromFolder: true,
  };
}

function javaInstallation(includeChinese = true): SourceFile[] {
  const assets: Record<string, string | Uint8Array> = {
    'assets/minecraft/textures/block/stone.png': TEXTURE,
    'assets/minecraft/textures/block/dirt.png': TEXTURE,
    'assets/minecraft/lang/ja_jp.json': JA_JAVA_LANG,
  };
  if (includeChinese) {
    assets['assets/minecraft/lang/zh_cn.json'] = ZH_JAVA_LANG;
  }
  return [
    fileSource('.minecraft/versions/1.21.1/1.21.1.jar', makeZip(assets)),
    fileSource(
      '.minecraft/versions/1.21.1/1.21.1.json',
      JSON.stringify({ id: '1.21.1', pack_version: { resource: 34 } }),
    ),
  ];
}

function bedrockInstallation(): SourceFile[] {
  return [
    fileSource(
      'com.mojang/resource_packs/vanilla/manifest.json',
      JSON.stringify({
        format_version: 2,
        header: {
          name: 'vanilla',
          description: 'Vanilla resources',
          uuid: '00000000-0000-0000-0000-000000000001',
          version: [1, 0, 0],
          min_engine_version: [1, 21, 0],
        },
        modules: [
          {
            type: 'resources',
            uuid: '00000000-0000-0000-0000-000000000002',
            version: [1, 0, 0],
          },
        ],
      }),
    ),
    fileSource('com.mojang/resource_packs/vanilla/textures/blocks/stone.png', TEXTURE),
    fileSource('com.mojang/resource_packs/vanilla/texts/ja_JP.lang', JA_BEDROCK_LANG),
  ];
}

async function analyze(sources: SourceFile[]): Promise<AnalysisResult> {
  return analyzeSources(sources, () => {}, () => false);
}

interface FillCall {
  text: string;
  x: number;
  y: number;
  font: string;
}

class CapturingOffscreenCanvas {
  calls: FillCall[] = [];

  constructor(
    public width: number,
    public height: number,
  ) {}

  getContext(): unknown {
    const calls = this.calls;
    const context = {
      font: '',
      clearRect() {},
      drawImage() {},
      fillRect() {},
      fillText(text: string, x: number, y: number) {
        calls.push({
          text,
          x,
          y,
          font: context.font,
        });
      },
      measureText(text: string) {
        const size = Number(/(\d+)px/.exec(context.font)?.[1] ?? 1);
        return { width: text.length * size };
      },
    };
    return context;
  }

  async convertToBlob(): Promise<Blob> {
    return new Blob([TEXTURE], { type: 'image/png' });
  }
}

describe('Japanese translations', () => {
  it('loads ja_jp Java translations alongside Chinese ones', async () => {
    const result = await analyze(javaInstallation());
    const blocks = result.editions.java?.blocks ?? [];
    const stone = blocks.find((block) => block.relativePath === 'stone');
    expect(stone?.hanzi).toBe('石头');
    expect(stone?.hanziJapanese).toBe('石');
  });

  it('loads ja_JP Bedrock translations', async () => {
    const result = await analyze(bedrockInstallation());
    const stone = result.editions.bedrock?.blocks.find(
      (block) => block.relativePath === 'stone',
    );
    expect(stone?.hanziJapanese).toBe('石');
  });

  it('supports Japanese model-associated textures and thin block overlays', async () => {
    const mod = fileSource(
      '.minecraft/mods/testmod.jar',
      makeZip({
        'assets/testmod/lang/ja_jp.json': JSON.stringify({
          'block.testmod.bold_stone_pillar': '石柱',
          'block.testmod.candelabra': '燭台',
        }),
        'assets/testmod/textures/block/stone_pillar_side.png': TEXTURE,
        'assets/testmod/textures/block/candelabra.png': TEXTURE,
        'assets/testmod/blockstates/bold_stone_pillar.json': JSON.stringify({
          variants: {
            '': { model: 'testmod:block/bold_stone_pillar' },
          },
        }),
        'assets/testmod/models/block/bold_stone_pillar.json': JSON.stringify({
          parent: 'minecraft:block/cube_column',
          textures: {
            side: 'testmod:block/stone_pillar_side',
            end: 'testmod:block/stone_pillar_side',
          },
        }),
        'assets/testmod/blockstates/candelabra.json': JSON.stringify({
          variants: {
            '': { model: 'testmod:block/candelabra' },
          },
        }),
        'assets/testmod/models/block/candelabra.json': JSON.stringify({
          textures: { candelabra: 'testmod:block/candelabra' },
          elements: [
            {
              from: [0, 1, 8],
              to: [16, 7, 8],
              faces: { north: {}, south: {} },
            },
          ],
        }),
      }),
    );
    const result = await analyze([...javaInstallation(), mod]);
    const blocks = new Map(
      (result.editions.java?.blocks ?? []).map((block) => [block.key, block]),
    );
    const overlays = new Map(
      (result.editions.java?.overlayBlocks ?? []).map((block) => [block.key, block]),
    );
    expect(blocks.get('java:testmod:stone_pillar_side')?.hanziJapanese).toBe('石柱');
    expect(overlays.get('java:override:testmod:candelabra')?.hanziJapanese).toBe(
      '燭台',
    );
  });

  it('excludes Japanese blocks whose translations have no Japanese characters', async () => {
    const globalWithCanvas = globalThis as unknown as { OffscreenCanvas?: unknown };
    const previous = globalWithCanvas.OffscreenCanvas;
    globalWithCanvas.OffscreenCanvas = CapturingOffscreenCanvas;
    try {
      const assets: Record<string, string | Uint8Array> = {
        'assets/minecraft/textures/block/stone.png': TEXTURE,
        'assets/minecraft/textures/block/tnt.png': TEXTURE,
        'assets/minecraft/lang/ja_jp.json': JSON.stringify({
          'block.minecraft.stone': '石',
          'block.minecraft.tnt': 'TNT',
        }),
      };
      const sources = [
        fileSource('.minecraft/versions/1.21.1/1.21.1.jar', makeZip(assets)),
        fileSource(
          '.minecraft/versions/1.21.1/1.21.1.json',
          JSON.stringify({ id: '1.21.1', pack_version: { resource: 34 } }),
        ),
      ];
      expect(hasJapaneseCharacters('TNT')).toBe(false);
      expect(hasJapaneseCharacters('石')).toBe(true);
      const analysis = await analyze(sources);
      const generated = await generatePack(analysis, 'java', SETTINGS);
      const archive = unzipSync(new Uint8Array(await generated.blob.arrayBuffer()));
      expect(archive['assets/minecraft/textures/block/stone.png']).toBeDefined();
      expect(archive['assets/minecraft/textures/block/tnt.png']).toBeUndefined();
      expect(generated.blockCount).toBe(1);
    } finally {
      globalWithCanvas.OffscreenCanvas = previous;
    }
  });

  it('excludes Chinese blocks whose translations have no Chinese characters', async () => {
    const globalWithCanvas = globalThis as unknown as { OffscreenCanvas?: unknown };
    const previous = globalWithCanvas.OffscreenCanvas;
    globalWithCanvas.OffscreenCanvas = CapturingOffscreenCanvas;
    try {
      const assets: Record<string, string | Uint8Array> = {
        'assets/minecraft/textures/block/stone.png': TEXTURE,
        'assets/minecraft/textures/block/tnt.png': TEXTURE,
        'assets/minecraft/lang/zh_cn.json': JSON.stringify({
          'block.minecraft.stone': '石头',
          'block.minecraft.tnt': 'TNT',
        }),
        'assets/minecraft/lang/zh_tw.json': JSON.stringify({
          'block.minecraft.stone': '石頭',
          'block.minecraft.tnt': 'TNT',
        }),
      };
      const sources = [
        fileSource('.minecraft/versions/1.21.1/1.21.1.jar', makeZip(assets)),
        fileSource(
          '.minecraft/versions/1.21.1/1.21.1.json',
          JSON.stringify({ id: '1.21.1', pack_version: { resource: 34 } }),
        ),
      ];
      expect(hasChineseCharacters('TNT')).toBe(false);
      expect(hasChineseCharacters('石头')).toBe(true);
      const analysis = await analyze(sources);
      for (const script of ['simplified', 'traditional'] as const) {
        const generated = await generatePack(analysis, 'java', {
          ...SETTINGS,
          script,
          pronunciation: 'pinyin',
        });
        const archive = unzipSync(new Uint8Array(await generated.blob.arrayBuffer()));
        expect(archive['assets/minecraft/textures/block/stone.png']).toBeDefined();
        expect(archive['assets/minecraft/textures/block/tnt.png']).toBeUndefined();
        expect(generated.blockCount).toBe(1);
      }
    } finally {
      globalWithCanvas.OffscreenCanvas = previous;
    }
  });

  it('preserves animated texture mcmeta files in generated packs', async () => {
    const globalWithCanvas = globalThis as unknown as { OffscreenCanvas?: unknown };
    const previous = globalWithCanvas.OffscreenCanvas;
    globalWithCanvas.OffscreenCanvas = CapturingOffscreenCanvas;
    try {
      const fireMeta = JSON.stringify({ animation: { frametime: 2 } });
      const fireHeader = new Uint8Array(24);
      fireHeader.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      const view = new DataView(fireHeader.buffer);
      view.setUint32(16, 16, false);
      view.setUint32(20, 512, false);
      const assets: Record<string, string | Uint8Array> = {
        'assets/minecraft/textures/block/fire_0.png': fireHeader,
        'assets/minecraft/textures/block/fire_0.png.mcmeta': fireMeta,
        'assets/minecraft/lang/ja_jp.json': JSON.stringify({
          'block.minecraft.fire_0': '炎',
        }),
      };
      const sources = [
        fileSource('.minecraft/versions/1.21.1/1.21.1.jar', makeZip(assets)),
        fileSource(
          '.minecraft/versions/1.21.1/1.21.1.json',
          JSON.stringify({ id: '1.21.1', pack_version: { resource: 34 } }),
        ),
      ];
      const analysis = await analyze(sources);
      const generated = await generatePack(analysis, 'java', SETTINGS);
      const archive = unzipSync(new Uint8Array(await generated.blob.arrayBuffer()));
      expect(strFromU8(archive['assets/minecraft/textures/block/fire_0.png.mcmeta'])).toBe(
        fireMeta,
      );
    } finally {
      globalWithCanvas.OffscreenCanvas = previous;
    }
  });

  it('generates a Japanese Java pack with localized metadata', async () => {
    const globalWithCanvas = globalThis as unknown as { OffscreenCanvas?: unknown };
    const previous = globalWithCanvas.OffscreenCanvas;
    globalWithCanvas.OffscreenCanvas = CapturingOffscreenCanvas;
    try {
      const analysis = await analyze(javaInstallation());
      const generated = await generatePack(analysis, 'java', SETTINGS);
      const archive = unzipSync(new Uint8Array(await generated.blob.arrayBuffer()));
      const meta = JSON.parse(strFromU8(archive['pack.mcmeta'])) as {
        pack: { description?: string };
      };
      expect(meta.pack.description).toBe(
        'Test Pack - Japanese, Furigana, Noto Sans JP, Challenge mode, 64px',
      );

      const defaultNamed = await generatePack(analysis, 'java', {
        ...SETTINGS,
        packName: 'HanziResourcePack',
        pronunciation: 'romaji',
      });
      expect(defaultNamed.filename).toBe('KanjiResourcePack-Java-1.21.1.zip');
      const defaultArchive = unzipSync(new Uint8Array(await defaultNamed.blob.arrayBuffer()));
      const defaultMeta = JSON.parse(strFromU8(defaultArchive['pack.mcmeta'])) as {
        pack: { description?: string };
      };
      expect(defaultMeta.pack.description).toBe(
        'KanjiResourcePack - Japanese, Romaji, Noto Sans JP, Challenge mode, 64px',
      );
    } finally {
      globalWithCanvas.OffscreenCanvas = previous;
    }
  });
});

describe('block suffix option', () => {
  it('strips trailing suffixes for each script', () => {
    expect(stripBlockSuffix('A test 方块', 'simplified')).toBe('A test');
    expect(stripBlockSuffix('A test 方塊', 'traditional')).toBe('A test');
    expect(stripBlockSuffix('アメジストブロック', 'japanese')).toBe('アメジスト');
    expect(stripBlockSuffix('滑らかな石のハーフブロック', 'japanese')).toBe(
      '滑らかな石のハーフ',
    );
    expect(stripBlockSuffix('草', 'japanese')).toBe('草');
    expect(stripBlockSuffix('ブロック', 'japanese')).toBe('ブロック');
  });

  it('strips Chinese block suffix before rendering text and pronunciation', async () => {
    const result = await analyze(javaInstallation());
    const stone = result.editions.java?.blocks.find(
      (block) => block.relativePath === 'stone',
    );
    expect(stone).toBeDefined();
    const block = {
      ...stone!,
      hanzi: '石头方块',
      hanziTraditional: '石頭方塊',
      hanziJapanese: '石ブロック',
    };
    expect(textForScript(block, 'simplified', true)).toBe('石头');
    expect(textForScript(block, 'traditional', true)).toBe('石頭');
    expect(textForScript(block, 'simplified', false)).toBe('石头方块');
    expect(await resolvePronunciation('石头', 'pinyin')).toBe('shí tou');
  });

  it('strips before selecting text for romaji and furigana', async () => {
    const result = await analyze(javaInstallation());
    const stone = result.editions.java?.blocks.find(
      (block) => block.relativePath === 'stone',
    );
    expect(stone).toBeDefined();
    const block = {
      ...stone!,
      hanziJapanese: '石ブロック',
    };
    const stripped = textForScript(block, 'japanese', true);
    expect(stripped).toBe('石');
    expect(await resolvePronunciation(stripped, 'romaji')).toBe('ishi');
    expect(await resolvePronunciation(stripped, 'furigana')).toEqual([
      { base: '石', reading: 'いし' },
    ]);
    expect(textForScript(block, 'japanese', false)).toBe('石ブロック');
  });
});

describe('Japanese pronunciation rendering', () => {
  const globalWithCanvas = globalThis as unknown as { OffscreenCanvas?: unknown };
  let originalOffscreenCanvas: unknown;

  beforeAll(() => {
    originalOffscreenCanvas = globalWithCanvas.OffscreenCanvas;
    globalWithCanvas.OffscreenCanvas = CapturingOffscreenCanvas;
  });

  afterAll(() => {
    globalWithCanvas.OffscreenCanvas = originalOffscreenCanvas;
  });

  it('converts Japanese text to romaji and aligned furigana segments', async () => {
    expect(await toJapaneseRomaji('作業台')).toBe('sagyō dai');
    expect(await toJapaneseFurigana('作業台')).toEqual([
      { base: '作業', reading: 'さぎょう' },
      { base: '台', reading: 'だい' },
    ]);
    expect(parseFuriganaHtml('石<ruby>作業<rp>(</rp><rt>さぎょう</rt><rp>)</rp></ruby>台')).toEqual([
      { base: '石' },
      { base: '作業', reading: 'さぎょう' },
      { base: '台' },
    ]);
  });

  it('centers each furigana reading over its kanji group', async () => {
    const segments = await toJapaneseFurigana('作業台');
    const canvas = renderBlockCanvas(
      '作業台',
      segments,
      null,
      SETTINGS,
      true,
      128,
    ) as unknown as CapturingOffscreenCanvas;
    const calls = canvas.calls;
    for (const segment of segments) {
      if (!segment.reading) {
        continue;
      }
      const baseCall = calls.find((call) => call.text === segment.base);
      const readingCall = calls.find((call) => call.text === segment.reading);
      expect(baseCall).toBeDefined();
      expect(readingCall).toBeDefined();
      expect(readingCall?.x).toBeCloseTo(baseCall?.x ?? NaN);
      expect(readingCall?.y).toBeLessThan(baseCall?.y ?? NaN);
    }
  });
});
