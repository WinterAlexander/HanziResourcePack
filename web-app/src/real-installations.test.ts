import { existsSync, readdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { strFromU8, strToU8, unzipSync } from 'fflate';

import { analyzeSources } from './analyze';
import { generatePack } from './generate';
import type { AnalysisResult, Settings, SourceFile } from './types';

const TEXTURE = strToU8('not-a-real-png');
const SETTINGS: Settings = {
  packName: 'Test Pack',
  script: 'simplified',
  pronunciation: 'pinyin',
  font: 'sans',
  keepTextures: false,
  textureSize: 64,
  maxFontSize: 0,
  textOpacity: 1,
  transformBlocks: false,
};

function lazySource(root: string, absolutePath: string): SourceFile {
  const relativePath = path.relative(root, absolutePath).split(path.sep).join('/');
  const rootName = path.basename(root);
  const sourcePath = `${rootName}/${relativePath}`;
  const file = {
    name: path.basename(absolutePath),
    async arrayBuffer(): Promise<ArrayBuffer> {
      const bytes = await readFile(absolutePath);
      return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    },
    async text(): Promise<string> {
      return readFile(absolutePath, 'utf8');
    },
  } as unknown as File;
  return { path: sourcePath, file, fromFolder: true };
}

function loadInstallation(root: string): SourceFile[] {
  const sources: SourceFile[] = [];
  const walk = (directory: string): void => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const fullPath = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (entry.isFile()) {
        sources.push(lazySource(root, fullPath));
      }
    }
  };
  walk(root);
  return sources;
}

function realJavaVersions(root: string): string[] {
  const versionsPath = path.join(root, 'versions');
  if (!existsSync(versionsPath)) {
    return [];
  }
  return readdirSync(versionsPath, { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isDirectory() && existsSync(path.join(versionsPath, entry.name, `${entry.name}.jar`)),
    )
    .map((entry) => entry.name)
    .sort();
}

async function analyze(
  sources: SourceFile[],
  preferredVersion?: string,
): Promise<AnalysisResult> {
  return analyzeSources(sources, () => {}, () => false, preferredVersion);
}

function compareVersions(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true });
}

const minecraftRoot = process.env.MINECRAFT_DIR ?? path.join(os.homedir(), '.minecraft');
const hasRealMinecraft = existsSync(path.join(minecraftRoot, 'versions'));

describe.skipIf(!hasRealMinecraft)('real Minecraft Launcher installation', () => {
  const sources = hasRealMinecraft ? loadInstallation(minecraftRoot) : [];
  const versions = hasRealMinecraft ? realJavaVersions(minecraftRoot) : [];

  it(
    'detects every installed Java version from the real .minecraft folder',
    async () => {
      expect(versions.length).toBeGreaterThan(0);
      const expectedFormats: Record<string, number> = {
        '1.21.3': 42,
        '1.21.7': 64,
        '1.21.8': 64,
        '26.4.1': 104,
      };

      for (const version of versions) {
        if (compareVersions(version, '1.6.1') < 0) {
          await expect(analyze(sources, version)).rejects.toThrow(/predates resource packs/);
          continue;
        }
        const result = await analyze(sources, version);
        expect(result.editions.java?.versionId).toBe(version);
        expect(result.editions.java?.packFormat).toBeGreaterThan(0);
        if (expectedFormats[version] !== undefined) {
          expect(result.editions.java?.packFormat).toBe(expectedFormats[version]);
        }
        expect(result.editions.java?.blocks.length).toBeGreaterThan(0);
        expect(result.editions.bedrock).toBeUndefined();
      }
    },
    120000,
  );

  it(
    'translates real 1.6.1 wood and planks textures',
    async () => {
      const result = await analyze(sources, '1.6.1');
      const blocks = result.editions.java?.blocks ?? [];
      const byPath = new Map(blocks.map((block) => [block.relativePath, block]));
      expect(byPath.get('planks_oak')?.hanzi).toBe('橡木木板');
      expect(byPath.get('planks_spruce')?.hanzi).toBe('云杉木板');
      expect(byPath.get('planks_birch')?.hanzi).toBe('桦木木板');
      expect(byPath.get('planks_jungle')?.hanzi).toBe('丛林木板');
      expect(byPath.get('log_oak')?.hanzi).toBe('橡木');
      expect(byPath.get('log_oak_top')?.hanzi).toBe('橡木');
      expect(byPath.get('grass_top')?.hanzi).toBe('草方块');
      expect(byPath.get('dirt')?.hanzi).toBe('泥土');
      expect(byPath.get('crafting_table_top')?.hanzi).toBe('工作台');
    },
    60000,
  );

  it(
    'generates a real 1.6.1 Java pack',
    async () => {
      const result = await analyze(sources, '1.6.1');
      class FakeOffscreenCanvas {
        constructor(
          public width: number,
          public height: number,
        ) {}

        getContext(): unknown {
          return {
            clearRect() {},
            drawImage() {},
            fillRect() {},
            fillText() {},
            measureText() {
              return { width: 0 };
            },
          };
        }

        async convertToBlob(): Promise<Blob> {
          return new Blob([TEXTURE], { type: 'image/png' });
        }
      }
      const globalWithCanvas = globalThis as unknown as { OffscreenCanvas?: unknown };
      const previous = globalWithCanvas.OffscreenCanvas;
      globalWithCanvas.OffscreenCanvas = FakeOffscreenCanvas;
      try {
        const generated = await generatePack(result, 'java', SETTINGS);
        expect(generated.filename).toBe('Test_Pack-Java-1.6.1.zip');
        const archive = unzipSync(new Uint8Array(await generated.blob.arrayBuffer()));
        const meta = JSON.parse(strFromU8(archive['pack.mcmeta'])) as {
          pack: { pack_format: number };
        };
        expect(meta.pack.pack_format).toBe(1);
        expect(archive['assets/minecraft/textures/blocks/planks_oak.png']).toBeDefined();
        expect(archive['assets/minecraft/textures/blocks/log_oak.png']).toBeDefined();
      } finally {
        globalWithCanvas.OffscreenCanvas = previous;
      }
    },
    60000,
  );
});

