// create-user-remark.dto.ts
import { SearchablePaginatedDto } from '@Common';
import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsNotEmpty,
  IsOptional,
  IsString,
} from 'class-validator';

export class CreateUserRemarkDto {
  @IsString()
  @IsNotEmpty()
  remark: string;
}

export class GetUserRemarksDTO extends SearchablePaginatedDto {}
