import { parseBrarchiveDirectory, readBrarchiveEntry } from './brarchive';
import { decodeTgaToPng, decodeTgaToPngWithTintMask } from './tga';
import { ZipArchive, type ZipEntry } from './zip';
import * as parse from './parse';
import type {
  AnalysisProgress,
  AnalysisResult,
  BedrockVersionInfo,
  BlockEntry,
  Script,
  EditionAnalysis,
  JavaVersionInfo,
  ResourcePackTranslationInfo,
  SourceFile,
  TextureTintMask,
  TranslationConflict,
  TranslationResolution,
  JavaModelOverride,
  JavaBlockstateOverride,
  JavaTextureCopy,
} from './types';
import type { JavaModelDefinition, JavaModelElement, ResourceLocation } from './parse';

type ProgressFn = (progress: AnalysisProgress) => void;

interface TextureRecord {
  namespace: string;
  relativePath: string;
  bytes: Uint8Array;
  priority: number;
  tintMask?: TextureTintMask;
}

interface BedrockLangRecord {
  value: string;
  priority: number;
}

interface JavaBlockstateRecord {
  namespace: string;
  id: string;
  models: ResourceLocation[];
  multipart: boolean;
  source: string;
}

interface JavaBlockReference {
  namespace: string;
  id: string;
}

type JavaModelClass = 'full' | 'partial' | 'thin' | 'empty';

interface JavaModelUsage {
  location: ResourceLocation;
  modelClass: JavaModelClass;
  textureKeys: Set<string>;
  multipart: boolean;
  pane: boolean;
  renderType?: string;
}

interface JavaTextureUsage {
  modelKeys: Set<string>;
  classes: Set<JavaModelClass>;
}

interface JavaFaceSample {
  area: number;
  uv: [number, number, number, number];
}

interface JavaTexturePadding {
  horizontal: number;
  vertical: number;
}

interface JavaAssetIndex {
  textureBlocks: Map<string, JavaBlockReference[]>;
  textureUsages: Map<string, JavaTextureUsage>;
  modelUsages: Map<string, JavaModelUsage>;
  texturePadding: Map<string, JavaTexturePadding>;
}

interface JavaTextureRenderMode {
  padding: boolean;
  skip: boolean;
}

interface Context {
  javaTextures: Map<string, TextureRecord>;
  javaChestTextures: Map<string, TextureRecord>;
  javaBedTextures: Map<string, TextureRecord>;
  javaTextureMeta: Map<string, Uint8Array>;
  javaModels: Map<string, JavaModelDefinition>;
  javaModelSources: Map<string, string>;
  javaBlockstates: Map<string, JavaBlockstateRecord>;
  javaAssetIndex?: JavaAssetIndex;
  javaLang: Map<string, Map<string, string>>;
  javaLangTw: Map<string, Map<string, string>>;
  javaLangJa: Map<string, Map<string, string>>;
  bedrockTextures: Map<string, TextureRecord>;
  bedrockLang: Map<string, BedrockLangRecord>;
  bedrockLangTw: Map<string, BedrockLangRecord>;
  bedrockLangJa: Map<string, BedrockLangRecord>;
  bedrockLangFiles: number;
  versionFormats: Map<string, number>;
  versionAssetIndexes: Map<string, string>;
  detectedVersions: Set<string>;
  availableVersions: Set<string>;
  preferredVersions: Set<string>;
  preferredVersionOverride?: string;
  javaBaseProcessed: boolean;
  javaVersionId?: string;
  packFormat?: number;
  bedrockMinEngineVersion?: [number, number, number];
  bedrockMinEnginePriority?: number;
  warnings: string[];
}

interface BaseCandidate {
  versionId: string;
  source: SourceFile;
}

interface BedrockVersionGroup {
  id: string;
  minEngineVersion?: [number, number, number];
  minEnginePriority?: number;
}

interface BedrockVersionCandidate {
  id: string;
  version: [number, number, number];
}

const DEFAULT_BEDROCK_GROUP = '@root';

interface ProcessOptions {
  baseVersionHint?: string;
  depth?: number;
}

interface JavaLangOverrides {
  simplified: Map<string, Map<string, string>>;
  traditional: Map<string, Map<string, string>>;
  japanese: Map<string, Map<string, string>>;
}

interface ResourcePackRecord {
  id: string;
  name: string;
  simplified: Map<string, Map<string, string>>;
  traditional: Map<string, Map<string, string>>;
  japanese: Map<string, Map<string, string>>;
}

interface TranslationState {
  ctx: Context;
  resourcePacks: ResourcePackRecord[];
  hasJavaData: boolean;
}

const translationStates = new WeakMap<AnalysisResult, TranslationState>();

function abortError(): Error {
  const error = new Error('Aborted');
  error.name = 'AbortError';
  return error;
}

function basename(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1);
}

function archiveDisplayName(path: string): string {
  const parts = path.split('/');
  if (parts.length <= 2) {
    return path;
  }
  return parts.slice(-2).join('/');
}

function isIgnoredFolderPath(path: string): boolean {
  const lower = path.toLowerCase();
  if (/(?:^|\/)(?:\.git|node_modules|cache|metacache|java|logs|shaderpacks|resourcepacks)\//.test(lower)) {
    return true;
  }
  if (/(?:^|\/)libraries\//.test(lower) && !/(?:^|\/)libraries\/com\/mojang\/minecraft\//.test(lower)) {
    return true;
  }
  return false;
}

function isIgnoredNestedArchive(path: string): boolean {
  const lower = path.toLowerCase();
  if (/(?:^|\/)(?:\.git|node_modules|cache|metacache|java|logs|shaderpacks|resourcepacks)\//.test(lower)) {
    return true;
  }
  if (/(?:^|\/)libraries\//.test(lower) && !/(?:^|\/)libraries\/com\/mojang\/minecraft\//.test(lower)) {
    return true;
  }
  return false;
}

function recordVersionMetadata(
  ctx: Context,
  id: string | undefined,
  info: { packFormat?: number; assetIndexId?: string },
): void {
  if (!id) {
    return;
  }
  ctx.detectedVersions.add(id);
  if (info.packFormat !== undefined) {
    ctx.versionFormats.set(id, info.packFormat);
  }
  if (info.assetIndexId) {
    ctx.versionAssetIndexes.set(id, info.assetIndexId);
  }
}

function selectAssetTranslation(
  ctx: Context,
  candidates: Array<{ id: string; hash: string }>,
  hasObject: (hash: string) => boolean,
): string | undefined {
  const withObject = candidates.filter((candidate) => hasObject(candidate.hash));
  if (withObject.length === 0) {
    return undefined;
  }
  const desired = ctx.javaVersionId ?? desiredVersionOf(ctx);
  if (desired) {
    const assetIndex = ctx.versionAssetIndexes.get(desired);
    if (assetIndex) {
      const matching = withObject.find((candidate) => candidate.id === assetIndex);
      if (matching) {
        return matching.hash;
      }
    }
  }
  withObject.sort((a, b) => parse.compareVersions(b.id, a.id));
  return withObject[0].hash;
}

function isArchiveExtension(ext: string): boolean {
  return ext === '.jar' || ext === '.zip';
}

function vanillaVersionPriority(path: string): number | undefined {
  const match = path.match(/(?:^|\/)vanilla_(\d+(?:\.\d+)+)(?:\.(?:zip|mcpack))?(?=\/|$)/i);
  if (!match) {
    return undefined;
  }
  const parts = match[1].split('.').map((part) => Number(part));
  const major = parts[0] ?? 0;
  const minor = parts[1] ?? 0;
  const patch = parts[2] ?? 0;
  return -(major * 1_000_000 + minor * 1_000 + patch);
}

function bedrockPriority(path: string, fromFolder: boolean): number {
  const lower = path.toLowerCase();
  const versionPriority = vanillaVersionPriority(lower);
  if (versionPriority !== undefined) {
    return versionPriority;
  }
  if (/(?:^|\/)vanilla(?:\/|\.)/.test(lower)) {
    return 0;
  }
  if (/(?:^|\/)resource_packs\//.test(lower)) {
    return 1;
  }
  return fromFolder ? 1 : 0;
}

function compareBedrockSources(a: SourceFile, b: SourceFile): number {
  const pathA = parse.normalizePath(a.path || a.file.name);
  const pathB = parse.normalizePath(b.path || b.file.name);
  const priorityCompare =
    bedrockPriority(pathA, a.fromFolder) - bedrockPriority(pathB, b.fromFolder);
  return priorityCompare !== 0 ? priorityCompare : pathA.localeCompare(pathB);
}

function preferredVersionOf(ctx: Context): string | undefined {
  if (ctx.preferredVersions.size === 1) {
    return [...ctx.preferredVersions][0];
  }
  return undefined;
}

function desiredVersionOf(ctx: Context): string | undefined {
  return ctx.preferredVersionOverride ?? preferredVersionOf(ctx);
}

function isSnapshotVersion(version: string): boolean {
  return /snapshot|pre|rc/i.test(version) || /^\d{2}w\d{2}/i.test(version);
}

function compareVersionCandidates(a: string, b: string): number {
  const releaseA = isSnapshotVersion(a) ? 0 : 1;
  const releaseB = isSnapshotVersion(b) ? 0 : 1;
  if (releaseA !== releaseB) {
    return releaseB - releaseA;
  }
  return parse.compareVersions(b, a);
}

function decodeText(bytes: Uint8Array): string {
  return new TextDecoder('utf-8').decode(bytes);
}

function isOwnGeneratedResourcePack(name: string): boolean {
  return (
    /^hanziresourcepack-java(?:-[a-z0-9._-]+)?\.zip$/i.test(name) ||
    /^hanziresourcepack-bedrock(?:-[a-z0-9._-]+)?\.mcpack$/i.test(name)
  );
}

function matchResourcePackZipPath(
  path: string,
): { id: string; name: string } | null {
  const match = path.match(/(?:^|\/)resourcepacks\/([^/]+\.zip)$/i);
  if (!match) {
    return null;
  }
  return { id: parse.normalizePath(path).toLowerCase(), name: match[1] };
}

function matchResourcePackLanguagePath(path: string): {
  id: string;
  name: string;
  namespace: string;
  script: Script;
} | null {
  const match = path.match(
    /(?:^|\/)resourcepacks\/([^/]+)\/assets\/([^/]+)\/lang\/(zh_(?:cn|tw)|ja_jp)\.json$/i,
  );
  if (!match) {
    return null;
  }
  const lower = path.toLowerCase();
  const assetsIndex = lower.lastIndexOf('/assets/');
  if (assetsIndex < 0) {
    return null;
  }
  const code = match[3].toLowerCase();
  return {
    id: parse.normalizePath(path.slice(0, assetsIndex)).toLowerCase(),
    name: match[1],
    namespace: match[2].toLowerCase(),
    script: code.endsWith('tw') ? 'traditional' : code.endsWith('jp') ? 'japanese' : 'simplified',
  };
}

function mergePackLanguage(
  target: Map<string, Map<string, string>>,
  namespace: string,
  incoming: Map<string, string>,
): void {
  let lang = target.get(namespace);
  if (!lang) {
    lang = new Map();
    target.set(namespace, lang);
  }
  for (const [key, value] of incoming) {
    lang.set(key, value);
  }
}

function mergeJavaLang(target: Map<string, Map<string, string>>, namespace: string, incoming: Map<string, string>): void {
  let lang = target.get(namespace);
  if (!lang) {
    lang = new Map();
    target.set(namespace, lang);
  }
  for (const [key, value] of incoming) {
    if (!lang.has(key)) {
      lang.set(key, value);
    }
  }
}

function storeJavaTexture(ctx: Context, namespace: string, relativePath: string, bytes: Uint8Array): void {
  const key = `${namespace}:${relativePath}`;
  if (!ctx.javaTextures.has(key)) {
    ctx.javaTextures.set(key, { namespace, relativePath, bytes, priority: 0 });
  }
}

function storeJavaChestTexture(
  ctx: Context,
  namespace: string,
  relativePath: string,
  bytes: Uint8Array,
): void {
  const key = `${namespace}:${relativePath}`;
  if (!ctx.javaChestTextures.has(key)) {
    ctx.javaChestTextures.set(key, { namespace, relativePath, bytes, priority: 0 });
  }
}

function storeJavaBedTexture(
  ctx: Context,
  namespace: string,
  relativePath: string,
  bytes: Uint8Array,
): void {
  const key = `${namespace}:${relativePath}`;
  if (!ctx.javaBedTextures.has(key)) {
    ctx.javaBedTextures.set(key, { namespace, relativePath, bytes, priority: 0 });
  }
}

