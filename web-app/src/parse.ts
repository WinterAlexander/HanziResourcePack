import type { ChineseScript } from './types';

const JAVA_TEXTURE = /(?:^|\/)assets\/([^/]+)\/textures\/blocks?\/(.+)\.png$/i;
const JAVA_LANG = /(?:^|\/)assets\/([^/]+)\/lang\/zh_(cn|tw)\.(?:json|lang)$/i;
const BEDROCK_TEXTURE = /(?:^|\/)textures\/blocks\/(.+)\.png$/i;
const BEDROCK_LANG = /(?:^|\/)texts\/zh_(cn|tw)\.lang$/i;
const ROOT_VERSION_JSON = /(?:^|\/)version\.json$/i;
const VERSIONS_JSON = /(?:^|\/)versions\/([^/]+)\/[^/]+\.json$/i;
const PRISM_VERSION_JSON = /(?:^|\/)libraries\/com\/mojang\/minecraft\/([^/]+)\/[^/]+\.json$/i;
const VERSIONS_JAR = /(?:^|\/)versions\/([^/]+)\/[^/]+\.jar$/i;
const PRISM_VERSION_JAR = /(?:^|\/)libraries\/com\/mojang\/minecraft\/([^/]+)\/[^/]+\.jar$/i;
const MMC_PACK = /(?:^|\/)mmc-pack\.json$/i;
const ASSET_INDEX = /(?:^|\/)assets\/indexes\/([^/]+)\.json$/i;
const ASSET_OBJECT = /(?:^|\/)assets\/objects\/[0-9a-f]{2}\/([0-9a-f]{40})$/i;

const BLOCK_SUFFIXES = [
  '_top',
  '_side',
  '_bottom',
  '_front',
  '_back',
  '_end',
  '_inner',
  '_outer',
  '_on',
  '_off',
  '_open',
  '_closed',
  '_stage0',
  '_stage1',
  '_stage2',
  '_stage3',
  '_stage4',
  '_stage5',
  '_stage6',
  '_stage7',
];

const PACK_FORMATS: Record<string, number> = {
  '1.6.1': 1,
  '1.6.2': 1,
  '1.6.4': 1,
  '1.7': 1,
  '1.7.2': 1,
  '1.7.4': 1,
  '1.7.5': 1,
  '1.7.6': 1,
  '1.7.7': 1,
  '1.7.8': 1,
  '1.7.9': 1,
  '1.7.10': 1,
  '1.8': 1,
  '1.8.1': 1,
  '1.8.2': 1,
  '1.8.3': 1,
  '1.8.4': 1,
  '1.8.5': 1,
  '1.8.6': 1,
  '1.8.7': 1,
  '1.8.8': 1,
  '1.8.9': 1,
  '1.9': 2,
  '1.9.1': 2,
  '1.9.2': 2,
  '1.9.3': 2,
  '1.9.4': 2,
  '1.10': 2,
  '1.10.1': 2,
  '1.10.2': 2,
  '1.11': 3,
  '1.11.1': 3,
  '1.11.2': 3,
  '1.12': 3,
  '1.12.1': 3,
  '1.12.2': 3,
  '1.13': 4,
  '1.13.1': 4,
  '1.13.2': 4,
  '1.14': 4,
  '1.15': 5,
  '1.16': 5,
  '1.16.1': 5,
  '1.16.2': 6,
  '1.16.3': 6,
  '1.16.4': 6,
  '1.16.5': 6,
  '1.17': 7,
  '1.17.1': 7,
  '1.18': 8,
  '1.18.1': 8,
  '1.18.2': 8,
  '1.19': 9,
  '1.19.1': 9,
  '1.19.2': 9,
  '1.19.3': 12,
  '1.19.4': 13,
  '1.20': 15,
  '1.20.1': 15,
  '1.20.2': 18,
  '1.20.3': 22,
  '1.20.4': 22,
  '1.20.5': 32,
  '1.20.6': 32,
  '1.21': 34,
  '1.21.1': 34,
  '1.21.2': 42,
  '1.21.3': 42,
  '1.21.4': 46,
  '1.21.5': 55,
  '1.21.6': 63,
  '1.21.7': 64,
  '1.21.8': 64,
  '1.21.9': 69,
  '1.21.10': 69,
  '1.21.11': 75,
  '26.1': 84,
  '26.1.1': 84,
  '26.1.2': 84,
  '26.2': 88,
  '26.3': 97,
  '26.4': 104,
  '26.4.1': 104,
};

export function normalizePath(path: string): string {
  return path.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
}

export function extensionOf(path: string): string {
  const base = path.slice(path.lastIndexOf('/') + 1);
  const index = base.lastIndexOf('.');
  return index >= 0 ? base.slice(index).toLowerCase() : '';
}

export function isJavaTexturePath(path: string): boolean {
  return JAVA_TEXTURE.test(path);
}

export function isJavaLangPath(path: string): boolean {
  return JAVA_LANG.test(path);
}

export function isBedrockTexturePath(path: string): boolean {
  return !/(?:^|\/)assets\//i.test(path) && BEDROCK_TEXTURE.test(path);
}

