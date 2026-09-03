import {
  IsEmail,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Min,
  MinLength,
  Matches,
} from 'class-validator';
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

  @IsNotEmpty()
  @IsString()
  @MinLength(8, {
    message: 'Password must be at least 8 characters long',
  })
  @Matches(
    /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&#])[A-Za-z\d@$!%*?&#]{8,}$/,
    {
      message:
        'Password must contain at least one lowercase letter, one uppercase letter, one number, and one special character (@$!%*?&#)',
    },
  )
  password!: string;

  @IsOptional()
  @IsString()
  imageUrl?: string | null;
}