function storeJavaModel(
  ctx: Context,
  namespace: string,
  relativePath: string,
  model: JavaModelDefinition,
  source: string,
): void {
  const key = `${namespace}:${relativePath}`;
  if (!ctx.javaModels.has(key)) {
    ctx.javaModels.set(key, model);
    ctx.javaModelSources.set(key, source);
  }
}

function storeJavaBlockstate(
  ctx: Context,
  namespace: string,
  id: string,
  models: ResourceLocation[],
  multipart: boolean,
  source: string,
): void {
  const key = `${namespace}:${id}`;
  if (!ctx.javaBlockstates.has(key)) {
    ctx.javaBlockstates.set(key, { namespace, id, models, multipart, source });
  }
}

function storeBedrockTexture(
  ctx: Context,
  relativePath: string,
  bytes: Uint8Array,
  priority: number,
  tintMask?: TextureTintMask,
): void {
  const existing = ctx.bedrockTextures.get(relativePath);
  if (!existing || priority < existing.priority) {
    ctx.bedrockTextures.set(relativePath, {
      namespace: 'bedrock',
      relativePath,
      bytes,
      priority,
      tintMask,
    });
  }
}

function recordBedrockManifest(ctx: Context, text: string, priority: number): void {
  const version = parse.parseBedrockMinEngineVersion(text);
  if (!version) {
    return;
  }
  if (
    ctx.bedrockMinEngineVersion === undefined ||
    priority < (ctx.bedrockMinEnginePriority ?? Infinity)
  ) {
    ctx.bedrockMinEngineVersion = version;
    ctx.bedrockMinEnginePriority = priority;
  }
}

function bedrockGroupKey(path: string): string {
  const normalized = parse.normalizePath(path).toLowerCase();
  if (normalized === 'resource_packs' || normalized.startsWith('resource_packs/')) {
    return 'resource_packs';
  }
  const marker = '/resource_packs/';
  const index = normalized.indexOf(marker);
  if (index >= 0) {
    return normalized.slice(0, index + '/resource_packs'.length);
  }
  return DEFAULT_BEDROCK_GROUP;
}

function isBedrockBehaviorPackPath(path: string): boolean {
  return /(?:^|\/)behavior_packs(?:\/|$)/i.test(path);
}

function compareVersionTuplesDescending(
  a: [number, number, number],
  b: [number, number, number],
): number {
  return b[0] - a[0] || b[1] - a[1] || b[2] - a[2];
}

function recordBedrockGroupManifest(
  group: BedrockVersionGroup,
  text: string,
  priority: number,
): void {
  const version = parse.parseBedrockMinEngineVersion(text);
  if (!version) {
    return;
  }
  if (
    group.minEngineVersion === undefined ||
    priority < (group.minEnginePriority ?? Infinity)
  ) {
    group.minEngineVersion = version;
    group.minEnginePriority = priority;
  }
}

function mergeBedrockLang(
  target: Map<string, BedrockLangRecord>,
  incoming: Map<string, string>,
  priority: number,
): void {
  for (const [key, value] of incoming) {
    const existing = target.get(key);
    if (!existing || priority < existing.priority) {
      target.set(key, { value, priority });
    }
  }
}

function isPngBytes(bytes: Uint8Array): boolean {
  return (
    bytes.byteLength >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  );
}

function processBedrockBlocksBrarchiveBytes(
  bytes: Uint8Array,
  priority: number,
  ctx: Context,
  shouldCancel: () => boolean,
): boolean {
  const directory = parseBrarchiveDirectory(bytes);
  if (!directory) {
    return false;
  }
  for (const entry of directory.entries) {
    if (shouldCancel()) {
      throw abortError();
    }
    const textureEntry = parse.bedrockArchiveTextureEntry(entry.name);
    if (!textureEntry) {
      continue;
    }
    const { relativePath, tga } = textureEntry;
    const existing = ctx.bedrockTextures.get(relativePath);
    if (existing && priority >= existing.priority) {
      continue;
    }
    const raw = readBrarchiveEntry(bytes, directory, entry);
    if (!raw) {
      continue;
    }
    let data: Uint8Array | null;
    let tintMask: TextureTintMask | undefined;
    if (tga) {
      const baseName = relativePath.slice(relativePath.lastIndexOf('/') + 1).toLowerCase();
      if (baseName === 'grass_side' || baseName === 'grass_side_snowed') {
        const decoded = decodeTgaToPngWithTintMask(raw);
        data = decoded?.png ?? null;
        tintMask = decoded?.tintMask;
      } else {
        data = decodeTgaToPng(raw);
      }
    } else {
      data = isPngBytes(raw) ? raw : null;
    }
    if (!data) {
      continue;
    }
    storeBedrockTexture(ctx, relativePath, data, priority, tintMask);
  }
  return true;
}

function javaLangFor(ctx: Context, script: Script) {
  if (script === 'traditional') {
    return ctx.javaLangTw;
  }
  return script === 'japanese' ? ctx.javaLangJa : ctx.javaLang;
}

function bedrockLangFor(ctx: Context, script: Script) {
  if (script === 'traditional') {
    return ctx.bedrockLangTw;
  }
  return script === 'japanese' ? ctx.bedrockLangJa : ctx.bedrockLang;
}

async function processNestedArchive(
  zip: ZipArchive,
  item: { entry: ZipEntry; path: string; isBase: boolean },
  archivePath: string,
  ctx: Context,
  options: ProcessOptions,
  progress: ProgressFn,
  shouldCancel: () => boolean,
): Promise<void> {
  if (shouldCancel()) {
    throw abortError();
  }
  const bytes = zip.read(item.entry);
  const versionHint = item.isBase ? parse.getBaseJarVersion(item.path) ?? undefined : undefined;
  await processArchive(
    bytes,
    `${archivePath}/${item.path}`,
    ctx,
    { baseVersionHint: versionHint, depth: (options.depth ?? 0) + 1 },
    progress,
    shouldCancel,
  );
}

async function processArchive(
  bytes: Uint8Array,
  archivePath: string,
  ctx: Context,
  options: ProcessOptions,
  progress: ProgressFn,
  shouldCancel: () => boolean,
): Promise<void> {
  const depth = options.depth ?? 0;
  if (depth > 4) {
    return;
  }
  if (shouldCancel()) {
    throw abortError();
  }
  progress({ message: `Reading ${archiveDisplayName(archivePath)}` });

  const zip = new ZipArchive(bytes);
  const entries = zip.entries.filter((entry) => !entry.isDirectory);
  const isJavaJar = parse.extensionOf(archivePath) === '.jar';

  const rootVersionEntry = entries.find((entry) => entry.path === 'version.json');
  let isBaseJar = false;
  let versionId = options.baseVersionHint;
  let embeddedPackFormat: number | undefined;

  if (rootVersionEntry) {
    const parsed = parse.parseVersionJson(decodeText(zip.read(rootVersionEntry)));
    isBaseJar = true;
    versionId = parsed.id ?? versionId;
    embeddedPackFormat = parsed.packFormat;
    if (parsed.assetIndexId && versionId) {
      ctx.versionAssetIndexes.set(versionId, parsed.assetIndexId);
    }
  } else if (options.baseVersionHint) {
    isBaseJar = true;
  }

  if (isBaseJar) {
    if (versionId) {
      ctx.availableVersions.add(versionId);
    }
    if (ctx.javaBaseProcessed) {
      return;
    }
    ctx.javaBaseProcessed = true;
    if (versionId) {
      ctx.javaVersionId = versionId;
      ctx.detectedVersions.add(versionId);
    }
    const knownFormat =
      embeddedPackFormat ??
      parse.lookupPackFormat(versionId) ??
      (versionId ? ctx.versionFormats.get(versionId) : undefined);
    if (knownFormat !== undefined) {
      ctx.packFormat = knownFormat;
    }
  }

  for (const entry of entries) {
    if (parse.isMmcPackPath(entry.path)) {
      const preferred = parse.parseMmcPack(decodeText(zip.read(entry)));
      if (preferred) {
        ctx.preferredVersions.add(preferred);
      }
    }
  }

  const nested: Array<{ entry: ZipEntry; path: string; isBase: boolean }> = [];
  const assetEntries: ZipEntry[] = [];
  const assetIndexEntries: Array<{ id: string; entry: ZipEntry }> = [];
  const assetObjectEntries = new Map<string, ZipEntry>();

  for (const entry of entries) {
    if (!isJavaJar && parse.isBedrockManifestPath(entry.path)) {
      const path = `${archivePath}/${entry.path}`;
      recordBedrockManifest(ctx, decodeText(zip.read(entry)), bedrockPriority(path, false));
      continue;
    }
    const javaBlockstate = parse.matchJavaBlockstate(entry.path);
    if (javaBlockstate) {
      const key = `${javaBlockstate.namespace}:${javaBlockstate.id}`;
      if (!ctx.javaBlockstates.has(key)) {
        const source = decodeText(zip.read(entry));
        const definition = parse.parseJavaBlockstate(source);
        if (definition.models.length > 0) {
          storeJavaBlockstate(
            ctx,
            javaBlockstate.namespace,
            javaBlockstate.id,
            definition.models,
            definition.multipart,
            source,
          );
        }
      }
      continue;
    }
    const javaModel = parse.matchJavaModel(entry.path);
    if (javaModel) {
      const key = `${javaModel.namespace}:${javaModel.relativePath}`;
      if (!ctx.javaModels.has(key)) {
        const source = decodeText(zip.read(entry));
        const model = parse.parseJavaModel(source);
        if (model) {
          storeJavaModel(ctx, javaModel.namespace, javaModel.relativePath, model, source);
        }
      }
      continue;
    }
    if (parse.isRelevantAssetPath(entry.path)) {
      assetEntries.push(entry);
      continue;
    }
    const assetIndexId = parse.getAssetIndexId(entry.path);
    if (assetIndexId) {
      assetIndexEntries.push({ id: assetIndexId, entry });
      continue;
    }
    const objectHash = parse.getAssetObjectHash(entry.path);
    if (objectHash) {
      if (!assetObjectEntries.has(objectHash)) {
        assetObjectEntries.set(objectHash, entry);
      }
      continue;
    }
    if (parse.isVersionJsonPath(entry.path)) {
      if (entry.path !== 'version.json') {
        try {
          const info = parse.parseVersionJson(decodeText(zip.read(entry)));
          const id = info.id ?? parse.getVersionJsonId(entry.path) ?? undefined;
          recordVersionMetadata(ctx, id, info);
        } catch {
          continue;
        }
      }
      continue;
    }
    const ext = parse.extensionOf(entry.path);
    if (isArchiveExtension(ext) && !isIgnoredNestedArchive(entry.path)) {
      const nestedVersion = parse.getBaseJarVersion(entry.path);
      if (nestedVersion) {
        ctx.availableVersions.add(nestedVersion);
      }
      nested.push({
        entry,
        path: entry.path,
        isBase: nestedVersion !== null,
      });
    }
  }

  const baseNested = nested.filter((item) => item.isBase);
  let chosenBaseNested: { entry: ZipEntry; path: string; isBase: boolean } | undefined;
  if (baseNested.length > 0 && !ctx.javaBaseProcessed) {
    const preferredVersion = desiredVersionOf(ctx);
    if (preferredVersion) {
      chosenBaseNested = baseNested.find(
        (item) => parse.getBaseJarVersion(item.path) === preferredVersion,
      );
    }
    if (!chosenBaseNested) {
      chosenBaseNested = [...baseNested].sort((a, b) =>
        compareVersionCandidates(
          parse.getBaseJarVersion(a.path) ?? '',
          parse.getBaseJarVersion(b.path) ?? '',
        ),
      )[0];
    }
  }

  if (chosenBaseNested) {
    await processNestedArchive(zip, chosenBaseNested, archivePath, ctx, options, progress, shouldCancel);
  }

  let processedAssets = 0;
  for (const entry of assetEntries) {
    processedAssets++;
    if (processedAssets % 64 === 0 && shouldCancel()) {
      throw abortError();
    }
    const javaLang = parse.matchJavaLang(entry.path);
    if (javaLang) {
      const parsed = parse.parseJavaLang(decodeText(zip.read(entry)));
      mergeJavaLang(javaLangFor(ctx, javaLang.script), javaLang.namespace, parsed);
      continue;
    }
    const javaChestTexture = parse.matchJavaChestTexture(entry.path);
    if (javaChestTexture) {
      storeJavaChestTexture(
        ctx,
        javaChestTexture.namespace,
        javaChestTexture.relativePath,
        zip.read(entry),
      );
      continue;
    }
    const javaBedTexture = parse.matchJavaBedTexture(entry.path);
    if (javaBedTexture) {
      storeJavaBedTexture(
        ctx,
        javaBedTexture.namespace,
        javaBedTexture.relativePath,
        zip.read(entry),
      );
      continue;
    }
    const javaTextureMeta = parse.matchJavaTextureMeta(entry.path);
    if (javaTextureMeta) {
      const key = `${javaTextureMeta.namespace}:${javaTextureMeta.relativePath}`;
      if (!ctx.javaTextureMeta.has(key)) {
        ctx.javaTextureMeta.set(key, zip.read(entry));
      }
      continue;
    }
    const javaTexture = parse.matchJavaTexture(entry.path);
    if (javaTexture) {
      const key = `${javaTexture.namespace}:${javaTexture.relativePath}`;
      if (!ctx.javaTextures.has(key)) {
        storeJavaTexture(ctx, javaTexture.namespace, javaTexture.relativePath, zip.read(entry));
      }
      continue;
    }
    if (!isJavaJar) {
      const bedrockTexture = parse.matchBedrockTexture(entry.path);
      if (bedrockTexture) {
        const priority = bedrockPriority(`${archivePath}/${entry.path}`, false);
        const existing = ctx.bedrockTextures.get(bedrockTexture);
        if (!existing || priority < existing.priority) {
          storeBedrockTexture(ctx, bedrockTexture, zip.read(entry), priority);
        }
        continue;
      }
      const bedrockLangScript = parse.matchBedrockLang(entry.path);
      if (bedrockLangScript) {
        const priority = bedrockPriority(`${archivePath}/${entry.path}`, false);
        const parsed = parse.parseBedrockLang(decodeText(zip.read(entry)));
        mergeBedrockLang(bedrockLangFor(ctx, bedrockLangScript), parsed, priority);
        ctx.bedrockLangFiles++;
        continue;
      }
      if (parse.isBedrockBlocksBrarchivePath(entry.path)) {
        const path = `${archivePath}/${entry.path}`;
        const priority = bedrockPriority(path, false);
        if (!processBedrockBlocksBrarchiveBytes(zip.read(entry), priority, ctx, shouldCancel)) {
          ctx.warnings.push(`Could not read ${basename(path)}.`);
        }
      }
    }
  }

  if (assetIndexEntries.length > 0 && assetObjectEntries.size > 0) {
    const indexRecords = assetIndexEntries.map(({ id, entry }) => ({
      id,
      ...parse.parseAssetIndex(decodeText(zip.read(entry))),
    }));
    for (const script of ['simplified', 'traditional', 'japanese'] as const) {
      const candidates = indexRecords.flatMap((record) => {
        const hash = record[script];
        return hash ? [{ id: record.id, hash }] : [];
      });
      const chosenHash = selectAssetTranslation(ctx, candidates, (hash) =>
        assetObjectEntries.has(hash),
      );
      if (!chosenHash) {
        continue;
      }
      const objectEntry = assetObjectEntries.get(chosenHash);
      if (objectEntry) {
        const parsed = parse.parseJavaLang(decodeText(zip.read(objectEntry)));
        mergeJavaLang(javaLangFor(ctx, script), 'minecraft', parsed);
      }
    }
  }

  for (const item of nested) {
    if (item.isBase) {
      continue;
    }
    await processNestedArchive(zip, item, archivePath, ctx, options, progress, shouldCancel);
  }
}