export function isBedrockLangPath(path: string): boolean {
  return BEDROCK_LANG.test(path);
}

export function isRelevantAssetPath(path: string): boolean {
  return isJavaTexturePath(path) || isJavaLangPath(path) || isBedrockTexturePath(path) || isBedrockLangPath(path);
}

export function isVersionJsonPath(path: string): boolean {
  return ROOT_VERSION_JSON.test(path) || VERSIONS_JSON.test(path) || PRISM_VERSION_JSON.test(path);
}

export function isMmcPackPath(path: string): boolean {
  return MMC_PACK.test(path);
}

export function getAssetIndexId(path: string): string | null {
  const match = path.match(ASSET_INDEX);
  return match ? match[1] : null;
}

export function getAssetObjectHash(path: string): string | null {
  const match = path.match(ASSET_OBJECT);
  return match ? match[1].toLowerCase() : null;
}

export function parseAssetIndex(text: string): {
  simplified?: string;
  traditional?: string;
} {
  const result: { simplified?: string; traditional?: string } = {};
  try {
    const parsed = JSON.parse(text.replace(/^\uFEFF/, '')) as {
      objects?: Record<string, { hash?: unknown }>;
    };
    for (const [key, entry] of Object.entries(parsed.objects ?? {})) {
      const match = key.match(/^(?:minecraft\/)?lang\/zh[_-]?(cn|tw)\.(?:json|lang)$/i);
      if (!match || !entry || typeof entry.hash !== 'string') {
        continue;
      }
      const hash = entry.hash.toLowerCase();
      if (!/^[0-9a-f]{40}$/.test(hash)) {
        continue;
      }
      const script = match[1].toLowerCase() === 'tw' ? 'traditional' : 'simplified';
      result[script] = hash;
    }
  } catch {
    return {};
  }
  return result;
}

export function getBaseJarVersion(path: string): string | null {
  const match = path.match(VERSIONS_JAR) ?? path.match(PRISM_VERSION_JAR);
  return match ? match[1] : null;
}

export function getVersionJsonId(path: string): string | null {
  const match = path.match(VERSIONS_JSON) ?? path.match(PRISM_VERSION_JSON);
  return match ? match[1] : null;
}

export function matchJavaTexture(path: string): { namespace: string; relativePath: string } | null {
  const match = path.match(JAVA_TEXTURE);
  if (!match) {
    return null;
  }
  return { namespace: match[1].toLowerCase(), relativePath: match[2] };
}

export function matchJavaLang(path: string): { namespace: string; script: ChineseScript } | null {
  const match = path.match(JAVA_LANG);
  if (!match) {
    return null;
  }
  return {
    namespace: match[1].toLowerCase(),
    script: match[2].toLowerCase() === 'tw' ? 'traditional' : 'simplified',
  };
}

export function matchBedrockLang(path: string): ChineseScript | null {
  const match = path.match(BEDROCK_LANG);
  if (!match) {
    return null;
  }
  return match[1].toLowerCase() === 'tw' ? 'traditional' : 'simplified';
}

export function matchBedrockTexture(path: string): string | null {
  if (/(?:^|\/)assets\//i.test(path)) {
    return null;
  }
  const match = path.match(BEDROCK_TEXTURE);
  return match ? match[1] : null;
}

export function isBedrockManifestPath(path: string): boolean {
  return /(?:^|\/)manifest\.json$/i.test(path);
}

export function parseBedrockMinEngineVersion(text: string): [number, number, number] | undefined {
  try {
    const parsed = JSON.parse(text.replace(/^\uFEFF/, '')) as {
      header?: { min_engine_version?: unknown };
    };
    const raw = parsed.header?.min_engine_version;
    if (!Array.isArray(raw) || raw.length === 0) {
      return undefined;
    }
    const numbers = raw.slice(0, 3).map(numericValue);
    if (numbers.some((value) => value === undefined)) {
      return undefined;
    }
    return [numbers[0] ?? 1, numbers[1] ?? 20, numbers[2] ?? 0];
  } catch {
    return undefined;
  }
}

export function lookupPackFormat(version: string | undefined): number | undefined {
  if (!version) {
    return undefined;
  }
  const clean = version.trim().replace(/^r/i, '');
  if (PACK_FORMATS[clean] !== undefined) {
    return PACK_FORMATS[clean];
  }
  const release = clean.match(/^(\d+\.\d+(?:\.\d+)?)/);
  if (release && PACK_FORMATS[release[1]] !== undefined) {
    return PACK_FORMATS[release[1]];
  }
  return undefined;
}

export function compareVersions(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

export function parseJavaLang(text: string): Map<string, string> {
  const result = new Map<string, string>();
  const clean = text.replace(/^\uFEFF/, '');
  let parsed: unknown;
  try {
    parsed = JSON.parse(clean);
  } catch {
    for (const line of clean.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) {
        continue;
      }
      const separator = trimmed.indexOf('=');
      if (separator <= 0) {
        continue;
      }
      const key = trimmed.slice(0, separator).trim();
      const value = trimmed.slice(separator + 1).replace(/\\n/g, ' ').trim();
      if (key) {
        result.set(key, value);
      }
    }
    return result;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return result;
  }
  for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
    if (typeof value === 'string') {
      result.set(key, value.replace(/\r?\n/g, ' ').trim());
    }
  }
  return result;
}