const prismRoot =
  process.env.PRISM_DIR ?? path.join(os.homedir(), '.local', 'share', 'PrismLauncher');
const hasRealPrism = existsSync(path.join(prismRoot, 'instances'));

describe.skipIf(!hasRealPrism)('real Prism Launcher installation', () => {
  const sources = hasRealPrism ? loadInstallation(prismRoot) : [];

  it(
    'detects the real 1.21.7 Prism instance',
    async () => {
      const result = await analyze(sources, '1.21.7');
      expect(result.editions.java?.versionId).toBe('1.21.7');
      expect(result.editions.java?.packFormat).toBe(64);
      expect(result.editions.java?.blocks.length).toBeGreaterThan(0);
    },
    120000,
  );

  it(
    'detects the real modded 1.21.1 Prism instance',
    async () => {
      const result = await analyze(sources, '1.21.1');
      expect(result.editions.java?.versionId).toBe('1.21.1');
      expect(result.editions.java?.packFormat).toBe(34);
      expect(result.editions.java?.blocks.length).toBeGreaterThan(0);
      expect(result.editions.java?.namespaces).toContain('twilightforest');
      const blocks = new Map(
        (result.editions.java?.blocks ?? []).map((block) => [block.relativePath, block]),
      );
      const overlays = new Map(
        (result.editions.java?.overlayBlocks ?? []).map((block) => [
          block.relativePath,
          block,
        ]),
      );
      expect(blocks.get('stone_pillar_side')?.hanzi).toBe('粗石柱');
      expect(blocks.get('stone_pillar_end')?.hanzi).toBe('粗石柱');
      expect(blocks.get('wood/planks_canopy_0')?.hanzi).toBe('苍穹木板');
      expect(blocks.get('twisted_stone_pillar')?.textPaddingX).toBeGreaterThanOrEqual(0.12);
      expect(blocks.get('cracked_castle_brick_stairs')?.textPadding).toBeGreaterThan(0);
      expect(blocks.get('glass')?.textPadding).toBeUndefined();
      expect(blocks.has('glass_pane_top')).toBe(false);
      expect(overlays.get('hanzi_overlays/canopy_banister')?.hanzi).toBe('苍穹木栏杆');
      expect(overlays.get('hanzi_overlays/canopy_fence')?.hanzi).toBe('苍穹木栅栏');
      expect(overlays.get('hanzi_overlays/wrought_iron_fence')?.hanzi).toBe('锻铁栅栏');
      expect(overlays.get('hanzi_overlays/white_candle')?.hanzi).toBe('白色蜡烛');
      expect(overlays.get('hanzi_overlays/chain')?.hanzi).toBe('锁链');
      expect(overlays.get('hanzi_overlays/canopy_banister')?.textOnly).toBe(true);
      expect(
        result.editions.java?.textureCopies?.some(
          (copy) =>
            copy.namespace === 'twilightforest' &&
            copy.relativePath === 'wood/planks_canopy_0',
        ),
      ).toBe(true);
      expect(
        result.editions.java?.blockstateOverrides?.some(
          (override) =>
            override.namespace === 'twilightforest' &&
            override.id === 'wrought_iron_fence',
        ),
      ).toBe(true);
      expect(
        result.editions.java?.blockstateOverrides?.some(
          (override) =>
            override.id === 'candle' ||
            override.id === 'white_candle' ||
            override.id === 'candelabra' ||
            override.id === 'ominous_candle',
        ),
      ).toBe(false);
      expect(
        result.editions.java?.modelOverrides?.some(
          (override) =>
            override.namespace === 'minecraft' &&
            override.relativePath === 'block/candle_one_candle',
        ),
      ).toBe(true);
    },
    120000,
  );
});