async function processLooseFile(
  source: SourceFile,
  ctx: Context,
  progress: ProgressFn,
  shouldCancel: () => boolean,
): Promise<void> {
  if (shouldCancel()) {
    throw abortError();
  }
  const path = parse.normalizePath(source.path || source.file.name);
  progress({ message: `Reading ${basename(path)}` });

  const javaBlockstate = parse.matchJavaBlockstate(path);
  if (javaBlockstate) {
    const key = `${javaBlockstate.namespace}:${javaBlockstate.id}`;
    if (!ctx.javaBlockstates.has(key)) {
      const text = await source.file.text();
      const definition = parse.parseJavaBlockstate(text);
      if (definition.models.length > 0) {
        storeJavaBlockstate(
          ctx,
          javaBlockstate.namespace,
          javaBlockstate.id,
          definition.models,
          definition.multipart,
          text,
        );
      }
    }
    return;
  }
  const javaModel = parse.matchJavaModel(path);
  if (javaModel) {
    const key = `${javaModel.namespace}:${javaModel.relativePath}`;
    if (!ctx.javaModels.has(key)) {
      const text = await source.file.text();
      const model = parse.parseJavaModel(text);
      if (model) {
        storeJavaModel(ctx, javaModel.namespace, javaModel.relativePath, model, text);
      }
    }
    return;
  }
  const javaLang = parse.matchJavaLang(path);
  if (javaLang) {
    const text = await source.file.text();
    mergeJavaLang(javaLangFor(ctx, javaLang.script), javaLang.namespace, parse.parseJavaLang(text));
    return;
  }
  const javaChestTexture = parse.matchJavaChestTexture(path);
  if (javaChestTexture) {
    storeJavaChestTexture(
      ctx,
      javaChestTexture.namespace,
      javaChestTexture.relativePath,
      new Uint8Array(await source.file.arrayBuffer()),
    );
    return;
  }
  const javaBedTexture = parse.matchJavaBedTexture(path);
  if (javaBedTexture) {
    storeJavaBedTexture(
      ctx,
      javaBedTexture.namespace,
      javaBedTexture.relativePath,
      new Uint8Array(await source.file.arrayBuffer()),
    );
    return;
  }
  const javaTextureMeta = parse.matchJavaTextureMeta(path);
  if (javaTextureMeta) {
    const key = `${javaTextureMeta.namespace}:${javaTextureMeta.relativePath}`;
    if (!ctx.javaTextureMeta.has(key)) {
      ctx.javaTextureMeta.set(key, new Uint8Array(await source.file.arrayBuffer()));
    }
    return;
  }
  const javaTexture = parse.matchJavaTexture(path);
  if (javaTexture) {
    const key = `${javaTexture.namespace}:${javaTexture.relativePath}`;
    if (!ctx.javaTextures.has(key)) {
      const bytes = new Uint8Array(await source.file.arrayBuffer());
      storeJavaTexture(ctx, javaTexture.namespace, javaTexture.relativePath, bytes);
    }
    return;
  }
  const bedrockTexture = parse.matchBedrockTexture(path);
  if (bedrockTexture) {
    const priority = bedrockPriority(path, source.fromFolder);
    const existing = ctx.bedrockTextures.get(bedrockTexture);
    if (!existing || priority < existing.priority) {
      const bytes = new Uint8Array(await source.file.arrayBuffer());
      storeBedrockTexture(ctx, bedrockTexture, bytes, priority);
    }
    return;
  }
  const bedrockLangScript = parse.matchBedrockLang(path);
  if (bedrockLangScript) {
    const priority = bedrockPriority(path, source.fromFolder);
    const text = await source.file.text();
    mergeBedrockLang(bedrockLangFor(ctx, bedrockLangScript), parse.parseBedrockLang(text), priority);
    ctx.bedrockLangFiles++;
  }
}

const BLOCK_VARIANT_TOKENS = new Set([
  'stairs',
  'slab',
  'wall',
  'fence',
  'gate',
  'button',
  'pressure',
  'plate',
  'sign',
  'hanging',
  'trapped',
  'chest',
  'door',
  'trapdoor',
  'banister',
  'pane',
  'bars',
  'rail',
  'torch',
  'carpet',
  'bed',
  'candle',
  'banner',
  'skull',
  'head',
]);

function textureTokens(relativePath: string): Set<string> {
  const base = relativePath.slice(relativePath.lastIndexOf('/') + 1).toLowerCase();
  return new Set(
    base
      .split(/[^a-z0-9]+/)
      .filter((token) => token && !/^\d+$/.test(token)),
  );
}

function blockIdTokens(id: string): Set<string> {
  return new Set(id.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));
}

function compareJavaBlockReferences(
  textureNamespace: string,
  textureRelativePath: string,
  a: JavaBlockReference,
  b: JavaBlockReference,
): number {
  const tokens = textureTokens(textureRelativePath);
  const tokensA = blockIdTokens(a.id);
  const tokensB = blockIdTokens(b.id);
  let overlapA = 0;
  let overlapB = 0;
  for (const token of tokensA) {
    if (tokens.has(token)) {
      overlapA++;
    }
  }
  for (const token of tokensB) {
    if (tokens.has(token)) {
      overlapB++;
    }
  }
  const variantA = [...tokensA].some(
    (token) => BLOCK_VARIANT_TOKENS.has(token) && !tokens.has(token),
  )
    ? 1
    : 0;
  const variantB = [...tokensB].some(
    (token) => BLOCK_VARIANT_TOKENS.has(token) && !tokens.has(token),
  )
    ? 1
    : 0;
  const namespaceA = a.namespace === textureNamespace ? 0 : 1;
  const namespaceB = b.namespace === textureNamespace ? 0 : 1;
  return (
    namespaceA - namespaceB ||
    overlapB - overlapA ||
    variantA - variantB ||
    a.id.length - b.id.length ||
    a.id.localeCompare(b.id)
  );
}

function resolveJavaModelTextures(
  ctx: Context,
  location: ResourceLocation,
  stack: Set<string> = new Set(),
): Map<string, string> {
  const key = `${location.namespace}:${location.path}`;
  if (stack.has(key)) {
    return new Map();
  }
  const model = ctx.javaModels.get(key);
  if (!model) {
    return new Map();
  }
  stack.add(key);
  const textures = new Map<string, string>();
  if (model.parent) {
    for (const [name, value] of resolveJavaModelTextures(ctx, model.parent, stack)) {
      textures.set(name, value);
    }
  }
  for (const [name, value] of Object.entries(model.textures)) {
    textures.set(name, value);
  }
  stack.delete(key);
  return textures;
}

function resolveJavaTextureReference(
  textures: Map<string, string>,
  value: string,
  seen: Set<string> = new Set(),
): string | null {
  if (!value.startsWith('#')) {
    return value;
  }
  const key = value.slice(1);
  if (seen.has(key)) {
    return null;
  }
  seen.add(key);
  const referenced = textures.get(key);
  return referenced === undefined ? null : resolveJavaTextureReference(textures, referenced, seen);
}

interface JavaGeometryResolution {
  found: boolean;
  elements?: JavaModelElement[];
  loader: boolean;
  builtinEntity: boolean;
}

const BLOCK_FACE_AREA = 16 * 16;
const PARTIAL_FACE_AREA_THRESHOLD = BLOCK_FACE_AREA * 0.5;
const FULL_BLOCK_VOLUME = 16 * 16 * 16;
const PARTIAL_BLOCK_PADDING = 0.07;

function resolveJavaModelRenderType(
  ctx: Context,
  location: ResourceLocation,
  stack: Set<string> = new Set(),
): string | undefined {
  const key = `${location.namespace}:${location.path}`;
  if (stack.has(key)) {
    return undefined;
  }
  const model = ctx.javaModels.get(key);
  if (!model) {
    return undefined;
  }
  if (model.renderType) {
    return model.renderType;
  }
  if (!model.parent) {
    return undefined;
  }
  return resolveJavaModelRenderType(ctx, model.parent, new Set([...stack, key]));
}

function resolveJavaModelGeometry(
  ctx: Context,
  location: ResourceLocation,
  stack: Set<string> = new Set(),
): JavaGeometryResolution {
  const key = `${location.namespace}:${location.path}`;
  if (stack.has(key)) {
    return { found: false, loader: false, builtinEntity: false };
  }
  const model = ctx.javaModels.get(key);
  if (!model) {
    return { found: false, loader: false, builtinEntity: false };
  }
  if (model.elements !== undefined) {
    return {
      found: true,
      elements: model.elements,
      loader: false,
      builtinEntity: false,
    };
  }
  if (model.loader) {
    if (model.loader === 'builtin/entity') {
      return { found: true, loader: false, builtinEntity: true };
    }
    return { found: true, loader: true, builtinEntity: false };
  }
  if (model.parent) {
    if (model.parent.namespace === 'minecraft' && model.parent.path === 'builtin/entity') {
      return { found: true, loader: false, builtinEntity: true };
    }
    return resolveJavaModelGeometry(ctx, model.parent, new Set([...stack, key]));
  }
  return {
    found: true,
    elements: [],
    loader: false,
    builtinEntity: false,
  };
}

