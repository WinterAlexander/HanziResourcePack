import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

import { analyzeSources } from './analyze';
import { generatePack } from './generate';
import type { AnalysisResult, Edition, Settings, SourceFile } from './types';

const TEXTURE = strToU8('not-a-real-png');
const JAVA_LANG = JSON.stringify({
  'block.minecraft.stone': '石头',
  'block.minecraft.dirt': '泥土',
});
const CLASSIC_JAVA_LANG = 'tile.stone.stone=石头\ntile.dirt.dirt=泥土\n';
const BEDROCK_LANG = 'tile.stone.name=石头\ntile.dirt.name=泥土\n';

const SETTINGS: Settings = {
  packName: 'Test Pack',
  script: 'simplified',
  pronunciation: 'pinyin',
  keepTextures: false,
  textureSize: 64,
  maxFontSize: 0,
  textOpacity: 1,
};

function makeZip(files: Record<string, string | Uint8Array>): Uint8Array {
  const entries: Record<string, Uint8Array> = {};
  for (const [path, content] of Object.entries(files)) {
    entries[path] = typeof content === 'string' ? strToU8(content) : content;
  }
  return zipSync(entries, { level: 0 });
}

function fileSource(
  path: string,
  content: string | Uint8Array,
  fromFolder = true,
): SourceFile {
  const bytes = typeof content === 'string' ? strToU8(content) : content;
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return {
    path,
    file: new File([buffer], path.slice(path.lastIndexOf('/') + 1)),
    fromFolder,
  };
}

function javaAssets(): Record<string, string | Uint8Array> {
  return {
    'assets/minecraft/textures/block/stone.png': TEXTURE,
    'assets/minecraft/textures/block/dirt.png': TEXTURE,
    'assets/minecraft/lang/zh_cn.json': JAVA_LANG,
  };
}

function versionJson(version: string, packFormat?: number): string {
  return JSON.stringify({
    id: version,
    ...(packFormat === undefined ? {} : { pack_version: { resource: packFormat } }),
  });
}

function classicJavaAssets(): Record<string, string | Uint8Array> {
  return {
    'assets/minecraft/textures/blocks/stone.png': TEXTURE,
    'assets/minecraft/textures/blocks/dirt.png': TEXTURE,
    'assets/minecraft/lang/zh_CN.lang': CLASSIC_JAVA_LANG,
  };
}

function standardInstallation(version: string, packFormat?: number): SourceFile[] {
  return [
    fileSource(
      `.minecraft/versions/${version}/${version}.jar`,
      makeZip(javaAssets()),
    ),
    fileSource(
      `.minecraft/versions/${version}/${version}.json`,
      versionJson(version, packFormat),
    ),
  ];
}

function classicInstallation(version: string): SourceFile[] {
  return [
    fileSource(
      `.minecraft/versions/${version}/${version}.jar`,
      makeZip(classicJavaAssets()),
    ),
    fileSource(
      `.minecraft/versions/${version}/${version}.json`,
      versionJson(version),
    ),
  ];
}

function prismInstallation(
  root: string,
  version: string,
  packFormat?: number,
): SourceFile[] {
  const libraries = `${root}/libraries/com/mojang/minecraft/${version}/${version}`;
  return [
    fileSource(`${libraries}.jar`, makeZip(javaAssets())),
    fileSource(`${libraries}.json`, versionJson(version, packFormat)),
    fileSource(
      `${root}/instances/Main/mmc-pack.json`,
      JSON.stringify({ components: [{ uid: 'net.minecraft', version }] }),
    ),
  ];
}

function modrinthInstallation(version: string, packFormat?: number): SourceFile[] {
  const profile = `ModrinthApp/profiles/Default/versions/${version}/${version}`;
  return [
    fileSource(`${profile}.jar`, makeZip(javaAssets())),
    fileSource(`${profile}.json`, versionJson(version, packFormat)),
  ];
}

function curseForgeInstallation(version: string, packFormat?: number): SourceFile[] {
  const instance = `curseforge/minecraft/Instances/MyPack/minecraft/versions/${version}/${version}`;
  return [
    fileSource(`${instance}.jar`, makeZip(javaAssets())),
    fileSource(`${instance}.json`, versionJson(version, packFormat)),
  ];
}

