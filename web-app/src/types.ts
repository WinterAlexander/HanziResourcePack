export type Edition = 'java' | 'bedrock';
export type Script = 'simplified' | 'traditional' | 'japanese';
/** @deprecated Use Script instead. Kept for backwards compatibility. */
export type ChineseScript = Script;
export type Pronunciation = 'pinyin' | 'bopomofo' | 'romaji' | 'furigana' | 'none';
export type FontChoice = 'sans' | 'classic' | 'serif' | 'handwriting';

export interface FuriganaSegment {
  base: string;
  reading?: string;
}

export interface SourceFile {
  path: string;
  file: File;
  fromFolder: boolean;
}

export interface TextureTintMask {
  width: number;
  height: number;
  alpha: Uint8Array;
}

export interface TextureTextArea {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface BlockEntry {
  key: string;
  edition: Edition;
  namespace: string;
  relativePath: string;
  baseName: string;
  hanzi: string;
  hanziTraditional: string;
  hanziJapanese: string;
  textureBytes: Uint8Array;
  textureMetaBytes?: Uint8Array;
  textureFolder?: string;
  textureTextArea?: TextureTextArea | TextureTextArea[];
  textureTextRotation?: 0 | 180;
  textureScale?: number;
  tintMask?: TextureTintMask;
  textPadding?: number;
  textPaddingX?: number;
  textPaddingY?: number;
  textOnly?: boolean;
}

export interface JavaModelOverride {
  namespace: string;
  relativePath: string;
  textureNamespace?: string;
  textureRelativePath?: string;
  renderType?: string;
  template?: 'torch' | 'cross';
  json?: string;
}

export interface JavaBlockstateOverride {
  namespace: string;
  id: string;
  json: string;
}

export interface JavaTextureCopy {
  namespace: string;
  relativePath: string;
  bytes: Uint8Array;
  metaBytes?: Uint8Array;
}

export interface EditionAnalysis {
  edition: Edition;
  blocks: BlockEntry[];
  textureCount: number;
  namespaces: string[];
  versionId?: string;
  packFormat?: number;
  minEngineVersion?: [number, number, number];
  warnings: string[];
  overlayBlocks?: BlockEntry[];
  modelOverrides?: JavaModelOverride[];
  blockstateOverrides?: JavaBlockstateOverride[];
  textureCopies?: JavaTextureCopy[];
}

export interface JavaVersionInfo {
  version: string;
  namespaces: string[];
}

export interface BedrockVersionInfo {
  id: string;
  version: string;
}

export interface ResourcePackTranslationInfo {
  id: string;
  name: string;
  hasSimplified: boolean;
  hasTraditional: boolean;
  hasJapanese: boolean;
}

export interface TranslationConflict {
  key: string;
  entries: Array<{ value: string; packs: string[] }>;
}

export interface TranslationResolution {
  conflicts: TranslationConflict[];
}

export interface AnalysisResult {
  editions: Partial<Record<Edition, EditionAnalysis>>;
  warnings: string[];
  javaVersions: string[];
  javaVersionDetails: JavaVersionInfo[];
  bedrockVersions: string[];
  bedrockVersionDetails: BedrockVersionInfo[];
  activeBedrockVersionId?: string;
  resourcePacks: ResourcePackTranslationInfo[];
}

export interface AnalysisProgress {
  message: string;
}

export interface Settings {
  packName: string;
  script: Script;
  pronunciation: Pronunciation;
  font: FontChoice;
  keepTextures: boolean;
  stripBlockSuffix?: boolean;
  textureSize: number;
  maxFontSize: number;
  textOpacity: number;
  transformBlocks: boolean;
}

export interface GeneratedPack {
  edition: Edition;
  blob: Blob;
  filename: string;
  blockCount: number;
  warnings: string[];
}
