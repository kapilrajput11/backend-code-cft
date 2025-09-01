// quiz.dto.ts
import { IsOptional, IsString } from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { ApiProperty } from '@nestjs/swagger';
import { Language, QuizStatus, Region } from '@prisma/client';
import { SearchablePaginatedDto } from '@Common';

export class QuizFilterDto extends SearchablePaginatedDto {
  @ApiProperty()
  @IsOptional()
  @Transform(({ value }) => (value === '' ? undefined : value))
  @IsString({ message: 'Region must be a string' })
  region?: Region;

  @ApiProperty()
  @IsOptional()
  @Transform(({ value }) => (value === '' ? undefined : value))
  @IsString({ message: 'Language must be a string' })
  language?: Language;

  @ApiProperty()
  @IsOptional()
  @Transform(({ value }) => (value === '' ? undefined : value))
  @IsString({ message: 'status must be a string' })
  status?: QuizStatus;

  @ApiProperty()
  @IsOptional()
  @IsString({ message: 'quizId must be a string' })
  quizId?: QuizStatus;
}
