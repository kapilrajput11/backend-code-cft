import { ApiProperty } from '@nestjs/swagger';
import { EntryFeeType } from '@prisma/client';
import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsPositive,
  Min,
} from 'class-validator';

export class JoinQuizDto {
  @ApiProperty()
  @IsInt({ message: 'Quiz id must be a number' })
  @IsNotEmpty()
  quizId: number;

  @ApiProperty()
  @IsInt({ message: 'User id must be a number' })
  @IsNotEmpty()
  userId: number;

  @ApiProperty()
  @IsNumber()
  @IsPositive()
  @Min(1, { message: 'Entry fee cannot be negative.' })
  entryFeeAmount: number;

  @ApiProperty()
  @IsEnum(EntryFeeType)
  entryFeeType: EntryFeeType;
}
