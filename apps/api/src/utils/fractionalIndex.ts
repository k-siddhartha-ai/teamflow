/**
 * Lexicographic fractional indexing (base-62).
 *
 * Positions are strings over DIGITS that never end with '0'. The lexicographic
 * order of position strings equals the order of cards in a column, so inserting
 * or moving a card is a single-row write — no sibling renumbering.
 */
const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const BASE = DIGITS.length;
const MID = DIGITS[Math.floor(BASE / 2)]; // 'V'
const MIN = DIGITS[0]; // '0'

function digit(ch: string): number {
  return DIGITS.indexOf(ch);
}

/** Returns a canonical position strictly before `upper`. */
function keyBefore(upper: string): string {
  if (upper === '') return MIN;
  const first = digit(upper[0]);
  if (first > 1) return DIGITS[Math.floor(first / 2)];
  return MIN + keyBefore(upper.slice(1));
}

/** Returns a canonical position strictly after `lower`. */
function keyAfter(lower: string): string {
  return lower + MID;
}

/** Returns a canonical position strictly between `a` and `b` (null = no bound). */
export function keyBetween(a: string | null, b: string | null): string {
  if (a !== null && b !== null && a >= b) {
    throw new Error(`Invalid position range: "${a}" >= "${b}"`);
  }
  if (a === null && b === null) return MID;
  if (a === null) return keyBefore(b!);
  if (b === null) return keyAfter(a);

  let i = 0;
  while (true) {
    // Once `a` is exhausted its implicit next digit is 0.
    const ca = i < a.length ? digit(a[i]) : 0;
    const cb = i < b.length ? digit(b[i]) : 0;

    if (cb - ca > 1) {
      // There is at least one digit strictly between ca and cb.
      const chosen = ca + Math.floor((cb - ca) / 2);
      return a.slice(0, i) + DIGITS[chosen];
    }

    if (cb - ca === 1) {
      // No digit fits here, but appending MID to `a` keeps it below `b`
      // because `a` still has the smaller digit at position i.
      return keyAfter(a);
    }

    // Equal digits → continue to the next position.
    i += 1;
  }
}
