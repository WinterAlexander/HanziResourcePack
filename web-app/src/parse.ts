import type { Script } from './types';

const JAVA_TEXTURE = /(?:^|\/)assets\/([^/]+)\/textures\/blocks?\/(.+)\.png$/i;
const JAVA_TEXTURE_META =
  /(?:^|\/)assets\/([^/]+)\/textures\/blocks?\/(.+)\.png\.mcmeta$/i;
const JAVA_CHEST_TEXTURE =
  /(?:^|\/)assets\/([^/]+)\/textures\/entity\/chest\/(.+)\.png$/i;
const JAVA_BED_TEXTURE =
  /(?:^|\/)assets\/([^/]+)\/textures\/entity\/bed\/(.+)\.png$/i;
const JAVA_LANG = /(?:^|\/)assets\/([^/]+)\/lang\/(zh_(?:cn|tw)|ja_jp)\.(?:json|lang)$/i;
const JAVA_BLOCKSTATE = /(?:^|\/)assets\/([^/]+)\/blockstates\/(.+)\.json$/i;
const JAVA_MODEL = /(?:^|\/)assets\/([^/]+)\/models\/(.+)\.json$/i;
const BEDROCK_TEXTURE = /(?:^|\/)textures\/blocks\/(.+)\.png$/i;
const BEDROCK_BLOCKS_BRARCHIVE =
  /(?:^|\/)__brarchive\/textures\/blocks(?:\/[^/]+)*\.brarchive$/i;
const BEDROCK_LANG = /(?:^|\/)texts\/(zh_(?:cn|tw)|ja_jp)\.lang$/i;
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
  '_lit',
  '_empty',
  '_occupied',
  '_honey',
  '_base',
  '_pivot',
  '_round',
  '_horizontal',
  '_vertical',
  '_conditional',
  '_dormant',
  '_active',
  '_inactive',
  '_normal',
  '_stage0',
  '_stage1',
  '_stage2',
  '_stage3',
  '_stage4',
  '_stage5',
  '_stage6',
  '_stage7',
  '_stage_0',
  '_stage_1',
  '_stage_2',
  '_stage_3',
  '_stage_4',
  '_stage_5',
  '_stage_6',
  '_stage_7',
  '_mipmap',
  '_carried',
  '_opaque',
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

export function isJavaBlockstatePath(path: string): boolean {
  return JAVA_BLOCKSTATE.test(path);
}

export function isJavaModelPath(path: string): boolean {
  return JAVA_MODEL.test(path);
}

export function isBedrockTexturePath(path: string): boolean {
  return !/(?:^|\/)assets\//i.test(path) && BEDROCK_TEXTURE.test(path);
}

export function isBedrockLangPath(path: string): boolean {
  return BEDROCK_LANG.test(path);
}

export function isJavaTextureMetaPath(path: string): boolean {
  return JAVA_TEXTURE_META.test(path);
}

export function isJavaChestTexturePath(path: string): boolean {
  return JAVA_CHEST_TEXTURE.test(path);
}

export function isJavaBedTexturePath(path: string): boolean {
  return JAVA_BED_TEXTURE.test(path);
}

