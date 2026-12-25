import '@fontsource-variable/noto-sans-sc/index.css';
import './style.css';

import { analyzeSources } from './analyze';
import { generatePack } from './generate';
import { toPronunciation } from './pinyin';
import {
  decodeImage,
  disposeImage,
  ensureFonts,
  renderBlockCanvas,
  resolveTextureSize,
} from './render';
import type {
  AnalysisResult,
  BlockEntry,
  Edition,
  EditionAnalysis,
  GeneratedPack,
  Settings,
  SourceFile,
} from './types';

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) {
    throw new Error(`Missing element #${id}`);
  }
  return element as T;
}

const elements = {
  dropzone: byId<HTMLDivElement>('dropzone'),
  pickFolder: byId<HTMLButtonElement>('pick-folder'),
  pickFiles: byId<HTMLButtonElement>('pick-files'),
  folderInput: byId<HTMLInputElement>('folder-input'),
  filesInput: byId<HTMLInputElement>('files-input'),
  sources: byId<HTMLDivElement>('sources'),
  scanStatus: byId<HTMLParagraphElement>('scan-status'),
  osButtons: byId<HTMLDivElement>('os-buttons'),
  packType: byId<HTMLSelectElement>('pack-type'),
  guideCards: byId<HTMLDivElement>('picker-guide-cards'),
  settingsPanel: byId<HTMLElement>('settings-panel'),
  outputPanel: byId<HTMLElement>('output-panel'),
  settingsDoneButton: byId<HTMLButtonElement>('settings-done-btn'),
  packName: byId<HTMLInputElement>('pack-name'),
  javaVersionField: byId<HTMLDivElement>('java-version-field'),
  javaVersion: byId<HTMLSelectElement>('java-version'),
  chineseScript: byId<HTMLSelectElement>('chinese-script'),
  pronunciation: byId<HTMLSelectElement>('pronunciation'),
  hardMode: byId<HTMLInputElement>('hard-mode'),
  textureSize: byId<HTMLInputElement>('texture-size'),
  maxFontSize: byId<HTMLInputElement>('max-font-size'),
  textOpacity: byId<HTMLInputElement>('text-opacity'),
  opacityOutput: byId<HTMLOutputElement>('opacity-output'),
  javaPackFormat: byId<HTMLInputElement>('java-pack-format'),
  packFormatHint: byId<HTMLElement>('pack-format-hint'),
  bedrockMinEngine: byId<HTMLInputElement>('bedrock-min-engine'),
  analysisSummary: byId<HTMLDivElement>('analysis-summary'),
  previewSection: byId<HTMLDivElement>('preview-section'),
  previewGrid: byId<HTMLDivElement>('preview-grid'),
  globalWarnings: byId<HTMLDivElement>('global-warnings'),
  generateButton: byId<HTMLButtonElement>('generate-btn'),
  generateProgress: byId<HTMLDivElement>('generate-progress'),
  progressBar: byId<HTMLDivElement>('progress-bar'),
  progressLabel: byId<HTMLParagraphElement>('progress-label'),
  results: byId<HTMLDivElement>('results'),
};

const EDITION_LABELS: Record<Edition, string> = {
  java: 'Java Edition',
  bedrock: 'Bedrock Edition',
};

const PREVIEW_NAMES = [
  'stone',
  'oak_log',
  'grass_block_top',
  'grass_top',
  'grass_block_side',
  'grass_side',
  'dirt',
  'oak_log_top',
  'oak_planks',
];

type OperatingSystem = 'windows' | 'macos' | 'linux';
type PackType =
  | 'java-vanilla'
  | 'java-prism'
  | 'java-multimc'
  | 'java-modrinth'
  | 'java-curseforge'
  | 'java-other'
  | 'bedrock';

interface GuidePath {
  value: string;
  label?: string;
}

interface GuideCard {
  type: PackType;
  badge: string;
  badgeClass: string;
  title: string;
  what: string;
  paths: GuidePath[];
  steps?: string[];
  note?: string;
}

const FOLDER_STEPS = [
  'Copy the path above to your Minecraft installation.',
  'Click the "Choose folder" button below, which will open a window to select your Minecraft installation folder.',
  'Paste the path in the address bar of that window and press Enter.',
  'Confirm selection.',
];

function detectOperatingSystem(): OperatingSystem {
  const navigatorWithHints = navigator as Navigator & { userAgentData?: { platform?: string } };
  const platform = (navigatorWithHints.userAgentData?.platform || navigator.platform || '').toLowerCase();
  const userAgent = (navigator.userAgent || '').toLowerCase();
  if (platform.includes('win') || userAgent.includes('windows')) {
    return 'windows';
  }
  if (platform.includes('mac') || userAgent.includes('mac os x') || userAgent.includes('macintosh')) {
    return 'macos';
  }
  return 'linux';
}