function classifyJavaModel(ctx: Context, location: ResourceLocation): JavaModelClass {
  const geometry = resolveJavaModelGeometry(ctx, location);
  if (!geometry.found) {
    return 'full';
  }
  if (geometry.builtinEntity) {
    return 'empty';
  }
  if (geometry.loader && !geometry.elements) {
    return 'full';
  }
  const elements = geometry.elements ?? [];
  if (elements.length === 0) {
    return 'full';
  }
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  let volume = 0;
  let maxFaceArea = 0;
  for (const element of elements) {
    const min = [
      Math.min(element.from[0], element.to[0]),
      Math.min(element.from[1], element.to[1]),
      Math.min(element.from[2], element.to[2]),
    ];
    const max = [
      Math.max(element.from[0], element.to[0]),
      Math.max(element.from[1], element.to[1]),
      Math.max(element.from[2], element.to[2]),
    ];
    minX = Math.min(minX, min[0]);
    minY = Math.min(minY, min[1]);
    minZ = Math.min(minZ, min[2]);
    maxX = Math.max(maxX, max[0]);
    maxY = Math.max(maxY, max[1]);
    maxZ = Math.max(maxZ, max[2]);
    const width = max[0] - min[0];
    const height = max[1] - min[1];
    const depth = max[2] - min[2];
    volume += width * height * depth;
    for (const face of element.faces) {
      let area = 0;
      if (face === 'north' || face === 'south') {
        area = width * height;
      } else if (face === 'east' || face === 'west') {
        area = depth * height;
      } else if (face === 'up' || face === 'down') {
        area = width * depth;
      }
      maxFaceArea = Math.max(maxFaceArea, area);
    }
  }
  const fullBounds =
    minX <= 0.01 &&
    minY <= 0.01 &&
    minZ <= 0.01 &&
    maxX >= 15.99 &&
    maxY >= 15.99 &&
    maxZ >= 15.99;
  if (fullBounds && volume / FULL_BLOCK_VOLUME >= 0.98) {
    return 'full';
  }
  return maxFaceArea >= PARTIAL_FACE_AREA_THRESHOLD ? 'partial' : 'thin';
}

function modelPathTokens(location: ResourceLocation): Set<string> {
  return new Set(
    location.path
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter(Boolean),
  );
}

function collectJavaModelFaceSamples(
  ctx: Context,
  location: ResourceLocation,
): Map<string, JavaFaceSample[]> {
  const result = new Map<string, JavaFaceSample[]>();
  const geometry = resolveJavaModelGeometry(ctx, location);
  const elements = geometry.elements ?? [];
  if (elements.length === 0) {
    return result;
  }
  const modelTextures = resolveJavaModelTextures(ctx, location);
  for (const element of elements) {
    const width = Math.abs(element.to[0] - element.from[0]);
    const height = Math.abs(element.to[1] - element.from[1]);
    const depth = Math.abs(element.to[2] - element.from[2]);
    for (const faceName of element.faces) {
      let area = 0;
      if (faceName === 'north' || faceName === 'south') {
        area = width * height;
      } else if (faceName === 'east' || faceName === 'west') {
        area = depth * height;
      } else if (faceName === 'up' || faceName === 'down') {
        area = width * depth;
      }
      const rawTexture = element.faceTextures?.[faceName];
      if (!rawTexture) {
        continue;
      }
      const resolved = resolveJavaTextureReference(modelTextures, rawTexture);
      if (!resolved) {
        continue;
      }
      const texture = parse.parseModelTexturePath(resolved);
      if (!texture) {
        continue;
      }
      const textureKey = `${texture.namespace}:${texture.relativePath}`;
      const uv = element.faceUvs?.[faceName] ?? [0, 0, 16, 16];
      let samples = result.get(textureKey);
      if (!samples) {
        samples = [];
        result.set(textureKey, samples);
      }
      samples.push({ area, uv });
    }
  }
  return result;
}

function buildJavaAssetIndex(ctx: Context): JavaAssetIndex {
  if (ctx.javaAssetIndex) {
    return ctx.javaAssetIndex;
  }
  const associations = new Map<string, Map<string, JavaBlockReference>>();
  const textureUsages = new Map<string, JavaTextureUsage>();
  const modelUsages = new Map<string, JavaModelUsage>();
  const geometryClasses = new Map<string, JavaModelClass>();
  const processedFaceModels = new Set<string>();
  const textureFaceSamples = new Map<string, JavaFaceSample[]>();
  for (const blockstate of ctx.javaBlockstates.values()) {
    const blockKey = `${blockstate.namespace}:${blockstate.id}`;
    const paneBlockstate = blockstate.id
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .includes('pane');
    for (const modelLocation of blockstate.models) {
      const modelKey = `${modelLocation.namespace}:${modelLocation.path}`;
      const modelTextures = resolveJavaModelTextures(ctx, modelLocation);
      const textureKeys = new Set<string>();
      for (const rawTexture of modelTextures.values()) {
        const resolved = resolveJavaTextureReference(modelTextures, rawTexture);
        if (!resolved) {
          continue;
        }
        const texture = parse.parseModelTexturePath(resolved);
        if (!texture) {
          continue;
        }
        textureKeys.add(`${texture.namespace}:${texture.relativePath}`);
      }
      if (textureKeys.size === 0) {
        continue;
      }
      if (!processedFaceModels.has(modelKey)) {
        processedFaceModels.add(modelKey);
        for (const [textureKey, samples] of collectJavaModelFaceSamples(ctx, modelLocation)) {
          let existing = textureFaceSamples.get(textureKey);
          if (!existing) {
            existing = [];
            textureFaceSamples.set(textureKey, existing);
          }
          existing.push(...samples);
        }
      }
      let modelClass = geometryClasses.get(modelKey);
      if (!modelClass) {
        modelClass = classifyJavaModel(ctx, modelLocation);
        geometryClasses.set(modelKey, modelClass);
      }
      const paneModel = paneBlockstate || modelPathTokens(modelLocation).has('pane');
      let modelUsage = modelUsages.get(modelKey);
      if (!modelUsage) {
        modelUsage = {
          location: modelLocation,
          modelClass,
          textureKeys: new Set(),
          multipart: false,
          pane: paneModel,
          renderType: resolveJavaModelRenderType(ctx, modelLocation),
        };
        modelUsages.set(modelKey, modelUsage);
      } else if (paneModel) {
        modelUsage.pane = true;
      }
      if (blockstate.multipart) {
        modelUsage.multipart = true;
      }
      for (const textureKey of textureKeys) {
        modelUsage.textureKeys.add(textureKey);
        let usage = textureUsages.get(textureKey);
        if (!usage) {
          usage = { modelKeys: new Set(), classes: new Set() };
          textureUsages.set(textureKey, usage);
        }
        usage.modelKeys.add(modelKey);
        usage.classes.add(modelClass);
        let references = associations.get(textureKey);
        if (!references) {
          references = new Map();
          associations.set(textureKey, references);
        }
        if (!references.has(blockKey)) {
          references.set(blockKey, {
            namespace: blockstate.namespace,
            id: blockstate.id,
          });
        }
      }
    }
  }
  const textureBlocks = new Map<string, JavaBlockReference[]>();
  for (const [textureKey, references] of associations) {
    const separator = textureKey.indexOf(':');
    const textureNamespace = textureKey.slice(0, separator);
    const textureRelativePath = textureKey.slice(separator + 1);
    textureBlocks.set(
      textureKey,
      [...references.values()].sort((a, b) =>
        compareJavaBlockReferences(textureNamespace, textureRelativePath, a, b),
      ),
    );
  }
  const texturePadding = new Map<string, JavaTexturePadding>();
  for (const [textureKey, samples] of textureFaceSamples) {
    if (samples.length === 0) {
      continue;
    }
    const maxArea = samples.reduce((maximum, sample) => Math.max(maximum, sample.area), 0);
    if (maxArea <= 0) {
      continue;
    }
    const threshold = maxArea * 0.5;
    let minU = Infinity;
    let minV = Infinity;
    let maxU = -Infinity;
    let maxV = -Infinity;
    let found = false;
    for (const sample of samples) {
      if (sample.area < threshold) {
        continue;
      }
      const [u1, v1, u2, v2] = sample.uv;
      minU = Math.min(minU, u1, u2);
      maxU = Math.max(maxU, u1, u2);
      minV = Math.min(minV, v1, v2);
      maxV = Math.max(maxV, v1, v2);
      found = true;
    }
    if (!found) {
      continue;
    }
    const horizontal = Math.max(0, minU / 16, (16 - maxU) / 16);
    const vertical = Math.max(0, minV / 16, (16 - maxV) / 16);
    if (horizontal > 0 || vertical > 0) {
      texturePadding.set(textureKey, { horizontal, vertical });
    }
  }
  ctx.javaAssetIndex = { textureBlocks, textureUsages, modelUsages, texturePadding };
  return ctx.javaAssetIndex;
}

function getJavaTextureRenderMode(
  textureKey: string,
  index: JavaAssetIndex,
): JavaTextureRenderMode {
  const usage = index.textureUsages.get(textureKey);
  if (!usage) {
    return { padding: false, skip: false };
  }
  if (usage.classes.has('full')) {
    return { padding: false, skip: false };
  }
  if (usage.classes.has('partial')) {
    return { padding: true, skip: false };
  }
  return { padding: false, skip: true };
}

function isThinBlockstate(
  blockstate: JavaBlockstateRecord,
  index: JavaAssetIndex,
): boolean {
  if (blockstate.models.length === 0) {
    return false;
  }
  if (
    blockstate.id
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .includes('pane')
  ) {
    return false;
  }
  let hasThin = false;
  for (const location of blockstate.models) {
    const usage = index.modelUsages.get(`${location.namespace}:${location.path}`);
    if (!usage || usage.pane || usage.modelClass !== 'thin') {
      return false;
    }
    hasThin = true;
  }
  return hasThin;
}

function addVanillaTextureCopy(
  ctx: Context,
  namespace: string,
  relativePath: string,
  copies: Map<string, JavaTextureCopy>,
): string | null {
  const textureKey = `${namespace}:${relativePath}`;
  let copy = copies.get(textureKey);
  if (!copy) {
    const record = ctx.javaTextures.get(textureKey);
    if (!record) {
      return null;
    }
    copy = {
      namespace,
      relativePath,
      bytes: record.bytes,
      metaBytes: ctx.javaTextureMeta.get(textureKey),
    };
    copies.set(textureKey, copy);
  }
  return `hanzi_vanilla:block/${namespace}/${relativePath}`;
}

function remapVanillaModelJson(
  ctx: Context,
  location: ResourceLocation,
  copies: Map<string, JavaTextureCopy>,
): string | null {
  const key = `${location.namespace}:${location.path}`;
  const source = ctx.javaModelSources.get(key);
  if (!source) {
    return null;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(source.replace(/^\uFEFF/, ''));
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return null;
  }
  const record = parsed as { textures?: unknown };
  if (
    !record.textures ||
    typeof record.textures !== 'object' ||
    Array.isArray(record.textures)
  ) {
    return null;
  }
  const textures = record.textures as Record<string, unknown>;
  let changed = false;
  for (const [name, value] of Object.entries(textures)) {
    if (typeof value !== 'string' || value.startsWith('#')) {
      continue;
    }
    const location = parse.parseModelTexturePath(value);
    if (!location) {
      continue;
    }
    const copyRef = addVanillaTextureCopy(
      ctx,
      location.namespace,
      location.relativePath,
      copies,
    );
    if (copyRef) {
      textures[name] = copyRef;
      changed = true;
    }
  }
  return changed ? `${JSON.stringify(parsed, null, 2)}\n` : null;
}

