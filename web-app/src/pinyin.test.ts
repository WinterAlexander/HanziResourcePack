import { describe, expect, it } from 'vitest';

import { toBopomofo } from './pinyin';

describe('Bopomofo conversion', () => {
  it('places the neutral tone mark before the syllable', () => {
    expect(toBopomofo('石头')).toBe('ㄕˊ ˙ㄊㄡ');
    expect(toBopomofo('桌子')).toBe('ㄓㄨㄛ ˙ㄗ');
  });

  it('keeps non-neutral tone marks after the syllable', () => {
    expect(toBopomofo('石')).toBe('ㄕˊ');
    expect(toBopomofo('好')).toBe('ㄏㄠˇ');
  });
});