function bedrockInstallation(
  minEngine: [number, number, number],
  extraManifest?: [number, number, number],
): SourceFile[] {
  const sources = [
    fileSource(
      'com.mojang/resource_packs/vanilla/manifest.json',
      JSON.stringify({
        format_version: 2,
        header: {
          name: 'vanilla',
          description: 'Vanilla resources',
          uuid: '00000000-0000-0000-0000-000000000001',
          version: [1, 0, 0],
          min_engine_version: minEngine,
        },
        modules: [{ type: 'resources', uuid: '00000000-0000-0000-0000-000000000002', version: [1, 0, 0] }],
      }),
    ),
    fileSource('com.mojang/resource_packs/vanilla/textures/blocks/stone.png', TEXTURE),
    fileSource('com.mojang/resource_packs/vanilla/texts/zh_CN.lang', BEDROCK_LANG),
  ];
  if (extraManifest) {
    sources.push(
      fileSource(
        'com.mojang/resource_packs/old_pack/manifest.json',
        JSON.stringify({
          format_version: 2,
          header: {
            name: 'old',
            description: 'Old resources',
            uuid: '00000000-0000-0000-0000-000000000003',
            version: [1, 0, 0],
            min_engine_version: extraManifest,
          },
          modules: [],
        }),
      ),
    );
  }
  return sources;
}

async function analyze(
  sources: SourceFile[],
  preferredVersion?: string,
): Promise<AnalysisResult> {
  return analyzeSources(sources, () => {}, () => false, preferredVersion);
}

function parseGeneratedZip(bytes: Uint8Array): Record<string, Uint8Array> {
  return unzipSync(bytes);
}

function parseJson(entry: Uint8Array): Record<string, unknown> {
  return JSON.parse(strFromU8(entry)) as Record<string, unknown>;
}

