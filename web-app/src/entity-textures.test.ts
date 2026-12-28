import { strToU8, unzipSync, zipSync } from 'fflate';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { analyzeSources } from './analyze';
import { generatePack } from './generate';
import { renderBlockCanvas } from './render';
import type { AnalysisResult, Settings, SourceFile } from './types';

const TEXTURE = strToU8('not-a-real-png');

const SETTINGS: Settings = {
  packName: 'Test Pack',
  script: 'simplified',
  pronunciation: 'none',
  font: 'sans',
  keepTextures: false,
  textureSize: 128,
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

function installation(extra: Record<string, string | Uint8Array> = {}): SourceFile[] {
  const assets: Record<string, string | Uint8Array> = {
    'assets/minecraft/textures/entity/chest/normal.png': TEXTURE,
    'assets/minecraft/textures/entity/chest/trapped.png': TEXTURE,
    'assets/minecraft/textures/entity/chest/ender.png': TEXTURE,
    'assets/minecraft/textures/entity/bed/red.png': TEXTURE,
    'assets/minecraft/lang/zh_cn.json': JSON.stringify({
      'block.minecraft.chest': '箱子',
      'block.minecraft.trapped_chest': '陷阱箱',
      'block.minecraft.ender_chest': '末影箱',
      'block.minecraft.red_bed': '红色床',
    }),
    'assets/minecraft/lang/zh_tw.json': JSON.stringify({
      'block.minecraft.chest': '儲物箱',
      'block.minecraft.trapped_chest': '陷阱儲物箱',
      'block.minecraft.ender_chest': '終界箱',
      'block.minecraft.red_bed': '紅色床',
    }),
    'assets/minecraft/lang/ja_jp.json': JSON.stringify({
      'block.minecraft.chest': 'チェスト',
      'block.minecraft.trapped_chest': 'トラップチェスト',
      'block.minecraft.ender_chest': 'エンダーチェスト',
      'block.minecraft.red_bed': '赤いベッド',
    }),
    ...extra,
  };
  return [
    fileSource('.minecraft/versions/1.21.1/1.21.1.jar', makeZip(assets)),
    fileSource(
      '.minecraft/versions/1.21.1/1.21.1.json',
      JSON.stringify({ id: '1.21.1', pack_version: { resource: 34 } }),
    ),
  ];
}

async function analyze(sources: SourceFile[]): Promise<AnalysisResult> {
  return analyzeSources(sources, () => {}, () => false);
}

class FakeOffscreenCanvas {
  calls: Array<{ text: string; x: number; y: number }> = [];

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
        calls.push({ text, x, y });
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

describe('entity textures', () => {
  const globalWithCanvas = globalThis as unknown as { OffscreenCanvas?: unknown };
  let originalOffscreenCanvas: unknown;

  beforeAll(() => {
    originalOffscreenCanvas = globalWithCanvas.OffscreenCanvas;
    globalWithCanvas.OffscreenCanvas = FakeOffscreenCanvas;
  });

  afterAll(() => {
    globalWithCanvas.OffscreenCanvas = originalOffscreenCanvas;
  });

  it('includes vanilla chests and beds with localized labels', async () => {
    const result = await analyze(installation());
    const blocks = new Map(
      (result.editions.java?.blocks ?? []).map((block) => [block.key, block]),
    );
    const normal = blocks.get('java:chest:minecraft:normal');
    expect(normal?.hanzi).toBe('箱子');
    expect(normal?.hanziTraditional).toBe('儲物箱');
    expect(normal?.hanziJapanese).toBe('チェスト');
    expect(normal?.textureFolder).toBe('entity/chest');
    expect(normal?.textureTextRotation).toBe(180);
    expect(normal?.textureScale).toBe(4);
    expect(normal?.textureTextArea).toEqual({
      x: 42 / 64,
      y: 33 / 64,
      width: 14 / 64,
      height: 10 / 64,
    });
    expect(blocks.get('java:chest:minecraft:trapped')?.hanzi).toBe('陷阱箱');
    expect(blocks.get('java:chest:minecraft:ender')?.hanzi).toBe('末影箱');
    const bed = blocks.get('java:bed:minecraft:red');
    expect(bed?.hanzi).toBe('红色床');
    expect(bed?.hanziTraditional).toBe('紅色床');
    expect(bed?.hanziJapanese).toBe('赤いベッド');
    expect(bed?.textureFolder).toBe('entity/bed');
    expect(bed?.textureScale).toBe(4);
    expect(bed?.textureTextRotation).toBeUndefined();
    expect(bed?.textureTextArea).toHaveLength(2);

    const generated = await generatePack(result, 'java', SETTINGS);
    const archive = unzipSync(new Uint8Array(await generated.blob.arrayBuffer()));
    expect(archive['assets/minecraft/textures/entity/chest/normal.png']).toBeDefined();
    expect(archive['assets/minecraft/textures/entity/bed/red.png']).toBeDefined();
    expect(generated.blockCount).toBe(4);
  });

  it('maps modded chest textures to their chest translations', async () => {
    const mod = fileSource(
      '.minecraft/mods/testmod.jar',
      makeZip({
        'assets/testmod/lang/zh_cn.json': JSON.stringify({
          'block.testmod.canopy_chest': '苍穹木箱子',
          'block.testmod.canopy_trapped_chest': '苍穹木陷阱箱',
          'block.testmod.dark_trapped_chest': '黑木陷阱箱',
          'block.testmod.twilight_oak_chest': '暮色橡木箱子',
        }),
        'assets/testmod/textures/entity/chest/canopy/single.png': TEXTURE,
        'assets/testmod/textures/entity/chest/canopy/trapped.png': TEXTURE,
        'assets/testmod/textures/entity/chest/darkwood/trapped_left.png': TEXTURE,
        'assets/testmod/textures/entity/chest/twilight/single.png': TEXTURE,
      }),
    );
    const result = await analyze([...installation(), mod]);
    const blocks = new Map(
      (result.editions.java?.blocks ?? []).map((block) => [block.key, block]),
    );
    expect(blocks.get('java:chest:testmod:canopy/single')?.hanzi).toBe(
      '苍穹木箱子',
    );
    expect(blocks.get('java:chest:testmod:canopy/trapped')?.hanzi).toBe(
      '苍穹木陷阱箱',
    );
    expect(blocks.get('java:chest:testmod:darkwood/trapped_left')?.hanzi).toBe(
      '黑木陷阱箱',
    );
    expect(blocks.get('java:chest:testmod:twilight/single')?.hanzi).toBe(
      '暮色橡木箱子',
    );
  });

  it('draws bed labels on both top faces', () => {
    const canvas = renderBlockCanvas('床', null, null, SETTINGS, true, 64, 0, false, undefined, [
      { x: 6 / 64, y: 6 / 64, width: 16 / 64, height: 16 / 64 },
      { x: 6 / 64, y: 28 / 64, width: 16 / 64, height: 16 / 64 },
    ]) as unknown as FakeOffscreenCanvas;
    const draws = canvas.calls.filter((call) => call.text === '床');
    expect(draws).toHaveLength(2);
    expect(draws[0]?.x).toBeCloseTo(14);
    expect(draws[0]?.y).toBeCloseTo(14);
    expect(draws[1]?.x).toBeCloseTo(14);
    expect(draws[1]?.y).toBeCloseTo(36);
  });
});
