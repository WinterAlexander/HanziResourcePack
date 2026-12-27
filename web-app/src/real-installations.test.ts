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
  keepTextures: false,
  textureSize: 64,
  maxFontSize: 0,
  textOpacity: 1,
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
