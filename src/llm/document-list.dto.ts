import { Document } from '@langchain/core/documents';
import { IsArray, IsString } from 'class-validator';

export class DocumentListDto {
  @IsArray()
  @IsString({ each: true })
  documents!: Document[];
}