function createCombinedOverlayModel(
  ctx: Context,
  modelLocation: ResourceLocation,
  overlayTextureReference: string,
  copies: Map<string, JavaTextureCopy>,
): string | null {
  const chain: Array<{ raw: Record<string, unknown>; parsed: JavaModelDefinition }> = [];
  const seen = new Set<string>();
  let current: ResourceLocation | undefined = modelLocation;
  while (current) {
    const key = `${current.namespace}:${current.path}`;
    if (seen.has(key)) {
      break;
    }
    seen.add(key);
    const source = ctx.javaModelSources.get(key);
    const parsed = ctx.javaModels.get(key);
    if (!source || !parsed) {
      break;
    }
    let raw: unknown;
    try {
      raw = JSON.parse(source.replace(/^\uFEFF/, ''));
    } catch {
      break;
    }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      break;
    }
    chain.push({ raw: raw as Record<string, unknown>, parsed });
    current = parsed.parent;
  }
  if (chain.length === 0) {
    return null;
  }
  let originalElements: unknown[] | undefined;
  for (const item of chain) {
    if (Array.isArray(item.raw.elements)) {
      originalElements = item.raw.elements;
      break;
    }
  }
  if (!originalElements) {
    return null;
  }
  const textures: Record<string, string> = {};
  for (const [name, value] of resolveJavaModelTextures(ctx, modelLocation)) {
    if (value.startsWith('#')) {
      textures[name] = value;
      continue;
    }
    const texture = parse.parseModelTexturePath(value);
    if (!texture) {
      textures[name] = value;
      continue;
    }
    const copyRef = addVanillaTextureCopy(
      ctx,
      texture.namespace,
      texture.relativePath,
      copies,
    );
    textures[name] = copyRef ?? value;
  }
  textures.hanzi_overlay = overlayTextureReference;
  const elements = JSON.parse(JSON.stringify(originalElements)) as unknown[];
  elements.push(
    {
      from: [0.8, 0, 8],
      to: [15.2, 16, 8],
      rotation: { origin: [8, 8, 8], axis: 'y', angle: 45, rescale: true },
      shade: false,
      faces: {
        north: { uv: [0, 0, 16, 16], texture: '#hanzi_overlay' },
        south: { uv: [0, 0, 16, 16], texture: '#hanzi_overlay' },
      },
    },
    {
      from: [8, 0, 0.8],
      to: [8, 16, 15.2],
      rotation: { origin: [8, 8, 8], axis: 'y', angle: 45, rescale: true },
      shade: false,
      faces: {
        west: { uv: [0, 0, 16, 16], texture: '#hanzi_overlay' },
        east: { uv: [0, 0, 16, 16], texture: '#hanzi_overlay' },
      },
    },
  );
  const model: Record<string, unknown> = {
    parent: 'minecraft:block/block',
    textures,
    elements,
  };
  const ambientSource = chain.find(
    (item) => typeof item.raw.ambientocclusion === 'boolean',
  );
  if (ambientSource) {
    model.ambientocclusion = ambientSource.raw.ambientocclusion;
  }
  const renderType = resolveJavaModelRenderType(ctx, modelLocation);
  model.render_type = renderType ?? 'minecraft:cutout';
  return `${JSON.stringify(model, null, 2)}\n`;
}

function parseVariantCondition(key: string): Record<string, string> | undefined {
  const trimmed = key.trim();
  if (!trimmed) {
    return undefined;
  }
  const condition: Record<string, string> = {};
  for (const part of trimmed.split(',')) {
    const separator = part.indexOf('=');
    if (separator <= 0) {
      continue;
    }
    const property = part.slice(0, separator).trim();
    const value = part.slice(separator + 1).trim();
    if (property && value) {
      condition[property] = value;
    }
  }
  return Object.keys(condition).length > 0 ? condition : undefined;
}

function buildOverlayBlockstateJson(
  source: string,
  overlayModelReference: string,
): string | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(source.replace(/^\uFEFF/, ''));
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return null;
  }
  const record = parsed as { variants?: unknown; multipart?: unknown };
  const parts: unknown[] = [];
  if (Array.isArray(record.multipart)) {
    for (const part of record.multipart) {
      parts.push(part);
    }
  } else if (
    record.variants &&
    typeof record.variants === 'object' &&
    !Array.isArray(record.variants)
  ) {
    for (const [key, value] of Object.entries(record.variants as Record<string, unknown>)) {
      const when = parseVariantCondition(key);
      parts.push(when ? { when, apply: value } : { apply: value });
    }
  } else {
    return null;
  }
  parts.push({ apply: { model: overlayModelReference } });
  return `${JSON.stringify({ multipart: parts }, null, 2)}\n`;
}

function findChestTranslation(
  lang: Map<string, Map<string, string>>,
  namespace: string,
  relativePath: string,
): string | undefined {
  const segments = relativePath.toLowerCase().split('/');
  const fileName = segments[segments.length - 1] ?? '';
  const folder = segments.slice(0, -1).join('/');
  const wood = folder ? (folder.split('/').pop() ?? folder) : '';
  const trapped = fileName.startsWith('trapped');
  const candidates: string[] = [];
  if (!folder) {
    if (
      fileName === 'normal' ||
      fileName.startsWith('normal_') ||
      fileName === 'christmas' ||
      fileName.startsWith('christmas_')
    ) {
      candidates.push('chest');
    } else if (fileName === 'trapped' || fileName.startsWith('trapped_')) {
      candidates.push('trapped_chest');
    } else if (fileName === 'ender') {
      candidates.push('ender_chest');
    } else {
      candidates.push(fileName, `${fileName}_chest`);
    }
  } else {
    const suffix = trapped ? '_trapped_chest' : '_chest';
    candidates.push(`${wood}${suffix}`);
    if (wood.endsWith('wood')) {
      candidates.push(`${wood.slice(0, -4)}${suffix}`);
    }
    if (wood === 'twilight') {
      candidates.push(`twilight_oak${suffix}`);
    }
  }
  for (const id of candidates) {
    const translation = parse.findTranslation(
      'java',
      namespace,
      id,
      lang,
      new Map(),
    );
    if (translation) {
      return translation;
    }
  }
  if (!folder) {
    return undefined;
  }
  const entries = lang.get(namespace.toLowerCase());
  if (!entries) {
    return undefined;
  }
  const prefix = `block.${namespace.toLowerCase()}.`;
  const normalizedWood = wood.replace(/wood$/, '');
  let best: { score: number; value: string } | undefined;
  for (const [key, value] of entries) {
    if (!key.startsWith(prefix)) {
      continue;
    }
    const id = key.slice(prefix.length);
    let base: string;
    if (id.endsWith('_trapped_chest')) {
      if (!trapped) {
        continue;
      }
      base = id.slice(0, -'_trapped_chest'.length);
    } else if (id.endsWith('_chest')) {
      if (trapped) {
        continue;
      }
      base = id.slice(0, -'_chest'.length);
    } else {
      continue;
    }
    let score = 0;
    if (base === wood || base === normalizedWood) {
      score = 1000;
    } else if (
      base.startsWith(`${wood}_`) ||
      base.startsWith(`${normalizedWood}_`)
    ) {
      score = 500 + base.length;
    } else if (
      wood.startsWith(`${base}_`) ||
      normalizedWood.startsWith(`${base}_`)
    ) {
      score = 400 + base.length;
    } else if (base.startsWith(wood) || wood.startsWith(base)) {
      score = 300 + Math.min(base.length, wood.length);
    } else {
      continue;
    }
    if (!best || score > best.score) {
      best = { score, value };
    }
  }
  return best?.value;
}

function findBedTranslation(
  lang: Map<string, Map<string, string>>,
  namespace: string,
  relativePath: string,
): string | undefined {
  const name = relativePath.toLowerCase().split('/').pop() ?? relativePath.toLowerCase();
  const candidates = [`${name}_bed`, `bed_${name}`, name];
  for (const id of candidates) {
    const translation = parse.findTranslation(
      'java',
      namespace,
      id,
      lang,
      new Map(),
    );
    if (translation) {
      return translation;
    }
  }
  return undefined;
}

function findAssociatedTranslation(
  record: TextureRecord,
  lang: Map<string, Map<string, string>>,
  associations: Map<string, JavaBlockReference[]>,
): string | undefined {
  const references = associations.get(`${record.namespace}:${record.relativePath}`);
  if (!references) {
    return undefined;
  }
  for (const reference of references) {
    const translation = parse.findTranslation(
      'java',
      reference.namespace,
      reference.id,
      lang,
      new Map(),
    );
    if (translation) {
      return translation;
    }
  }
  return undefined;
}

