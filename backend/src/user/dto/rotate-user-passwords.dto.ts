import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsUUID,
  ValidateNested,
} from 'class-validator';
import { IsValidPassword } from 'src/shared';

export class RotateUserPasswordItemDto {
  @IsUUID('4')
  userId!: string;

  @IsValidPassword()
  password!: string;
}

/**
 * Payload for a bulk password rotation.
 *
 * The items are wrapped in an object rather than posted as a bare array
 * because Nest's ValidationPipe cannot validate a top-level array against a
 * DTO class — `@Body() items: Dto[]` would validate nothing at all.
 */
export class RotateUserPasswordsDto {
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => RotateUserPasswordItemDto)
  items!: RotateUserPasswordItemDto[];
}
