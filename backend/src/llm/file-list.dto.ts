import { IsArray, IsString } from 'class-validator';

export class FileListDto {
  @IsArray()
  @IsString({ each: true })
  files!: string[];
}
