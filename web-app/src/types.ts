export type Edition = 'java' | 'bedrock';
export type Script = 'simplified' | 'traditional' | 'japanese';
/** @deprecated Use Script instead. Kept for backwards compatibility. */
export type ChineseScript = Script;
export type Pronunciation = 'pinyin' | 'bopomofo' | 'romaji' | 'furigana' | 'none';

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
  tintMask?: TextureTintMask;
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
  keepTextures: boolean;
  stripJapaneseBlockSuffix?: boolean;
  textureSize: number;
  maxFontSize: number;
  textOpacity: number;
}

export interface GeneratedPack {
  edition: Edition;
  blob: Blob;
  filename: string;
  blockCount: number;
  warnings: string[];
}
