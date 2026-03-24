import { IsNotEmpty, IsString } from 'class-validator';

export class ResetUserPasswordDto {
  @IsNotEmpty()
  @IsString()
  password!: string;
}
