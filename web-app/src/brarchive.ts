export interface BrarchiveEntry {
  name: string;
  offset: number;
  size: number;
}

export interface BrarchiveDirectory {
  entries: BrarchiveEntry[];
  dataStart: number;
}

const HEADER_SIZE = 16;
const ENTRY_SIZE = 256;
const MAX_NAME_LENGTH = 247;
const ENTRY_OFFSET_OFFSET = 248;
const ENTRY_SIZE_OFFSET = 252;

/**
 * Parses the directory of a Minecraft Bedrock `.brarchive` file.
 *
 * Layout:
 * - 16-byte header, entry count as uint32 LE at offset 8
 * - `count` 256-byte directory entries: length byte + UTF-8 name, file offset
 *   (uint32 LE) at +248, file size (uint32 LE) at +252
 * - file payloads starting at `16 + count * 256`, offsets relative to payload start
 */
export function parseBrarchiveDirectory(bytes: Uint8Array): BrarchiveDirectory | null {
  if (bytes.byteLength < HEADER_SIZE) {
    return null;
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = view.getUint32(8, true);
  const dataStart = HEADER_SIZE + count * ENTRY_SIZE;
  if (!Number.isSafeInteger(dataStart) || dataStart > bytes.byteLength) {
    return null;
  }

  const dataLength = bytes.byteLength - dataStart;
  const decoder = new TextDecoder();
  const entries: BrarchiveEntry[] = [];
  for (let index = 0; index < count; index++) {
    const base = HEADER_SIZE + index * ENTRY_SIZE;
    const nameLength = bytes[base];
    if (nameLength === 0) {
      continue;
    }
    if (nameLength > MAX_NAME_LENGTH) {
      return null;
    }
    const name = decoder.decode(bytes.subarray(base + 1, base + 1 + nameLength));
    const offset = view.getUint32(base + ENTRY_OFFSET_OFFSET, true);
    const size = view.getUint32(base + ENTRY_SIZE_OFFSET, true);
    if (offset > dataLength || size > dataLength - offset) {
      continue;
    }
    entries.push({ name, offset, size });
  }
  return { entries, dataStart };
}

export function readBrarchiveEntry(
  bytes: Uint8Array,
  directory: BrarchiveDirectory,
  entry: BrarchiveEntry,
): Uint8Array | null {
  const start = directory.dataStart + entry.offset;
  const end = start + entry.size;
  if (start < directory.dataStart || end > bytes.byteLength) {
    return null;
  }
  return bytes.slice(start, end);
}