function getGuideCards(os: OperatingSystem): GuideCard[] {
  const defaultJavaPaths: Record<OperatingSystem, GuidePath[]> = {
    windows: [{ value: '%APPDATA%\\.minecraft' }],
    macos: [{ value: '~/Library/Application Support/minecraft' }],
    linux: [{ value: '~/.minecraft' }],
  };
  const prismPaths: Record<OperatingSystem, GuidePath[]> = {
    windows: [{ value: '%APPDATA%\\PrismLauncher' }],
    macos: [{ value: '~/Library/Application Support/PrismLauncher' }],
    linux: [
      { value: '~/.local/share/PrismLauncher' },
      {
        value: '~/.var/app/org.prismlauncher.PrismLauncher/data/PrismLauncher',
        label: 'Flatpak',
      },
    ],
  };
  const multimcPaths: Record<OperatingSystem, GuidePath[]> = {
    windows: [],
    macos: [{ value: '~/Library/Application Support/MultiMC' }],
    linux: [{ value: '~/.local/share/multimc' }],
  };
  const modrinthPaths: Record<OperatingSystem, GuidePath[]> = {
    windows: [
      { value: '%APPDATA%\\ModrinthApp' },
      { value: '%APPDATA%\\com.modrinth.theseus', label: 'Older versions' },
    ],
    macos: [
      { value: '~/Library/Application Support/ModrinthApp' },
      { value: '~/Library/Application Support/com.modrinth.theseus', label: 'Older versions' },
    ],
    linux: [
      { value: '~/.local/share/ModrinthApp' },
      { value: '~/.local/share/com.modrinth.theseus', label: 'Older versions' },
    ],
  };
  const curseforgePaths: Record<OperatingSystem, GuidePath[]> = {
    windows: [{ value: '%USERPROFILE%\\curseforge\\minecraft' }],
    macos: [{ value: '~/Documents/curseforge/minecraft' }],
    linux: [{ value: '~/Documents/curseforge/minecraft' }],
  };
  const bedrockPaths: Record<OperatingSystem, GuidePath[]> = {
    windows: [
      {
        value: '%APPDATA%\\Minecraft Bedrock\\Users\\Shared\\games\\com.mojang\\resource_packs',
        label: 'New (1.21.120+)',
      },
      {
        value:
          '%LOCALAPPDATA%\\Packages\\Microsoft.MinecraftUWP_8wekyb3d8bbwe\\LocalState\\games\\com.mojang\\resource_packs',
        label: 'Older versions',
      },
    ],
    macos: [],
    linux: [],
  };
  const bedrockNotes: Record<OperatingSystem, string> = {
    windows:
      'Look for the <code>vanilla</code> pack or another full resource pack inside <code>resource_packs</code>.',
    macos:
      'Minecraft Bedrock is not available natively on macOS. If you have a Bedrock resource pack folder or a <code>.mcpack</code> / <code>.zip</code> copy, drop it here.',
    linux:
      'Minecraft Bedrock is not available natively on Linux. If you have a Bedrock resource pack folder or a <code>.mcpack</code> / <code>.zip</code> copy, drop it here.',
  };

  const steps = FOLDER_STEPS;

  return [
    {
      type: 'java-vanilla',
      badge: 'Java Edition',
      badgeClass: 'badge-java',
      title: 'Standard Minecraft Launcher',
      what: '',
      paths: defaultJavaPaths[os],
      steps,
      note: 'Keep the whole folder so textures, mods, and the Chinese language files are all found.',
    },
    {
      type: 'java-prism',
      badge: 'Java Edition',
      badgeClass: 'badge-java',
      title: 'Prism Launcher',
      what: "Choose the launcher's main data folder. It contains <code>instances</code>, <code>assets</code>, and <code>libraries</code>.",
      paths: prismPaths[os],
      steps,
      note: 'For a portable Prism install, pick its main folder.',
    },
    {
      type: 'java-multimc',
      badge: 'Java Edition',
      badgeClass: 'badge-java',
      title: 'MultiMC',
      what: 'Choose the MultiMC folder that contains <code>instances</code>, <code>assets</code>, and <code>libraries</code>.',
      paths: multimcPaths[os],
      steps: multimcPaths[os].length > 0 ? steps : undefined,
      note: 'MultiMC is often portable: on Windows choose the folder where MultiMC was extracted (the folder containing the MultiMC app and <code>instances</code>).',
    },
    {
      type: 'java-modrinth',
      badge: 'Java Edition',
      badgeClass: 'badge-java',
      title: 'Modrinth App',
      what: 'Choose the Modrinth App data folder. It contains <code>meta</code> and <code>profiles</code>.',
      paths: modrinthPaths[os],
      steps,
      note: 'If you changed the App directory in Modrinth settings, choose that folder instead.',
    },
    {
      type: 'java-curseforge',
      badge: 'Java Edition',
      badgeClass: 'badge-java',
      title: 'CurseForge',
      what: 'Choose the CurseForge <code>minecraft</code> folder. It contains <code>Install</code> and <code>Instances</code>.',
      paths: curseforgePaths[os],
      steps,
      note: 'You can also open it from CurseForge: Settings → Minecraft → Open Folder.',
    },
    {
      type: 'java-other',
      badge: 'Java Edition',
      badgeClass: 'badge-java',
      title: 'Other launcher / modpack',
      what: `Choose your launcher's main data folder, or drop an extracted modpack/instance folder or modpack <code>.zip</code>. Most launchers have an "Open Folder" button on the instance.`,
      paths: [],
      note: 'Works with ATLauncher, GDLauncher, custom launcher folders, and modpack archives. If vanilla blocks are missing, also add your Minecraft version jar or assets folder.',
    },
    {
      type: 'bedrock',
      badge: 'Bedrock Edition',
      badgeClass: 'badge-bedrock',
      title: 'Bedrock resource pack',
      what: 'Choose a Bedrock resource pack folder, or drop a <code>.mcpack</code> / <code>.zip</code> copy of the vanilla pack. It needs <code>manifest.json</code>, <code>textures/blocks</code>, and <code>texts/zh_CN.lang</code>.',
      paths: bedrockPaths[os],
      steps: bedrockPaths[os].length > 0 ? steps : undefined,
      note: bedrockNotes[os],
    },
  ];
}