const bedrockRoot =
  process.env.MINECRAFT_BEDROCK_DIR ??
  'C:\\XboxGames\\Minecraft for Windows\\Content\\data\\resource_packs';
const hasRealBedrock =
  existsSync(bedrockRoot) && existsSync(path.join(bedrockRoot, 'vanilla'));

describe.skipIf(!hasRealBedrock)('real Minecraft Bedrock installation', () => {
  const sources = hasRealBedrock ? loadInstallation(bedrockRoot) : [];
  let analysisPromise: Promise<AnalysisResult> | undefined;
  const getAnalysis = (): Promise<AnalysisResult> => {
    analysisPromise ??= analyze(sources);
    return analysisPromise;
  };

  it(
    'detects the real Bedrock resource packs with brarchive textures',
    async () => {
      const result = await getAnalysis();
      const bedrock = result.editions.bedrock;
      expect(bedrock).toBeDefined();
      expect(bedrock?.textureCount).toBeGreaterThan(100);
      expect(bedrock?.blocks.length).toBeGreaterThan(100);
      expect(bedrock?.minEngineVersion).toHaveLength(3);
      expect(result.bedrockVersionDetails).toHaveLength(1);
      expect(result.bedrockVersionDetails[0].version).toBe(
        bedrock?.minEngineVersion?.join('.'),
      );
      expect(result.activeBedrockVersionId).toBe(result.bedrockVersionDetails[0].id);
      expect(bedrock?.warnings).toEqual([]);
      expect(result.warnings).toEqual([]);

      const blocks = new Map((bedrock?.blocks ?? []).map((block) => [block.relativePath, block]));
      const expectedLabels: Record<string, string> = {
        stone: '石头',
        dirt: '泥土',
        grass_top: '草方块',
        log_oak: '橡树原木',
        log_oak_top: '橡树原木',
        planks_oak: '橡木板',
        leaves_oak: '橡树叶',
        deepslate: '深板岩',
        stone_granite: '花岗岩',
        stone_granite_smooth: '磨制花岗岩',
        sandstone_normal: '砂岩',
        red_sandstone_normal: '红砂岩',
        wool_colored_white: '白色羊毛',
        wool_colored_light_blue: '淡蓝色羊毛',
        concrete_light_blue: '淡蓝色混凝土',
        concrete_powder_light_blue: '淡蓝色混凝土粉末',
        glass_red: '红色玻璃',
        glass_pane_top_red: '红色玻璃板',
        hardened_clay_stained_light_blue: '淡蓝色陶瓦',
        shulker_top_white: '白色潜影盒',
        dirt_podzol_side: '灰化土',
        cobblestone_mossy: '青苔圆石',
        cactus_side: '仙人掌',
        grass_side: '草方块',
        fern: '蕨',
        kelp_top: '海带',
        reeds: '甘蔗',
        scaffolding_side: '脚手架',
      };
      for (const [name, label] of Object.entries(expectedLabels)) {
        expect(blocks.get(name)?.hanzi, name).toBe(label);
      }
      for (const name of ['cactus_side', 'grass_side', 'fern', 'kelp_top', 'scaffolding_side']) {
        const bytes = blocks.get(name)?.textureBytes;
        expect(Array.from(bytes?.subarray(0, 8) ?? []), name).toEqual([
          0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
        ]);
      }
      expect(bedrock?.blocks.some((block) => /_mers$/i.test(block.relativePath))).toBe(false);
      expect(blocks.has('lava_flow_normal')).toBe(false);
      expect(blocks.has('water_flow_grey_normal')).toBe(false);
      expect(blocks.has('sandstone_normal')).toBe(true);
    },
    120000,
  );

  it(
    'generates a real Bedrock pack with PNG textures and the latest min engine version',
    async () => {
      const globalWithCanvas = globalThis as unknown as { OffscreenCanvas?: unknown };
      const previous = globalWithCanvas.OffscreenCanvas;
      globalWithCanvas.OffscreenCanvas = FakeOffscreenCanvas;
      try {
        const result = await getAnalysis();
        const bedrock = result.editions.bedrock;
        const generated = await generatePack(result, 'bedrock', SETTINGS);
        const version = bedrock?.minEngineVersion?.join('.') ?? '';
        expect(generated.filename).toBe(`Test_Pack-Bedrock-${version}.mcpack`);
        expect(generated.blockCount).toBe(bedrock?.blocks.length);
        expect(generated.warnings).toEqual([]);
        const archive = unzipSync(new Uint8Array(await generated.blob.arrayBuffer()));
        const manifest = JSON.parse(strFromU8(archive['manifest.json'])) as {
          header: { min_engine_version: number[] };
          modules: Array<{ type: string }>;
        };
        expect(manifest.header.min_engine_version).toEqual(bedrock?.minEngineVersion);
        expect(manifest.modules[0].type).toBe('resources');
        for (const name of ['stone', 'cactus_side', 'grass_side', 'scaffolding_side']) {
          expect(archive[`textures/blocks/${name}.png`], name).toBeDefined();
        }
        expect(Object.keys(archive).some((entry) => entry.endsWith('.tga'))).toBe(false);
      } finally {
        globalWithCanvas.OffscreenCanvas = previous;
      }
    },
    120000,
  );
});