function buildBlocks(
  edition: 'java' | 'bedrock',
  ctx: Context,
  overrides?: JavaLangOverrides,
  modelOverrides?: Map<string, JavaModelOverride>,
  blockstateOverrides?: Map<string, JavaBlockstateOverride>,
  textureCopies?: Map<string, JavaTextureCopy>,
  overlayBlocks?: BlockEntry[],
): BlockEntry[] {
  const blocks: BlockEntry[] = [];
  const bedrockLang = new Map<string, string>();
  const bedrockLangTw = new Map<string, string>();
  const bedrockLangJa = new Map<string, string>();
  const javaLang = overrides?.simplified ?? ctx.javaLang;
  const javaLangTw = overrides?.traditional ?? ctx.javaLangTw;
  const javaLangJa = overrides?.japanese ?? ctx.javaLangJa;
  if (edition === 'bedrock') {
    for (const [key, record] of ctx.bedrockLang) {
      bedrockLang.set(key, record.value);
    }
    for (const [key, record] of ctx.bedrockLangTw) {
      bedrockLangTw.set(key, record.value);
    }
    for (const [key, record] of ctx.bedrockLangJa) {
      bedrockLangJa.set(key, record.value);
    }
  }
  if (edition === 'java') {
    const index = buildJavaAssetIndex(ctx);
    const canOverrideModels = ctx.packFormat !== undefined && ctx.packFormat >= 4;
    for (const record of ctx.javaTextures.values()) {
      let simplified = parse.findTranslation(
        'java',
        record.namespace,
        record.relativePath,
        javaLang,
        new Map(),
      );
      if (!simplified) {
        simplified = findAssociatedTranslation(record, javaLang, index.textureBlocks);
      }
      let traditional = parse.findTranslation(
        'java',
        record.namespace,
        record.relativePath,
        javaLangTw,
        new Map(),
      );
      if (!traditional) {
        traditional = findAssociatedTranslation(record, javaLangTw, index.textureBlocks);
      }
      let japanese = parse.findTranslation(
        'java',
        record.namespace,
        record.relativePath,
        javaLangJa,
        new Map(),
      );
      if (!japanese) {
        japanese = findAssociatedTranslation(record, javaLangJa, index.textureBlocks);
      }
      if (!simplified && !traditional && !japanese) {
        continue;
      }
      const mode = getJavaTextureRenderMode(
        `${record.namespace}:${record.relativePath}`,
        index,
      );
      if (mode.skip) {
        continue;
      }
      const baseName = record.relativePath.includes('/')
        ? record.relativePath.slice(record.relativePath.lastIndexOf('/') + 1)
        : record.relativePath;
      const basePadding = mode.padding ? PARTIAL_BLOCK_PADDING : 0;
      const uvPadding = index.texturePadding.get(
        `${record.namespace}:${record.relativePath}`,
      );
      const paddingX = Math.max(basePadding, uvPadding?.horizontal ?? 0);
      const paddingY = Math.max(basePadding, uvPadding?.vertical ?? 0);
      const textPadding = Math.max(paddingX, paddingY);
      blocks.push({
        key: `java:${record.namespace}:${record.relativePath}`,
        edition: 'java',
        namespace: record.namespace,
        relativePath: record.relativePath,
        baseName,
        hanzi: simplified ?? traditional ?? japanese ?? '',
        hanziTraditional: traditional ?? simplified ?? japanese ?? '',
        hanziJapanese: japanese ?? traditional ?? simplified ?? '',
        textureBytes: record.bytes,
        textureMetaBytes: ctx.javaTextureMeta.get(
          `${record.namespace}:${record.relativePath}`,
        ),
        textPadding: textPadding > 0 ? textPadding : undefined,
        textPaddingX: paddingX > 0 ? paddingX : undefined,
        textPaddingY: paddingY > 0 ? paddingY : undefined,
      });
    }
    for (const record of ctx.javaChestTextures.values()) {
      const simplified = findChestTranslation(
        javaLang,
        record.namespace,
        record.relativePath,
      );
      const traditional = findChestTranslation(
        javaLangTw,
        record.namespace,
        record.relativePath,
      );
      const japanese = findChestTranslation(
        javaLangJa,
        record.namespace,
        record.relativePath,
      );
      if (!simplified && !traditional && !japanese) {
        continue;
      }
      const baseName = record.relativePath.includes('/')
        ? record.relativePath.slice(record.relativePath.lastIndexOf('/') + 1)
        : record.relativePath;
      const doubleChest = /(?:^|_)(?:left|right)$/.test(baseName);
      blocks.push({
        key: `java:chest:${record.namespace}:${record.relativePath}`,
        edition: 'java',
        namespace: record.namespace,
        relativePath: record.relativePath,
        baseName,
        hanzi: simplified ?? traditional ?? japanese ?? '',
        hanziTraditional: traditional ?? simplified ?? japanese ?? '',
        hanziJapanese: japanese ?? traditional ?? simplified ?? '',
        textureBytes: record.bytes,
        textureFolder: 'entity/chest',
        textureTextArea: {
          x: (doubleChest ? 43 : 42) / 64,
          y: 33 / 64,
          width: (doubleChest ? 15 : 14) / 64,
          height: 10 / 64,
        },
        textureTextRotation: 180,
        minTextureSize: 1024,
      });
    }
    for (const record of ctx.javaBedTextures.values()) {
      const simplified = findBedTranslation(
        javaLang,
        record.namespace,
        record.relativePath,
      );
      const traditional = findBedTranslation(
        javaLangTw,
        record.namespace,
        record.relativePath,
      );
      const japanese = findBedTranslation(
        javaLangJa,
        record.namespace,
        record.relativePath,
      );
      if (!simplified && !traditional && !japanese) {
        continue;
      }
      const baseName = record.relativePath.includes('/')
        ? record.relativePath.slice(record.relativePath.lastIndexOf('/') + 1)
        : record.relativePath;
      blocks.push({
        key: `java:bed:${record.namespace}:${record.relativePath}`,
        edition: 'java',
        namespace: record.namespace,
        relativePath: record.relativePath,
        baseName,
        hanzi: simplified ?? traditional ?? japanese ?? '',
        hanziTraditional: traditional ?? simplified ?? japanese ?? '',
        hanziJapanese: japanese ?? traditional ?? simplified ?? '',
        textureBytes: record.bytes,
        textureFolder: 'entity/bed',
        textureTextArea: [
          { x: 6 / 64, y: 6 / 64, width: 16 / 64, height: 16 / 64 },
          { x: 6 / 64, y: 28 / 64, width: 16 / 64, height: 16 / 64 },
        ],
        minTextureSize: 1024,
      });
    }
    if (canOverrideModels) {
      for (const blockstate of ctx.javaBlockstates.values()) {
        if (!isThinBlockstate(blockstate, index)) {
          continue;
        }
        const simplified = parse.findTranslation(
          'java',
          blockstate.namespace,
          blockstate.id,
          javaLang,
          new Map(),
        );
        const traditional = parse.findTranslation(
          'java',
          blockstate.namespace,
          blockstate.id,
          javaLangTw,
          new Map(),
        );
        const japanese = parse.findTranslation(
          'java',
          blockstate.namespace,
          blockstate.id,
          javaLangJa,
          new Map(),
        );
        if (!simplified && !traditional && !japanese) {
          continue;
        }
        const overrideKey = `${blockstate.namespace}:${blockstate.id}`;
        if (blockstateOverrides?.has(overrideKey)) {
          continue;
        }
        const relativePath = `hanzi_overlays/${blockstate.id}`;
        const overlayTextureReference = `${blockstate.namespace}:block/${relativePath}`;
        const copies = textureCopies ?? new Map<string, JavaTextureCopy>();
        if (blockstate.multipart) {
          const modelRelativePath = `block/${relativePath}`;
          const blockstateJson = buildOverlayBlockstateJson(
            blockstate.source,
            `${blockstate.namespace}:${modelRelativePath}`,
          );
          if (!blockstateJson) {
            continue;
          }
          for (const modelLocation of blockstate.models) {
            const remapped = remapVanillaModelJson(ctx, modelLocation, copies);
            if (remapped !== null) {
              modelOverrides?.set(`${modelLocation.namespace}:${modelLocation.path}`, {
                namespace: modelLocation.namespace,
                relativePath: modelLocation.path,
                json: remapped,
              });
            }
          }
          modelOverrides?.set(`${blockstate.namespace}:${modelRelativePath}`, {
            namespace: blockstate.namespace,
            relativePath: modelRelativePath,
            textureNamespace: blockstate.namespace,
            textureRelativePath: relativePath,
            template: 'cross',
          });
          blockstateOverrides?.set(overrideKey, {
            namespace: blockstate.namespace,
            id: blockstate.id,
            json: blockstateJson,
          });
        } else {
          const combinedModels: Array<JavaModelOverride> = [];
          for (const modelLocation of blockstate.models) {
            const combined = createCombinedOverlayModel(
              ctx,
              modelLocation,
              overlayTextureReference,
              copies,
            );
            if (!combined) {
              combinedModels.length = 0;
              break;
            }
            combinedModels.push({
              namespace: modelLocation.namespace,
              relativePath: modelLocation.path,
              json: combined,
            });
          }
          if (combinedModels.length === 0) {
            continue;
          }
          for (const override of combinedModels) {
            modelOverrides?.set(`${override.namespace}:${override.relativePath}`, override);
          }
        }
        overlayBlocks?.push({
          key: `java:override:${blockstate.namespace}:${blockstate.id}`,
          edition: 'java',
          namespace: blockstate.namespace,
          relativePath,
          baseName: blockstate.id,
          hanzi: simplified ?? traditional ?? japanese ?? '',
          hanziTraditional: traditional ?? simplified ?? japanese ?? '',
          hanziJapanese: japanese ?? traditional ?? simplified ?? '',
          textureBytes: new Uint8Array(),
          textPadding: PARTIAL_BLOCK_PADDING,
          textOnly: true,
        });
      }
    }
  } else {
    for (const record of ctx.bedrockTextures.values()) {
      const simplified = parse.findTranslation(
        'bedrock',
        'bedrock',
        record.relativePath,
        new Map(),
        bedrockLang,
      );
      const traditional = parse.findTranslation(
        'bedrock',
        'bedrock',
        record.relativePath,
        new Map(),
        bedrockLangTw,
      );
      const japanese = parse.findTranslation(
        'bedrock',
        'bedrock',
        record.relativePath,
        new Map(),
        bedrockLangJa,
      );
      if (!simplified && !traditional && !japanese) {
        continue;
      }
      const baseName = record.relativePath.includes('/')
        ? record.relativePath.slice(record.relativePath.lastIndexOf('/') + 1)
        : record.relativePath;
      blocks.push({
        key: `bedrock:${record.relativePath}`,
        edition: 'bedrock',
        namespace: 'bedrock',
        relativePath: record.relativePath,
        baseName,
        hanzi: simplified ?? traditional ?? japanese ?? '',
        hanziTraditional: traditional ?? simplified ?? japanese ?? '',
        hanziJapanese: japanese ?? traditional ?? simplified ?? '',
        textureBytes: record.bytes,
        tintMask: record.tintMask,
      });
    }
  }
  blocks.sort((a, b) => {
    const namespaceCompare = a.namespace.localeCompare(b.namespace);
    return namespaceCompare !== 0 ? namespaceCompare : a.relativePath.localeCompare(b.relativePath);
  });
  return blocks;
}

function buildEditionAnalysis(
  edition: 'java' | 'bedrock',
  ctx: Context,
  overrides?: JavaLangOverrides,
): EditionAnalysis {
  const modelOverrides = new Map<string, JavaModelOverride>();
  const blockstateOverrides = new Map<string, JavaBlockstateOverride>();
  const textureCopies = new Map<string, JavaTextureCopy>();
  const overlayBlocks: BlockEntry[] = [];
  const blocks = buildBlocks(
    edition,
    ctx,
    overrides,
    modelOverrides,
    blockstateOverrides,
    textureCopies,
    overlayBlocks,
  );
  const warnings: string[] = [];
  if (edition === 'java') {
    const namespaces = new Set<string>();
    let hasMinecraft = false;
    for (const record of ctx.javaTextures.values()) {
      namespaces.add(record.namespace);
      if (record.namespace === 'minecraft') {
        hasMinecraft = true;
      }
    }
    if (ctx.javaTextures.size > 0 && !ctx.javaBaseProcessed && !hasMinecraft) {
      warnings.push('No vanilla Minecraft version jar was found; only modded blocks are included.');
    }
    if (ctx.javaTextures.size > 0 && blocks.length === 0) {
      warnings.push(
        'Block textures were found, but none matched a zh_cn, zh_tw, or ja_jp translation. Include the full installation folder so assets/indexes and assets/objects are available.',
      );
    }
    return {
      edition: 'java',
      blocks,
      textureCount:
        ctx.javaTextures.size + ctx.javaChestTextures.size + ctx.javaBedTextures.size,
      namespaces: [...namespaces].sort(),
      versionId: ctx.javaVersionId ?? desiredVersionOf(ctx),
      packFormat: ctx.packFormat,
      warnings,
      overlayBlocks: overlayBlocks.length > 0 ? overlayBlocks : undefined,
      modelOverrides: modelOverrides.size > 0 ? [...modelOverrides.values()] : undefined,
      blockstateOverrides:
        blockstateOverrides.size > 0 ? [...blockstateOverrides.values()] : undefined,
      textureCopies: textureCopies.size > 0 ? [...textureCopies.values()] : undefined,
    };
  }

  if (ctx.bedrockTextures.size > 0 && blocks.length === 0) {
    if (ctx.bedrockLangFiles === 0) {
      warnings.push(
        'Block textures were found, but no zh_CN.lang, zh_TW.lang, or ja_JP.lang files were included. Make sure the selected folder contains vanilla/texts/ja_JP.lang.',
      );
    } else {
      warnings.push(
        `Block textures were found, but none matched a Bedrock tile translation in the ${ctx.bedrockLangFiles} loaded zh_CN.lang/zh_TW.lang/ja_JP.lang file${ctx.bedrockLangFiles === 1 ? '' : 's'}.`,
      );
    }
  }
  return {
    edition: 'bedrock',
    blocks,
    textureCount: ctx.bedrockTextures.size,
    namespaces: [],
    minEngineVersion: ctx.bedrockMinEngineVersion,
    warnings,
  };
}

function isPreResourcePackVersion(version: string): boolean {
  const match = version.match(/^1\.(\d+)(?:\.(\d+))?(?:$|[-_ ])/i);
  if (!match) {
    return false;
  }
  const minor = Number(match[1]);
  const patch = match[2] === undefined ? 0 : Number(match[2]);
  return minor < 6 || (minor === 6 && patch < 1);
}

function resolvePackFormat(ctx: Context): number | undefined {
  if (ctx.packFormat !== undefined) {
    return ctx.packFormat;
  }
  const version = ctx.javaVersionId ?? desiredVersionOf(ctx);
  if (version) {
    const fromLookup = parse.lookupPackFormat(version);
    if (fromLookup !== undefined) {
      return fromLookup;
    }
    const fromMap = ctx.versionFormats.get(version);
    if (fromMap !== undefined) {
      return fromMap;
    }
  }
  if (ctx.versionFormats.size > 0) {
    const versions = [...ctx.versionFormats.keys()].sort(parse.compareVersions);
    const latest = versions[versions.length - 1];
    return ctx.versionFormats.get(latest);
  }
  if (ctx.preferredVersions.size > 0) {
    const versions = [...ctx.preferredVersions].sort(parse.compareVersions);
    return parse.lookupPackFormat(versions[versions.length - 1]);
  }
  return undefined;
}

function cloneLangMaps(
  source: Map<string, Map<string, string>>,
): Map<string, Map<string, string>> {
  const clone = new Map<string, Map<string, string>>();
  for (const [namespace, entries] of source) {
    clone.set(namespace, new Map(entries));
  }
  return clone;
}

function packLanguageFor(
  pack: ResourcePackRecord,
  script: Script,
): Map<string, Map<string, string>> {
  if (script === 'traditional') {
    return pack.traditional;
  }
  return script === 'japanese' ? pack.japanese : pack.simplified;
}

function overlayLangMaps(
  base: Map<string, Map<string, string>>,
  packs: ResourcePackRecord[],
  script: Script,
): Map<string, Map<string, string>> {
  const effective = cloneLangMaps(base);
  for (const pack of packs) {
    const source = packLanguageFor(pack, script);
    for (const [namespace, incoming] of source) {
      let target = effective.get(namespace);
      if (!target) {
        target = new Map();
        effective.set(namespace, target);
      }
      for (const [key, value] of incoming) {
        target.set(key, value);
      }
    }
  }
  return effective;
}

function findTranslationConflicts(
  packs: ResourcePackRecord[],
  script: Script,
): TranslationConflict[] {
  const grouped = new Map<
    string,
    { key: string; values: Map<string, Set<string>> }
  >();
  for (const pack of packs) {
    const source = packLanguageFor(pack, script);
    for (const [namespace, entries] of source) {
      for (const [key, value] of entries) {
        const compound = `${namespace}\u0000${key}`;
        let record = grouped.get(compound);
        if (!record) {
          record = { key, values: new Map() };
          grouped.set(compound, record);
        }
        let packNames = record.values.get(value);
        if (!packNames) {
          packNames = new Set();
          record.values.set(value, packNames);
        }
        packNames.add(pack.name);
      }
    }
  }
  const conflicts: TranslationConflict[] = [];
  for (const record of grouped.values()) {
    if (record.values.size < 2) {
      continue;
    }
    const entries = [...record.values.entries()]
      .map(([value, names]) => ({
        value,
        packs: [...names].sort((a, b) => a.localeCompare(b)),
      }))
      .sort((a, b) => a.value.localeCompare(b.value));
    conflicts.push({ key: record.key, entries });
  }
  conflicts.sort((a, b) => a.key.localeCompare(b.key));
  return conflicts;
}