const PACK_TYPES: PackType[] = [
  'java-vanilla',
  'java-prism',
  'java-multimc',
  'java-modrinth',
  'java-curseforge',
  'java-other',
  'bedrock',
];

function getSelectedPackType(): PackType {
  const value = elements.packType.value as PackType;
  return PACK_TYPES.includes(value) ? value : 'java-vanilla';
}

function renderPickerGuide(): void {
  elements.osButtons.querySelectorAll<HTMLButtonElement>('button[data-os]').forEach((button) => {
    const active = button.dataset.os === currentOS;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  const card = getGuideCards(currentOS).find((candidate) => candidate.type === getSelectedPackType());
  elements.guideCards.innerHTML = card
    ? `<article class="guide-card">
        <div class="guide-card-head">
          <span class="guide-badge ${card.badgeClass}">${card.badge}</span>
          <h3>${card.title}</h3>
        </div>
        ${card.what ? `<p class="guide-what">${card.what}</p>` : ''}
        ${card.paths
          .map(
            (path) => `<div class="path-row">
              ${path.label ? `<span class="path-label">${path.label}</span>` : ''}
              <code>${path.value}</code>
              <button type="button" class="copy-btn">Copy path</button>
            </div>`,
          )
          .join('')}
        ${card.steps && card.steps.length > 0 ? `<ul class="guide-steps">${card.steps.map((step) => `<li>${step}</li>`).join('')}</ul>` : ''}
        ${card.note ? `<p class="guide-note">${card.note}</p>` : ''}
      </article>`
    : '';
  elements.guideCards.querySelectorAll<HTMLButtonElement>('.copy-btn').forEach((button) => {
    button.addEventListener('click', () => void copyGuidePath(button));
  });
}

async function copyGuidePath(button: HTMLButtonElement): Promise<void> {
  const code = button.closest('.path-row')?.querySelector('code');
  const text = code?.textContent ?? '';
  if (!code || !text) {
    return;
  }
  let copied = false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      copied = true;
    }
  } catch {
    copied = false;
  }
  if (!copied) {
    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.append(area);
      area.select();
      copied = document.execCommand('copy');
      area.remove();
    } catch {
      copied = false;
    }
  }
  if (!copied) {
    const selection = window.getSelection();
    if (selection) {
      const range = document.createRange();
      range.selectNodeContents(code);
      selection.removeAllRanges();
      selection.addRange(range);
    }
  }
  button.textContent = copied ? 'Copied!' : 'Selected — copy it';
  button.classList.toggle('copied', copied);
  window.setTimeout(() => {
    button.textContent = 'Copy path';
    button.classList.remove('copied');
  }, 1500);
}

interface PreviewItem {
  block: BlockEntry;
  background: CanvasImageSource | null;
  canvasWrap: HTMLDivElement;
}

let sourceFiles: SourceFile[] = [];
let sourceLabels: string[] = [];
let analysis: AnalysisResult | null = null;
let analysisToken = 0;
let analyzing = false;
let generating = false;
let section1Complete = false;
let section2Complete = false;
let packFormatTouched = false;
const selectedEditions = new Set<Edition>();
let previewItems: PreviewItem[] = [];
let selectedJavaVersion: string | null = null;
let previewToken = 0;
let previewFrame = 0;
const detectedOS = detectOperatingSystem();
let currentOS: OperatingSystem = detectedOS;

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    switch (character) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      case "'":
        return '&#39;';
      default:
        return character;
    }
  });
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function formatBytes(size: number): string {
  if (size < 1024) {
    return `${size} B`;
  }
  if (size < 1024 * 1024) {
    return `${(size / 1024).toFixed(1)} KB`;
  }
  return `${(size / (1024 * 1024)).toFixed(2)} MB`;
}