export function isRelevantAssetPath(path: string): boolean {
  return (
    isJavaTexturePath(path) ||
    isJavaTextureMetaPath(path) ||
    isJavaChestTexturePath(path) ||
    isJavaBedTexturePath(path) ||
    isJavaLangPath(path) ||
    isJavaBlockstatePath(path) ||
    isJavaModelPath(path) ||
    isBedrockTexturePath(path) ||
    isBedrockLangPath(path)
  );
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

function scriptFromCode(code: string): Script {
  const lower = code.toLowerCase();
  if (lower === 'tw') {
    return 'traditional';
  }
  return lower === 'jp' ? 'japanese' : 'simplified';
}

export function parseAssetIndex(text: string): {
  simplified?: string;
  traditional?: string;
  japanese?: string;
} {
  const result: { simplified?: string; traditional?: string; japanese?: string } = {};
  try {
    const parsed = JSON.parse(text.replace(/^\uFEFF/, '')) as {
      objects?: Record<string, { hash?: unknown }>;
    };
    for (const [key, entry] of Object.entries(parsed.objects ?? {})) {
      const match = key.match(
        /^(?:minecraft\/)?lang\/(?:zh[_-]?(cn|tw)|ja[_-]?(jp))\.(?:json|lang)$/i,
      );
      if (!match || !entry || typeof entry.hash !== 'string') {
        continue;
      }
      const hash = entry.hash.toLowerCase();
      if (!/^[0-9a-f]{40}$/.test(hash)) {
        continue;
      }
      const script = scriptFromCode(match[1] ?? match[2] ?? 'cn');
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

export function matchJavaTextureMeta(
  path: string,
): { namespace: string; relativePath: string } | null {
  const match = path.match(JAVA_TEXTURE_META);
  if (!match) {
    return null;
  }
  return { namespace: match[1].toLowerCase(), relativePath: match[2] };
}

export function matchJavaChestTexture(
  path: string,
): { namespace: string; relativePath: string } | null {
  const match = path.match(JAVA_CHEST_TEXTURE);
  if (!match) {
    return null;
  }
  return { namespace: match[1].toLowerCase(), relativePath: match[2] };
}

export function matchJavaBedTexture(
  path: string,
): { namespace: string; relativePath: string } | null {
  const match = path.match(JAVA_BED_TEXTURE);
  if (!match) {
    return null;
  }
  return { namespace: match[1].toLowerCase(), relativePath: match[2] };
}

export function matchJavaLang(path: string): { namespace: string; script: Script } | null {
  const match = path.match(JAVA_LANG);
  if (!match) {
    return null;
  }
  const code = match[2].toLowerCase();
  return {
    namespace: match[1].toLowerCase(),
    script: scriptFromCode(code.endsWith('tw') ? 'tw' : code.endsWith('jp') ? 'jp' : 'cn'),
  };
}

export function matchJavaBlockstate(
  path: string,
): { namespace: string; id: string } | null {
  const match = path.match(JAVA_BLOCKSTATE);
  if (!match) {
    return null;
  }
  return { namespace: match[1].toLowerCase(), id: match[2] };
}

export function matchJavaModel(
  path: string,
): { namespace: string; relativePath: string } | null {
  const match = path.match(JAVA_MODEL);
  if (!match) {
    return null;
  }
  return { namespace: match[1].toLowerCase(), relativePath: match[2] };
}

export interface ResourceLocation {
  namespace: string;
  path: string;
}

export interface JavaModelElement {
  from: [number, number, number];
  to: [number, number, number];
  faces: string[];
  faceUvs?: Record<string, [number, number, number, number]>;
  faceTextures?: Record<string, string>;
}

export interface JavaModelDefinition {
  parent?: ResourceLocation;
  textures: Record<string, string>;
  elements?: JavaModelElement[];
  loader?: string;
  renderType?: string;
}

export interface JavaBlockstateDefinition {
  models: ResourceLocation[];
  multipart: boolean;
}

export function parseResourceLocation(value: string): ResourceLocation | null {
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  const colon = trimmed.indexOf(':');
  if (colon < 0) {
    return { namespace: 'minecraft', path: trimmed };
  }
  const namespace = trimmed.slice(0, colon).toLowerCase();
  const path = trimmed.slice(colon + 1);
  if (!namespace || !path) {
    return null;
  }
  return { namespace, path };
}

export function parseJavaBlockstate(text: string): JavaBlockstateDefinition {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    return { models: [], multipart: false };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { models: [], multipart: false };
  }
  const models: ResourceLocation[] = [];
  const seen = new Set<string>();
  const addModel = (value: unknown) => {
    if (typeof value !== 'string') {
      return;
    }
    const location = parseResourceLocation(value);
    if (!location) {
      return;
    }
    const key = `${location.namespace}:${location.path}`;
    if (seen.has(key)) {
      return;
    }
    seen.add(key);
    models.push(location);
  };
  const addVariant = (value: unknown) => {
    if (Array.isArray(value)) {
      for (const item of value) {
        addVariant(item);
      }
      return;
    }
    if (!value || typeof value !== 'object') {
      return;
    }
    addModel((value as { model?: unknown }).model);
  };
  const record = parsed as {
    variants?: unknown;
    multipart?: unknown;
  };
  if (record.variants && typeof record.variants === 'object' && !Array.isArray(record.variants)) {
    for (const variant of Object.values(record.variants as Record<string, unknown>)) {
      addVariant(variant);
    }
  }
  const multipart = Array.isArray(record.multipart);
  if (multipart) {
    for (const part of record.multipart as unknown[]) {
      if (part && typeof part === 'object') {
        addVariant((part as { apply?: unknown }).apply);
      }
    }
  }
  return { models, multipart };
}

export function parseJavaBlockstateModels(text: string): ResourceLocation[] {
  return parseJavaBlockstate(text).models;
}

function parseElements(value: unknown): JavaModelElement[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const elements: JavaModelElement[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      continue;
    }
    const record = item as { from?: unknown; to?: unknown; faces?: unknown };
    if (!Array.isArray(record.from) || !Array.isArray(record.to)) {
      continue;
    }
    const from = record.from.slice(0, 3).map(numericValue);
    const to = record.to.slice(0, 3).map(numericValue);
    if (
      from.length < 3 ||
      to.length < 3 ||
      from.some((entry) => entry === undefined) ||
      to.some((entry) => entry === undefined)
    ) {
      continue;
    }
    const faces: string[] = [];
    const faceUvs: Record<string, [number, number, number, number]> = {};
    const faceTextures: Record<string, string> = {};
    if (record.faces && typeof record.faces === 'object' && !Array.isArray(record.faces)) {
      for (const [name, value] of Object.entries(record.faces as Record<string, unknown>)) {
        faces.push(name);
        if (!value || typeof value !== 'object' || Array.isArray(value)) {
          continue;
        }
        const face = value as { uv?: unknown; texture?: unknown };
        if (typeof face.texture === 'string') {
          faceTextures[name] = face.texture;
        }
        if (Array.isArray(face.uv) && face.uv.length >= 4) {
          const uv = face.uv.slice(0, 4).map(numericValue);
          if (uv.every((entry) => entry !== undefined)) {
            faceUvs[name] = [
              uv[0] ?? 0,
              uv[1] ?? 0,
              uv[2] ?? 16,
              uv[3] ?? 16,
            ];
          }
        }
      }
    }
    const element: JavaModelElement = {
      from: [from[0] ?? 0, from[1] ?? 0, from[2] ?? 0],
      to: [to[0] ?? 0, to[1] ?? 0, to[2] ?? 0],
      faces,
    };
    if (Object.keys(faceUvs).length > 0) {
      element.faceUvs = faceUvs;
    }
    if (Object.keys(faceTextures).length > 0) {
      element.faceTextures = faceTextures;
    }
    elements.push(element);
  }
  return elements;
}

export function parseJavaModel(text: string): JavaModelDefinition | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return null;
  }
  const record = parsed as {
    parent?: unknown;
    textures?: unknown;
    elements?: unknown;
    loader?: unknown;
    render_type?: unknown;
  };
  const model: JavaModelDefinition = { textures: {} };
  if (typeof record.parent === 'string') {
    const parent = parseResourceLocation(record.parent);
    if (parent) {
      model.parent = parent;
    }
  }
  if (typeof record.loader === 'string') {
    model.loader = record.loader;
  }
  if (typeof record.render_type === 'string') {
    model.renderType = record.render_type;
  }
  const elements = parseElements(record.elements);
  if (elements !== undefined) {
    model.elements = elements;
  }
  if (
    record.textures &&
    typeof record.textures === 'object' &&
    !Array.isArray(record.textures)
  ) {
    for (const [name, value] of Object.entries(record.textures as Record<string, unknown>)) {
      if (typeof value === 'string') {
        model.textures[name] = value;
      }
    }
  }
  return model;
}

