import { IsEmail, IsEnum, MinLength } from 'class-validator';
import { Role } from '../roles.enum';

export class SignupDto {
  @IsEmail()
  email: string;

  @MinLength(8)
  password: string;

  @IsEnum(Role)
  role: Role; // ADMIN/SMA/LEGAL_RECEIVER (you can restrict who can create ADMIN)
}
