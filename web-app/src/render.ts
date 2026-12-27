import type { FuriganaSegment, Settings } from './types';

export type RenderCanvas = HTMLCanvasElement | OffscreenCanvas;

const FONT_STACK =
  '"Noto Sans SC Variable", "Noto Sans SC", "Noto Sans CJK SC", "Microsoft JhengHei", "PingFang TC", "Microsoft YaHei", "PingFang SC", "WenQuanYi Micro Hei", sans-serif';

let sampleCanvas: HTMLCanvasElement | null = null;
const backgroundLightCache = new WeakMap<object, boolean>();

export function canReadCanvasPixels(): boolean {
  if (typeof document === 'undefined') {
    return false;
  }
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 4;
    canvas.height = 4;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) {
      return false;
    }
    context.fillStyle = '#123456';
    context.fillRect(0, 0, 4, 4);
    const pixel = context.getImageData(0, 0, 1, 1).data;
    return pixel[0] === 0x12 && pixel[1] === 0x34 && pixel[2] === 0x56 && pixel[3] === 255;
  } catch {
    return false;
  }
}

export async function ensureFonts(text: string): Promise<void> {
  if (!text || typeof document === 'undefined' || !document.fonts) {
    return;
  }
  try {
    await Promise.all([
      document.fonts.load(`700 64px "Noto Sans SC Variable"`, text),
      document.fonts.load(`400 64px "Noto Sans SC Variable"`, text),
    ]);
  } catch {
    return;
  }
}

export function getPngDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 24) {
    return null;
  }
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  for (let index = 0; index < signature.length; index++) {
    if (bytes[index] !== signature[index]) {
      return null;
    }
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(16, false);
  const height = view.getUint32(20, false);
  if (width === 0 || height === 0) {
    return null;
  }
  return { width, height };
}

export function resolveTextureSize(bytes: Uint8Array, requestedSize: number): number {
  const dimensions = getPngDimensions(bytes);
  const inputSize = dimensions ? Math.max(dimensions.width, dimensions.height) : 0;
  return Math.max(8, Math.round(requestedSize), inputSize);
}

export function createCanvas(size: number, offscreen: boolean): RenderCanvas {
  if (offscreen && typeof OffscreenCanvas !== 'undefined') {
    return new OffscreenCanvas(size, size);
  }
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return canvas;
}

function getSampleContext(): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined') {
    return null;
  }
  if (!sampleCanvas) {
    sampleCanvas = document.createElement('canvas');
    sampleCanvas.width = 16;
    sampleCanvas.height = 16;
  }
  return sampleCanvas.getContext('2d', { willReadFrequently: true });
}

function isBackgroundLight(background: CanvasImageSource): boolean {
  if (typeof background === 'object' && background !== null) {
    const cached = backgroundLightCache.get(background);
    if (cached !== undefined) {
      return cached;
    }
  }
  const context = getSampleContext();
  if (!context) {
    return false;
  }
  context.clearRect(0, 0, 16, 16);
  let result = false;
  try {
    context.drawImage(background, 0, 0, 16, 16);
    const data = context.getImageData(0, 0, 16, 16).data;
    let weight = 0;
    let red = 0;
    let green = 0;
    let blue = 0;
    for (let i = 0; i < data.length; i += 4) {
      const alpha = data[i + 3] / 255;
      if (alpha < 0.05) {
        continue;
      }
      red += data[i] * alpha;
      green += data[i + 1] * alpha;
      blue += data[i + 2] * alpha;
      weight += alpha;
    }
    if (weight > 0) {
      const gray = (0.299 * red + 0.587 * green + 0.114 * blue) / weight;
      result = gray >= 128;
    }
  } catch {
    result = false;
  }
  if (typeof background === 'object' && background !== null) {
    backgroundLightCache.set(background, result);
  }
  return result;
}

