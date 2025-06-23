import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsBooleanString,
  isBooleanString,
  IsNotEmpty,
  IsOptional,
  IsString,
} from 'class-validator';

export class PromptDto {
  @IsNotEmpty()
  @IsString()
  prompt!: string;

  @IsOptional()
  @Transform(({ value }) => {
    if (value === 'true') return true;
    if (value === 'false') return false;
    return value;
  })
  @IsBoolean()
  isDummy?: boolean;
}
