import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from 'src/prisma';
import { QuizStatus } from '@prisma/client';
import { UpdateQuizParticipantDto } from './dto/update-quiz-participant.dto';

@Injectable()
export class PlayerQuizService {
  constructor(private readonly prisma: PrismaService) {}

  async QuizForPlayer() {
    const now = new Date();
    const next24h = new Date(now.getTime() + 24 * 60 * 60 * 1000);

    const quizzes = await this.prisma.quiz.findMany({
      where: {
        scheduledAt: {
          gte: new Date(),
          lte: next24h,
        },
        status: {
          in: [QuizStatus.SCHEDULED],
        },
      },
      orderBy: {
        scheduledAt: 'asc',
      },
      select: {
        title: true,
        scheduledAt: true,
        questionTimeLimit: true,
        isExtraLifeApplicable: true,
        extraLifeCutoffIndex: true,
        questionCount: true,
        prizePool: true,
        status: true,
        language: true,
        region: true,
        quizTotalTime: true,
        videoUrl: true,
        quizEntryFees: {
          select: {
            entryFeeAmount: true,
            entryFeeType: true,
          },
        },
      },
    });

    if (!quizzes) {
      return null;
    }

    const quizForPlayer = [];
    for (const quiz of quizzes) {
      const scheduleAt = new Date(quiz.scheduledAt);
      let diffInSeconds = Math.max(
        Math.floor((scheduleAt.getTime() - now.getTime()) / 1000),
        0,
      );

      const hours = Math.floor(diffInSeconds / 3600);
      diffInSeconds %= 3600;
      const minutes = Math.floor(diffInSeconds / 60);
      const seconds = diffInSeconds % 60;

      const formattedTime = [
        hours.toString().padStart(2, '0'),
        minutes.toString().padStart(2, '0'),
        seconds.toString().padStart(2, '0'),
      ].join(':');

      quizForPlayer.push({ ...quiz, countdownTime: formattedTime });
    }

    return {
      quizForPlayer,
    };
  }

  async update(userId: number, dto: UpdateQuizParticipantDto) {
    if (!dto.quizId) throw new BadRequestException('quizId is required');

    const existing = await this.prisma.quizParticipants.findUnique({
      where: {
        quizId_userId: {
          quizId: dto.quizId,
          userId: userId,
        },
      },
    });

    if (!existing) throw new NotFoundException('Participant not found');

    // Remove 'quizId' from the data before updating
    const { quizId, ...rest } = dto;

    const data: Partial<UpdateQuizParticipantDto> = Object.fromEntries(
      Object.entries(rest).filter(([_, value]) => value !== undefined),
    );

    return this.prisma.quizParticipants.update({
      where: {
        quizId_userId: {
          quizId: quizId,
          userId: userId,
        },
      },
      data,
    });
  }

  async findParticipants(filter: { quizId?: number; userId?: number }) {
    const { quizId, userId } = filter;

    return this.prisma.quizParticipants.findMany({
      where: {
        ...(quizId ? { quizId } : {}),
        ...(userId ? { userId } : {}),
      },
      select: {
        id: true,
        quizId: true,
        userId: true,
        entryFeeAmount: true,
        entryFeeType: true,
        usedLifeTokens: true,
        attemptedQnCount: true,
        currentQuestion: true,
        score: true,
        isEliminated: true,
        joinedAt: true,
        lastAnsweredAt: true,
        finishedAt: true,
        user: {
          select: {
            id: true,
            lifeToken: true,
            gemsBalance: true,
            walletBalance: true,
          },
        },
        quiz: {
          select: {
            id: true,
            type: true,
            scheduledAt: true,
            status: true,
            language: true,
          },
        },
      },
      orderBy: {
        joinedAt: 'desc',
      },
    });
  }
}