function sortNamespaceNames(namespaces: Iterable<string>): string[] {
  return [...namespaces].sort((a, b) => {
    if (a === 'minecraft') {
      return -1;
    }
    if (b === 'minecraft') {
      return 1;
    }
    return a.localeCompare(b);
  });
}

async function scanZipNamespaces(
  bytes: Uint8Array,
  target: Set<string>,
  depth = 0,
): Promise<void> {
  if (depth > 4) {
    return;
  }
  let zip: ZipArchive;
  try {
    zip = new ZipArchive(bytes);
  } catch {
    return;
  }
  const nested: ZipEntry[] = [];
  for (const entry of zip.entries) {
    if (entry.isDirectory) {
      continue;
    }
    const texture = parse.matchJavaTexture(entry.path);
    if (texture) {
      target.add(texture.namespace);
      continue;
    }
    const ext = parse.extensionOf(entry.path);
    if (
      depth < 4 &&
      (ext === '.jar' || ext === '.zip') &&
      !isIgnoredNestedArchive(entry.path)
    ) {
      nested.push(entry);
    }
  }
  for (const entry of nested) {
    let nestedBytes: Uint8Array;
    try {
      nestedBytes = zip.read(entry);
    } catch {
      continue;
    }
    await scanZipNamespaces(nestedBytes, target, depth + 1);
  }
}

export function applyResourcePackTranslations(
  result: AnalysisResult,
  selectedPackIds: string[],
  script: Script,
): TranslationResolution {
  const state = translationStates.get(result);
  if (!state) {
    return { conflicts: [] };
  }
  const selected = new Set(selectedPackIds);
  const packs = state.resourcePacks.filter((pack) => selected.has(pack.id));
  const conflicts = findTranslationConflicts(packs, script);
  if (state.hasJavaData) {
    result.editions.java = buildEditionAnalysis('java', state.ctx, {
      simplified: overlayLangMaps(state.ctx.javaLang, packs, 'simplified'),
      traditional: overlayLangMaps(state.ctx.javaLangTw, packs, 'traditional'),
      japanese: overlayLangMaps(state.ctx.javaLangJa, packs, 'japanese'),
    });
  }
  return { conflicts };
}