function getSettings(): Settings {
  const sizeText = elements.textureSize.value.trim();
  const size = sizeText === '' ? NaN : Number(sizeText);
  const maxFontText = elements.maxFontSize.value.trim();
  const maxFont = maxFontText === '' ? NaN : Number(maxFontText);
  const opacity = Number(elements.textOpacity.value);
  const packFormatText = elements.javaPackFormat.value.trim();
  const packFormat = packFormatText === '' ? NaN : Number(packFormatText);
  const script = elements.chineseScript.value === 'traditional' ? 'traditional' : 'simplified';
  const pronunciationValue = elements.pronunciation.value;
  const pronunciation =
    pronunciationValue === 'bopomofo' || pronunciationValue === 'none'
      ? pronunciationValue
      : 'pinyin';
  return {
    packName: elements.packName.value.trim() || 'HanziResourcePack',
    script,
    pronunciation,
    keepTextures: !elements.hardMode.checked,
    textureSize: Number.isFinite(size) ? clamp(Math.round(size), 16, 512) : 128,
    maxFontSize:
      Number.isFinite(maxFont) && maxFont > 0 ? clamp(Math.round(maxFont), 4, 2048) : 0,
    textOpacity: Number.isFinite(opacity) ? clamp(opacity / 100, 0, 1) : 1,
    javaPackFormat:
      Number.isFinite(packFormat) && packFormat >= 1
        ? packFormat
        : analysis?.editions.java?.packFormat ?? 42,
    bedrockMinEngine: elements.bedrockMinEngine.value.trim() || '1.20.0',
  };
}

function updateOpacityOutput(): void {
  const value = Number(elements.textOpacity.value);
  elements.opacityOutput.textContent = `${Number.isFinite(value) ? Math.round(value) : 100}%`;
}

function updateJavaVersionControl(result: AnalysisResult): void {
  const versions = result.javaVersions;
  if (versions.length === 0) {
    elements.javaVersionField.hidden = true;
    elements.javaVersion.replaceChildren();
    return;
  }
  if (selectedJavaVersion && !versions.includes(selectedJavaVersion)) {
    selectedJavaVersion = null;
  }
  const chosen = selectedJavaVersion ?? result.editions.java?.versionId ?? versions[0];
  elements.javaVersionField.hidden = false;
  elements.javaVersion.replaceChildren(
    ...versions.map((version) => {
      const option = document.createElement('option');
      option.value = version;
      option.textContent = version;
      return option;
    }),
  );
  elements.javaVersion.value = versions.includes(chosen) ? chosen : versions[0];
}

function updatePackFormatHint(): void {
  const detected = analysis?.editions.java?.packFormat;
  const version = analysis?.editions.java?.versionId;
  if (packFormatTouched) {
    elements.packFormatHint.textContent =
      detected !== undefined
        ? `Detected ${detected}${version ? ` for Minecraft ${version}` : ''}; your override is kept.`
        : 'Manual override.';
  } else if (detected !== undefined) {
    elements.packFormatHint.textContent = `Detected${version ? ` from Minecraft ${version}` : ''}: ${detected}.`;
  } else {
    elements.packFormatHint.textContent = 'Auto-detected from your installation when available.';
  }
}

function updateSectionLocks(): void {
  const settingsLocked = !section1Complete;
  const outputLocked = !section1Complete || !section2Complete;
  elements.settingsPanel.classList.toggle('is-locked', settingsLocked);
  elements.outputPanel.classList.toggle('is-locked', outputLocked);
  elements.settingsPanel.toggleAttribute('inert', settingsLocked);
  elements.outputPanel.toggleAttribute('inert', outputLocked);
  elements.settingsPanel.setAttribute('aria-disabled', String(settingsLocked));
  elements.outputPanel.setAttribute('aria-disabled', String(outputLocked));
  elements.settingsDoneButton.disabled = settingsLocked || analyzing || generating || section2Complete;
  elements.settingsDoneButton.textContent = section2Complete
    ? 'Settings confirmed'
    : 'Continue to generate';
}

function updateGenerateButton(): void {
  updateSectionLocks();
  const hasBlocks =
    analysis !== null &&
    [...selectedEditions].some(
      (edition) => (analysis?.editions[edition]?.blocks.length ?? 0) > 0,
    );
  elements.generateButton.disabled =
    analyzing || generating || !hasBlocks || !section1Complete || !section2Complete;
  elements.generateButton.textContent = generating
    ? 'Generating…'
    : analyzing
      ? 'Analyzing…'
      : 'Generate resource packs';
}

function renderSources(): void {
  elements.sources.replaceChildren();
  if (sourceLabels.length === 0) {
    elements.sources.hidden = true;
    return;
  }
  elements.sources.hidden = false;

  const head = document.createElement('div');
  head.className = 'sources-head';
  const label = document.createElement('span');
  label.textContent = `${sourceLabels.length} source${sourceLabels.length === 1 ? '' : 's'}`;
  const clear = document.createElement('button');
  clear.type = 'button';
  clear.className = 'link-btn';
  clear.textContent = 'Clear';
  clear.addEventListener('click', clearSources);
  head.append(label, clear);

  const chips = document.createElement('div');
  chips.className = 'source-chips';
  const unique = [...new Set(sourceLabels)];
  const visible = unique.slice(0, 8);
  for (const text of visible) {
    const chip = document.createElement('span');
    chip.className = 'chip';
    chip.textContent = text;
    chip.title = text;
    chips.append(chip);
  }
  if (unique.length > visible.length) {
    const more = document.createElement('span');
    more.className = 'chip chip-more';
    more.textContent = `+${unique.length - visible.length} more`;
    chips.append(more);
  }

  elements.sources.append(head, chips);
}

function disposePreviewItems(): void {
  for (const item of previewItems) {
    if (item.background) {
      disposeImage(item.background);
    }
  }
  previewItems = [];
  elements.previewGrid.replaceChildren();
  elements.previewSection.hidden = true;
}

