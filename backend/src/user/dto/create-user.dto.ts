import {
  IsEmail,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';
import { IsValidPassword } from 'src/shared';
import { UserRole } from '../entities/user.entity';

export class CreateUserDto {
  @IsNotEmpty()
  @IsString()
  ldapUsername!: string;

  @IsOptional()
  @IsIn([UserRole.ADMIN, UserRole.USER], {
    message: 'Role must be either ADMIN or USER. ROOT role cannot be created.',
  })
  role?: UserRole;

  @IsNotEmpty()
  @IsString()
  givenName!: string;

  @IsNotEmpty()
  @IsString()
  lastName!: string;

  @IsNotEmpty()
  @IsEmail()
  email!: string;

  @IsNotEmpty()
  @IsString()
  program!: string;

  @IsNotEmpty()
  @IsInt()
  @Min(1)
  semester!: number;

  @IsValidPassword()
  password!: string;

  @IsOptional()
  @IsString()
  imageUrl?: string | null;
}