class FakeOffscreenCanvas {
  constructor(
    public width: number,
    public height: number,
  ) {}

  getContext(): unknown {
    return {
      clearRect() {},
      drawImage() {},
      fillRect() {},
      fillText() {},
      measureText() {
        return { width: 0 };
      },
    };
  }

  async convertToBlob(): Promise<Blob> {
    return new Blob([TEXTURE], { type: 'image/png' });
  }
}

describe.skipIf(!hasRealMinecraft)('real installation generation helpers', () => {
  const globalWithCanvas = globalThis as unknown as { OffscreenCanvas?: unknown };
  let previous: unknown;

  beforeAll(() => {
    previous = globalWithCanvas.OffscreenCanvas;
    globalWithCanvas.OffscreenCanvas = FakeOffscreenCanvas;
  });

  afterAll(() => {
    globalWithCanvas.OffscreenCanvas = previous;
  });

  it(
    'generates a pack for the newest real installation in .minecraft',
    async () => {
      const sources = loadInstallation(minecraftRoot);
      const versions = realJavaVersions(minecraftRoot).filter(
        (version) => compareVersions(version, '1.6.1') >= 0,
      );
      const latest = versions[versions.length - 1];
      const result = await analyze(sources, latest);
      const generated = await generatePack(result, 'java', SETTINGS);
      expect(generated.filename).toBe(`Test_Pack-Java-${latest}.zip`);
      const archive = unzipSync(new Uint8Array(await generated.blob.arrayBuffer()));
      const meta = JSON.parse(strFromU8(archive['pack.mcmeta'])) as {
        pack: { pack_format?: number; min_format?: number; max_format?: number };
      };
      const format = result.editions.java?.packFormat;
      if (format !== undefined && format >= 65) {
        expect(meta.pack.min_format).toBe(format);
        expect(meta.pack.max_format).toBe(format);
      } else {
        expect(meta.pack.pack_format).toBe(format);
      }
    },
    120000,
  );
});