export async function analyzeSources(
  sources: SourceFile[],
  progress: ProgressFn,
  shouldCancel: () => boolean = () => false,
  preferredVersionOverride?: string,
  preferredBedrockVersionOverride?: string,
): Promise<AnalysisResult> {
  const ctx: Context = {
    javaTextures: new Map(),
    javaChestTextures: new Map(),
    javaBedTextures: new Map(),
    javaTextureMeta: new Map(),
    javaModels: new Map(),
    javaModelSources: new Map(),
    javaBlockstates: new Map(),
    javaLang: new Map(),
    javaLangTw: new Map(),
    javaLangJa: new Map(),
    bedrockTextures: new Map(),
    bedrockLang: new Map(),
    bedrockLangTw: new Map(),
    bedrockLangJa: new Map(),
    bedrockLangFiles: 0,
    versionFormats: new Map(),
    versionAssetIndexes: new Map(),
    detectedVersions: new Set(),
    availableVersions: new Set(),
    preferredVersions: new Set(),
    preferredVersionOverride,
    javaBaseProcessed: false,
    warnings: [],
  };

  progress({ message: 'Scanning files…' });

  const folderBaseCandidates: BaseCandidate[] = [];
  const modJars: SourceFile[] = [];
  const archives: SourceFile[] = [];
  const standaloneArchives: SourceFile[] = [];
  const looseAssetSources: SourceFile[] = [];
  const versionJsonSources: SourceFile[] = [];
  const mmcPackSources: SourceFile[] = [];
  const instanceVersions = new Map<string, string>();
  const assetIndexSources: SourceFile[] = [];
  const assetObjectCandidates = new Map<string, SourceFile>();
  const resourcePackZipSources: Array<{
    id: string;
    name: string;
    source: SourceFile;
  }> = [];
  const resourcePackLooseSources: Array<{
    id: string;
    name: string;
    namespace: string;
    script: Script;
    source: SourceFile;
  }> = [];
  const bedrockManifestSources: SourceFile[] = [];
  const bedrockBrarchiveSources: SourceFile[] = [];

  for (const source of sources) {
    const path = parse.normalizePath(source.path || source.file.name);
    if (!path) {
      continue;
    }
    const ext = parse.extensionOf(path);
    const resourcePackZip = matchResourcePackZipPath(path);
    if (resourcePackZip) {
      if (!isOwnGeneratedResourcePack(resourcePackZip.name)) {
        resourcePackZipSources.push({ ...resourcePackZip, source });
      }
      continue;
    }
    const resourcePackLanguage = matchResourcePackLanguagePath(path);
    if (resourcePackLanguage) {
      if (!isOwnGeneratedResourcePack(resourcePackLanguage.name)) {
        resourcePackLooseSources.push({ ...resourcePackLanguage, source });
      }
      continue;
    }
    if (source.fromFolder) {
      if (isIgnoredFolderPath(path)) {
        continue;
      }
      if (parse.getAssetIndexId(path)) {
        assetIndexSources.push(source);
        continue;
      }
      const objectHash = parse.getAssetObjectHash(path);
      if (objectHash) {
        if (!assetObjectCandidates.has(objectHash)) {
          assetObjectCandidates.set(objectHash, source);
        }
        continue;
      }
      if (ext === '.jar') {
        const versionId = parse.getBaseJarVersion(path);
        if (versionId) {
          folderBaseCandidates.push({ versionId, source });
          ctx.availableVersions.add(versionId);
        } else {
          modJars.push(source);
        }
      } else if (ext === '.zip') {
        const relevantZip =
          ext !== '.zip' ||
          /(?:^|\/)(?:resource_packs|behavior_packs|mods|versions)\//i.test(path);
        if (relevantZip) {
          archives.push(source);
        }
      } else if (parse.isVersionJsonPath(path)) {
        versionJsonSources.push(source);
      } else if (parse.isMmcPackPath(path)) {
        mmcPackSources.push(source);
      } else if (parse.isBedrockManifestPath(path)) {
        if (!isBedrockBehaviorPackPath(path)) {
          bedrockManifestSources.push(source);
        }
      } else if (parse.isBedrockBlocksBrarchivePath(path)) {
        bedrockBrarchiveSources.push(source);
      } else if (parse.isRelevantAssetPath(path)) {
        looseAssetSources.push(source);
      }
    } else if (isArchiveExtension(ext)) {
      standaloneArchives.push(source);
    } else if (parse.isVersionJsonPath(path)) {
      versionJsonSources.push(source);
    } else if (parse.isMmcPackPath(path)) {
      mmcPackSources.push(source);
    } else if (parse.isBedrockManifestPath(path)) {
      if (!isBedrockBehaviorPackPath(path)) {
        bedrockManifestSources.push(source);
      }
    } else if (parse.isBedrockBlocksBrarchivePath(path)) {
      bedrockBrarchiveSources.push(source);
    } else if (parse.isRelevantAssetPath(path)) {
      looseAssetSources.push(source);
    }
  }

  const bedrockGroups = new Map<string, BedrockVersionGroup>();
  for (const source of bedrockManifestSources) {
    if (shouldCancel()) {
      throw abortError();
    }
    try {
      const path = parse.normalizePath(source.path || source.file.name);
      const groupId = bedrockGroupKey(path);
      let group = bedrockGroups.get(groupId);
      if (!group) {
        group = { id: groupId };
        bedrockGroups.set(groupId, group);
      }
      recordBedrockGroupManifest(
        group,
        await source.file.text(),
        bedrockPriority(path, source.fromFolder),
      );
    } catch {
      ctx.warnings.push(`Could not read ${basename(source.path || source.file.name)}.`);
    }
  }

  const bedrockDataGroups = new Set<string>();
  const recordBedrockDataGroup = (path: string): void => {
    if (
      parse.isBedrockTexturePath(path) ||
      parse.isBedrockLangPath(path) ||
      parse.isBedrockBlocksBrarchivePath(path)
    ) {
      bedrockDataGroups.add(bedrockGroupKey(path));
    }
  };
  for (const source of looseAssetSources) {
    recordBedrockDataGroup(parse.normalizePath(source.path || source.file.name));
  }
  for (const source of bedrockBrarchiveSources) {
    recordBedrockDataGroup(parse.normalizePath(source.path || source.file.name));
  }
  for (const source of archives) {
    const path = parse.normalizePath(source.path || source.file.name);
    if (bedrockGroupKey(path) !== DEFAULT_BEDROCK_GROUP) {
      bedrockDataGroups.add(bedrockGroupKey(path));
    }
  }

  const bedrockVersionCandidates: BedrockVersionCandidate[] = [];
  for (const group of bedrockGroups.values()) {
    if (group.minEngineVersion && bedrockDataGroups.has(group.id)) {
      bedrockVersionCandidates.push({ id: group.id, version: group.minEngineVersion });
    }
  }
  bedrockVersionCandidates.sort(
    (a, b) =>
      compareVersionTuplesDescending(a.version, b.version) || a.id.localeCompare(b.id),
  );
  const requestedBedrockGroup = preferredBedrockVersionOverride
    ? bedrockVersionCandidates.find(
        (candidate) => candidate.id === preferredBedrockVersionOverride,
      )?.id
    : undefined;
  const activeBedrockGroupId = requestedBedrockGroup ?? bedrockVersionCandidates[0]?.id;
  const activeBedrockGroup = activeBedrockGroupId
    ? bedrockGroups.get(activeBedrockGroupId)
    : undefined;
  if (activeBedrockGroup) {
    ctx.bedrockMinEngineVersion = activeBedrockGroup.minEngineVersion;
    ctx.bedrockMinEnginePriority = activeBedrockGroup.minEnginePriority;
  }
  const belongsToActiveBedrockGroup = (path: string): boolean =>
    activeBedrockGroupId === undefined || bedrockGroupKey(path) === activeBedrockGroupId;
  const isBedrockAssetPath = (path: string): boolean =>
    parse.isBedrockTexturePath(path) || parse.isBedrockLangPath(path);
  const selectedLooseAssetSources = looseAssetSources.filter((source) => {
    const path = parse.normalizePath(source.path || source.file.name);
    return !isBedrockAssetPath(path) || belongsToActiveBedrockGroup(path);
  });
  const selectedBedrockBrarchiveSources = bedrockBrarchiveSources.filter((source) => {
    const path = parse.normalizePath(source.path || source.file.name);
    return belongsToActiveBedrockGroup(path);
  });

  for (const source of versionJsonSources) {
    if (shouldCancel()) {
      throw abortError();
    }
    try {
      const text = await source.file.text();
      const info = parse.parseVersionJson(text);
      const path = parse.normalizePath(source.path || source.file.name);
      const id = info.id ?? parse.getVersionJsonId(path) ?? undefined;
      recordVersionMetadata(ctx, id, info);
    } catch {
      ctx.warnings.push(`Could not read ${basename(source.path)}.`);
    }
  }

  for (const source of mmcPackSources) {
    if (shouldCancel()) {
      throw abortError();
    }
    try {
      const text = await source.file.text();
      const version = parse.parseMmcPack(text);
      if (version) {
        ctx.preferredVersions.add(version);
        const path = parse.normalizePath(source.path || source.file.name);
        const lowerPath = path.toLowerCase();
        if (lowerPath.endsWith('/mmc-pack.json')) {
          instanceVersions.set(lowerPath.slice(0, -'/mmc-pack.json'.length), version);
        }
      }
    } catch {
      ctx.warnings.push(`Could not read ${basename(source.path)}.`);
    }
  }

  const resourcePackById = new Map<string, ResourcePackRecord>();
  const ensureResourcePack = (id: string, name: string): ResourcePackRecord => {
    let record = resourcePackById.get(id);
    if (!record) {
      record = {
        id,
        name,
        simplified: new Map(),
        traditional: new Map(),
        japanese: new Map(),
      };
      resourcePackById.set(id, record);
    }
    return record;
  };

  if (resourcePackZipSources.length > 0 || resourcePackLooseSources.length > 0) {
    progress({ message: 'Reading resource pack translations…' });
  }
  for (const item of resourcePackZipSources) {
    if (shouldCancel()) {
      throw abortError();
    }
    try {
      const bytes = new Uint8Array(await item.source.file.arrayBuffer());
      const zip = new ZipArchive(bytes);
      const record = ensureResourcePack(item.id, item.name);
      for (const entry of zip.entries) {
        if (entry.isDirectory) {
          continue;
        }
        const javaLang = parse.matchJavaLang(entry.path);
        if (!javaLang) {
          continue;
        }
        const parsed = parse.parseJavaLang(decodeText(zip.read(entry)));
        const target = packLanguageFor(record, javaLang.script);
        mergePackLanguage(target, javaLang.namespace, parsed);
      }
    } catch {
      // Ignore unreadable resource packs; they cannot contribute translations.
    }
  }
  for (const item of resourcePackLooseSources) {
    if (shouldCancel()) {
      throw abortError();
    }
    try {
      const text = await item.source.file.text();
      const parsed = parse.parseJavaLang(text);
      const record = ensureResourcePack(item.id, item.name);
      const target = packLanguageFor(record, item.script);
      mergePackLanguage(target, item.namespace, parsed);
    } catch {
      // Ignore unreadable resource pack translation files.
    }
  }

  const resourcePacks = [...resourcePackById.values()].filter(
    (record) => record.simplified.size > 0 || record.traditional.size > 0,
  );
  const nameCounts = new Map<string, number>();
  for (const record of resourcePacks) {
    nameCounts.set(record.name, (nameCounts.get(record.name) ?? 0) + 1);
  }
  for (const record of resourcePacks) {
    if ((nameCounts.get(record.name) ?? 1) <= 1) {
      continue;
    }
    const instanceMatch = record.id.match(/(?:^|\/)instances\/([^/]+)\//i);
    const context = instanceMatch?.[1];
    if (context) {
      record.name = `${record.name} (${context})`;
    }
  }
  resourcePacks.sort((a, b) => a.name.localeCompare(b.name));

  let chosenBase: BaseCandidate | undefined;
  if (folderBaseCandidates.length > 0) {
    if (preferredVersionOverride) {
      chosenBase = folderBaseCandidates.find(
        (candidate) => candidate.versionId === preferredVersionOverride,
      );
    }
    if (!chosenBase) {
      const preferredVersion = preferredVersionOf(ctx);
      if (preferredVersion) {
        chosenBase = folderBaseCandidates.find(
          (candidate) => candidate.versionId === preferredVersion,
        );
      }
    }
    if (!chosenBase) {
      chosenBase = [...folderBaseCandidates].sort((a, b) =>
        compareVersionCandidates(a.versionId, b.versionId),
      )[0];
    }
  }

  const activeVersion = chosenBase?.versionId ?? preferredVersionOverride ?? preferredVersionOf(ctx);
  const belongsToInactiveInstance = (source: SourceFile): boolean => {
    if (!activeVersion || instanceVersions.size === 0) {
      return false;
    }
    const path = parse.normalizePath(source.path || source.file.name).toLowerCase();
    for (const [instanceRoot, instanceVersion] of instanceVersions) {
      if (path.startsWith(`${instanceRoot}/`)) {
        return instanceVersion !== activeVersion;
      }
    }
    return false;
  };
  const selectedModJars = modJars.filter((source) => !belongsToInactiveInstance(source));
  const selectedArchives = archives.filter((source) => {
    if (belongsToInactiveInstance(source)) {
      return false;
    }
    const path = parse.normalizePath(source.path || source.file.name);
    const group = bedrockGroupKey(path);
    return group === DEFAULT_BEDROCK_GROUP || belongsToActiveBedrockGroup(path);
  });

  const processFileArchive = async (source: SourceFile, options: ProcessOptions = {}): Promise<void> => {
    if (shouldCancel()) {
      throw abortError();
    }
    const path = parse.normalizePath(source.path || source.file.name);
    try {
      const bytes = new Uint8Array(await source.file.arrayBuffer());
      await processArchive(bytes, path, ctx, options, progress, shouldCancel);
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        throw error;
      }
      if (!source.fromFolder || parse.extensionOf(path) !== '.zip') {
        ctx.warnings.push(`Could not read ${basename(path)}.`);
      }
    }
  };

  if (chosenBase) {
    await processFileArchive(chosenBase.source, { baseVersionHint: chosenBase.versionId });
  }

  for (const source of [...selectedModJars, ...selectedArchives, ...standaloneArchives]) {
    await processFileArchive(source);
  }

  if (assetIndexSources.length > 0 && assetObjectCandidates.size > 0) {
    const indexById = new Map<string, SourceFile>();
    for (const source of assetIndexSources) {
      const id = parse.getAssetIndexId(parse.normalizePath(source.path || source.file.name));
      if (id) {
        indexById.set(id, source);
      }
    }
    const indexRecords: Array<{
      id: string;
      simplified?: string;
      traditional?: string;
      japanese?: string;
    }> = [];
    for (const [id, source] of indexById) {
      try {
        const text = await source.file.text();
        indexRecords.push({ id, ...parse.parseAssetIndex(text) });
      } catch {
        continue;
      }
    }
    for (const script of ['simplified', 'traditional', 'japanese'] as const) {
      const candidates = indexRecords.flatMap((record) => {
        const hash = record[script];
        return hash ? [{ id: record.id, hash }] : [];
      });
      const chosenHash = selectAssetTranslation(ctx, candidates, (hash) =>
        assetObjectCandidates.has(hash),
      );
      if (!chosenHash) {
        continue;
      }
      const objectSource = assetObjectCandidates.get(chosenHash);
      if (!objectSource) {
        continue;
      }
      try {
        progress({ message: 'Reading translations…' });
        const text = await objectSource.file.text();
        mergeJavaLang(javaLangFor(ctx, script), 'minecraft', parse.parseJavaLang(text));
      } catch {
        ctx.warnings.push('Could not read a translation file from assets/objects.');
      }
    }
  }

  selectedLooseAssetSources.sort((a, b) => {
    const pathA = parse.normalizePath(a.path || a.file.name);
    const pathB = parse.normalizePath(b.path || b.file.name);
    return bedrockPriority(pathA, a.fromFolder) - bedrockPriority(pathB, b.fromFolder);
  });

  for (const source of selectedLooseAssetSources) {
    try {
      await processLooseFile(source, ctx, progress, shouldCancel);
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        throw error;
      }
      ctx.warnings.push(`Could not read ${basename(source.path || source.file.name)}.`);
    }
  }

  selectedBedrockBrarchiveSources.sort(compareBedrockSources);
  for (const source of selectedBedrockBrarchiveSources) {
    const path = parse.normalizePath(source.path || source.file.name);
    try {
      progress({ message: `Reading ${basename(path)}` });
      const bytes = new Uint8Array(await source.file.arrayBuffer());
      const priority = bedrockPriority(path, source.fromFolder);
      if (!processBedrockBlocksBrarchiveBytes(bytes, priority, ctx, shouldCancel)) {
        ctx.warnings.push(`Could not read ${basename(path)}.`);
      }
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        throw error;
      }
      ctx.warnings.push(`Could not read ${basename(path)}.`);
    }
  }

  ctx.packFormat = resolvePackFormat(ctx);

  progress({ message: 'Summarizing detected versions…' });
  const versionNamespaces = new Map<string, Set<string>>();
  const ensureVersionNamespaces = (version: string): Set<string> => {
    let namespaces = versionNamespaces.get(version);
    if (!namespaces) {
      namespaces = new Set();
      versionNamespaces.set(version, namespaces);
    }
    return namespaces;
  };
  for (const version of ctx.availableVersions) {
    ensureVersionNamespaces(version).add('minecraft');
  }
  const fallbackVersion =
    ctx.javaVersionId ??
    desiredVersionOf(ctx) ??
    [...ctx.availableVersions].sort(compareVersionCandidates)[0];
  const instanceRootEntries = [...instanceVersions.entries()].sort(
    (a, b) => b[0].length - a[0].length,
  );
  const versionForPath = (path: string): string | undefined => {
    const lower = path.toLowerCase();
    for (const [instanceRoot, version] of instanceRootEntries) {
      if (lower.startsWith(`${instanceRoot}/`)) {
        return version;
      }
    }
    return (
      parse.getBaseJarVersion(path) ??
      parse.getVersionJsonId(path) ??
      fallbackVersion
    );
  };
  for (const source of selectedLooseAssetSources) {
    const path = parse.normalizePath(source.path || source.file.name);
    const version = versionForPath(path);
    if (!version) {
      continue;
    }
    const texture = parse.matchJavaTexture(path);
    const lang = texture ? null : parse.matchJavaLang(path);
    const namespace = texture?.namespace ?? lang?.namespace;
    if (namespace) {
      ensureVersionNamespaces(version).add(namespace);
    }
  }
  for (const source of [...modJars, ...archives, ...standaloneArchives]) {
    if (shouldCancel()) {
      throw abortError();
    }
    const path = parse.normalizePath(source.path || source.file.name);
    const version = versionForPath(path);
    if (!version) {
      continue;
    }
    try {
      const bytes = new Uint8Array(await source.file.arrayBuffer());
      await scanZipNamespaces(bytes, ensureVersionNamespaces(version));
    } catch {
      // ignore unreadable archives while collecting version namespaces
    }
  }
  const activeVersionId = ctx.javaVersionId ?? desiredVersionOf(ctx) ?? fallbackVersion;
  if (activeVersionId) {
    const namespaces = ensureVersionNamespaces(activeVersionId);
    for (const record of ctx.javaTextures.values()) {
      namespaces.add(record.namespace);
    }
  }
  const javaVersionDetails: JavaVersionInfo[] = [...ctx.availableVersions]
    .sort(compareVersionCandidates)
    .map((version) => ({
      version,
      namespaces: sortNamespaceNames(versionNamespaces.get(version) ?? []),
    }));

  const editions: Partial<Record<'java' | 'bedrock', EditionAnalysis>> = {};
  const hasJavaData =
    ctx.javaTextures.size > 0 ||
    ctx.javaChestTextures.size > 0 ||
    ctx.javaBedTextures.size > 0 ||
    ctx.javaLang.size > 0 ||
    ctx.javaLangTw.size > 0 ||
    ctx.javaLangJa.size > 0 ||
    ctx.javaBaseProcessed ||
    ctx.preferredVersions.size > 0 ||
    ctx.versionFormats.size > 0;
  const hasBedrockData =
    ctx.bedrockTextures.size > 0 ||
    ctx.bedrockLang.size > 0 ||
    ctx.bedrockLangTw.size > 0 ||
    ctx.bedrockLangJa.size > 0;
  if (hasJavaData && hasBedrockData) {
    throw new Error(
      'Mixed input detected: select either a Java installation or a Bedrock resource pack.',
    );
  }
  if (hasJavaData) {
    const detectedJavaVersion = ctx.javaVersionId ?? desiredVersionOf(ctx);
    if (detectedJavaVersion && isPreResourcePackVersion(detectedJavaVersion)) {
      throw new Error(
        `Unsupported Minecraft version: ${detectedJavaVersion} predates resource packs. Minecraft Java 1.6.1 or newer is required.`,
      );
    }
    if (ctx.packFormat === undefined) {
      throw new Error(
        'Could not detect Java pack format from the selected installation. Make sure the Minecraft version files are present.',
      );
    }
    editions.java = buildEditionAnalysis('java', ctx);
  }
  if (hasBedrockData) {
    if (ctx.bedrockMinEngineVersion === undefined) {
      throw new Error(
        'Could not detect Bedrock min engine version from the selected installation. Make sure the Bedrock manifest.json is present.',
      );
    }
    editions.bedrock = buildEditionAnalysis('bedrock', ctx);
  }

  const bedrockVersionDetails: BedrockVersionInfo[] = bedrockVersionCandidates.map(
    ({ id, version }) => ({
      id,
      version: version.join('.'),
    }),
  );
  const result: AnalysisResult = {
    editions,
    warnings: ctx.warnings,
    javaVersions: javaVersionDetails.map((item) => item.version),
    javaVersionDetails,
    bedrockVersions: bedrockVersionDetails.map((item) => item.version),
    bedrockVersionDetails,
    activeBedrockVersionId: activeBedrockGroupId,
    resourcePacks: resourcePacks.map<ResourcePackTranslationInfo>((record) => ({
      id: record.id,
      name: record.name,
      hasSimplified: record.simplified.size > 0,
      hasTraditional: record.traditional.size > 0,
      hasJapanese: record.japanese.size > 0,
    })),
  };
  translationStates.set(result, {
    ctx,
    resourcePacks,
    hasJavaData,
  });
  return result;
}
