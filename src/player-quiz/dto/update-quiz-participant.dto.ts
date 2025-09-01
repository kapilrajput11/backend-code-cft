import { IsBoolean, IsInt, IsOptional, IsEnum } from 'class-validator';
import { EntryFeeType } from '@prisma/client';

export class UpdateQuizParticipantDto {
  @IsOptional()
  @IsInt()
  quizId?: number;

  @IsOptional()
  @IsInt()
  userId?: number;

  @IsOptional()
  @IsInt()
  entryFeeAmount?: number;

  @IsOptional()
  @IsEnum(EntryFeeType)
  entryFeeType?: EntryFeeType;

  @IsOptional()
  @IsInt()
  usedLifeTokens?: number;

  @IsOptional()
  @IsInt()
  attemptedQnCount?: number;

  @IsOptional()
  @IsInt()
  currentQuestion?: number;

  @IsOptional()
  @IsInt()
  score?: number;

  @IsOptional()
  @IsBoolean()
  isEliminated?: boolean;
}
