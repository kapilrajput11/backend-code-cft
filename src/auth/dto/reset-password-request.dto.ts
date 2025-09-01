import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsOptional,
  IsPhoneNumber,
  IsString,
  IsStrongPassword,
  MaxLength,
  MinLength,
} from 'class-validator';

export class ResetPasswordRequestDto {
  @ApiProperty()
  @IsPhoneNumber(undefined, {
    message:
      'The mobile number you entered is invalid, please provide a valid mobile number',
  })
  mobile: string;

  @ApiProperty()
  @IsString()
  code: string;

  @ApiProperty()
  @IsStrongPassword({
    minLength: 6,
    minNumbers: 1,
    minSymbols: 1,
    minUppercase: 1,
  })
  @MinLength(6, { message: 'Password must be 6 to 16 characters long' })
  @MaxLength(16, { message: 'Password must be 6 to 16 characters long' })
  newPassword: string;

  @ApiProperty()
  @IsStrongPassword({
    minLength: 6,
    minNumbers: 1,
    minSymbols: 1,
    minUppercase: 1,
  })
  @MinLength(6, { message: 'Password must be 6 to 16 characters long' })
  @MaxLength(16, { message: 'Password must be 6 to 16 characters long' })
  confirmPassword: string;
}