export function parseModelTexturePath(
  value: string,
): { namespace: string; relativePath: string } | null {
  if (value.startsWith('#')) {
    return null;
  }
  const location = parseResourceLocation(value);
  if (!location) {
    return null;
  }
  let path = location.path.replace(/^\/+|\/+$/g, '');
  if (path.startsWith('textures/')) {
    path = path.slice('textures/'.length);
  }
  if (path.startsWith('block/')) {
    path = path.slice('block/'.length);
  } else if (path.startsWith('blocks/')) {
    path = path.slice('blocks/'.length);
  } else {
    return null;
  }
  if (!path) {
    return null;
  }
  return { namespace: location.namespace, relativePath: path };
}

export function matchBedrockLang(path: string): Script | null {
  const match = path.match(BEDROCK_LANG);
  if (!match) {
    return null;
  }
  const code = match[1].toLowerCase();
  return scriptFromCode(code.endsWith('tw') ? 'tw' : code.endsWith('jp') ? 'jp' : 'cn');
}

export function matchBedrockTexture(path: string): string | null {
  if (/(?:^|\/)assets\//i.test(path)) {
    return null;
  }
  const match = path.match(BEDROCK_TEXTURE);
  return match ? match[1] : null;
}

export function isBedrockBlocksBrarchivePath(path: string): boolean {
  return !/(?:^|\/)assets\//i.test(path) && BEDROCK_BLOCKS_BRARCHIVE.test(path);
}

