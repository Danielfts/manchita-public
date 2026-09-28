/**
 * Return a random element from an array, or null if the array is empty.
 */
export function pickRandom<T>(arr: T[]): T | null {
  if (!arr || arr.length === 0) return null;
  return arr[Math.floor(Math.random() * arr.length)];
}

/**
 * @deprecated Use pickRandom instead
 */
export function pickRandomString(arr: string[]): string | null {
  return pickRandom(arr);
}

/**
 * Return up to `n` distinct random elements, in random order.
 *
 * Used where a chapter should present a different selection on each attempt —
 * the keyword wall in chapter 12 and the challenge questions in chapter 15 —
 * so replaying is not a re-read of the same screen.
 */
export function shuffleTake<T>(arr: T[], n: number): T[] {
  if (!arr || arr.length === 0 || n <= 0) return [];
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, Math.min(n, copy.length));
}
