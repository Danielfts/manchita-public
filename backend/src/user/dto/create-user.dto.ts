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

  // Min(0) rather than Min(1): the seeded ROOT account has semester 0
  // ("System"), and UpdateUserDto (which extends this) must accept editing
  // that account without rejecting its own pre-existing value.
  @IsNotEmpty()
  @IsInt()
  @Min(0)
  semester!: number;

  @IsValidPassword()
  password!: string;

  @IsOptional()
  @IsString()
  imageUrl?: string | null;
}
