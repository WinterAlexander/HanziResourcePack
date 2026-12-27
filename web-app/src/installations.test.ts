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
  transformBlocks: false,
};

function makeZip(files: Record<string, string | Uint8Array>): Uint8Array {
  const entries: Record<string, Uint8Array> = {};
  for (const [path, content] of Object.entries(files)) {
    entries[path] = typeof content === 'string' ? strToU8(content) : content;
  }
  return zipSync(entries, { level: 0 });
}

function makeBrarchive(entries: Record<string, Uint8Array>): Uint8Array {
  const names = Object.keys(entries);
  const dataStart = 16 + names.length * 256;
  const bytes = new Uint8Array(
    dataStart + names.reduce((total, name) => total + entries[name].byteLength, 0),
  );
  const view = new DataView(bytes.buffer);
  view.setUint32(8, names.length, true);
  view.setUint32(12, 1, true);
  let offset = 0;
  names.forEach((name, index) => {
    const entryBase = 16 + index * 256;
    const encoded = strToU8(name);
    bytes[entryBase] = encoded.byteLength;
    bytes.set(encoded, entryBase + 1);
    view.setUint32(entryBase + 248, offset, true);
    view.setUint32(entryBase + 252, entries[name].byteLength, true);
    bytes.set(entries[name], dataStart + offset);
    offset += entries[name].byteLength;
  });
  return bytes;
}

const PNG_SIGNATURE = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function png(tag: string): Uint8Array {
  return Uint8Array.from([...PNG_SIGNATURE, ...strToU8(tag)]);
}

function makeTga(
  width: number,
  height: number,
  pixelDepth: 24 | 32,
  pixels: number[][],
): Uint8Array {
  const bytesPerPixel = pixelDepth / 8;
  const bytes = new Uint8Array(18 + width * height * bytesPerPixel);
  const view = new DataView(bytes.buffer);
  bytes[2] = 2;
  view.setUint16(12, width, true);
  view.setUint16(14, height, true);
  bytes[16] = pixelDepth;
  bytes[17] = pixelDepth === 32 ? 0x08 : 0;
  pixels.forEach((pixel, index) => bytes.set(pixel, 18 + index * bytesPerPixel));
  return bytes;
}