export function parseBedrockLang(text: string): Map<string, string> {
  const result = new Map<string, string>();
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }
    const separator = line.indexOf('=');
    if (separator <= 0) {
      continue;
    }
    const key = line.slice(0, separator).trim();
    const value = line.slice(separator + 1).replace(/\r?\n/g, ' ').trim();
    if (key) {
      result.set(key, value);
    }
  }
  return result;
}

function numericValue(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return undefined;
}

export function parseVersionJson(text: string): {
  id?: string;
  packFormat?: number;
  assetIndexId?: string;
} {
  try {
    const parsed = JSON.parse(text.replace(/^\uFEFF/, '')) as {
      id?: unknown;
      assetIndex?: { id?: unknown };
      pack_version?: {
        resource?: unknown;
        resource_major?: unknown;
        resource_minor?: unknown;
      };
    };
    const id = typeof parsed.id === 'string' ? parsed.id : undefined;
    const assetIndexId =
      parsed.assetIndex && typeof parsed.assetIndex.id === 'string'
        ? parsed.assetIndex.id
        : undefined;
    const packVersion = parsed.pack_version;
    let packFormat = numericValue(packVersion?.resource_major);
    if (packFormat === undefined) {
      packFormat = numericValue(packVersion?.resource);
    }
    return { id, packFormat, assetIndexId };
  } catch {
    return {};
  }
}

export function parseMmcPack(text: string): string | undefined {
  try {
    const parsed = JSON.parse(text.replace(/^\uFEFF/, '')) as {
      components?: Array<{ uid?: unknown; version?: unknown }>;
    };
    if (!Array.isArray(parsed.components)) {
      return undefined;
    }
    for (const component of parsed.components) {
      if (component && component.uid === 'net.minecraft' && typeof component.version === 'string') {
        return component.version;
      }
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function variantsOf(stem: string): string[] {
  const variants: string[] = [];
  const seen = new Set<string>();
  const add = (value: string) => {
    if (value && !seen.has(value)) {
      seen.add(value);
      variants.push(value);
    }
  };
  const expand = (value: string) => {
    let current = value;
    add(current);
    for (let round = 0; round < 3; round++) {
      let stripped = false;
      for (const suffix of BLOCK_SUFFIXES) {
        if (current.toLowerCase().endsWith(suffix)) {
          current = current.slice(0, -suffix.length);
          if (current) {
            add(current);
            stripped = true;
          }
          break;
        }
      }
      if (!stripped) {
        break;
      }
    }
  };
  const base = stem.includes('/') ? stem.slice(stem.lastIndexOf('/') + 1) : stem;
  expand(base);
  const lower = base.toLowerCase();
  if (lower !== base) {
    expand(lower);
  }
  return variants;
}

export function findTranslation(
  edition: 'java' | 'bedrock',
  namespace: string,
  relativePath: string,
  javaLang: Map<string, Map<string, string>>,
  bedrockLang: Map<string, string>,
): string | undefined {
  const variants = variantsOf(relativePath);
  if (edition === 'java') {
    const ns = namespace.toLowerCase();
    const lang = javaLang.get(ns);
    if (!lang) {
      return undefined;
    }
    const fallbackKeys: string[] = [];
    for (const name of variants) {
      const lowerName = name.toLowerCase();
      const keys = [
        `block.${ns}.${name}`,
        `block.${ns}.${lowerName}`,
        `tile.${ns}.${name}`,
        `tile.${ns}.${lowerName}`,
        `tile.${name}.${name}`,
        `tile.${lowerName}.${lowerName}`,
        `tile.${name}.name`,
        `tile.${lowerName}.name`,
        `tile.${name}.default.name`,
        `tile.${lowerName}.default.name`,
      ];
      const wood = lowerName.match(/^(?:planks|log|leaves|sapling)_(.+)$/);
      if (wood) {
        const kind = lowerName.startsWith('planks')
          ? 'wood'
          : lowerName.startsWith('log')
            ? 'log'
            : lowerName.startsWith('leaves')
              ? 'leaves'
              : 'sapling';
        keys.push(`tile.${kind}.${wood[1]}.name`, `tile.${kind}.${wood[1]}`);
        fallbackKeys.push(`tile.${kind}.name`, `tile.${kind}`);
      }
      if (lowerName.startsWith('crafting_table')) {
        keys.push('tile.workbench.name', 'tile.workbench');
      }
      for (const key of keys) {
        const exact = lang.get(key);
        if (exact) {
          return exact;
        }
      }
    }
    for (const key of fallbackKeys) {
      const exact = lang.get(key);
      if (exact) {
        return exact;
      }
    }
    return undefined;
  }
  for (const name of variants) {
    const exact = bedrockLang.get(`tile.${name}.name`);
    if (exact) {
      return exact;
    }
    const lower = bedrockLang.get(`tile.${name.toLowerCase()}.name`);
    if (lower) {
      return lower;
    }
  }
  return undefined;
}

