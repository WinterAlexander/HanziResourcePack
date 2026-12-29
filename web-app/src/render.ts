import { resolveFont, type ResolvedFont } from './font';
import type { FuriganaSegment, Settings, TextureTextArea } from './types';

export type RenderCanvas = HTMLCanvasElement | OffscreenCanvas;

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

export async function ensureFonts(
  text: string,
  script: Settings['script'],
  font: Settings['font'],
): Promise<void> {
  if (!text || typeof document === 'undefined' || !document.fonts) {
    return;
  }
  const resolved = resolveFont(script, font);
  try {
    await Promise.all(
      resolved.loads.flatMap((target) =>
        target.weights.map((weight) =>
          document.fonts.load(`${weight} 64px "${target.family}"`, text),
        ),
      ),
    );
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

export interface TextureFrameLayout {
  width: number;
  height: number;
  frameWidth: number;
  frameHeight: number;
  frames: number;
}

export function getTextureFrameLayout(bytes: Uint8Array): TextureFrameLayout {
  const dimensions = getPngDimensions(bytes);
  if (!dimensions) {
    return { width: 0, height: 0, frameWidth: 0, frameHeight: 0, frames: 1 };
  }
  if (dimensions.height > dimensions.width && dimensions.height % dimensions.width === 0) {
    return {
      width: dimensions.width,
      height: dimensions.height,
      frameWidth: dimensions.width,
      frameHeight: dimensions.width,
      frames: dimensions.height / dimensions.width,
    };
  }
  return {
    width: dimensions.width,
    height: dimensions.height,
    frameWidth: dimensions.width,
    frameHeight: dimensions.height,
    frames: 1,
  };
}

export function resolveTextureSize(bytes: Uint8Array, requestedSize: number): number {
  const layout = getTextureFrameLayout(bytes);
  const inputSize = Math.max(layout.frameWidth, layout.frameHeight);
  return Math.max(8, Math.round(requestedSize), inputSize);
}

export function createCanvas(size: number, offscreen: boolean): RenderCanvas {
  return createCanvasWithSize(size, size, offscreen);
}

function createCanvasWithSize(
  width: number,
  height: number,
  offscreen: boolean,
): RenderCanvas {
  if (offscreen && typeof OffscreenCanvas !== 'undefined') {
    return new OffscreenCanvas(width, height);
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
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
  width: number,
  height: number,
  withPronunciation: boolean,
  maxFontSize: number,
  font: ResolvedFont,
): number {
  const cap = maxFontSize > 0 ? Math.floor(maxFontSize) : Math.floor(Math.min(width, height));
  let fontSize = Math.max(4, Math.min(Math.floor(Math.min(width, height)), cap));
  for (;;) {
    context.font = `${font.hanziWeight} ${fontSize}px ${font.family}`;
    const metrics = context.measureText(hanzi);
    const lineHeight = fontSize * 1.15;
    const lineCount = withPronunciation ? 2 : 1;
    if (fontSize <= 4 || (lineHeight * lineCount <= height && metrics.width <= width)) {
      return fontSize;
    }
    fontSize--;
  }
}

function fitPinyinFont(
  context: CanvasRenderingContext2D,
  pinyin: string,
  width: number,
  height: number,
  hanziFontSize: number,
  maxFontSize: number,
  font: ResolvedFont,
): number {
  const cap = maxFontSize > 0 ? Math.floor(maxFontSize) : hanziFontSize + 1;
  let fontSize = Math.max(4, Math.floor(Math.min(hanziFontSize + 1, cap)));
  for (;;) {
    context.font = `${font.pronunciationWeight} ${fontSize}px ${font.family}`;
    const metrics = context.measureText(pinyin);
    const lineHeight = fontSize * 1.15;
    if (fontSize <= 3 || (lineHeight * 2 <= height && metrics.width <= width)) {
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
  baseFontSize: number;
  readingFontSize: number;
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
  width: number,
  height: number,
  maxFontSize: number,
  font: ResolvedFont,
): FuriganaLayout {
  const cap = maxFontSize > 0 ? Math.floor(maxFontSize) : Math.floor(Math.min(width, height));
  let fontSize = Math.max(4, Math.min(Math.floor(Math.min(width, height)), cap));
  for (;;) {
    const readingFontSize = Math.max(3, Math.floor(fontSize * 0.42));
    const baseFont = `${font.hanziWeight} ${fontSize}px ${font.family}`;
    const readingFont = `${font.pronunciationWeight} ${readingFontSize}px ${font.family}`;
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
    if (fontSize <= 4 || (totalWidth <= width && totalHeight <= height)) {
      return {
        baseFont,
        readingFont,
        baseFontSize: fontSize,
        readingFontSize,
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

export interface TextPadding {
  horizontal: number;
  vertical: number;
}

export function renderBlockCanvas(
  hanzi: string,
  pronunciation: string | FuriganaSegment[] | null,
  background: CanvasImageSource | null,
  settings: Settings,
  offscreen = true,
  outputSize?: number,
  padding: number | TextPadding = 0,
  textOnly = false,
  layout?: TextureFrameLayout,
  textArea?: TextureTextArea | TextureTextArea[],
  textRotation: 0 | 180 = 0,
): RenderCanvas {
  const size = Math.max(8, Math.round(outputSize ?? settings.textureSize));
  const frameCount = layout && layout.frames > 1 ? layout.frames : 1;
  const font = resolveFont(settings.script, settings.font);
  const canvas = createCanvasWithSize(size, size * frameCount, offscreen);
  const context = canvas.getContext('2d') as unknown as CanvasRenderingContext2D;

  context.clearRect(0, 0, size, size * frameCount);
  let useWhiteText = true;

  if (textOnly) {
    useWhiteText = true;
  } else if (settings.keepTextures && background) {
    useWhiteText = !isBackgroundLight(background);
  }

  const opacity = Math.max(0, Math.min(1, settings.textOpacity));
  const textColor = useWhiteText
    ? `rgba(255, 255, 255, ${opacity})`
    : `rgba(0, 0, 0, ${opacity})`;
  context.textAlign = 'center';
  context.textBaseline = 'alphabetic';

  const areas = (
    Array.isArray(textArea) ? textArea : textArea ? [textArea] : []
  ).map((area) => ({
    x: size * Math.max(0, Math.min(1, area.x)),
    y: size * Math.max(0, Math.min(1, area.y)),
    width: Math.max(4, size * Math.max(0.01, Math.min(1, area.width))),
    height: Math.max(4, size * Math.max(0.01, Math.min(1, area.height))),
  }));
  if (areas.length === 0) {
    areas.push({ x: 0, y: 0, width: size, height: size });
  }
  const primaryArea = areas[0]!;
  const horizontalPadding =
    typeof padding === 'number' ? padding : padding.horizontal;
  const verticalPadding =
    typeof padding === 'number' ? padding : padding.vertical;
  const paddingXPixels = Math.round(
    primaryArea.width * Math.max(0, Math.min(0.45, horizontalPadding)),
  );
  const paddingYPixels = Math.round(
    primaryArea.height * Math.max(0, Math.min(0.45, verticalPadding)),
  );
  const innerWidth = Math.max(4, primaryArea.width - paddingXPixels * 2);
  const innerHeight = Math.max(4, primaryArea.height - paddingYPixels * 2);

  const furiganaSegments = Array.isArray(pronunciation) ? pronunciation : null;
  const furiganaHasReadings =
    furiganaSegments?.some(
      (segment) => segment.reading !== undefined && segment.reading.length > 0,
    ) ?? false;
  const plainFuriganaText = furiganaSegments
    ? furiganaSegments.map((segment) => segment.base).join('') || hanzi
    : hanzi;
  const pinyin: string | null = furiganaSegments
    ? null
    : typeof pronunciation === 'string'
      ? pronunciation
      : null;
  const hasPronunciation = pinyin !== null && pinyin.length > 0;
  const furiganaLayout =
    furiganaSegments && furiganaHasReadings
      ? layoutFurigana(
          context,
          furiganaSegments.length > 0 ? furiganaSegments : [{ base: hanzi }],
          innerWidth,
          innerHeight,
          settings.maxFontSize,
          font,
        )
      : null;
  const baseText = furiganaSegments ? plainFuriganaText : hanzi;
  const hanziFontSize = furiganaLayout
    ? furiganaLayout.baseFontSize
    : fitHanziFont(
        context,
        baseText,
        innerWidth,
        innerHeight,
        hasPronunciation,
        settings.maxFontSize,
        font,
      );
  const pinyinFontSize =
    hasPronunciation && pinyin !== null
      ? fitPinyinFont(
          context,
          pinyin,
          innerWidth,
          innerHeight,
          hanziFontSize,
          settings.maxFontSize,
          font,
        )
      : 0;
  const alignBaseline = (text: string): { baseline: CanvasTextBaseline; offset: number } => {
    context.textBaseline = 'alphabetic';
    const metrics = context.measureText(text);
    const ascent = metrics.actualBoundingBoxAscent;
    const descent = metrics.actualBoundingBoxDescent;
    if (!Number.isFinite(ascent) || !Number.isFinite(descent)) {
      return { baseline: 'middle', offset: 0 };
    }
    return { baseline: 'alphabetic', offset: (ascent - descent) / 2 };
  };
  const draw = (
    text: string,
    x: number,
    y: number,
    fontSize: number,
    alignment = alignBaseline(text),
  ) => {
    context.textBaseline = alignment.baseline;
    const baselineY = y + alignment.offset;
    if (textOnly && typeof context.strokeText === 'function') {
      context.strokeStyle = 'rgba(0, 0, 0, 0.8)';
      context.lineWidth = Math.max(1, fontSize * 0.08);
      context.lineJoin = 'round';
      context.strokeText(text, x, baselineY);
    }
    context.fillText(text, x, baselineY);
  };
  for (let frame = 0; frame < frameCount; frame++) {
    const top = frame * size;
    if (!textOnly) {
      if (settings.keepTextures && background) {
        context.imageSmoothingEnabled = false;
        if (frameCount > 1 && layout) {
          context.drawImage(
            background,
            0,
            frame * layout.frameHeight,
            layout.frameWidth,
            layout.frameHeight,
            0,
            top,
            size,
            size,
          );
        } else {
          context.drawImage(background, 0, top, size, size);
        }
      } else {
        context.fillStyle = '#000000';
        context.fillRect(0, top, size, size);
      }
    }
    context.fillStyle = textColor;
    const canRotate =
      textRotation === 180 &&
      typeof context.save === 'function' &&
      typeof context.translate === 'function' &&
      typeof context.rotate === 'function' &&
      typeof context.restore === 'function';
    for (const area of areas) {
      const centerX = area.x + area.width / 2;
      const centerY = top + area.y + area.height / 2;
      if (canRotate) {
        context.save();
        context.translate(centerX, centerY);
        context.rotate(Math.PI);
        context.translate(-centerX, -centerY);
      }
      if (furiganaLayout) {
        const startX = centerX - furiganaLayout.totalWidth / 2;
        const startY = centerY - furiganaLayout.totalHeight / 2;
        const readingCenterY = startY + furiganaLayout.readingHeight / 2;
        const baseCenterY =
          startY +
          furiganaLayout.readingHeight +
          furiganaLayout.gap +
          furiganaLayout.baseHeight / 2;
        context.font = furiganaLayout.baseFont;
        const baseAlignment = alignBaseline(plainFuriganaText);
        context.font = furiganaLayout.readingFont;
        const readingAlignment = alignBaseline(
          furiganaLayout.slots.map((slot) => slot.reading ?? '').join(''),
        );
        let x = startX;
        for (const slot of furiganaLayout.slots) {
          const slotCenterX = x + slot.width / 2;
          context.font = furiganaLayout.baseFont;
          draw(
            slot.base,
            slotCenterX,
            baseCenterY,
            furiganaLayout.baseFontSize,
            baseAlignment,
          );
          if (slot.reading) {
            context.font = furiganaLayout.readingFont;
            draw(
              slot.reading,
              slotCenterX,
              readingCenterY,
              furiganaLayout.readingFontSize,
              readingAlignment,
            );
          }
          x += slot.width;
        }
      } else if (hasPronunciation && pinyin !== null) {
        context.font = `${font.hanziWeight} ${hanziFontSize}px ${font.family}`;
        draw(baseText, centerX, centerY + innerHeight / 4, hanziFontSize);
        context.font = `${font.pronunciationWeight} ${pinyinFontSize}px ${font.family}`;
        draw(pinyin, centerX, centerY - innerHeight / 4, pinyinFontSize);
      } else {
        context.font = `${font.hanziWeight} ${hanziFontSize}px ${font.family}`;
        draw(baseText, centerX, centerY, hanziFontSize);
      }
      if (canRotate) {
        context.restore();
      }
    }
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