function clearPreviews(): void {
  previewToken++;
  disposePreviewItems();
}

function pickPreviewBlocks(): BlockEntry[] {
  if (!analysis) {
    return [];
  }
  const order: Edition[] = ['java', 'bedrock'];
  const primary =
    order.find(
      (edition) =>
        selectedEditions.has(edition) &&
        (analysis?.editions[edition]?.blocks.length ?? 0) > 0,
    ) ??
    order.find((edition) => (analysis?.editions[edition]?.blocks.length ?? 0) > 0);
  if (!primary) {
    return [];
  }
  const blocks = analysis.editions[primary]?.blocks ?? [];
  const picked: BlockEntry[] = [];
  const used = new Set<string>();
  for (const name of PREVIEW_NAMES) {
    const block = blocks.find((candidate) => candidate.baseName.toLowerCase() === name);
    if (block && !used.has(block.key)) {
      picked.push(block);
      used.add(block.key);
      if (picked.length >= 3) {
        break;
      }
    }
  }
  for (const block of blocks) {
    if (picked.length >= 3) {
      break;
    }
    if (!used.has(block.key)) {
      picked.push(block);
      used.add(block.key);
    }
  }
  return picked;
}

function renderPreviews(): void {
  if (previewItems.length === 0) {
    return;
  }
  const settings = getSettings();
  for (const item of previewItems) {
    const hanzi = settings.script === 'traditional' ? item.block.hanziTraditional : item.block.hanzi;
    const pronunciation = toPronunciation(hanzi, settings.pronunciation);
    const background = settings.keepTextures ? item.background : null;
    const outputSize = resolveTextureSize(item.block.textureBytes, settings.textureSize);
    const canvas = renderBlockCanvas(
      hanzi,
      pronunciation,
      background,
      settings,
      false,
      outputSize,
    ) as HTMLCanvasElement;
    canvas.title = hanzi;
    item.canvasWrap.replaceChildren(canvas);
  }
}

function schedulePreviewRender(): void {
  if (previewItems.length === 0) {
    return;
  }
  if (previewFrame) {
    cancelAnimationFrame(previewFrame);
  }
  previewFrame = requestAnimationFrame(() => {
    previewFrame = 0;
    renderPreviews();
  });
}

async function setupPreviews(tokenAtStart: number): Promise<void> {
  const token = ++previewToken;
  disposePreviewItems();
  if (tokenAtStart !== analysisToken) {
    return;
  }
  const blocks = pickPreviewBlocks();
  if (blocks.length === 0) {
    return;
  }
  elements.previewSection.hidden = false;

  const items: PreviewItem[] = blocks.map((block) => {
    const wrap = document.createElement('div');
    wrap.className = 'preview-item';
    const canvasWrap = document.createElement('div');
    canvasWrap.className = 'preview-canvas-wrap';
    wrap.append(canvasWrap);
    elements.previewGrid.append(wrap);
    return { block, background: null, canvasWrap };
  });
  previewItems = items;

  await Promise.all(
    items.map(async (item) => {
      try {
        const image = await decodeImage(item.block.textureBytes);
        if (token !== previewToken) {
          disposeImage(image);
          return;
        }
        item.background = image;
      } catch {
        item.background = null;
      }
    }),
  );
  if (token !== previewToken) {
    return;
  }
  const fontText = items
    .map(({ block }) =>
      [
        block.hanzi,
        block.hanziTraditional,
        toPronunciation(block.hanzi, 'pinyin') ?? '',
        toPronunciation(block.hanziTraditional, 'pinyin') ?? '',
        toPronunciation(block.hanzi, 'bopomofo') ?? '',
        toPronunciation(block.hanziTraditional, 'bopomofo') ?? '',
      ].join(' '),
    )
    .join(' ');
  await ensureFonts(fontText);
  if (token !== previewToken) {
    return;
  }
  renderPreviews();
}

function renderLoadingSummary(message: string): void {
  elements.analysisSummary.className = 'summary loading';
  elements.analysisSummary.replaceChildren();
  const spinner = document.createElement('span');
  spinner.className = 'spinner';
  const text = document.createElement('span');
  text.textContent = message;
  elements.analysisSummary.append(spinner, text);
}

function renderEmptySummary(): void {
  elements.analysisSummary.className = 'summary empty';
  elements.analysisSummary.textContent = 'Add files to analyze your Minecraft installation.';
  elements.globalWarnings.hidden = true;
  elements.globalWarnings.replaceChildren();
  elements.previewSection.hidden = true;
}

