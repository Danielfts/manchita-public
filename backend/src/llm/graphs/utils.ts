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
