import { describe, expect, it } from 'vitest';
import { strToU8 } from 'fflate';

import { parseBrarchiveDirectory, readBrarchiveEntry } from './brarchive';

function makeBrarchive(entries: Record<string, Uint8Array>): Uint8Array {
  const names = Object.keys(entries);
  const dataStart = 16 + names.length * 256;
  const bytes = new Uint8Array(
    dataStart + names.reduce((total, name) => total + entries[name].byteLength, 0),
  );
  const view = new DataView(bytes.buffer);
  view.setUint32(8, names.length, true);
  view.setUint32(12, 1, true);
  let offset = 0;
  names.forEach((name, index) => {
    const base = 16 + index * 256;
    const encoded = strToU8(name);
    bytes[base] = encoded.byteLength;
    bytes.set(encoded, base + 1);
    view.setUint32(base + 248, offset, true);
    view.setUint32(base + 252, entries[name].byteLength, true);
    bytes.set(entries[name], dataStart + offset);
    offset += entries[name].byteLength;
  });
  return bytes;
}

describe('brarchive parser', () => {
  it('reads directory entries and payloads', () => {
    const archive = makeBrarchive({
      'stone.png': strToU8('stone-bytes'),
      'dirt.png': strToU8('dirt-bytes'),
    });
    const directory = parseBrarchiveDirectory(archive);
    expect(directory).not.toBeNull();
    expect(directory?.entries.map((entry) => entry.name)).toEqual(['stone.png', 'dirt.png']);
    const dirt = directory!.entries[1];
    const data = readBrarchiveEntry(archive, directory!, dirt);
    expect(new TextDecoder().decode(data!)).toBe('dirt-bytes');
  });

  it('rejects truncated archives and skips out-of-range entries', () => {
    expect(parseBrarchiveDirectory(new Uint8Array(8))).toBeNull();
    const archive = makeBrarchive({ 'stone.png': strToU8('stone-bytes') });
    const view = new DataView(archive.buffer);
    view.setUint32(8, 1000, true);
    expect(parseBrarchiveDirectory(archive)).toBeNull();

    const valid = makeBrarchive({ 'stone.png': strToU8('stone-bytes') });
    const validView = new DataView(valid.buffer);
    validView.setUint32(16 + 248, 9999, true);
    expect(parseBrarchiveDirectory(valid)?.entries).toEqual([]);
  });
});