function fitHanziFont(
  context: CanvasRenderingContext2D,
  hanzi: string,
  size: number,
  withPronunciation: boolean,
  maxFontSize: number,
): number {
  const cap = maxFontSize > 0 ? Math.floor(maxFontSize) : Math.floor(size);
  let fontSize = Math.max(4, Math.min(Math.floor(size), cap));
  for (;;) {
    context.font = `700 ${fontSize}px ${FONT_STACK}`;
    const metrics = context.measureText(hanzi);
    const height = fontSize * 1.15;
    const lineCount = withPronunciation ? 2 : 1;
    if (fontSize <= 4 || (height * lineCount <= size && metrics.width <= size)) {
      return fontSize;
    }
    fontSize--;
  }
}

function fitPinyinFont(
  context: CanvasRenderingContext2D,
  pinyin: string,
  size: number,
  hanziFontSize: number,
  maxFontSize: number,
): number {
  const cap = maxFontSize > 0 ? Math.floor(maxFontSize) : hanziFontSize + 1;
  let fontSize = Math.max(4, Math.floor(Math.min(hanziFontSize + 1, cap)));
  for (;;) {
    context.font = `400 ${fontSize}px ${FONT_STACK}`;
    const metrics = context.measureText(pinyin);
    const height = fontSize * 1.15;
    if (fontSize <= 3 || (height * 2 <= size && metrics.width <= size)) {
      return fontSize;
    }
    fontSize--;
  }
}

interface FuriganaSlot {
  base: string;
  reading?: string;
  width: number;
}

interface FuriganaLayout {
  baseFont: string;
  readingFont: string;
  slots: FuriganaSlot[];
  totalWidth: number;
  totalHeight: number;
  baseHeight: number;
  readingHeight: number;
  gap: number;
}

function layoutFurigana(
  context: CanvasRenderingContext2D,
  segments: FuriganaSegment[],
  size: number,
  maxFontSize: number,
): FuriganaLayout {
  const cap = maxFontSize > 0 ? Math.floor(maxFontSize) : Math.floor(size);
  let fontSize = Math.max(4, Math.min(Math.floor(size), cap));
  for (;;) {
    const readingFontSize = Math.max(3, Math.floor(fontSize * 0.42));
    const baseFont = `700 ${fontSize}px ${FONT_STACK}`;
    const readingFont = `400 ${readingFontSize}px ${FONT_STACK}`;
    const baseHeight = fontSize * 1.15;
    const readingHeight = readingFontSize * 1.15;
    const gap = Math.max(1, Math.round(fontSize * 0.05));
    const slots: FuriganaSlot[] = segments.map((segment) => {
      context.font = baseFont;
      const baseWidth = context.measureText(segment.base).width;
      let readingWidth = 0;
      if (segment.reading) {
        context.font = readingFont;
        readingWidth = context.measureText(segment.reading).width;
      }
      return {
        base: segment.base,
        reading: segment.reading,
        width: Math.max(baseWidth, readingWidth),
      };
    });
    const totalWidth = slots.reduce((sum, slot) => sum + slot.width, 0);
    const totalHeight = baseHeight + gap + readingHeight;
    if (fontSize <= 4 || (totalWidth <= size && totalHeight <= size)) {
      return {
        baseFont,
        readingFont,
        slots,
        totalWidth,
        totalHeight,
        baseHeight,
        readingHeight,
        gap,
      };
    }
    fontSize--;
  }
}

