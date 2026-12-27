import { describe, expect, it } from 'vitest';

import { getTextureFrameLayout, resolveTextureSize } from './render';

function pngHeader(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(24);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width, false);
  view.setUint32(20, height, false);
  return bytes;
}

describe('texture frame layout', () => {
  it('detects animated vertical strips', () => {
    const layout = getTextureFrameLayout(pngHeader(16, 512));
    expect(layout).toEqual({
      width: 16,
      height: 512,
      frameWidth: 16,
      frameHeight: 16,
      frames: 32,
    });
    expect(resolveTextureSize(pngHeader(16, 512), 128)).toBe(128);
  });

  it('keeps square textures as one frame', () => {
    const layout = getTextureFrameLayout(pngHeader(16, 16));
    expect(layout).toEqual({
      width: 16,
      height: 16,
      frameWidth: 16,
      frameHeight: 16,
      frames: 1,
    });
    expect(resolveTextureSize(pngHeader(16, 16), 128)).toBe(128);
  });
});
