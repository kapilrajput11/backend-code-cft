import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsPhoneNumber,
  IsString,
  MaxLength,
} from 'class-validator';

export class verifyOtpRequestDto {
  @ApiProperty()
  @MaxLength(4, { message: 'OTP should be 4 digit number' })
  @IsString()
  @IsNotEmpty()
  code: string;

  @ApiProperty()
  @IsPhoneNumber(undefined, {
    message:
      'The mobile number you entered is invalid, please provide a valid mobile number',
  })
  mobile: string;
}
