import { keyBetween } from '../src/utils/fractionalIndex';

describe('keyBetween (fractional indexing)', () => {
  it('generates an initial key', () => {
    expect(keyBetween(null, null)).toBe('V');
  });

  it('inserts before, after, and repeatedly between keys while preserving order', () => {
    let keys = ['V'];
    const positions = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

    for (const index of positions) {
      const before = index > 0 ? keys[index - 1] : null;
      const after = index < keys.length ? keys[index] : null;
      const key = keyBetween(before, after);
      keys = [...keys.slice(0, index), key, ...keys.slice(index)];
    }

    expect(keys).toEqual([...keys].sort());
    expect(new Set(keys).size).toBe(keys.length);
    // Canonical form: never ends with '0'
    keys.forEach((key) => expect(key.endsWith('0')).toBe(false));
  });

  it('rejects inverted bounds', () => {
    expect(() => keyBetween('z', 'a')).toThrow();
  });
});
