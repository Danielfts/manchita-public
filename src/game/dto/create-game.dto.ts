import { IsInt, IsOptional, IsString } from 'class-validator';

export class CreateGameDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsInt()
  story?: number;
}
