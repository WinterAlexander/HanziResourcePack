import { describe, expect, it } from 'vitest';
import { unzlibSync } from 'fflate';

import { applyTintMaskToPng, decodeTgaToPng, decodeTgaToPngWithTintMask } from './tga';

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function concatBytes(parts: Uint8Array[]): Uint8Array {
  const result = new Uint8Array(parts.reduce((total, part) => total + part.byteLength, 0));
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.byteLength;
  }
  return result;
}

function makeTgaHeader(options: {
  width: number;
  height: number;
  pixelDepth: 24 | 32;
  imageType?: number;
  colorMapType?: number;
  descriptor?: number;
  idLength?: number;
}): Uint8Array {
  const header = new Uint8Array(18);
  const view = new DataView(header.buffer);
  header[0] = options.idLength ?? 0;
  header[1] = options.colorMapType ?? 0;
  header[2] = options.imageType ?? 2;
  view.setUint16(12, options.width, true);
  view.setUint16(14, options.height, true);
  header[16] = options.pixelDepth;
  header[17] = options.descriptor ?? (options.pixelDepth === 32 ? 0x08 : 0);
  return header;
}

function makeUncompressedTga(options: {
  width: number;
  height: number;
  pixelDepth: 24 | 32;
  descriptor?: number;
  pixels: number[][];
  id?: string;
}): Uint8Array {
  const id = options.id ? new TextEncoder().encode(options.id) : new Uint8Array(0);
  const header = makeTgaHeader({
    width: options.width,
    height: options.height,
    pixelDepth: options.pixelDepth,
    descriptor: options.descriptor,
    idLength: id.byteLength,
  });
  const data = new Uint8Array(options.pixels.length * (options.pixelDepth / 8));
  options.pixels.forEach((pixel, index) => data.set(pixel, index * pixel.length));
  return concatBytes([header, id, data]);
}

function makeRleTga(options: {
  width: number;
  height: number;
  pixelDepth: 24 | 32;
  descriptor?: number;
  packets: Array<{ repeat: number; pixel: number[] } | { pixels: number[][] }>;
}): Uint8Array {
  const header = makeTgaHeader({
    width: options.width,
    height: options.height,
    pixelDepth: options.pixelDepth,
    imageType: 10,
    descriptor: options.descriptor,
  });
  const parts: Uint8Array[] = [header];
  for (const packet of options.packets) {
    if ('repeat' in packet) {
      parts.push(
        Uint8Array.from([0x80 | (packet.repeat - 1), ...packet.pixel]),
      );
    } else {
      parts.push(
        Uint8Array.from([packet.pixels.length - 1]),
        ...packet.pixels.map((pixel) => Uint8Array.from(pixel)),
      );
    }
  }
  return concatBytes(parts);
}

function decodePng(bytes: Uint8Array): {
  width: number;
  height: number;
  bitDepth: number;
  colorType: number;
  pixels: Uint8Array;
} {
  expect(Array.from(bytes.subarray(0, 8))).toEqual(PNG_SIGNATURE);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idats: Uint8Array[] = [];
  while (offset < bytes.byteLength) {
    const length = view.getUint32(offset, false);
    const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
    const data = bytes.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      const ihdr = new DataView(data.buffer, data.byteOffset, data.byteLength);
      width = ihdr.getUint32(0, false);
      height = ihdr.getUint32(4, false);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === 'IDAT') {
      idats.push(data);
    } else if (type === 'IEND') {
      expect(offset + 12).toBe(bytes.byteLength);
    }
    offset += 12 + length;
  }
  const raw = unzlibSync(concatBytes(idats));
  const stride = width * 4;
  const pixels = new Uint8Array(stride * height);
  for (let row = 0; row < height; row++) {
    const source = row * (stride + 1);
    expect(raw[source]).toBe(0);
    pixels.set(raw.subarray(source + 1, source + 1 + stride), row * stride);
  }
  return { width, height, bitDepth, colorType, pixels };
}