export function bedrockArchiveTextureEntry(
  entryName: string,
): { relativePath: string; tga: boolean } | null {
  const normalized = entryName.replace(/\\/g, '/').replace(/^\/+/, '');
  const match = normalized.match(/\.(png|tga)$/i);
  if (!match) {
    return null;
  }
  const relativePath = normalized.slice(0, -match[0].length);
  if (!relativePath) {
    return null;
  }
  const segments = relativePath.split('/');
  if (segments.some((segment) => !segment || segment === '.' || segment === '..')) {
    return null;
  }
  const tga = match[1].toLowerCase() === 'tga';
  if (tga && /_(?:mers|normal)$/i.test(relativePath)) {
    return null;
  }
  return { relativePath, tga };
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

function camelCase(value: string): string {
  const parts = value.split('_').filter(Boolean);
  return parts
    .map((part, index) => (index === 0 ? part : part[0].toUpperCase() + part.slice(1)))
    .join('');
}

function pascalCase(value: string): string {
  const camel = camelCase(value);
  return camel ? camel[0].toUpperCase() + camel.slice(1) : camel;
}

const FLOWER_KEYS: Record<string, string> = {
  flower_allium: 'tile.red_flower.allium.name',
  flower_blue_orchid: 'tile.red_flower.blueOrchid.name',
  flower_cornflower: 'tile.red_flower.cornflower.name',
  flower_dandelion: 'tile.yellow_flower.dandelion.name',
  flower_houstonia: 'tile.red_flower.houstonia.name',
  flower_lily_of_the_valley: 'tile.red_flower.lilyOfTheValley.name',
  flower_oxeye_daisy: 'tile.red_flower.oxeyeDaisy.name',
  flower_paeonia: 'tile.double_plant.paeonia.name',
  flower_rose: 'tile.red_flower.poppy.name',
  flower_rose_blue: 'tile.red_flower.blueOrchid.name',
  flower_tulip_orange: 'tile.red_flower.tulipOrange.name',
  flower_tulip_pink: 'tile.red_flower.tulipPink.name',
  flower_tulip_red: 'tile.red_flower.tulipRed.name',
  flower_tulip_white: 'tile.red_flower.tulipWhite.name',
  flower_wither_rose: 'tile.wither_rose.name',
};

const EXACT_TILE_ALIASES: Record<string, string[]> = {
  sponge: ['tile.sponge.dry.name'],
  compost: ['tile.composter.name'],
  compost_ready: ['tile.composter.name'],
  brick: ['tile.brick_block.name'],
  border: ['tile.border_block.name'],
  azalea_leaves_flowers: ['tile.azalea_leaves_flowered.name'],
  mushroom_red: ['tile.red_mushroom.name'],
  mushroom_brown: ['tile.brown_mushroom.name'],
  mushroom_block_skin_red: ['tile.red_mushroom_block.name'],
  mushroom_block_skin_brown: ['tile.brown_mushroom_block.name'],
  fern: ['tile.tallgrass.fern.name'],
  carved_pumpkin: ['tile.carved_pumpkin.name'],
  pumpkin_face_off: ['tile.carved_pumpkin.name'],
  pumpkin_face_on: ['tile.lit_pumpkin.name'],
  melon_side: ['tile.melon_block.name'],
  melon_top: ['tile.melon_block.name'],
  repeater_off: ['tile.unpowered_repeater.name'],
  repeater_on: ['tile.powered_repeater.name'],
  comparator_off: ['tile.unpowered_comparator.name'],
  comparator_on: ['tile.powered_comparator.name'],
  sea_lantern: ['tile.seaLantern.name'],
  trip_wire: ['tile.tripWire.name'],
  frogspawn: ['tile.frog_spawn.name'],
  glowing_obsidian: ['tile.glowingobsidian.name'],
  glow_item_frame: ['tile.glow_frame.name', 'item.glow_frame.name'],
  itemframe_background: ['tile.frame.name', 'item.frame.name'],
  redstone_dust_cross: ['tile.redstone_wire.name'],
  redstone_dust_line: ['tile.redstone_wire.name'],
  shulker_top_undyed: ['tile.shulkerBox.name'],
  sapling_roofed_oak: ['tile.sapling.big_oak.name'],
  carried_waterlily: ['tile.waterlily.name'],
  endframe_side: ['tile.end_portal_frame.name'],
  endframe_top: ['tile.end_portal_frame.name'],
  endframe_eye: ['item.ender_eye.name'],
  dried_kelp_side_a: ['tile.dried_kelp_block.name'],
  dried_kelp_side_b: ['tile.dried_kelp_block.name'],
  chain1: ['tile.chain.name'],
  chain2: ['tile.chain.name'],
  copper_chain1: ['tile.copper_chain.name'],
  copper_chain2: ['tile.copper_chain.name'],
  brewing_stand: ['item.brewing_stand.name'],
  brewing_stand_base: ['item.brewing_stand.name'],
  compound_creator: ['tile.compoundcreator.name'],
  element_constructor: ['tile.elementconstructor.name'],
  lab_table: ['tile.labtable.name'],
  material_reducer: ['tile.materialreducer.name'],
  potted_azalea_bush_side: ['tile.azalea.name'],
  potted_azalea_bush_top: ['tile.azalea.name'],
  potted_azalea_bush_plant: ['tile.azalea.name'],
  potted_flowering_azalea_bush_side: ['tile.flowering_azalea.name'],
  potted_flowering_azalea_bush_top: ['tile.flowering_azalea.name'],
  potted_flowering_azalea_bush_plant: ['tile.flowering_azalea.name'],
  stripped_poplar_side_log: ['tile.stripped_poplar_log.name'],
};

function prefixAliasKeys(lower: string): string[] | null {
  const pottery = lower.match(/^(.+)_pottery_pattern$/);
  if (pottery) {
    return [`item.${pottery[1]}_pottery_sherd.name`];
  }
  if (lower.startsWith('compound_creator')) {
    return ['tile.compoundcreator.name'];
  }
  if (lower.startsWith('element_constructor')) {
    return ['tile.elementconstructor.name'];
  }
  if (lower.startsWith('lab_table')) {
    return ['tile.labtable.name'];
  }
  if (lower.startsWith('material_reducer')) {
    return ['tile.materialreducer.name'];
  }
  if (lower.startsWith('fletcher_table')) {
    return ['tile.fletching_table.name'];
  }
  if (lower.startsWith('brewing_stand')) {
    return ['item.brewing_stand.name'];
  }
  if (lower.startsWith('crimson_roots')) {
    return ['tile.crimson_roots.crimsonRoots.name'];
  }
  if (lower.startsWith('warped_roots')) {
    return ['tile.warped_roots.warpedRoots.name'];
  }
  if (lower.startsWith('small_dripleaf_stem')) {
    return ['tile.small_dripleaf_block.name'];
  }
  if (lower.startsWith('eyeblossom')) {
    return lower.includes('dormant')
      ? ['tile.closed_eyeblossom.name']
      : ['tile.open_eyeblossom.name'];
  }
  if (lower.startsWith('potted_flowering_azalea_bush')) {
    return ['tile.flowering_azalea.name'];
  }
  if (lower.startsWith('potted_azalea_bush')) {
    return ['tile.azalea.name'];
  }
  const element = lower.match(/^element_\d+_([a-z]+)$/);
  if (element) {
    return [`tile.element.${element[1]}.name`];
  }
  const glowStick = lower.match(/^glow_stick_(.+)$/);
  if (glowStick) {
    return [`item.glow_stick.${camelCase(glowStick[1])}.name`];
  }
  const coralFan = lower.match(/^coral_fan_([a-z]+)(_dead)?$/);
  if (coralFan) {
    const group = coralFan[2] ? 'coral_fan_dead' : 'coral_fan';
    return [`tile.${group}.${coralFan[1]}_fan.name`];
  }
  const coralPlant = lower.match(/^coral_plant_([a-z]+)(_dead)?$/);
  if (coralPlant) {
    const suffix = coralPlant[2] ?? '';
    return [`tile.coral.${coralPlant[1]}${suffix}.name`];
  }
  const legacyDoor = lower.match(/^door_(acacia|birch|dark_oak|jungle|spruce)_(?:lower|upper)$/);
  if (legacyDoor) {
    return [`tile.${legacyDoor[1]}_door.name`];
  }
  return null;
}

function bedrockAliasKeys(lower: string): string[] {
  if (EXACT_TILE_ALIASES[lower]) {
    return EXACT_TILE_ALIASES[lower];
  }
  if (FLOWER_KEYS[lower]) {
    return [FLOWER_KEYS[lower]];
  }
  const prefixKeys = prefixAliasKeys(lower);
  if (prefixKeys) {
    return prefixKeys;
  }
  if (/^rail_(?:normal|golden|detector|activator)(?:_|$)/.test(lower)) {
    if (lower.startsWith('rail_normal')) {
      return ['tile.rail.name'];
    }
    if (lower.startsWith('rail_golden')) {
      return ['tile.golden_rail.name'];
    }
    if (lower.startsWith('rail_detector')) {
      return ['tile.detector_rail.name'];
    }
    return ['tile.activator_rail.name'];
  }
  if (/^(?:door_wood|wood_door)/.test(lower)) {
    return ['tile.wooden_door.name'];
  }
  if (/^(?:door_iron|iron_door)/.test(lower)) {
    return ['tile.iron_door.name'];
  }
  if (/^wheat(?:_|$)/.test(lower)) {
    return ['tile.wheat.name'];
  }
  if (/^carrots(?:_|$)/.test(lower)) {
    return ['tile.carrots.name'];
  }
  if (/^potatoes(?:_|$)/.test(lower)) {
    return ['tile.potatoes.name'];
  }
  if (/^beetroots(?:_|$)/.test(lower)) {
    return ['tile.beetroot.name'];
  }
  if (/^nether_wart_stage_/.test(lower)) {
    return ['tile.nether_wart.name'];
  }
  if (/^torchflower_crop(?:_|$)/.test(lower)) {
    return ['tile.torchflower_crop.name'];
  }
  if (/^pitcher_crop(?:_|$)/.test(lower)) {
    return ['tile.pitcher_crop.name'];
  }
  if (/^melon_stem(?:_|$)/.test(lower)) {
    return ['tile.melon_stem.name'];
  }
  if (/^pumpkin_stem(?:_|$)/.test(lower)) {
    return ['tile.pumpkin_stem.name'];
  }
  if (/^kelp(?:_|$)/.test(lower)) {
    return ['tile.kelp.name'];
  }
  if (/^seagrass_/.test(lower)) {
    return ['tile.seagrass.seagrass.name'];
  }
  if (/^stonecutter2(?:_|$)/.test(lower)) {
    return ['tile.stonecutter.name'];
  }
  if (/^purpur_pillar(?:_|$)/.test(lower)) {
    return ['tile.purpur_block.lines.name'];
  }
  return [];
}

function findBedrockTranslation(
  bedrockLang: Map<string, string>,
  variants: string[],
): string | undefined {
  const lookup = (keys: Iterable<string>): string | undefined => {
    for (const key of keys) {
      const value = bedrockLang.get(key);
      if (value) {
        return value;
      }
    }
    return undefined;
  };

  const fallbackKeys: string[] = [];
  for (const name of variants) {
    const lower = name.toLowerCase();
    const direct = lookup([
      `tile.${name}.name`,
      `tile.${lower}.name`,
      `tile.${lower}.${lower}.name`,
      `tile.${lower}.default.name`,
      `tile.${lower}_block.name`,
    ]);
    if (direct) {
      return direct;
    }

    const alias = lookup(bedrockAliasKeys(lower));
    if (alias) {
      return alias;
    }

    const wool = lower.match(/^wool_colored_(.+)$/);
    if (wool) {
      const color = wool[1];
      const found = lookup([
        `tile.wool.${camelCase(color)}.name`,
        `tile.wool.${color}.name`,
      ]);
      if (found) {
        return found;
      }
    }

    const concretePowder = lower.match(/^concrete_powder_(.+)$/);
    if (concretePowder) {
      const color = concretePowder[1];
      const found = lookup([
        `tile.concretePowder.${camelCase(color)}.name`,
        `tile.concretePowder.${color}.name`,
      ]);
      if (found) {
        return found;
      }
    }

    const stainedClay = lower.match(/^hardened_clay_stained_(.+)$/);
    if (stainedClay) {
      const color = stainedClay[1];
      const found = lookup([
        `tile.stained_hardened_clay.${camelCase(color)}.name`,
        `tile.stained_hardened_clay.${color}.name`,
      ]);
      if (found) {
        return found;
      }
    }

    const glassPane = lower.match(/^glass_pane_top_(.+)$/);
    if (glassPane) {
      const color = glassPane[1];
      const found = lookup([
        `tile.stained_glass_pane.${color}.name`,
        `tile.stained_glass_pane.${camelCase(color)}.name`,
      ]);
      if (found) {
        return found;
      }
    }

    const stainedGlass = lower.match(/^glass_(.+)$/);
    if (stainedGlass && stainedGlass[1] !== 'pane') {
      const color = stainedGlass[1];
      const found = lookup([
        `tile.stained_glass.${color}.name`,
        `tile.stained_glass.${camelCase(color)}.name`,
      ]);
      if (found) {
        return found;
      }
    }

    const shulker = lower.match(/^shulker_top_(.+)$/);
    if (shulker) {
      const color = shulker[1];
      const found = lookup([
        `tile.shulkerBox${pascalCase(color)}.name`,
        `tile.shulkerBox.${camelCase(color)}.name`,
      ]);
      if (found) {
        return found;
      }
    }

    if (lower === 'dirt_podzol') {
      const found = lookup(['tile.podzol.name']);
      if (found) {
        return found;
      }
    }

    if (lower.endsWith('_mossy')) {
      const found = lookup([`tile.mossy_${lower.slice(0, -'_mossy'.length)}.name`]);
      if (found) {
        return found;
      }
    }

    const parts = lower.split('_');
    for (let split = 1; split < parts.length; split++) {
      const group = parts.slice(0, split).join('_');
      const remainder = parts.slice(split).join('_');
      const groups = group === camelCase(group) ? [group] : [group, camelCase(group)];
      const remainderVariants = new Set([
        remainder,
        camelCase(remainder),
        pascalCase(remainder),
      ]);
      if (remainder === 'normal') {
        remainderVariants.add('default');
      }
      if (remainder === 'carved') {
        remainderVariants.add('chiseled');
      }
      const keys: string[] = [];
      const reversedKeys: string[] = [];
      const reverseGroups = remainder === camelCase(remainder) ? [remainder] : [remainder, camelCase(remainder)];
      const reverseVariants = new Set([group, camelCase(group), pascalCase(group)]);
      for (const groupName of groups) {
        for (const variant of remainderVariants) {
          keys.push(`tile.${groupName}.${variant}.name`);
        }
        fallbackKeys.push(`tile.${groupName}.name`);
      }
      for (const groupName of reverseGroups) {
        for (const variant of reverseVariants) {
          reversedKeys.push(`tile.${groupName}.${variant}.name`);
        }
      }
      const found = lookup(keys) ?? lookup(reversedKeys);
      if (found) {
        return found;
      }
    }
  }

  return lookup(fallbackKeys);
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
  return findBedrockTranslation(bedrockLang, variants);
}

