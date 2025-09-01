import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Gender } from '@prisma/client';
import { Type } from 'class-transformer';

import {
  isDate,
  IsDate,
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsPhoneNumber,
  IsString,
  IsStrongPassword,
  Matches,
  MaxLength,
  minLength,
  MinLength,
} from 'class-validator';

export class RegisterUserRequestDto {
  @ApiProperty()
  @IsString()
  @MinLength(2, { message: 'Firstname must be 2 to 50 characters long' })
  @MaxLength(50, { message: 'Firstname must be 2 to 50 characters long' })
  @IsNotEmpty()
  firstname: string;

  @ApiProperty()
  @IsString()
  @MinLength(2, { message: 'Lastname must be 2 - 50 characters long' })
  @MaxLength(50, { message: 'Lastname must be 2 - 50 characters long' })
  @IsNotEmpty()
  lastname: string;

  @ApiProperty()
  @Matches(/^[a-zA-Z][a-zA-Z0-9_-]{2,29}$/, {
    message:
      'Username must start with a letter and can only include letters, numbers, hyphens, and underscores',
  })
  @IsString()
  @IsNotEmpty()
  @MinLength(3, { message: 'Username must be 3 - 30 characters long' })
  @MaxLength(30, { message: 'Username must be 3 - 30 characters long' })
  username: string;

  @ApiProperty()
  @Type(() => Date)
  @IsDate()
  dob: Date;

  @ApiProperty({ enum: Gender, enumName: 'Gender' })
  @IsEnum(Gender)
  gender: Gender;

  @ApiProperty()
  @IsEmail()
  email: string;

  @ApiProperty()
  @IsStrongPassword({
    minLength: 6,
    minNumbers: 1,
    minSymbols: 1,
    minUppercase: 1,
  })
  @MinLength(6, { message: 'Password must be 6 to 16 characters long' })
  @MaxLength(16, { message: 'Password must be 6 to 16 characters long' })
  password: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  dialCode?: string;

  @ApiProperty()
  @IsPhoneNumber(undefined, {
    message: 'Please enter valid mobile mumber',
  })
  mobile: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  country: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  mobileVerificationCode: string;
}