function renderEditionCard(edition: Edition, info: EditionAnalysis): string {
  const checked = selectedEditions.has(edition) && info.blocks.length > 0;
  const disabled = info.blocks.length === 0;
  const versionPill =
    edition === 'java' && info.versionId
      ? `<span class="pill">Minecraft ${escapeHtml(info.versionId)}</span>`
      : '';
  const stats =
    edition === 'java'
      ? `<div class="stats">
          <div class="stat"><strong>${info.blocks.length.toLocaleString()}</strong><span>blocks ready</span></div>
          <div class="stat"><strong>${info.textureCount.toLocaleString()}</strong><span>textures found</span></div>
          <div class="stat"><strong>${info.namespaces.length.toLocaleString()}</strong><span>namespaces</span></div>
        </div>`
      : `<div class="stats two">
          <div class="stat"><strong>${info.blocks.length.toLocaleString()}</strong><span>blocks ready</span></div>
          <div class="stat"><strong>${info.textureCount.toLocaleString()}</strong><span>textures found</span></div>
        </div>`;
  let namespaces = '';
  if (edition === 'java' && info.namespaces.length > 0) {
    const visible = info.namespaces.slice(0, 12);
    const suffix = info.namespaces.length > visible.length ? ` +${info.namespaces.length - visible.length} more` : '';
    namespaces = `<p class="namespaces">Namespaces: ${escapeHtml(visible.join(', '))}${suffix}</p>`;
  }
  const warnings = info.warnings.length
    ? `<div class="warnings">${info.warnings.map((warning) => `<p>${escapeHtml(warning)}</p>`).join('')}</div>`
    : '';
  const note =
    info.blocks.length === 0
      ? '<p class="edition-note">No matching 汉字 block translations were found for this edition.</p>'
      : '';
  return `<div class="edition-card">
    <div class="edition-head">
      <label class="edition-check">
        <input type="checkbox" data-edition="${edition}" ${checked ? 'checked' : ''} ${disabled ? 'disabled' : ''} />
        <span>${EDITION_LABELS[edition]}</span>
      </label>
      ${versionPill}
    </div>
    ${stats}
    ${namespaces}
    ${note}
    ${warnings}
  </div>`;
}

function renderAnalysisSummary(): void {
  const entries: Array<[Edition, EditionAnalysis]> = [];
  for (const edition of ['java', 'bedrock'] as Edition[]) {
    const info = analysis?.editions[edition];
    if (info) {
      entries.push([edition, info]);
    }
  }

  if (!analysis || entries.length === 0) {
    elements.analysisSummary.className = 'summary empty';
    elements.analysisSummary.innerHTML = `<p class="summary-error">No Minecraft Java or Bedrock block textures were found.</p><p>Select a .minecraft or Prism Launcher folder, a modpack archive, a version jar, or a Bedrock resource pack folder such as resource_packs/vanilla.</p>`;
    return;
  }

  elements.analysisSummary.className = 'summary';
  elements.analysisSummary.innerHTML = entries
    .map(([edition, info]) => renderEditionCard(edition, info))
    .join('');

  elements.analysisSummary
    .querySelectorAll<HTMLInputElement>('input[data-edition]')
    .forEach((input) => {
      input.addEventListener('change', () => {
        const edition = input.dataset.edition as Edition;
        if (input.checked) {
          selectedEditions.add(edition);
        } else {
          selectedEditions.delete(edition);
        }
        updateGenerateButton();
      });
    });
}

function renderGlobalWarnings(): void {
  const warnings = analysis?.warnings ?? [];
  if (warnings.length === 0) {
    elements.globalWarnings.hidden = true;
    elements.globalWarnings.replaceChildren();
    return;
  }
  elements.globalWarnings.hidden = false;
  elements.globalWarnings.innerHTML = warnings
    .map((warning) => `<p>${escapeHtml(warning)}</p>`)
    .join('');
}

function renderResults(results: GeneratedPack[]): void {
  elements.results.replaceChildren();
  for (const result of results) {
    const card = document.createElement('div');
    card.className = 'result-card';
    const info = document.createElement('div');
    const title = document.createElement('strong');
    title.textContent = result.filename;
    title.title = result.filename;
    const meta = document.createElement('span');
    meta.textContent = `${EDITION_LABELS[result.edition]} · ${result.blockCount.toLocaleString()} blocks · ${formatBytes(result.blob.size)}`;
    info.append(title, meta);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn primary small';
    button.textContent = 'Download';
    button.addEventListener('click', () => downloadGenerated(result));
    card.append(info, button);
    if (result.warnings.length > 0) {
      const warning = document.createElement('p');
      warning.className = 'result-warning';
      warning.textContent = result.warnings.join(' ');
      card.append(warning);
    }
    elements.results.append(card);
  }
}

