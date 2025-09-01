import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Gender } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsDate,
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsPhoneNumber,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class UpdateProfileDetailsRequestDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Matches(/^[a-zA-Z][a-zA-Z0-9_-]{2,29}$/, {
    message:
      'Username must start with a letter and can only include letters, numbers, hyphens, and underscores',
  })
  @IsString()
  @IsNotEmpty()
  @MinLength(3, { message: 'Username must be 3 - 30 characters long' })
  @MaxLength(30, { message: 'Username must be 3 - 30 characters long' })
  username?: string;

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

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  dob?: Date;

  @ApiPropertyOptional({ enum: Gender, enumName: 'Gender' })
  @IsOptional()
  @IsEnum(Gender)
  gender?: Gender;

  @ApiProperty()
  @IsNotEmpty()
  @IsEmail()
  email: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(/^$|^\+?[1-9]\d{1,14}$/, {
    message: 'Mobile must be a valid phone number or empty',
  })
  mobile?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  dialCode?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  country?: string;
}
