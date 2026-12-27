import { describe, expect, it } from 'vitest';

import {
  bedrockArchiveTextureEntry,
  findTranslation,
  isBedrockBlocksBrarchivePath,
  matchJavaBlockstate,
  matchJavaModel,
  parseBedrockLang,
  parseJavaBlockstate,
  parseJavaBlockstateModels,
  parseJavaModel,
  parseModelTexturePath,
} from './parse';

const BEDROCK_LANG = parseBedrockLang(`
tile.stone.granite.name=花岗岩
tile.stone.graniteSmooth.name=磨制花岗岩
tile.log.oak.name=橡树原木
tile.planks.oak.name=橡木板
tile.leaves.oak.name=橡树叶
tile.leaves.big_oak.name=深色橡树叶
tile.wool.lightBlue.name=淡蓝色羊毛
tile.concrete.lightBlue.name=淡蓝色混凝土
tile.concretePowder.lightBlue.name=淡蓝色混凝土粉末
tile.stained_hardened_clay.lightBlue.name=淡蓝色陶瓦
tile.stained_glass.lightBlue.name=淡蓝色玻璃
tile.stained_glass_pane.lightBlue.name=淡蓝色玻璃板
tile.shulkerBoxLightBlue.name=淡蓝色潜影盒
tile.red_sandstone.default.name=红砂岩
tile.podzol.name=灰化土
tile.mossy_cobblestone.name=青苔圆石
tile.tallgrass.fern.name=蕨
tile.kelp.name=海带
tile.coral_fan.blue_fan.name=管珊瑚扇
tile.coral_fan_dead.blue_fan.name=失活的管珊瑚扇
tile.coral.blue.name=管珊瑚
tile.coral.blue_dead.name=失活的管珊瑚
tile.seaLantern.name=海晶灯
tile.tripWire.name=绊线
tile.crimson_roots.crimsonRoots.name=绯红菌索
tile.fletching_table.name=制箭台
tile.acacia_door.name=金合欢木门
tile.brewing_stand.tooltip=配制药水
item.brewing_stand.name=酿造台
item.angler_pottery_sherd.name=垂钓纹样陶片
item.glow_stick.lightBlue.name=淡蓝色荧光棒
tile.element.h.name=氢
tile.compoundcreator.name=化合物创建器
`);

function bedrockLabel(relativePath: string): string | undefined {
  return findTranslation('bedrock', 'bedrock', relativePath, new Map(), BEDROCK_LANG);
}

describe('Bedrock translation lookup', () => {
  it.each([
    ['stone_granite', '花岗岩'],
    ['stone_granite_smooth', '磨制花岗岩'],
    ['log_oak', '橡树原木'],
    ['log_oak_top', '橡树原木'],
    ['planks_oak', '橡木板'],
    ['leaves_oak', '橡树叶'],
    ['leaves_big_oak', '深色橡树叶'],
    ['wool_colored_light_blue', '淡蓝色羊毛'],
    ['concrete_light_blue', '淡蓝色混凝土'],
    ['concrete_powder_light_blue', '淡蓝色混凝土粉末'],
    ['hardened_clay_stained_light_blue', '淡蓝色陶瓦'],
    ['glass_light_blue', '淡蓝色玻璃'],
    ['glass_pane_top_light_blue', '淡蓝色玻璃板'],
    ['shulker_top_light_blue', '淡蓝色潜影盒'],
    ['red_sandstone_normal', '红砂岩'],
    ['dirt_podzol_side', '灰化土'],
    ['cobblestone_mossy', '青苔圆石'],
    ['fern', '蕨'],
    ['fern_carried', '蕨'],
    ['kelp_top', '海带'],
    ['coral_fan_blue', '管珊瑚扇'],
    ['coral_fan_blue_dead', '失活的管珊瑚扇'],
    ['coral_plant_blue', '管珊瑚'],
    ['coral_plant_blue_dead', '失活的管珊瑚'],
    ['sea_lantern', '海晶灯'],
    ['trip_wire', '绊线'],
    ['crimson_roots', '绯红菌索'],
    ['fletcher_table_top', '制箭台'],
    ['door_acacia_lower', '金合欢木门'],
    ['brewing_stand_base', '酿造台'],
    ['angler_pottery_pattern', '垂钓纹样陶片'],
    ['glow_stick_light_blue', '淡蓝色荧光棒'],
    ['element_001_h', '氢'],
    ['compound_creator_side', '化合物创建器'],
  ])('translates legacy Bedrock texture %s', (relativePath, expected) => {
    expect(bedrockLabel(relativePath)).toBe(expected);
  });
});

