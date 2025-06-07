import { IsNotEmpty, IsString } from 'class-validator';

export class PromptDto {
  @IsNotEmpty()
  @IsString()
  prompt!: string;
}