describe('TGA to PNG conversion', () => {
  it('decodes 32-bit uncompressed bottom-up BGRA into top-down RGBA', () => {
    const tga = makeUncompressedTga({
      width: 2,
      height: 2,
      pixelDepth: 32,
      pixels: [
        [10, 20, 30, 40],
        [1, 2, 3, 4],
        [5, 6, 7, 8],
        [9, 10, 11, 12],
      ],
    });
    const decoded = decodePng(decodeTgaToPng(tga)!);
    expect(decoded.width).toBe(2);
    expect(decoded.height).toBe(2);
    expect(decoded.bitDepth).toBe(8);
    expect(decoded.colorType).toBe(6);
    expect(Array.from(decoded.pixels)).toEqual([
      7, 6, 5, 8, 11, 10, 9, 12,
      30, 20, 10, 40, 3, 2, 1, 4,
    ]);
  });

  it('decodes 24-bit top-down BGR with opaque alpha', () => {
    const tga = makeUncompressedTga({
      width: 2,
      height: 1,
      pixelDepth: 24,
      descriptor: 0x20,
      pixels: [
        [10, 20, 30],
        [40, 50, 60],
      ],
    });
    const decoded = decodePng(decodeTgaToPng(tga)!);
    expect(Array.from(decoded.pixels)).toEqual([30, 20, 10, 255, 60, 50, 40, 255]);
  });

  it('skips the image ID and honors right-origin orientation', () => {
    const tga = makeUncompressedTga({
      width: 2,
      height: 1,
      pixelDepth: 24,
      descriptor: 0x30,
      id: 'abc',
      pixels: [
        [10, 20, 30],
        [40, 50, 60],
      ],
    });
    const decoded = decodePng(decodeTgaToPng(tga)!);
    expect(Array.from(decoded.pixels)).toEqual([60, 50, 40, 255, 30, 20, 10, 255]);
  });

  it('decodes RLE (type 10) run-length and raw packets', () => {
    const tga = makeRleTga({
      width: 2,
      height: 2,
      pixelDepth: 32,
      descriptor: 0x08,
      packets: [
        { repeat: 2, pixel: [10, 20, 30, 40] },
        {
          pixels: [
            [1, 2, 3, 4],
            [5, 6, 7, 8],
          ],
        },
      ],
    });
    const decoded = decodePng(decodeTgaToPng(tga)!);
    expect(Array.from(decoded.pixels)).toEqual([
      3, 2, 1, 4, 7, 6, 5, 8,
      30, 20, 10, 40, 30, 20, 10, 40,
    ]);
  });

  it('splits tint-mask TGA alpha from opaque color pixels', () => {
    const tga = makeUncompressedTga({
      width: 2,
      height: 1,
      pixelDepth: 32,
      pixels: [
        [10, 20, 30, 0],
        [1, 2, 3, 255],
      ],
    });
    const decoded = decodeTgaToPngWithTintMask(tga);
    expect(decoded).not.toBeNull();
    const png = decodePng(decoded!.png);
    expect(Array.from(png.pixels)).toEqual([
      30, 20, 10, 255, 3, 2, 1, 255,
    ]);
    expect(decoded!.tintMask).toEqual({
      width: 2,
      height: 1,
      alpha: Uint8Array.from([0, 255]),
    });
  });

  it('applies a scaled tint mask while preserving rendered RGB pixels', () => {
    const source = decodeTgaToPng(
      makeUncompressedTga({
        width: 2,
        height: 2,
        pixelDepth: 32,
        pixels: [
          [10, 20, 30, 255],
          [1, 2, 3, 255],
          [5, 6, 7, 255],
          [9, 10, 11, 255],
        ],
      }),
    )!;
    const masked = applyTintMaskToPng(source, {
      width: 2,
      height: 2,
      alpha: Uint8Array.from([0, 255, 128, 0]),
    });
    expect(masked).not.toBeNull();
    const decoded = decodePng(masked!);
    expect(Array.from(decoded.pixels)).toEqual([
      7, 6, 5, 0, 11, 10, 9, 255,
      30, 20, 10, 128, 3, 2, 1, 0,
    ]);
  });

  it('rejects unsupported or truncated TGA files', () => {
    expect(decodeTgaToPng(new Uint8Array(17))).toBeNull();
    const valid = makeUncompressedTga({
      width: 2,
      height: 2,
      pixelDepth: 32,
      pixels: [
        [10, 20, 30, 40],
        [1, 2, 3, 4],
        [5, 6, 7, 8],
        [9, 10, 11, 12],
      ],
    });
    expect(decodeTgaToPng(valid.slice(0, valid.byteLength - 1))).toBeNull();

    const colorMapped = valid.slice();
    colorMapped[1] = 1;
    expect(decodeTgaToPng(colorMapped)).toBeNull();

    const wrongType = valid.slice();
    wrongType[2] = 1;
    expect(decodeTgaToPng(wrongType)).toBeNull();

    const wrongDepth = makeTgaHeader({ width: 1, height: 1, pixelDepth: 24 });
    wrongDepth[16] = 16;
    expect(decodeTgaToPng(concatBytes([wrongDepth, new Uint8Array(4)]))).toBeNull();

    const zeroWidth = makeTgaHeader({ width: 0, height: 1, pixelDepth: 24 });
    expect(decodeTgaToPng(zeroWidth)).toBeNull();

    const huge = makeTgaHeader({ width: 5000, height: 1, pixelDepth: 24 });
    expect(decodeTgaToPng(huge)).toBeNull();

    const rleOverrun = concatBytes([
      makeTgaHeader({ width: 1, height: 1, pixelDepth: 32, imageType: 10 }),
      Uint8Array.from([0x81, 1, 2, 3, 4]),
    ]);
    expect(decodeTgaToPng(rleOverrun)).toBeNull();

    const rleTruncated = concatBytes([
      makeTgaHeader({ width: 1, height: 1, pixelDepth: 32, imageType: 10 }),
      Uint8Array.from([0x80, 1, 2]),
    ]);
    expect(decodeTgaToPng(rleTruncated)).toBeNull();
  });
});
