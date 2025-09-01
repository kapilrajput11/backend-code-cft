import { ApiProperty } from '@nestjs/swagger';
import { IsNumber, IsString, IsStrongPassword } from 'class-validator';

export class ChangePasswordRequestDto {
  @ApiProperty()
  @IsString()
  oldPassword: string;

  @ApiProperty()
  @IsStrongPassword()
  newPassword: string;
}

export class ResetPasswordRequestDto {
  @ApiProperty()
  @IsString()
  @IsStrongPassword()
  newPassword: string;

  @ApiProperty()
  @IsStrongPassword()
  confirmPassword: string;

  @ApiProperty()
  @IsNumber()
  userId: number;
}
