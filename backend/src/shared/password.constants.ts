/**
 * Shared password policy constants.
 *
 * The pattern is mirrored on the frontend in
 * `frontend/src/app/utils/password.util.ts`; keep both in sync.
 */

export const PASSWORD_MIN_LENGTH = 8;

/** 8+ chars with at least one lowercase, uppercase, digit and special char. */
export const PASSWORD_PATTERN =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&#])[A-Za-z\d@$!%*?&#]{8,}$/;

/** bcrypt cost factor used for every password hashed by the application. */
export const PASSWORD_SALT_ROUNDS = 10;