export function renderBlockCanvas(
  hanzi: string,
  pronunciation: string | FuriganaSegment[] | null,
  background: CanvasImageSource | null,
  settings: Settings,
  offscreen = true,
  outputSize?: number,
): RenderCanvas {
  const size = Math.max(8, Math.round(outputSize ?? settings.textureSize));
  const canvas = createCanvas(size, offscreen);
  const context = canvas.getContext('2d') as unknown as CanvasRenderingContext2D;

  context.clearRect(0, 0, size, size);
  let useWhiteText = true;

  if (settings.keepTextures && background) {
    context.imageSmoothingEnabled = false;
    context.drawImage(background, 0, 0, size, size);
    useWhiteText = !isBackgroundLight(background);
  } else {
    context.fillStyle = '#000000';
    context.fillRect(0, 0, size, size);
  }

  const opacity = Math.max(0, Math.min(1, settings.textOpacity));
  context.fillStyle = useWhiteText
    ? `rgba(255, 255, 255, ${opacity})`
    : `rgba(0, 0, 0, ${opacity})`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';

  if (Array.isArray(pronunciation)) {
    const segments = pronunciation.length > 0 ? pronunciation : [{ base: hanzi }];
    const hasReadings = segments.some(
      (segment) => segment.reading !== undefined && segment.reading.length > 0,
    );
    if (!hasReadings) {
      const text = segments.map((segment) => segment.base).join('') || hanzi;
      const fontSize = fitHanziFont(context, text, size, false, settings.maxFontSize);
      context.font = `700 ${fontSize}px ${FONT_STACK}`;
      context.fillText(text, size / 2, size / 2);
      return canvas;
    }

    const layout = layoutFurigana(context, segments, size, settings.maxFontSize);
    const startX = (size - layout.totalWidth) / 2;
    const startY = (size - layout.totalHeight) / 2;
    const readingCenterY = startY + layout.readingHeight / 2;
    const baseCenterY =
      startY + layout.readingHeight + layout.gap + layout.baseHeight / 2;
    let x = startX;
    for (const slot of layout.slots) {
      const centerX = x + slot.width / 2;
      context.font = layout.baseFont;
      context.fillText(slot.base, centerX, baseCenterY);
      if (slot.reading) {
        context.font = layout.readingFont;
        context.fillText(slot.reading, centerX, readingCenterY);
      }
      x += slot.width;
    }
    return canvas;
  }

  const pinyin = pronunciation;
  const hasPronunciation = pinyin !== null && pinyin.length > 0;
  const hanziFontSize = fitHanziFont(
    context,
    hanzi,
    size,
    hasPronunciation,
    settings.maxFontSize,
  );
  if (hasPronunciation && pinyin !== null) {
    const pinyinFontSize = fitPinyinFont(
      context,
      pinyin,
      size,
      hanziFontSize,
      settings.maxFontSize,
    );
    context.font = `700 ${hanziFontSize}px ${FONT_STACK}`;
    context.fillText(hanzi, size / 2, size * 0.75);
    context.font = `400 ${pinyinFontSize}px ${FONT_STACK}`;
    context.fillText(pinyin, size / 2, size * 0.25);
  } else {
    context.font = `700 ${hanziFontSize}px ${FONT_STACK}`;
    context.fillText(hanzi, size / 2, size / 2);
  }

  return canvas;
}

export async function canvasToPng(canvas: RenderCanvas): Promise<Uint8Array> {
  if ('convertToBlob' in canvas) {
    const blob = await canvas.convertToBlob({ type: 'image/png' });
    return new Uint8Array(await blob.arrayBuffer());
  }
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((value) => {
      if (value) {
        resolve(value);
      } else {
        reject(new Error('PNG encoding failed'));
      }
    }, 'image/png');
  });
  return new Uint8Array(await blob.arrayBuffer());
}

export async function decodeImage(bytes: Uint8Array): Promise<ImageBitmap | HTMLImageElement> {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  const blob = new Blob([buffer], { type: 'image/png' });

  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(blob);
    } catch {
      return loadImageElement(blob);
    }
  }
  return loadImageElement(blob);
}

function loadImageElement(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not decode texture image'));
    };
    image.src = url;
  });
}

export function disposeImage(image: CanvasImageSource): void {
  if (typeof ImageBitmap !== 'undefined' && image instanceof ImageBitmap) {
    image.close();
  }
}
