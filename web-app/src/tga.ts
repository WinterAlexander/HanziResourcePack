import { unzlibSync, zlibSync } from 'fflate';

import type { TextureTintMask } from './types';

const PNG_SIGNATURE = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const MAX_DIMENSION = 4096;
const MAX_PIXELS = 16_777_216;

let crcTable: Uint32Array | null = null;

function crc32(bytes: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let value = n;
      for (let bit = 0; bit < 8; bit++) {
        value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
      }
      crcTable[n] = value >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let index = 0; index < bytes.byteLength; index++) {
    crc = crcTable[(crc ^ bytes[index]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + data.byteLength);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.byteLength, false);
  for (let index = 0; index < 4; index++) {
    chunk[4 + index] = type.charCodeAt(index);
  }
  chunk.set(data, 8);
  view.setUint32(8 + data.byteLength, crc32(chunk.subarray(4, 8 + data.byteLength)), false);
  return chunk;
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.byteLength, 0);
  const result = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.byteLength;
  }
  return result;
}

function encodeRgbaPng(width: number, height: number, pixels: Uint8Array): Uint8Array {
  const stride = width * 4;
  const raw = new Uint8Array((stride + 1) * height);
  for (let row = 0; row < height; row++) {
    const target = row * (stride + 1);
    raw[target] = 0;
    raw.set(pixels.subarray(row * stride, (row + 1) * stride), target + 1);
  }
  const ihdr = new Uint8Array(13);
  const view = new DataView(ihdr.buffer);
  view.setUint32(0, width, false);
  view.setUint32(4, height, false);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return concatBytes([
    PNG_SIGNATURE,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlibSync(raw, { level: 6 })),
    pngChunk('IEND', new Uint8Array(0)),
  ]);
}