function bedrockManifest(minEngine: [number, number, number]): string {
  return JSON.stringify({
    format_version: 2,
    header: {
      name: 'vanilla',
      description: 'Vanilla resources',
      uuid: '00000000-0000-0000-0000-000000000001',
      version: [1, 0, 0],
      min_engine_version: minEngine,
    },
    modules: [
      { type: 'resources', uuid: '00000000-0000-0000-0000-000000000002', version: [1, 0, 0] },
    ],
  });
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

function twilightForestMod(): SourceFile {
  return fileSource(
    '.minecraft/mods/twilightforest-test.jar',
    makeZip({
      'assets/twilightforest/lang/zh_cn.json': JSON.stringify({
        'block.twilightforest.bold_stone_pillar': '粗石柱',
        'block.twilightforest.canopy_planks': '苍穹木板',
        'block.twilightforest.canopy_banister': '苍穹木栏杆',
        'block.twilightforest.canopy_stairs': '苍穹木楼梯',
        'block.twilightforest.cracked_castle_brick_stairs': '裂纹城堡砖楼梯',
        'block.twilightforest.candelabra': '烛台',
        'block.twilightforest.wrought_iron_fence': '锻铁栅栏',
        'block.twilightforest.canopy_window_pane': '苍穹木窗户板',
      }),
      'assets/twilightforest/textures/block/stone_pillar_side.png': TEXTURE,
      'assets/twilightforest/textures/block/stone_pillar_end.png': TEXTURE,
      'assets/twilightforest/textures/block/wood/planks_canopy_0.png': TEXTURE,
      'assets/twilightforest/textures/block/cracked_castle_brick_stairs.png': TEXTURE,
      'assets/twilightforest/textures/block/candelabra.png': TEXTURE,
      'assets/twilightforest/textures/block/wrought_iron.png': TEXTURE,
      'assets/twilightforest/textures/block/canopy_window_pane_top.png': TEXTURE,
      'assets/twilightforest/blockstates/bold_stone_pillar.json': JSON.stringify({
        variants: {
          'axis=x': { model: 'twilightforest:block/bold_stone_pillar_horizontal' },
          'axis=y': { model: 'twilightforest:block/bold_stone_pillar' },
        },
      }),
      'assets/twilightforest/models/block/bold_stone_pillar.json': JSON.stringify({
        parent: 'minecraft:block/cube_column',
        textures: {
          end: 'twilightforest:block/stone_pillar_end',
          side: 'twilightforest:block/stone_pillar_side',
        },
      }),
      'assets/twilightforest/models/block/bold_stone_pillar_horizontal.json': JSON.stringify({
        parent: 'twilightforest:block/bold_stone_pillar',
      }),
      'assets/twilightforest/blockstates/canopy_planks.json': JSON.stringify({
        variants: { '': { model: 'twilightforest:block/canopy_planks' } },
      }),
      'assets/twilightforest/models/block/canopy_planks.json': JSON.stringify({
        parent: 'minecraft:block/cube_all',
        textures: {
          all: 'twilightforest:block/wood/planks_canopy_0',
          particle: '#all',
        },
      }),
      'assets/twilightforest/blockstates/canopy_banister.json': JSON.stringify({
        variants: { '': { model: 'twilightforest:block/canopy_banister' } },
      }),
      'assets/twilightforest/models/block/canopy_banister.json': JSON.stringify({
        textures: { texture: 'twilightforest:block/wood/planks_canopy_0' },
        elements: [
          {
            from: [2.5, 0, 13],
            to: [5.5, 16, 16],
            faces: { north: {}, south: {}, east: {}, west: {} },
          },
        ],
      }),
      'assets/twilightforest/blockstates/canopy_stairs.json': JSON.stringify({
        variants: { '': { model: 'twilightforest:block/canopy_stairs' } },
      }),
      'assets/twilightforest/models/block/canopy_stairs.json': JSON.stringify({
        parent: 'minecraft:block/cube_all',
        textures: { all: 'twilightforest:block/wood/planks_canopy_0' },
      }),
      'assets/twilightforest/blockstates/cracked_castle_brick_stairs.json': JSON.stringify({
        variants: { '': { model: 'twilightforest:block/cracked_castle_brick_stairs' } },
      }),
      'assets/twilightforest/models/block/cracked_castle_brick_stairs.json': JSON.stringify({
        textures: { all: 'twilightforest:block/cracked_castle_brick_stairs' },
        elements: [
          {
            from: [0, 0, 0],
            to: [16, 8, 16],
            faces: { down: {}, up: {}, north: {}, south: {}, east: {}, west: {} },
          },
          {
            from: [8, 8, 0],
            to: [16, 16, 16],
            faces: { up: {}, north: {}, south: {}, east: {}, west: {} },
          },
        ],
      }),
      'assets/twilightforest/blockstates/candelabra.json': JSON.stringify({
        variants: { '': { model: 'twilightforest:block/candelabra' } },
      }),
      'assets/twilightforest/models/block/candelabra.json': JSON.stringify({
        textures: { candelabra: 'twilightforest:block/candelabra' },
        elements: [
          {
            from: [0, 1, 8],
            to: [16, 7, 8],
            faces: { north: {}, south: {} },
          },
        ],
      }),
      'assets/twilightforest/blockstates/wrought_iron_fence.json': JSON.stringify({
        multipart: [
          {
            apply: { model: 'twilightforest:block/wrought_iron_fence_post' },
          },
        ],
      }),
      'assets/twilightforest/models/block/wrought_iron_fence_post.json': JSON.stringify({
        textures: { all: 'twilightforest:block/wrought_iron' },
        elements: [
          {
            from: [7, 0, 7],
            to: [9, 16, 9],
            faces: { north: {}, south: {}, east: {}, west: {} },
          },
        ],
      }),
      'assets/twilightforest/blockstates/canopy_window_pane.json': JSON.stringify({
        multipart: [
          {
            apply: { model: 'twilightforest:block/canopy_window_pane_post' },
          },
        ],
      }),
      'assets/twilightforest/models/block/canopy_window_pane_post.json': JSON.stringify({
        textures: { edge: 'twilightforest:block/canopy_window_pane_top' },
        elements: [
          {
            from: [7, 0, 7],
            to: [9, 16, 9],
            faces: { down: {}, up: {} },
          },
        ],
      }),
    }),
  );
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
  preferredBedrockVersion?: string,
): Promise<AnalysisResult> {
  return analyzeSources(
    sources,
    () => {},
    () => false,
    preferredVersion,
    preferredBedrockVersion,
  );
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
    expect(result.bedrockVersions).toEqual(['1.21.0']);
    expect(result.bedrockVersionDetails).toHaveLength(1);
    expect(result.activeBedrockVersionId).toBe(result.bedrockVersionDetails[0].id);
  });

  it('supports choosing between multiple installed Bedrock versions', async () => {
    const stableRoot =
      'XboxGames/Minecraft for Windows/Content/data/resource_packs';
    const previewRoot =
      'XboxGames/Minecraft Preview for Windows/Content/data/resource_packs';
    const sources = [
      fileSource(
        'XboxGames/Minecraft for Windows/Content/data/behavior_packs/vanilla/manifest.json',
        bedrockManifest([1, 30, 0]),
      ),
      fileSource(`${stableRoot}/vanilla/manifest.json`, bedrockManifest([1, 13, 0])),
      fileSource(`${stableRoot}/vanilla_1.21.90/manifest.json`, bedrockManifest([1, 21, 90])),
      fileSource(
        `${stableRoot}/vanilla_1.21.90/textures/blocks/stone.png`,
        png('stable-stone'),
      ),
      fileSource(
        `${stableRoot}/vanilla_1.21.90/texts/zh_CN.lang`,
        'tile.stone.name=旧版石头\n',
      ),
      fileSource(
        `${previewRoot}/vanilla/manifest.json`,
        bedrockManifest([1, 13, 0]),
      ),
      fileSource(
        `${previewRoot}/vanilla_1.26.71/manifest.json`,
        bedrockManifest([1, 26, 71]),
      ),
      fileSource(
        `${previewRoot}/vanilla_1.26.71/textures/blocks/stone.png`,
        png('preview-stone'),
      ),
      fileSource(
        `${previewRoot}/vanilla_1.26.71/textures/blocks/dirt.png`,
        png('preview-dirt'),
      ),
      fileSource(
        `${previewRoot}/vanilla_1.26.71/texts/zh_CN.lang`,
        'tile.stone.name=新版石头\ntile.dirt.name=泥土\n',
      ),
    ];

    const latest = await analyze(sources);
    expect(latest.bedrockVersionDetails.map((detail) => detail.version)).toEqual([
      '1.26.71',
      '1.21.90',
    ]);
    expect(latest.bedrockVersions).toEqual(['1.26.71', '1.21.90']);
    expect(latest.editions.bedrock?.minEngineVersion).toEqual([1, 26, 71]);
    expect(latest.activeBedrockVersionId).toBe(latest.bedrockVersionDetails[0].id);
    const latestBlocks = new Map(
      (latest.editions.bedrock?.blocks ?? []).map((block) => [block.relativePath, block]),
    );
    expect(latestBlocks.get('stone')?.hanzi).toBe('新版石头');
    expect(Array.from(latestBlocks.get('stone')!.textureBytes)).toEqual(
      Array.from(png('preview-stone')),
    );
    expect(latestBlocks.get('dirt')?.hanzi).toBe('泥土');

    const stableId = latest.bedrockVersionDetails.find(
      (detail) => detail.version === '1.21.90',
    )!.id;
    const stable = await analyze(sources, undefined, stableId);
    expect(stable.editions.bedrock?.minEngineVersion).toEqual([1, 21, 90]);
    expect(stable.activeBedrockVersionId).toBe(stableId);
    expect(stable.bedrockVersionDetails.map((detail) => detail.version)).toEqual([
      '1.26.71',
      '1.21.90',
    ]);
    const stableBlocks = new Map(
      (stable.editions.bedrock?.blocks ?? []).map((block) => [block.relativePath, block]),
    );
    expect(stableBlocks.get('stone')?.hanzi).toBe('旧版石头');
    expect(Array.from(stableBlocks.get('stone')!.textureBytes)).toEqual(
      Array.from(png('stable-stone')),
    );
    expect(stableBlocks.has('dirt')).toBe(false);
  });

  it('detects a Bedrock resource pack selected directly without a resource_packs parent', async () => {
    const result = await analyze([
      fileSource('vanilla/manifest.json', bedrockManifest([1, 21, 0])),
      fileSource('vanilla/textures/blocks/stone.png', png('stone')),
      fileSource('vanilla/texts/zh_CN.lang', 'tile.stone.name=石头\n'),
    ]);
    expect(result.editions.bedrock?.minEngineVersion).toEqual([1, 21, 0]);
    expect(result.bedrockVersionDetails).toHaveLength(1);
    expect(result.bedrockVersionDetails[0].version).toBe('1.21.0');
    expect(result.editions.bedrock?.blocks[0]?.hanzi).toBe('石头');
  });

  it('reads Bedrock block textures from .brarchive files with version overlays', async () => {
    const lang = 'tile.stone.name=石头\ntile.dirt.name=泥土\ntile.deepslate.name=深板岩\n';
    const result = await analyze([
      fileSource('resource_packs/vanilla/manifest.json', bedrockManifest([1, 13, 0])),
      fileSource(
        'resource_packs/vanilla/__brarchive/textures/blocks.brarchive',
        makeBrarchive({
          'stone.png': png('vanilla-stone'),
          'dirt.png': png('vanilla-dirt'),
          'grass_side.tga': PNG_SIGNATURE,
        }),
      ),
      fileSource('resource_packs/vanilla/texts/zh_CN.lang', lang),
      fileSource(
        'resource_packs/vanilla_1.17.0/manifest.json',
        bedrockManifest([1, 17, 0]),
      ),
      fileSource(
        'resource_packs/vanilla_1.17.0/__brarchive/textures/blocks/deepslate.brarchive',
        makeBrarchive({ 'deepslate.png': png('deepslate') }),
      ),
      fileSource(
        'resource_packs/vanilla_1.21.90/manifest.json',
        bedrockManifest([1, 21, 90]),
      ),
      fileSource(
        'resource_packs/vanilla_1.21.90/__brarchive/textures/blocks.brarchive',
        makeBrarchive({ 'stone.png': png('old-stone') }),
      ),
      fileSource(
        'resource_packs/vanilla_1.21.100/manifest.json',
        bedrockManifest([1, 21, 100]),
      ),
      fileSource(
        'resource_packs/vanilla_1.21.100/__brarchive/textures/blocks.brarchive',
        makeBrarchive({ 'stone.png': png('new-stone') }),
      ),
    ]);
    const bedrock = result.editions.bedrock;
    expect(bedrock?.minEngineVersion).toEqual([1, 21, 100]);
    expect(result.bedrockVersions).toEqual(['1.21.100']);
    expect(bedrock?.textureCount).toBe(3);
    const blocks = new Map((bedrock?.blocks ?? []).map((block) => [block.relativePath, block]));
    expect(blocks.get('stone')?.hanzi).toBe('石头');
    expect(Array.from(blocks.get('stone')!.textureBytes)).toEqual(Array.from(png('new-stone')));
    expect(blocks.get('dirt')?.hanzi).toBe('泥土');
    expect(blocks.get('deepslate')?.hanzi).toBe('深板岩');
    expect(blocks.has('grass_side')).toBe(false);
  });

  it('converts TGA textures from Bedrock block brarchives and skips PBR masks', async () => {
    const tga = makeTga(1, 1, 32, [[10, 20, 30, 40]]);
    const tintMaskTga = makeTga(2, 1, 32, [
      [10, 20, 30, 0],
      [1, 2, 3, 255],
    ]);
    const result = await analyze([
      fileSource('resource_packs/vanilla/manifest.json', bedrockManifest([1, 21, 0])),
      fileSource(
        'resource_packs/vanilla/__brarchive/textures/blocks.brarchive',
        makeBrarchive({
          'stone.png': png('stone'),
          'cactus_side.tga': tga,
          'grass_side.tga': tintMaskTga,
          'grass_side_snowed.tga': tintMaskTga,
          'stone_mers.tga': tga,
          'stone_normal.tga': tga,
        }),
        false,
      ),
      fileSource(
        'resource_packs/vanilla/texts/zh_CN.lang',
        'tile.stone.name=石头\ntile.cactus.name=仙人掌\ntile.grass.name=草方块\ntile.grass_side_snowed.name=雪草方块\n',
      ),
    ]);
    const bedrock = result.editions.bedrock;
    expect(bedrock?.textureCount).toBe(4);
    const blocks = new Map((bedrock?.blocks ?? []).map((block) => [block.relativePath, block]));
    expect(blocks.get('cactus_side')?.hanzi).toBe('仙人掌');
    expect(Array.from(blocks.get('cactus_side')!.textureBytes.subarray(0, 8))).toEqual(
      Array.from(PNG_SIGNATURE),
    );
    const grassSide = blocks.get('grass_side');
    expect(grassSide?.hanzi).toBe('草方块');
    expect(grassSide?.tintMask).toEqual({
      width: 2,
      height: 1,
      alpha: Uint8Array.from([0, 255]),
    });
    expect(blocks.get('grass_side_snowed')?.tintMask).toBeDefined();
    expect(blocks.has('stone_mers')).toBe(false);
    expect(blocks.has('stone_normal')).toBe(false);
  });

  it('keeps non-vanilla packs from overriding vanilla textures, language, and manifest', async () => {
    const result = await analyze([
      fileSource(
        'data/resource_packs/chemistry/texts/zh_CN.lang',
        'tile.stone.name=化学石头\ntile.dirt.name=化学泥土\ntile.chemical_heat.name=加热块\n',
      ),
      fileSource('data/resource_packs/chemistry/manifest.json', bedrockManifest([1, 26, 0])),
      fileSource(
        'data/resource_packs/chemistry/__brarchive/textures/blocks.brarchive',
        makeBrarchive({
          'stone.png': png('chemistry-stone'),
          'chemical_heat.png': png('chemical-heat'),
        }),
      ),
      fileSource('data/resource_packs/chemistry/textures/blocks/dirt.png', png('chemistry-dirt')),
      fileSource('data/resource_packs/vanilla/manifest.json', bedrockManifest([1, 13, 0])),
      fileSource(
        'data/resource_packs/vanilla/__brarchive/textures/blocks.brarchive',
        makeBrarchive({ 'stone.png': png('vanilla-stone') }),
      ),
      fileSource('data/resource_packs/vanilla/textures/blocks/dirt.png', png('vanilla-dirt')),
      fileSource(
        'data/resource_packs/vanilla/texts/zh_CN.lang',
        'tile.stone.name=石头\ntile.dirt.name=泥土\ntile.chemical_heat.name=加热块\n',
      ),
      fileSource(
        'data/resource_packs/vanilla_1.21.90/manifest.json',
        bedrockManifest([1, 21, 90]),
      ),
      fileSource(
        'data/resource_packs/vanilla_1.21.90/texts/zh_CN.lang',
        'tile.stone.name=新石头\n',
      ),
    ]);
    const bedrock = result.editions.bedrock;
    expect(bedrock?.minEngineVersion).toEqual([1, 21, 90]);
    const blocks = new Map((bedrock?.blocks ?? []).map((block) => [block.relativePath, block]));
    expect(blocks.get('stone')?.hanzi).toBe('新石头');
    expect(Array.from(blocks.get('stone')!.textureBytes)).toEqual(Array.from(png('vanilla-stone')));
    expect(blocks.get('dirt')?.hanzi).toBe('泥土');
    expect(Array.from(blocks.get('dirt')!.textureBytes)).toEqual(Array.from(png('vanilla-dirt')));
    expect(blocks.get('chemical_heat')?.hanzi).toBe('加热块');
    expect(Array.from(blocks.get('chemical_heat')!.textureBytes)).toEqual(
      Array.from(png('chemical-heat')),
    );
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

  it('translates mod block textures from blockstate models', async () => {
    const result = await analyze([
      ...standardInstallation('1.21.1'),
      twilightForestMod(),
    ]);
    const blocks = new Map(
      (result.editions.java?.blocks ?? []).map((block) => [block.key, block]),
    );
    const overlays = new Map(
      (result.editions.java?.overlayBlocks ?? []).map((block) => [block.key, block]),
    );
    expect(blocks.get('java:twilightforest:stone_pillar_side')?.hanzi).toBe('粗石柱');
    expect(blocks.get('java:twilightforest:stone_pillar_end')?.hanzi).toBe('粗石柱');
    expect(blocks.get('java:twilightforest:stone_pillar_side')?.textPadding).toBeUndefined();
    expect(blocks.get('java:twilightforest:wood/planks_canopy_0')?.hanzi).toBe('苍穹木板');
    expect(
      blocks.get('java:twilightforest:cracked_castle_brick_stairs')?.textPadding,
    ).toBeGreaterThan(0);
    expect(overlays.get('java:override:twilightforest:canopy_banister')?.hanzi).toBe(
      '苍穹木栏杆',
    );
    expect(overlays.get('java:override:twilightforest:candelabra')?.hanzi).toBe('烛台');
    expect(
      overlays.get('java:override:twilightforest:wrought_iron_fence')?.hanzi,
    ).toBe('锻铁栅栏');
    expect(blocks.has('java:twilightforest:canopy_window_pane_top')).toBe(false);
    expect(blocks.has('java:twilightforest:wrought_iron')).toBe(false);
    expect(blocks.has('java:twilightforest:candelabra')).toBe(false);
    expect(result.editions.java?.modelOverrides).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          namespace: 'twilightforest',
          relativePath: 'block/hanzi_overlays/candelabra',
          textureNamespace: 'twilightforest',
          textureRelativePath: 'hanzi_overlays/candelabra',
          template: 'plus',
        }),
        expect.objectContaining({
          namespace: 'twilightforest',
          relativePath: 'block/hanzi_overlays/canopy_banister',
          template: 'plus',
        }),
        expect.objectContaining({
          namespace: 'twilightforest',
          relativePath: 'block/hanzi_overlays/wrought_iron_fence',
          template: 'plus',
        }),
        expect.objectContaining({
          namespace: 'twilightforest',
          relativePath: 'block/canopy_banister',
        }),
        expect.objectContaining({
          namespace: 'twilightforest',
          relativePath: 'block/wrought_iron_fence_post',
        }),
      ]),
    );
    expect(result.editions.java?.textureCopies).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          namespace: 'twilightforest',
          relativePath: 'wood/planks_canopy_0',
        }),
        expect.objectContaining({
          namespace: 'twilightforest',
          relativePath: 'candelabra',
        }),
      ]),
    );
    expect(result.editions.java?.blockstateOverrides).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          namespace: 'twilightforest',
          id: 'canopy_banister',
        }),
        expect.objectContaining({
          namespace: 'twilightforest',
          id: 'candelabra',
        }),
        expect.objectContaining({
          namespace: 'twilightforest',
          id: 'wrought_iron_fence',
        }),
      ]),
    );
    expect(
      result.editions.java?.blockstateOverrides?.some(
        (override) => override.id === 'canopy_window_pane',
      ),
    ).toBe(false);
    expect(blocks.get('java:minecraft:stone')?.hanzi).toBe('石头');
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

  async function generate(result: AnalysisResult, edition: Edition, settings = SETTINGS) {
    const generated = await generatePack(result, edition, settings);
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
        pack: {
          description?: string;
          pack_format?: number;
          min_format?: number;
          max_format?: number;
        };
      };
      expect(meta.pack.pack_format).toBe(expectedFormat);
      expect(meta.pack.min_format).toBeUndefined();
      expect(meta.pack.description).toBe(
        'Test Pack - Simplified Chinese, Pinyin, Hard mode, 64px',
      );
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

  it('generates model-referenced mod textures', async () => {
    const analysis = await analyze([
      ...standardInstallation('1.21.1'),
      twilightForestMod(),
    ]);
    const { archive: untransformed } = await generate(analysis, 'java');
    expect(
      untransformed['assets/twilightforest/textures/block/stone_pillar_side.png'],
    ).toBeDefined();
    expect(
      untransformed['assets/twilightforest/textures/block/stone_pillar_end.png'],
    ).toBeDefined();
    expect(
      untransformed['assets/twilightforest/models/block/bold_stone_pillar.json'],
    ).toBeUndefined();
    expect(
      untransformed['assets/twilightforest/textures/block/hanzi_overlays/candelabra.png'],
    ).toBeUndefined();
    expect(
      untransformed['assets/twilightforest/models/block/hanzi_overlays/candelabra.json'],
    ).toBeUndefined();
    expect(
      untransformed['assets/hanzi_vanilla/textures/block/twilightforest/candelabra.png'],
    ).toBeUndefined();
    expect(
      untransformed['assets/twilightforest/blockstates/candelabra.json'],
    ).toBeUndefined();
    const { archive } = await generate(analysis, 'java', {
      ...SETTINGS,
      transformBlocks: true,
    });
    expect(
      archive['assets/twilightforest/textures/block/stone_pillar_side.png'],
    ).toBeDefined();
    expect(
      archive['assets/twilightforest/textures/block/stone_pillar_end.png'],
    ).toBeDefined();
    expect(
      archive['assets/twilightforest/textures/block/wood/planks_canopy_0.png'],
    ).toBeDefined();
    expect(
      archive['assets/twilightforest/textures/block/cracked_castle_brick_stairs.png'],
    ).toBeDefined();
    expect(archive['assets/twilightforest/textures/block/candelabra.png']).toBeUndefined();
    expect(
      archive['assets/twilightforest/textures/block/hanzi_overlays/candelabra.png'],
    ).toBeDefined();
    expect(
      archive['assets/twilightforest/textures/block/hanzi_overlays/canopy_banister.png'],
    ).toBeDefined();
    expect(
      archive['assets/twilightforest/textures/block/hanzi_overlays/wrought_iron_fence.png'],
    ).toBeDefined();
    expect(
      archive[
        'assets/hanzi_vanilla/textures/block/twilightforest/wood/planks_canopy_0.png'
      ],
    ).toBeDefined();
    expect(
      archive['assets/hanzi_vanilla/textures/block/twilightforest/candelabra.png'],
    ).toBeDefined();
    expect(archive['assets/twilightforest/textures/block/canopy_window_pane_top.png']).toBeUndefined();
    expect(archive['assets/twilightforest/textures/block/wrought_iron.png']).toBeUndefined();
    const candelabraOriginal = parseJson(
      archive['assets/twilightforest/models/block/candelabra.json'],
    ) as {
      textures?: Record<string, string>;
      elements?: unknown[];
    };
    expect(candelabraOriginal.textures?.candelabra).toBe(
      'hanzi_vanilla:block/twilightforest/candelabra',
    );
    expect(candelabraOriginal.elements).toHaveLength(1);
    const candelabraOverlay = parseJson(
      archive['assets/twilightforest/models/block/hanzi_overlays/candelabra.json'],
    ) as {
      parent?: string;
      ambientocclusion?: boolean;
      render_type?: string;
      textures?: Record<string, string>;
      elements?: unknown[];
    };
    expect(candelabraOverlay.parent).toBeUndefined();
    expect(candelabraOverlay.ambientocclusion).toBe(false);
    expect(candelabraOverlay.render_type).toBe('minecraft:cutout');
    expect(candelabraOverlay.textures?.plus).toBe(
      'twilightforest:block/hanzi_overlays/candelabra',
    );
    expect(candelabraOverlay.elements).toHaveLength(2);
    const candelabraState = parseJson(
      archive['assets/twilightforest/blockstates/candelabra.json'],
    ) as { multipart?: Array<{ apply?: { model?: string } }> };
    expect(candelabraState.multipart?.[0]?.apply?.model).toBe(
      'twilightforest:block/candelabra',
    );
    expect(candelabraState.multipart?.[1]?.apply?.model).toBe(
      'twilightforest:block/hanzi_overlays/candelabra',
    );
    const banisterOriginal = parseJson(
      archive['assets/twilightforest/models/block/canopy_banister.json'],
    ) as { textures?: Record<string, string> };
    expect(banisterOriginal.textures?.texture).toBe(
      'hanzi_vanilla:block/twilightforest/wood/planks_canopy_0',
    );
    const wroughtIronOriginal = parseJson(
      archive['assets/twilightforest/models/block/wrought_iron_fence_post.json'],
    ) as { textures?: Record<string, string> };
    expect(wroughtIronOriginal.textures?.all).toBe(
      'hanzi_vanilla:block/twilightforest/wrought_iron',
    );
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
      header: { description?: string; min_engine_version: number[] };
      modules: Array<{ type: string }>;
    };
    expect(manifest.header.min_engine_version).toEqual([1, 21, 0]);
    expect(manifest.header.description).toBe(
      'Test Pack - Simplified Chinese, Pinyin, Hard mode, 64px',
    );
    expect(manifest.modules[0].type).toBe('resources');
    expect(archive['textures/blocks/stone.png']).toBeDefined();
    expect(generated.filename).toBe('Test_Pack-Bedrock-1.21.0.mcpack');
  });

  it('includes custom options in Java and Bedrock pack descriptions', async () => {
    const settings: Settings = {
      ...SETTINGS,
      packName: 'Custom Pack',
      script: 'traditional',
      pronunciation: 'bopomofo',
      keepTextures: true,
      textureSize: 128,
      maxFontSize: 32,
      textOpacity: 0.8,
    };
    const expected =
      'Custom Pack - Traditional Chinese, Bopomofo, 128px, Text opacity 80%, Max font 32px';

    const javaAnalysis = await analyze(standardInstallation('1.21.1'));
    const javaGenerated = await generatePack(javaAnalysis, 'java', settings);
    const javaArchive = parseGeneratedZip(new Uint8Array(await javaGenerated.blob.arrayBuffer()));
    const javaMeta = parseJson(javaArchive['pack.mcmeta']) as {
      pack: { description?: string };
    };
    expect(javaMeta.pack.description).toBe(expected);

    const bedrockAnalysis = await analyze(bedrockInstallation([1, 21, 0]));
    const bedrockGenerated = await generatePack(bedrockAnalysis, 'bedrock', settings);
    const bedrockArchive = parseGeneratedZip(
      new Uint8Array(await bedrockGenerated.blob.arrayBuffer()),
    );
    const bedrockManifest = parseJson(bedrockArchive['manifest.json']) as {
      header: { description?: string };
    };
    expect(bedrockManifest.header.description).toBe(expected);

    const noPronunciation = await generatePack(javaAnalysis, 'java', {
      ...SETTINGS,
      pronunciation: 'none',
    });
    const noPronunciationArchive = parseGeneratedZip(
      new Uint8Array(await noPronunciation.blob.arrayBuffer()),
    );
    const noPronunciationMeta = parseJson(noPronunciationArchive['pack.mcmeta']) as {
      pack: { description?: string };
    };
    expect(noPronunciationMeta.pack.description).toBe(
      'Test Pack - Simplified Chinese, No pronunciation, Hard mode, 64px',
    );
  });

});
