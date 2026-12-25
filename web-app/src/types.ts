export type Edition = 'java' | 'bedrock';
export type ChineseScript = 'simplified' | 'traditional';
export type Pronunciation = 'pinyin' | 'bopomofo' | 'none';

export interface SourceFile {
  path: string;
  file: File;
  fromFolder: boolean;
}

export interface BlockEntry {
  key: string;
  edition: Edition;
  namespace: string;
  relativePath: string;
  baseName: string;
  hanzi: string;
  hanziTraditional: string;
  textureBytes: Uint8Array;
}

export interface EditionAnalysis {
  edition: Edition;
  blocks: BlockEntry[];
  textureCount: number;
  namespaces: string[];
  versionId?: string;
  packFormat?: number;
  warnings: string[];
}

export interface AnalysisResult {
  editions: Partial<Record<Edition, EditionAnalysis>>;
  warnings: string[];
  javaVersions: string[];
}

export interface AnalysisProgress {
  message: string;
}

export interface Settings {
  packName: string;
  script: ChineseScript;
  pronunciation: Pronunciation;
  keepTextures: boolean;
  textureSize: number;
  maxFontSize: number;
  textOpacity: number;
  javaPackFormat: number;
  bedrockMinEngine: string;
}

export interface GeneratedPack {
  edition: Edition;
  blob: Blob;
  filename: string;
  blockCount: number;
  warnings: string[];
}