function decodeTgaRgba(
  bytes: Uint8Array,
): { width: number; height: number; pixels: Uint8Array } | null {
  if (bytes.byteLength < 18) {
    return null;
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const idLength = bytes[0];
  const colorMapType = bytes[1];
  const imageType = bytes[2];
  if (colorMapType !== 0 || (imageType !== 2 && imageType !== 10)) {
    return null;
  }
  const width = view.getUint16(12, true);
  const height = view.getUint16(14, true);
  if (
    width === 0 ||
    height === 0 ||
    width > MAX_DIMENSION ||
    height > MAX_DIMENSION ||
    width * height > MAX_PIXELS
  ) {
    return null;
  }
  const pixelDepth = bytes[16];
  const bytesPerPixel = pixelDepth === 32 ? 4 : pixelDepth === 24 ? 3 : 0;
  if (bytesPerPixel === 0) {
    return null;
  }
  const dataStart = 18 + idLength;
  if (dataStart > bytes.byteLength) {
    return null;
  }
  const descriptor = bytes[17];
  const topOrigin = (descriptor & 0x20) !== 0;
  const rightOrigin = (descriptor & 0x10) !== 0;

  const pixelCount = width * height;
  const pixels = new Uint8Array(pixelCount * 4);
  const writePixel = (sourcePixel: number, sourceOffset: number): void => {
    const sourceRow = Math.floor(sourcePixel / width);
    const sourceColumn = sourcePixel - sourceRow * width;
    const targetRow = topOrigin ? sourceRow : height - 1 - sourceRow;
    const targetColumn = rightOrigin ? width - 1 - sourceColumn : sourceColumn;
    const target = (targetRow * width + targetColumn) * 4;
    pixels[target] = bytes[sourceOffset + 2];
    pixels[target + 1] = bytes[sourceOffset + 1];
    pixels[target + 2] = bytes[sourceOffset];
    pixels[target + 3] = bytesPerPixel === 4 ? bytes[sourceOffset + 3] : 255;
  };

  let offset = dataStart;
  if (imageType === 2) {
    if (offset + pixelCount * bytesPerPixel > bytes.byteLength) {
      return null;
    }
    for (let pixel = 0; pixel < pixelCount; pixel++) {
      writePixel(pixel, offset + pixel * bytesPerPixel);
    }
  } else {
    let pixel = 0;
    while (pixel < pixelCount) {
      if (offset >= bytes.byteLength) {
        return null;
      }
      const header = bytes[offset++];
      const count = (header & 0x7f) + 1;
      if (pixel + count > pixelCount) {
        return null;
      }
      if (header & 0x80) {
        if (offset + bytesPerPixel > bytes.byteLength) {
          return null;
        }
        for (let run = 0; run < count; run++) {
          writePixel(pixel++, offset);
        }
        offset += bytesPerPixel;
      } else {
        if (offset + count * bytesPerPixel > bytes.byteLength) {
          return null;
        }
        for (let raw = 0; raw < count; raw++) {
          writePixel(pixel++, offset);
          offset += bytesPerPixel;
        }
      }
    }
  }

  return { width, height, pixels };
}

/**
 * Decodes an uncompressed or RLE true-color TGA texture (24 or 32 bit) and
 * re-encodes it as an RGBA PNG, which is what Bedrock resource packs expect.
 */
export function decodeTgaToPng(bytes: Uint8Array): Uint8Array | null {
  const decoded = decodeTgaRgba(bytes);
  return decoded ? encodeRgbaPng(decoded.width, decoded.height, decoded.pixels) : null;
}

/**
 * Decodes a Bedrock tint-mask TGA (such as grass_side) into an opaque PNG for
 * rendering/preview plus the original alpha channel as a tint mask. Bedrock
 * uses alpha 255 to mark biome-tinted pixels and alpha 0 for untinted pixels,
 * which is not transparency for those textures.
 */
export function decodeTgaToPngWithTintMask(
  bytes: Uint8Array,
): { png: Uint8Array; tintMask: TextureTintMask } | null {
  const decoded = decodeTgaRgba(bytes);
  if (!decoded) {
    return null;
  }
  const { width, height, pixels } = decoded;
  const flattened = new Uint8Array(pixels.length);
  const alpha = new Uint8Array(width * height);
  for (let pixel = 0; pixel < width * height; pixel++) {
    const offset = pixel * 4;
    flattened[offset] = pixels[offset];
    flattened[offset + 1] = pixels[offset + 1];
    flattened[offset + 2] = pixels[offset + 2];
    flattened[offset + 3] = 255;
    alpha[pixel] = pixels[offset + 3];
  }
  return {
    png: encodeRgbaPng(width, height, flattened),
    tintMask: { width, height, alpha },
  };
}

function decodePngRgba(
  bytes: Uint8Array,
): { width: number; height: number; pixels: Uint8Array } | null {
  if (bytes.byteLength < 8) {
    return null;
  }
  for (let index = 0; index < PNG_SIGNATURE.length; index++) {
    if (bytes[index] !== PNG_SIGNATURE[index]) {
      return null;
    }
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 8;
  let width = 0;
  let height = 0;
  let colorType = 0;
  const idats: Uint8Array[] = [];
  while (offset + 12 <= bytes.byteLength) {
    const length = view.getUint32(offset, false);
    const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > bytes.byteLength) {
      return null;
    }
    if (type === 'IHDR') {
      if (length < 13) {
        return null;
      }
      width = view.getUint32(dataStart, false);
      height = view.getUint32(dataStart + 4, false);
      if (bytes[dataStart + 8] !== 8 || bytes[dataStart + 12] !== 0) {
        return null;
      }
      colorType = bytes[dataStart + 9];
      if (colorType !== 2 && colorType !== 6) {
        return null;
      }
    } else if (type === 'IDAT') {
      idats.push(bytes.subarray(dataStart, dataEnd));
    } else if (type === 'IEND') {
      break;
    }
    offset = dataEnd + 4;
  }
  if (width === 0 || height === 0 || idats.length === 0) {
    return null;
  }
  let raw: Uint8Array;
  try {
    raw = unzlibSync(concatBytes(idats));
  } catch {
    return null;
  }
  const sourceBpp = colorType === 6 ? 4 : 3;
  const stride = width * sourceBpp;
  if (raw.byteLength < (stride + 1) * height) {
    return null;
  }
  const source = new Uint8Array(stride * height);
  const paeth = (a: number, b: number, c: number): number => {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  };
  for (let row = 0; row < height; row++) {
    const sourceOffset = row * (stride + 1);
    const filter = raw[sourceOffset];
    const targetOffset = row * stride;
    for (let column = 0; column < stride; column++) {
      const left = column >= sourceBpp ? source[targetOffset + column - sourceBpp] : 0;
      const up = row > 0 ? source[targetOffset - stride + column] : 0;
      const upLeft =
        row > 0 && column >= sourceBpp ? source[targetOffset - stride + column - sourceBpp] : 0;
      let value = raw[sourceOffset + 1 + column];
      if (filter === 1) {
        value = (value + left) & 0xff;
      } else if (filter === 2) {
        value = (value + up) & 0xff;
      } else if (filter === 3) {
        value = (value + Math.floor((left + up) / 2)) & 0xff;
      } else if (filter === 4) {
        value = (value + paeth(left, up, upLeft)) & 0xff;
      } else if (filter !== 0) {
        return null;
      }
      source[targetOffset + column] = value;
    }
  }
  const pixels = new Uint8Array(width * height * 4);
  for (let pixel = 0; pixel < width * height; pixel++) {
    const sourceOffset = pixel * sourceBpp;
    const targetOffset = pixel * 4;
    pixels[targetOffset] = source[sourceOffset];
    pixels[targetOffset + 1] = source[sourceOffset + 1];
    pixels[targetOffset + 2] = source[sourceOffset + 2];
    pixels[targetOffset + 3] = sourceBpp === 4 ? source[sourceOffset + 3] : 255;
  }
  return { width, height, pixels };
}

/**
 * Replaces the alpha channel of an RGBA PNG with a nearest-neighbour-scaled
 * Bedrock tint mask. RGB channels are preserved, including for alpha-0 pixels
 * where the game reads the untinted color.
 */
export function applyTintMaskToPng(png: Uint8Array, mask: TextureTintMask): Uint8Array | null {
  const decoded = decodePngRgba(png);
  if (!decoded) {
    return null;
  }
  const { width, height, pixels } = decoded;
  for (let y = 0; y < height; y++) {
    const maskY = Math.min(mask.height - 1, Math.floor((y * mask.height) / height));
    for (let x = 0; x < width; x++) {
      const maskX = Math.min(mask.width - 1, Math.floor((x * mask.width) / width));
      pixels[(y * width + x) * 4 + 3] = mask.alpha[maskY * mask.width + maskX];
    }
  }
  return encodeRgbaPng(width, height, pixels);
}
