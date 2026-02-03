/**
 * Return a random string from an array, or null if the array is empty.
 */
export function pickRandomString(arr: string[]): string | null {
  if (!arr || arr.length === 0) return null;
  return arr[Math.floor(Math.random() * arr.length)];
}
