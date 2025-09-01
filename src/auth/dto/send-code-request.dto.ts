import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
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

export enum SendCodeRequestType {
  Register = 'register',
}

export class SendCodeRequestDto {
  @ApiProperty()
  @IsPhoneNumber(undefined, {
    message: 'Invalid mobile number',
  })
  mobile: string;

  @ApiProperty()
  @IsNotEmpty()
  @IsEmail()
  email: string;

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

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  country: string;

  @ApiProperty({ enum: SendCodeRequestType })
  @IsEnum(SendCodeRequestType)
  type: SendCodeRequestType;
}