function downloadGenerated(result: GeneratedPack): void {
  const url = URL.createObjectURL(result.blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = result.filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function clearResults(): void {
  elements.results.replaceChildren();
  elements.generateProgress.hidden = true;
  elements.progressBar.style.width = '0%';
  elements.progressLabel.textContent = '';
}

function clearSources(): void {
  if (generating) {
    return;
  }
  sourceFiles = [];
  sourceLabels = [];
  analysisToken++;
  analysis = null;
  selectedEditions.clear();
  selectedJavaVersion = null;
  section1Complete = false;
  section2Complete = false;
  packFormatTouched = false;
  analyzing = false;
  elements.javaVersionField.hidden = true;
  elements.javaVersion.replaceChildren();
  elements.folderInput.value = '';
  elements.filesInput.value = '';
  elements.scanStatus.textContent = '';
  elements.javaPackFormat.value = '42';
  renderSources();
  clearPreviews();
  renderEmptySummary();
  clearResults();
  updatePackFormatHint();
  updateGenerateButton();
}

function addSources(sources: SourceFile[], labels: string[]): void {
  if (sources.length === 0 || generating) {
    return;
  }
  sourceFiles.push(...sources);
  sourceLabels.push(...labels);
  renderSources();
  void runAnalysis();
}

async function runAnalysis(): Promise<void> {
  const token = ++analysisToken;
  analysis = null;
  selectedEditions.clear();
  section1Complete = false;
  section2Complete = false;
  analyzing = false;
  updateSectionLocks();
  clearPreviews();
  clearResults();
  elements.globalWarnings.hidden = true;
  elements.globalWarnings.replaceChildren();

  if (sourceFiles.length === 0) {
    renderEmptySummary();
    updateGenerateButton();
    return;
  }

  analyzing = true;
  updateGenerateButton();
  renderLoadingSummary('Scanning files…');
  elements.scanStatus.textContent = 'Scanning files…';

  try {
    const result = await analyzeSources(
      [...sourceFiles],
      (progress) => {
        if (token !== analysisToken) {
          return;
        }
        elements.scanStatus.textContent = progress.message;
        renderLoadingSummary(progress.message);
      },
      () => token !== analysisToken,
      selectedJavaVersion ?? undefined,
    );
    if (token !== analysisToken) {
      return;
    }
    analysis = result;
    section1Complete = true;
    analyzing = false;
    updateGenerateButton();
    updateJavaVersionControl(result);
    for (const edition of ['java', 'bedrock'] as Edition[]) {
      if ((result.editions[edition]?.blocks.length ?? 0) > 0) {
        selectedEditions.add(edition);
      }
    }
    elements.scanStatus.textContent = '';
    renderAnalysisSummary();
    renderGlobalWarnings();
    if (!packFormatTouched) {
      const detected = result.editions.java?.packFormat;
      if (detected !== undefined) {
        elements.javaPackFormat.value = String(detected);
      }
    }
    updatePackFormatHint();
    await setupPreviews(token);
  } catch (error) {
    if (token !== analysisToken || (error instanceof Error && error.name === 'AbortError')) {
      return;
    }
    analysis = null;
    elements.scanStatus.textContent = '';
    elements.analysisSummary.className = 'summary empty';
    elements.analysisSummary.textContent = `Could not read the selected files: ${error instanceof Error ? error.message : String(error)}`;
  } finally {
    if (token === analysisToken) {
      analyzing = false;
      updateGenerateButton();
    }
  }
}

async function generateSelected(): Promise<void> {
  if (!analysis || generating || !section1Complete || !section2Complete) {
    return;
  }
  const editions = (['java', 'bedrock'] as Edition[]).filter(
    (edition) =>
      selectedEditions.has(edition) && (analysis?.editions[edition]?.blocks.length ?? 0) > 0,
  );
  if (editions.length === 0) {
    return;
  }

  const settings = getSettings();
  generating = true;
  updateGenerateButton();
  elements.results.replaceChildren();
  elements.generateProgress.hidden = false;
  elements.progressBar.style.width = '0%';
  elements.progressLabel.textContent = 'Preparing…';

  const ready: GeneratedPack[] = [];
  try {
    for (let index = 0; index < editions.length; index++) {
      const edition = editions[index];
      const result = await generatePack(
        analysis,
        edition,
        settings,
        (current, total, name) => {
          const overall = (index + current / Math.max(1, total)) / editions.length;
          elements.progressBar.style.width = `${Math.round(overall * 100)}%`;
          elements.progressLabel.textContent = `${EDITION_LABELS[edition]}: ${current.toLocaleString()} / ${total.toLocaleString()} · ${name}`;
        },
      );
      ready.push(result);
    }
    elements.progressBar.style.width = '100%';
    elements.progressLabel.textContent =
      ready.length === 1
        ? 'Pack ready.'
        : `${ready.length} packs ready — download each below.`;
    renderResults(ready);
    if (ready.length === 1) {
      downloadGenerated(ready[0]);
    }
  } catch (error) {
    elements.progressBar.style.width = '0%';
    elements.progressLabel.textContent = `Generation failed: ${error instanceof Error ? error.message : String(error)}`;
  } finally {
    generating = false;
    updateGenerateButton();
  }
}

function fileFromEntry(entry: FileSystemFileEntry): Promise<File> {
  return new Promise((resolve, reject) => entry.file(resolve, reject));
}

async function walkDirectory(
  entry: FileSystemDirectoryEntry,
  prefix: string,
  output: SourceFile[],
): Promise<void> {
  const reader = entry.createReader();
  for (;;) {
    const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => {
      reader.readEntries(resolve, reject);
    });
    if (batch.length === 0) {
      break;
    }
    for (const child of batch) {
      const path = `${prefix}/${child.name}`;
      if (child.isDirectory) {
        await walkDirectory(child as FileSystemDirectoryEntry, path, output);
      } else if (child.isFile) {
        const file = await fileFromEntry(child as FileSystemFileEntry);
        output.push({ path, file, fromFolder: true });
      }
    }
  }
}

async function collectDropped(
  dataTransfer: DataTransfer,
): Promise<{ sources: SourceFile[]; labels: string[] }> {
  const sources: SourceFile[] = [];
  const labels: string[] = [];
  const roots: Array<{ entry: FileSystemEntry | null; file: File | null; name: string }> = [];

  const items = dataTransfer.items ? Array.from(dataTransfer.items) : [];
  for (const item of items) {
    if (item.kind !== 'file') {
      continue;
    }
    const entry = typeof item.webkitGetAsEntry === 'function' ? item.webkitGetAsEntry() : null;
    const file = entry ? null : item.getAsFile();
    roots.push({ entry, file, name: entry?.name ?? file?.name ?? 'File' });
  }
  if (roots.length === 0) {
    for (const file of Array.from(dataTransfer.files ?? [])) {
      roots.push({ entry: null, file, name: file.name });
    }
  }

  for (const root of roots) {
    if (root.entry) {
      if (root.entry.isDirectory) {
        labels.push(root.entry.name);
        await walkDirectory(root.entry as FileSystemDirectoryEntry, root.entry.name, sources);
      } else if (root.entry.isFile) {
        const file = await fileFromEntry(root.entry as FileSystemFileEntry);
        sources.push({ path: root.entry.name, file, fromFolder: false });
        labels.push(root.entry.name);
      }
    } else if (root.file) {
      sources.push({ path: root.file.name, file: root.file, fromFolder: false });
      labels.push(root.file.name);
    }
  }

  return { sources, labels };
}

elements.pickFolder.addEventListener('click', (event) => {
  event.stopPropagation();
  elements.folderInput.click();
});

elements.pickFiles.addEventListener('click', (event) => {
  event.stopPropagation();
  elements.filesInput.click();
});

elements.dropzone.addEventListener('click', () => {
  elements.folderInput.click();
});

elements.dropzone.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    elements.folderInput.click();
  }
});

