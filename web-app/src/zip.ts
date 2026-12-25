import { inflateSync } from 'fflate';

import { normalizePath } from './parse';

export interface ZipEntry {
  path: string;
  isDirectory: boolean;
  method: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
}

const EOCD_SIGNATURE = 0x06054b50;
const ZIP64_LOCATOR_SIGNATURE = 0x07064b50;
const ZIP64_EOCD_SIGNATURE = 0x06064b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;

export class ZipArchive {
  private readonly bytes: Uint8Array;
  private readonly view: DataView;
  readonly entries: ZipEntry[];

  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    this.entries = this.parseEntries();
  }

  private parseEntries(): ZipEntry[] {
    if (this.bytes.length < 22) {
      throw new Error('Invalid ZIP archive');
    }

    let eocd = -1;
    const min = Math.max(0, this.bytes.length - 65557);
    for (let i = this.bytes.length - 22; i >= min; i--) {
      if (this.view.getUint32(i, true) === EOCD_SIGNATURE) {
        eocd = i;
        break;
      }
    }
    if (eocd < 0) {
      throw new Error('Invalid ZIP archive');
    }

    let entryCount = this.view.getUint16(eocd + 10, true);
    let centralOffset = this.view.getUint32(eocd + 16, true);

    if (eocd >= 20 && this.view.getUint32(eocd - 20, true) === ZIP64_LOCATOR_SIGNATURE) {
      const zip64Offset = Number(this.view.getBigUint64(eocd - 12, true));
      if (zip64Offset + 56 <= this.bytes.length && this.view.getUint32(zip64Offset, true) === ZIP64_EOCD_SIGNATURE) {
        entryCount = Number(this.view.getBigUint64(zip64Offset + 32, true));
        centralOffset = Number(this.view.getBigUint64(zip64Offset + 48, true));
      }
    }

    const decoder = new TextDecoder('utf-8');
    const entries: ZipEntry[] = [];
    let pointer = centralOffset;

    for (let index = 0; index < entryCount; index++) {
      if (pointer + 46 > this.bytes.length || this.view.getUint32(pointer, true) !== CENTRAL_SIGNATURE) {
        break;
      }
      const flags = this.view.getUint16(pointer + 8, true);
      if ((flags & 0x1) !== 0) {
        throw new Error('Encrypted ZIP archives are not supported');
      }
      const method = this.view.getUint16(pointer + 10, true);
      let compressedSize = this.view.getUint32(pointer + 20, true);
      let uncompressedSize = this.view.getUint32(pointer + 24, true);
      const nameLength = this.view.getUint16(pointer + 28, true);
      const extraLength = this.view.getUint16(pointer + 30, true);
      const commentLength = this.view.getUint16(pointer + 32, true);
      let localHeaderOffset = this.view.getUint32(pointer + 42, true);
      const nameStart = pointer + 46;
      const name = decoder.decode(this.bytes.subarray(nameStart, nameStart + nameLength));

      if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff || localHeaderOffset === 0xffffffff) {
        let extraPointer = nameStart + nameLength;
        const extraEnd = extraPointer + extraLength;
        while (extraPointer + 4 <= extraEnd) {
          const fieldId = this.view.getUint16(extraPointer, true);
          const fieldSize = this.view.getUint16(extraPointer + 2, true);
          const fieldStart = extraPointer + 4;
          const fieldEnd = Math.min(fieldStart + fieldSize, extraEnd);
          if (fieldId === 0x0001) {
            let cursor = fieldStart;
            if (uncompressedSize === 0xffffffff && cursor + 8 <= fieldEnd) {
              uncompressedSize = Number(this.view.getBigUint64(cursor, true));
              cursor += 8;
            }
            if (compressedSize === 0xffffffff && cursor + 8 <= fieldEnd) {
              compressedSize = Number(this.view.getBigUint64(cursor, true));
              cursor += 8;
            }
            if (localHeaderOffset === 0xffffffff && cursor + 8 <= fieldEnd) {
              localHeaderOffset = Number(this.view.getBigUint64(cursor, true));
            }
          }
          extraPointer = fieldStart + fieldSize;
        }
      }

      const rawName = name.replace(/\\/g, '/');
      entries.push({
        path: normalizePath(rawName),
        isDirectory: rawName.endsWith('/'),
        method,
        compressedSize,
        uncompressedSize,
        localHeaderOffset,
      });
      pointer = nameStart + nameLength + extraLength + commentLength;
    }

    return entries;
  }

  read(entry: ZipEntry): Uint8Array {
    const offset = entry.localHeaderOffset;
    if (offset + 30 > this.bytes.length || this.view.getUint32(offset, true) !== LOCAL_SIGNATURE) {
      throw new Error('Invalid ZIP entry header');
    }
    const nameLength = this.view.getUint16(offset + 26, true);
    const extraLength = this.view.getUint16(offset + 28, true);
    const dataStart = offset + 30 + nameLength + extraLength;
    const dataEnd = dataStart + entry.compressedSize;
    if (dataEnd > this.bytes.length) {
      throw new Error('Invalid ZIP entry size');
    }
    if (entry.method === 0) {
      return this.bytes.slice(dataStart, dataEnd);
    }
    if (entry.method === 8) {
      if (entry.compressedSize === 0) {
        return new Uint8Array();
      }
      return inflateSync(this.bytes.subarray(dataStart, dataEnd));
    }
    throw new Error(`Unsupported ZIP compression method ${entry.method}`);
  }
}
