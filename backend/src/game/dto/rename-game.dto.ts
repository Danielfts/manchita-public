import { IsNotEmpty, IsString } from 'class-validator';

export class RenameGameDto {
  @IsNotEmpty()
  @IsString()
  name!: string;
}
