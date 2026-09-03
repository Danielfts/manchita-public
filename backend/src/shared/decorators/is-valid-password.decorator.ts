import { applyDecorators } from '@nestjs/common';
import { IsNotEmpty, IsString, Matches, MinLength } from 'class-validator';
import { PASSWORD_MIN_LENGTH, PASSWORD_PATTERN } from '../password.constants';

/**
 * Shared password policy: 8+ characters with at least one lowercase letter,
 * one uppercase letter, one number and one special character (@$!%*?&#).
 *
 * Named `IsValidPassword` rather than `IsStrongPassword` on purpose:
 * class-validator exports its own `IsStrongPassword`, and having both names in
 * scope in the same DTO file is an easy mistake to make.
 *
 * The constraint messages are surfaced verbatim to end users by
 * `UserService.importFromCsv` (as `CsvImportFailure.reason`), so treat them as
 * user-facing copy rather than developer strings.
 */
export function IsValidPassword(): PropertyDecorator {
  return applyDecorators(
    IsString(),
    IsNotEmpty(),
    MinLength(PASSWORD_MIN_LENGTH, {
      message: 'Password must be at least 8 characters long',
    }),
    Matches(PASSWORD_PATTERN, {
      message:
        'Password must contain at least one lowercase letter, one uppercase letter, one number, and one special character (@$!%*?&#)',
    }),
  );
}
