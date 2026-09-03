import { IsValidPassword } from 'src/shared';

export class ResetUserPasswordDto {
  @IsValidPassword()
  password!: string;
}
