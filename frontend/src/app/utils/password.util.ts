/**
 * Password generation and policy, shared by every place that creates or
 * rotates credentials.
 *
 * The pattern mirrors the backend's `PASSWORD_PATTERN`
 * (`backend/src/shared/password.constants.ts`); keep the two in sync.
 */

const LOWER = 'abcdefghijklmnopqrstuvwxyz';
const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const DIGITS = '0123456789';
const SPECIAL = '@$!%*?&#';
const ALL = LOWER + UPPER + DIGITS + SPECIAL;

export const PASSWORD_MIN_LENGTH = 8;

/** 8+ chars with at least one lowercase, uppercase, digit and special char. */
export const PASSWORD_PATTERN =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&#])[A-Za-z\d@$!%*?&#]{8,}$/;

/**
 * A uniformly distributed integer in [0, maxExclusive).
 *
 * Uses the Web Crypto API rather than `Math.random()` because these values
 * become real account credentials. Values in the final, short, non-uniform
 * tail of the 32-bit range are rejected and redrawn so that a simple modulo
 * does not bias the result toward low numbers.
 */
function randomInt(maxExclusive: number): number {
  const limit = Math.floor(0xffffffff / maxExclusive) * maxExclusive;
  const buffer = new Uint32Array(1);
  let value: number;
  do {
    crypto.getRandomValues(buffer);
    value = buffer[0];
  } while (value >= limit);
  return value % maxExclusive;
}

function randomChar(chars: string): string {
  return chars[randomInt(chars.length)];
}

/**
 * Generates a password that satisfies {@link PASSWORD_PATTERN}.
 *
 * One character from each required class is placed first to guarantee the
 * policy is met, then the result is shuffled with Fisher-Yates so those
 * classes do not always land in the same positions.
 *
 * @param length - Desired length; clamped up to the policy minimum
 */
export function generateStrongPassword(length = 12): string {
  const size = Math.max(length, PASSWORD_MIN_LENGTH);

  const chars = [
    randomChar(LOWER),
    randomChar(UPPER),
    randomChar(DIGITS),
    randomChar(SPECIAL),
  ];
  while (chars.length < size) {
    chars.push(randomChar(ALL));
  }

  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }

  return chars.join('');
}