describe('installation detection', () => {
  it('detects a standard Minecraft Launcher installation', async () => {
    const result = await analyze(standardInstallation('1.21.1'));
    expect(result.editions.java?.versionId).toBe('1.21.1');
    expect(result.editions.java?.packFormat).toBe(34);
    expect(result.editions.java?.blocks).toHaveLength(2);
    expect(result.javaVersions).toEqual(['1.21.1']);
    expect(result.javaVersionDetails[0].namespaces).toEqual(['minecraft']);
    expect(result.editions.bedrock).toBeUndefined();
  });

  it('detects Prism Launcher installations', async () => {
    const result = await analyze(prismInstallation('PrismLauncher', '1.20.4', 22));
    expect(result.editions.java?.versionId).toBe('1.20.4');
    expect(result.editions.java?.packFormat).toBe(22);
  });

  it('detects MultiMC installations', async () => {
    const result = await analyze(prismInstallation('MultiMC', '1.19.4'));
    expect(result.editions.java?.versionId).toBe('1.19.4');
    expect(result.editions.java?.packFormat).toBe(13);
  });

  it('detects Modrinth App installations', async () => {
    const result = await analyze(modrinthInstallation('1.21.5', 55));
    expect(result.editions.java?.versionId).toBe('1.21.5');
    expect(result.editions.java?.packFormat).toBe(55);
  });

  it('detects CurseForge installations', async () => {
    const result = await analyze(curseForgeInstallation('1.21.4', 46));
    expect(result.editions.java?.versionId).toBe('1.21.4');
    expect(result.editions.java?.packFormat).toBe(46);
  });

  it('detects a future release using the built-in format table', async () => {
    const result = await analyze([
      fileSource('Install/versions/26.4.1/26.4.1.jar', makeZip(javaAssets())),
    ]);
    expect(result.editions.java?.versionId).toBe('26.4.1');
    expect(result.editions.java?.packFormat).toBe(104);
  });

  it('detects a snapshot using version metadata outside the format table', async () => {
    const version = '26w99a';
    const result = await analyze([
      fileSource(
        `Install/versions/${version}/${version}.jar`,
        makeZip({
          'version.json': versionJson(version, 99),
          ...javaAssets(),
        }),
      ),
    ]);
    expect(result.editions.java?.versionId).toBe(version);
    expect(result.editions.java?.packFormat).toBe(99);
  });

  it.each([
    ['1.7.10', 1],
    ['1.8', 1],
    ['1.11.2', 3],
  ])('detects classic Java %s installations', async (version, expectedFormat) => {
    const result = await analyze(classicInstallation(version));
    expect(result.editions.java?.versionId).toBe(version);
    expect(result.editions.java?.packFormat).toBe(expectedFormat);
    expect(result.editions.java?.blocks).toHaveLength(2);
    expect(result.editions.java?.namespaces).toEqual(['minecraft']);
  });

  it('supports choosing between multiple installed Java versions', async () => {
    const sources = [
      ...standardInstallation('1.20.1'),
      ...standardInstallation('1.21.1'),
    ];
    const oldResult = await analyze(sources, '1.20.1');
    expect(oldResult.editions.java?.versionId).toBe('1.20.1');
    expect(oldResult.editions.java?.packFormat).toBe(15);

    const newResult = await analyze(sources, '1.21.1');
    expect(newResult.editions.java?.versionId).toBe('1.21.1');
    expect(newResult.editions.java?.packFormat).toBe(34);
  });

  it('detects a Bedrock installation and prefers the vanilla manifest', async () => {
    const result = await analyze(bedrockInstallation([1, 21, 0], [1, 12, 0]));
    expect(result.editions.bedrock?.minEngineVersion).toEqual([1, 21, 0]);
    expect(result.editions.bedrock?.blocks.length).toBeGreaterThan(0);
    expect(result.editions.java).toBeUndefined();
  });

  it('does not treat standalone .mcpack files as installations', async () => {
    const archive = makeZip({
      'manifest.json': JSON.stringify({
        format_version: 2,
        header: {
          name: 'pack',
          description: 'pack',
          uuid: '00000000-0000-0000-0000-000000000010',
          version: [1, 0, 0],
          min_engine_version: [1, 20, 80],
        },
        modules: [],
      }),
      'textures/blocks/stone.png': TEXTURE,
      'texts/zh_CN.lang': BEDROCK_LANG,
    });
    const result = await analyze([fileSource('Vanilla.mcpack', archive, false)]);
    expect(result.editions.java).toBeUndefined();
    expect(result.editions.bedrock).toBeUndefined();
  });

  it('rejects mixed Java and Bedrock input', async () => {
    const sources = [
      ...standardInstallation('1.21.1'),
      fileSource('Install/textures/blocks/stone.png', TEXTURE),
      fileSource('Install/texts/zh_CN.lang', BEDROCK_LANG),
    ];
    await expect(analyze(sources)).rejects.toThrow(/Mixed input/);
  });

  it.each(['1.5.2', '1.6'])(
    'rejects pre-1.6.1 Java installations clearly (%s)',
    async (version) => {
      await expect(analyze(classicInstallation(version))).rejects.toThrow(
        /predates resource packs.*1\.6\.1 or newer/,
      );
    },
  );

  it('rejects Java input without version metadata', async () => {
    const sources = [
      fileSource('Loose/assets/minecraft/textures/block/stone.png', TEXTURE),
      fileSource('Loose/assets/minecraft/lang/zh_cn.json', JAVA_LANG),
    ];
    await expect(analyze(sources)).rejects.toThrow(/Could not detect Java pack format/);
  });

  it('rejects Bedrock input without a manifest', async () => {
    const sources = [
      fileSource('Loose/textures/blocks/stone.png', TEXTURE),
      fileSource('Loose/texts/zh_CN.lang', BEDROCK_LANG),
    ];
    await expect(analyze(sources)).rejects.toThrow(/Could not detect Bedrock min engine/);
  });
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

describe('pack generation', () => {
  const globalWithCanvas = globalThis as unknown as { OffscreenCanvas?: unknown };
  let originalOffscreenCanvas: unknown;

  beforeAll(() => {
    originalOffscreenCanvas = globalWithCanvas.OffscreenCanvas;
    globalWithCanvas.OffscreenCanvas = FakeOffscreenCanvas;
  });

  afterAll(() => {
    globalWithCanvas.OffscreenCanvas = originalOffscreenCanvas;
  });

  async function generate(result: AnalysisResult, edition: Edition) {
    const generated = await generatePack(result, edition, SETTINGS);
    const archive = parseGeneratedZip(new Uint8Array(await generated.blob.arrayBuffer()));
    return { generated, archive };
  }

  it.each([
    ['standard 1.21.1', standardInstallation('1.21.1'), 34, '1.21.1'],
    ['Prism 1.20.4', prismInstallation('PrismLauncher', '1.20.4', 22), 22, '1.20.4'],
    ['MultiMC 1.19.4', prismInstallation('MultiMC', '1.19.4'), 13, '1.19.4'],
    ['Modrinth 1.21.5', modrinthInstallation('1.21.5', 55), 55, '1.21.5'],
    ['CurseForge 1.21.4', curseForgeInstallation('1.21.4', 46), 46, '1.21.4'],
  ])(
    'generates a Java pack for %s',
    async (_name, sources, expectedFormat, expectedVersion) => {
      const analysis = await analyze(sources);
      const { generated, archive } = await generate(analysis, 'java');
      const meta = parseJson(archive['pack.mcmeta']) as {
        pack: { pack_format?: number; min_format?: number; max_format?: number };
      };
      expect(meta.pack.pack_format).toBe(expectedFormat);
      expect(meta.pack.min_format).toBeUndefined();
      expect(archive['assets/minecraft/textures/block/stone.png']).toBeDefined();
      expect(generated.filename).toBe(`Test_Pack-Java-${expectedVersion}.zip`);
    },
  );

  it.each([
    ['1.7.10', 1],
    ['1.8', 1],
    ['1.11.2', 3],
  ])('generates a classic Java pack for %s with legacy paths', async (version, expectedFormat) => {
    const analysis = await analyze(classicInstallation(version));
    const { generated, archive } = await generate(analysis, 'java');
    const meta = parseJson(archive['pack.mcmeta']) as {
      pack: { pack_format?: number };
    };
    expect(meta.pack.pack_format).toBe(expectedFormat);
    expect(archive['assets/minecraft/textures/blocks/stone.png']).toBeDefined();
    expect(archive['assets/minecraft/textures/block/stone.png']).toBeUndefined();
    expect(generated.filename).toBe(`Test_Pack-Java-${version}.zip`);
  });

  it('generates modern format fields for future versions and snapshots', async () => {
    const future = await analyze([
      fileSource('Install/versions/26.4.1/26.4.1.jar', makeZip(javaAssets())),
    ]);
    const futurePack = await generate(future, 'java');
    const futureMeta = parseJson(futurePack.archive['pack.mcmeta']) as {
      pack: { pack_format?: number; min_format?: number; max_format?: number };
    };
    expect(futureMeta.pack.pack_format).toBeUndefined();
    expect(futureMeta.pack.min_format).toBe(104);
    expect(futureMeta.pack.max_format).toBe(104);
    expect(futurePack.generated.filename).toBe('Test_Pack-Java-26.4.1.zip');

    const snapshot = await analyze([
      fileSource(
        'Install/versions/26w99a/26w99a.jar',
        makeZip({ 'version.json': versionJson('26w99a', 99), ...javaAssets() }),
      ),
    ]);
    const snapshotPack = await generate(snapshot, 'java');
    const snapshotMeta = parseJson(snapshotPack.archive['pack.mcmeta']) as {
      pack: { pack_format?: number; min_format?: number; max_format?: number };
    };
    expect(snapshotMeta.pack.pack_format).toBeUndefined();
    expect(snapshotMeta.pack.min_format).toBe(99);
    expect(snapshotMeta.pack.max_format).toBe(99);
    expect(snapshotPack.generated.filename).toBe('Test_Pack-Java-26w99a.zip');
  });

  it('generates a Bedrock pack using the detected min engine version', async () => {
    const analysis = await analyze(bedrockInstallation([1, 21, 0]));
    const { generated, archive } = await generate(analysis, 'bedrock');
    const manifest = parseJson(archive['manifest.json']) as {
      header: { min_engine_version: number[] };
      modules: Array<{ type: string }>;
    };
    expect(manifest.header.min_engine_version).toEqual([1, 21, 0]);
    expect(manifest.modules[0].type).toBe('resources');
    expect(archive['textures/blocks/stone.png']).toBeDefined();
    expect(generated.filename).toBe('Test_Pack-Bedrock-1.21.0.mcpack');
  });

});
