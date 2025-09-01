import {
  IsString,
  IsInt,
  IsOptional,
  IsArray,
  IsBoolean,
  IsEnum,
  IsDateString,
  ValidateNested,
  IsNotEmpty,
  Min,
  Max,
  Validate,
  MaxLength,
  MinLength,
  IsNumber,
  ArrayMinSize,
  IsPositive,
  IsDate,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty } from '@nestjs/swagger';

import {
  HasExactlyOneCorrectOption,
  IsFutureDate,
  IsValidVideoUrl,
} from '../dtoValidator/quizFieldValidators';
import {
  EntryFeeType,
  Language,
  QuizStatus,
  QuizType,
  Region,
} from '@prisma/client';

export class OptionsDTO {
  @ApiProperty()
  @IsString({ message: 'Option text must be a string' })
  @IsNotEmpty({ message: 'Option text is required' })
  @MinLength(1, { message: 'Option text must be at least 4 characters long' })
  @MaxLength(30, { message: 'Option text must be at most 40 characters long' })
  text: string;

  @ApiProperty()
  @IsBoolean({ message: 'isCorrectAnswer must be a boolean' })
  isCorrectAnswer: boolean;
}

export class QuestionDTO {
  @ApiProperty({ maxLength: 300 })
  @IsString({ message: 'Question text must be a string' })
  @IsNotEmpty({ message: 'Question text is required' })
  @MaxLength(300, { message: 'Question text must not exceed 300 characters' })
  text: string;

  @ApiProperty({ type: [OptionsDTO] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => OptionsDTO)
  @HasExactlyOneCorrectOption({
    message:
      'Each question must have 4 options and exactly one correct answer.',
  })
  options: OptionsDTO[];

  @ApiProperty()
  @IsString({ message: 'Correct option must be an string' })
  correctOptionId: string;
}

export class CreateQuizEntryFeeDto {
  @ApiProperty()
  @IsNumber()
  @IsPositive()
  @Min(1, { message: 'Entry fee cannot be negative.' })
  @Max(99999)
  entryFeeAmount: number;

  @ApiProperty()
  @IsEnum(EntryFeeType)
  entryFeeType: EntryFeeType;
}

export class CreateQuizDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty({ message: 'Please select a quiz type.' })
  type: QuizType;

  @ApiProperty()
  @IsString()
  @IsNotEmpty({ message: 'Quiz title is required.' })
  @MinLength(10, { message: 'Quiz title must be greater than 10 characters.' })
  @MaxLength(100, { message: 'Quiz title must be less than 100 characters.' })
  title: string;

  @ApiProperty({ example: '2025-05-01T14:00:00.000Z' })
  @IsNotEmpty()
  @IsDate()
  @IsFutureDate({ message: 'scheduleAt must be in the future' })
  scheduledAt: Date;

  @ApiProperty()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0, { message: 'Commission must be between 0 and 100.' })
  @Max(100, { message: 'Commission must be between 0 and 100.' })
  platformCommissionRate: number;

  @ApiProperty()
  @IsInt()
  @Min(0, { message: 'Question time limit must be between 0 and 99.' })
  @Max(99, { message: 'Question time limit must be between 0 and 99.' })
  questionTimeLimit: number;

  @ApiProperty()
  @IsInt()
  @Min(0, { message: 'Question time limit must be between 0 and 99.' })
  @Max(99, { message: 'Question time limit must be between 0 and 99.' })
  introDuration: number;

  @IsInt()
  @Min(2)
  gapBetweenQuestions: number = 3;

  @ApiProperty()
  @IsOptional()
  @IsInt()
  @Min(1)
  quizTotalTime: number;

  @ApiProperty()
  @IsOptional()
  @IsInt()
  @Min(0, { message: 'ExtraLifeCutoffIndex must be between 0 and 99.' })
  @Max(99, { message: 'ExtraLifeCutoffIndex must be between 0 and 99.' })
  extraLifeCutoffIndex: number;

  @ApiProperty()
  @IsOptional()
  @IsBoolean()
  isExtraLifeApplicable: boolean;

  @ApiProperty()
  @IsOptional()
  @IsInt()
  @Min(1)
  questionCount: number;

  @ApiProperty()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(99999999)
  prizePool: number;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  status: QuizStatus;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  language: Language;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  region: Region;

  @ApiProperty()
  @IsOptional()
  @IsString()
  @IsValidVideoUrl({ message: 'Please upload a video file.' })
  videoUrl: string;

  @ApiProperty({ type: [CreateQuizEntryFeeDto] })
  @IsArray({ message: 'Entry Fee must be an array.' })
  @ArrayMinSize(1, { message: 'At least one Entry Fee is required.' })
  @ValidateNested({ each: true })
  @Type(() => CreateQuizEntryFeeDto)
  quizEntryFee: CreateQuizEntryFeeDto[];

  @ApiProperty({ type: [QuestionDTO] })
  @IsArray({ message: 'Questions must be an array.' })
  @ArrayMinSize(1, { message: 'At least one question is required.' })
  @ValidateNested({ each: true })
  @Type(() => QuestionDTO)
  questions: QuestionDTO[];
}