describe('Java block model paths', () => {
  it('matches blockstate and model asset paths', () => {
    expect(matchJavaBlockstate('assets/twilightforest/blockstates/bold_stone_pillar.json')).toEqual({
      namespace: 'twilightforest',
      id: 'bold_stone_pillar',
    });
    expect(matchJavaModel('assets/twilightforest/models/block/bold_stone_pillar.json')).toEqual({
      namespace: 'twilightforest',
      relativePath: 'block/bold_stone_pillar',
    });
    expect(matchJavaBlockstate('assets/twilightforest/lang/zh_cn.json')).toBeNull();
    expect(matchJavaModel('assets/twilightforest/textures/block/stone.png')).toBeNull();
  });

  it('collects variant and multipart models from blockstates', () => {
    expect(
      parseJavaBlockstateModels(
        JSON.stringify({
          variants: {
            'axis=x': { model: 'twilightforest:block/bold_stone_pillar_horizontal' },
            'axis=y': [{ model: 'twilightforest:block/bold_stone_pillar' }],
          },
        }),
      ),
    ).toEqual([
      { namespace: 'twilightforest', path: 'block/bold_stone_pillar_horizontal' },
      { namespace: 'twilightforest', path: 'block/bold_stone_pillar' },
    ]);
    expect(
      parseJavaBlockstateModels(
        JSON.stringify({
          multipart: [
            { apply: { model: 'twilightforest:block/a' } },
            { apply: [{ model: 'twilightforest:block/b' }, { model: 'twilightforest:block/a' }] },
          ],
        }),
      ),
    ).toEqual([
      { namespace: 'twilightforest', path: 'block/a' },
      { namespace: 'twilightforest', path: 'block/b' },
    ]);
    expect(parseJavaBlockstateModels('not json')).toEqual([]);
    expect(
      parseJavaBlockstate(
        JSON.stringify({
          multipart: [{ apply: { model: 'twilightforest:block/a' } }],
        }),
      ).multipart,
    ).toBe(true);
    expect(
      parseJavaBlockstate(
        JSON.stringify({
          variants: { '': { model: 'twilightforest:block/a' } },
        }),
      ).multipart,
    ).toBe(false);
  });

  it('parses models and resolves model texture paths', () => {
    expect(
      parseJavaModel(
        JSON.stringify({
          parent: 'minecraft:block/cube_column',
          textures: {
            end: 'twilightforest:block/stone_pillar_end',
            side: '#side',
            ignored: 3,
          },
        }),
      ),
    ).toEqual({
      parent: { namespace: 'minecraft', path: 'block/cube_column' },
      textures: {
        end: 'twilightforest:block/stone_pillar_end',
        side: '#side',
      },
    });
    expect(
      parseJavaModel(
        JSON.stringify({
          loader: 'twilightforest:connected_texture_block',
          render_type: 'minecraft:cutout',
          elements: [
            {
              from: [0, 0, 0],
              to: [16, 8, 16],
              faces: { north: {}, south: {}, east: {}, west: {}, up: {}, down: {} },
            },
          ],
          textures: { all: 'twilightforest:block/example' },
        }),
      ),
    ).toEqual({
      loader: 'twilightforest:connected_texture_block',
      renderType: 'minecraft:cutout',
      textures: { all: 'twilightforest:block/example' },
      elements: [
        {
          from: [0, 0, 0],
          to: [16, 8, 16],
          faces: ['north', 'south', 'east', 'west', 'up', 'down'],
        },
      ],
    });
    expect(parseJavaModel('not json')).toBeNull();
    expect(parseModelTexturePath('twilightforest:block/wood/planks_canopy_0')).toEqual({
      namespace: 'twilightforest',
      relativePath: 'wood/planks_canopy_0',
    });
    expect(parseModelTexturePath('minecraft:blocks/stone')).toEqual({
      namespace: 'minecraft',
      relativePath: 'stone',
    });
    expect(parseModelTexturePath('#side')).toBeNull();
    expect(parseModelTexturePath('minecraft:item/stone')).toBeNull();
  });
});

describe('Bedrock brarchive paths', () => {
  it.each([
    'resource_packs/vanilla/__brarchive/textures/blocks.brarchive',
    'data/resource_packs/vanilla_1.21.90/__brarchive/textures/blocks/deepslate.brarchive',
  ])('accepts %s', (path) => {
    expect(isBedrockBlocksBrarchivePath(path)).toBe(true);
  });

  it.each([
    'assets/minecraft/__brarchive/textures/blocks.brarchive',
    'resource_packs/vanilla/__brarchive/textures/blocks.brarchive.tmp',
    'resource_packs/vanilla/__brarchive/textures/items.brarchive',
  ])('rejects %s', (path) => {
    expect(isBedrockBlocksBrarchivePath(path)).toBe(false);
  });

  it('filters archive entries to PNG and usable TGA block textures', () => {
    expect(bedrockArchiveTextureEntry('stone.png')).toEqual({
      relativePath: 'stone',
      tga: false,
    });
    expect(bedrockArchiveTextureEntry('cactus_side.TGA')).toEqual({
      relativePath: 'cactus_side',
      tga: true,
    });
    expect(bedrockArchiveTextureEntry('stone_mers.png')).toEqual({
      relativePath: 'stone_mers',
      tga: false,
    });
    expect(bedrockArchiveTextureEntry('stone_mers.tga')).toBeNull();
    expect(bedrockArchiveTextureEntry('stone_normal.tga')).toBeNull();
    expect(bedrockArchiveTextureEntry('stone.jpg')).toBeNull();
    expect(bedrockArchiveTextureEntry('../stone.png')).toBeNull();
    expect(bedrockArchiveTextureEntry('nested//stone.png')).toBeNull();
    expect(bedrockArchiveTextureEntry('.png')).toBeNull();
  });
});