elements.folderInput.addEventListener('change', () => {
  const files = Array.from(elements.folderInput.files ?? []);
  elements.folderInput.value = '';
  if (files.length === 0) {
    return;
  }
  const sources: SourceFile[] = files.map((file) => ({
    path: file.webkitRelativePath || file.name,
    file,
    fromFolder: true,
  }));
  const roots = [...new Set(sources.map((source) => source.path.split('/')[0]).filter(Boolean))];
  addSources(sources, roots.length > 0 ? roots : ['Folder']);
});

elements.filesInput.addEventListener('change', () => {
  const files = Array.from(elements.filesInput.files ?? []);
  elements.filesInput.value = '';
  if (files.length === 0) {
    return;
  }
  const sources: SourceFile[] = files.map((file) => ({
    path: file.name,
    file,
    fromFolder: false,
  }));
  addSources(sources, files.map((file) => file.name));
});

for (const type of ['dragenter', 'dragover'] as const) {
  elements.dropzone.addEventListener(type, (event) => {
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'copy';
    }
    elements.dropzone.classList.add('dragover');
  });
}

elements.dropzone.addEventListener('dragleave', (event) => {
  const related = event.relatedTarget;
  if (!(related instanceof Node) || !elements.dropzone.contains(related)) {
    elements.dropzone.classList.remove('dragover');
  }
});

elements.dropzone.addEventListener('drop', async (event) => {
  event.preventDefault();
  event.stopPropagation();
  elements.dropzone.classList.remove('dragover');
  if (!event.dataTransfer) {
    return;
  }
  const collected = await collectDropped(event.dataTransfer);
  addSources(collected.sources, collected.labels);
});

window.addEventListener('dragover', (event) => event.preventDefault());
window.addEventListener('drop', (event) => event.preventDefault());

elements.textOpacity.addEventListener('input', () => {
  updateOpacityOutput();
  schedulePreviewRender();
});

elements.textureSize.addEventListener('input', schedulePreviewRender);
elements.maxFontSize.addEventListener('input', schedulePreviewRender);
elements.chineseScript.addEventListener('change', schedulePreviewRender);
elements.pronunciation.addEventListener('change', schedulePreviewRender);
elements.hardMode.addEventListener('change', schedulePreviewRender);
elements.javaPackFormat.addEventListener('input', () => {
  packFormatTouched = true;
  updatePackFormatHint();
});

elements.javaVersion.addEventListener('change', () => {
  selectedJavaVersion = elements.javaVersion.value || null;
  if (sourceFiles.length > 0) {
    void runAnalysis();
  }
});

elements.settingsDoneButton.addEventListener('click', () => {
  if (!section1Complete || analyzing) {
    return;
  }
  section2Complete = true;
  updateGenerateButton();
});

elements.osButtons.addEventListener('click', (event) => {
  const target = event.target;
  if (!(target instanceof HTMLButtonElement)) {
    return;
  }
  const os = target.dataset.os;
  if (os !== 'windows' && os !== 'macos' && os !== 'linux') {
    return;
  }
  currentOS = os;
  renderPickerGuide();
});

elements.packType.addEventListener('change', () => {
  renderPickerGuide();
});

window.addEventListener('pageshow', () => {
  renderPickerGuide();
  window.setTimeout(renderPickerGuide, 0);
});

elements.generateButton.addEventListener('click', () => {
  void generateSelected();
});

renderPickerGuide();
updateOpacityOutput();
updatePackFormatHint();
updateGenerateButton();
