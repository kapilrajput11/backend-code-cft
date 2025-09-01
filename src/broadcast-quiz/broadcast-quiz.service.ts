import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from 'src/prisma';
import { QuizStatus } from '@prisma/client';
import { RedisService } from 'src/redis';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';

@Injectable()
export class BroadcastQuizService {
  private readonly logger = new Logger(BroadcastQuizService.name);
  private readonly COUNTDOWN_POLL_INTERVAL_MS = 200;

  constructor(
    private readonly prisma: PrismaService,
    private readonly redisService: RedisService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  @OnEvent('dailyquiz.prepareAndStartQuiz')
  async prepareAndStartQuiz(quiz: any): Promise<void> {
    try {
      // Check if quiz.questions exists and is an array
      if (!Array.isArray(quiz.questions) || quiz.questions.length === 0) {
        this.logger.warn(
          `No questions available for quiz ${quiz.id}. Skipping question preparation.`,
        );
        return;
      }

      // Emit start event with video URL
      this.eventEmitter.emit('dailyquiz.start', {
        quizId: quiz.id,
        videoURL: quiz.videoUrl,
      });

      if (!Array.isArray(quiz.questions) || quiz.questions.length === 0) {
        this.logger.warn(
          `No questions available for quiz ${quiz.id}. Skipping question preparation.`,
        );
        return;
      }

      // Prepare question map for Redis, safely using reduce
      const questionMap = quiz.questions.reduce(
        (
          acc: { [x: string]: any },
          q: { correctOptionId: any; id: string | number },
        ) => {
          if (q.correctOptionId) acc[q.id] = q.correctOptionId;
          return acc;
        },
        {},
      );

      // Cache questions in Redis
      await this.redisService.cacheQuizQuestions(quiz.id, questionMap);

      // Start question flow
      await this.startQuestionFlow(quiz);
    } catch (error) {
      this.logger.error(
        `Failed to prepare and start quiz ${quiz.id}: ${error.message}`,
        error.stack,
      );
    }
  }

  private async startQuestionFlow(quiz: any): Promise<void> {
    // Initial delay before first question
    await this.delay(quiz.introDuration * 1000);

    // Process each question sequentially
    for (const question of quiz.questions) {
      if (!question) continue;

      await this.processQuestion(quiz, question);
    }

    // Complete the quiz after all questions
    await this.completeQuiz(quiz.id);
  }

  private async processQuestion(quiz: any, question: any): Promise<void> {
    // Emit question to participants
    this.eventEmitter.emit('dailyquiz.questions', {
      quizId: quiz.id,
      question: {
        id: question.id,
        text: question.text,
        options: question.options.map((o: { id: any; text: any }) => ({
          id: o.id,
          text: o.text,
        })),
      },
    });

    // Handle countdown and elimination
    await this.emitCountdownAndEliminate(
      quiz.id,
      question.id,
      quiz.questionTimeLimit + quiz.gapBetweenQuestions,
    );
  }

  private async emitCountdownAndEliminate(
    quizId: number,
    questionId: number,
    totalSeconds: number,
  ): Promise<void> {
    const endTime = Date.now() + totalSeconds * 1000;
    let lastEmittedSecond = totalSeconds;

    // Countdown loop
    while (true) {
      const now = Date.now();
      const secondsLeft = Math.max(0, Math.ceil((endTime - now) / 1000));

      if (secondsLeft < lastEmittedSecond) {
        lastEmittedSecond = secondsLeft;
        this.emitCountdownUpdate(quizId, secondsLeft);
      }

      if (secondsLeft <= 0) break;
      await this.delay(this.COUNTDOWN_POLL_INTERVAL_MS);
    }

    // Process eliminations after countdown
    await this.processEliminations(quizId, questionId);
  }

  private emitCountdownUpdate(quizId: number, secondsLeft: number): void {
    this.eventEmitter.emit('dailyquiz.countdown', { quizId, secondsLeft });

    // Log at strategic intervals
    if (secondsLeft <= 5 || secondsLeft % 10 === 0) {
      this.logger.debug(`Countdown [Quiz ${quizId}] - ${secondsLeft}s left`);
    }
  }

  private async processEliminations(
    quizId: number,
    questionId: number,
  ): Promise<void> {
    const [allPlayers, answeredPlayers] = await Promise.all([
      this.redisService.getActivePlayers(quizId),
      this.redisService.getAnsweredPlayers(quizId, questionId),
    ]);

    const answeredSet = new Set(answeredPlayers);
    const nonResponders = allPlayers.filter(
      (userId) => !answeredSet.has(userId),
    );

    if (nonResponders.length === 0) return;

    this.logger.log(
      `Eliminating ${nonResponders.length} players from Quiz ${quizId}`,
    );

    await Promise.all(
      nonResponders.map((userId) =>
        this.eliminatePlayer(quizId, Number(userId)),
      ),
    );
  }

  private async eliminatePlayer(quizId: number, userId: number): Promise<void> {
    try {
      this.eventEmitter.emit('dailyquiz.eliminatePlayer', quizId, userId);
      await this.redisService.removeActivePlayer(quizId, userId);
      await this.prisma.quizParticipants.update({
        where: { quizId_userId: { quizId, userId } },
        data: { isEliminated: true, finishedAt: new Date() },
      });
    } catch (error) {
      this.logger.error(
        `Failed to eliminate player ${userId} from quiz ${quizId}`,
        error.stack,
      );
    }
  }

  async completeQuiz(quizId: number): Promise<void> {
    try {
      // Emit quiz end event
      this.eventEmitter.emit('dailyquiz.QuizEnd', quizId);

      // Get all participants with their entry fees
      const participants = await this.prisma.quizParticipants.findMany({
        where: { quizId },
        select: {
          userId: true,
          entryFeeAmount: true,
          entryFeeType: true,
          isEliminated: true,
        },
      });

      // Calculate prize pools and distribute rewards
      await this.calculateAndDistributePrizes(quizId, participants);

      // Clean up Redis data
      await this.cleanupQuizData(quizId);

      // Update quiz status
      await this.prisma.quiz.update({
        where: { id: quizId },
        data: { status: QuizStatus.COMPLETED },
      });

      // Remove all sockets from the room
      this.eventEmitter.emit('dailyquiz.socketsleaveroom', quizId);

      this.logger.log(`Successfully completed quiz ${quizId}`);
    } catch (error) {
      this.logger.error(`Failed to complete quiz ${quizId}`, error.stack);
      throw error; // Re-throw for potential retry mechanism
    }
  }

  private async calculateAndDistributePrizes(
    quizId: number,
    participants: any[],
  ): Promise<void> {
    const quiz = await this.prisma.quiz.findUnique({
      where: { id: quizId },
      select: { platformCommissionRate: true },
    });

    if (!quiz) {
      throw new Error(`Quiz with ID ${quizId} not found`);
    }

    const commissionRate = Number(quiz.platformCommissionRate) / 100;
    const { gemsPool, moneyPool } = this.calculatePrizePools(
      participants,
      commissionRate,
    );

    // Create report
    await this.createQuizReport(
      quizId,
      participants,
      gemsPool,
      moneyPool,
      commissionRate,
    );

    // Distribute prizes
    await this.distributePrizes(participants, gemsPool, moneyPool);
  }

  private calculatePrizePools(participants: any[], commissionRate: number) {
    let gemsTotal = 0,
      moneyTotal = 0;

    participants.forEach((p) => {
      if (p.entryFeeType === 'GEMS') gemsTotal += p.entryFees;
      else moneyTotal += p.entryFees;
    });

    return {
      gemsPool: {
        total: parseFloat((gemsTotal * (1 - commissionRate)).toFixed(2)),
        commission: parseFloat((gemsTotal * commissionRate).toFixed(2)),
      },
      moneyPool: {
        total: parseFloat((moneyTotal * (1 - commissionRate)).toFixed(2)),
        commission: parseFloat((moneyTotal * commissionRate).toFixed(2)),
      },
    };
  }

  private async createQuizReport(
    quizId: number,
    participants: any[],
    gemsPool: any,
    moneyPool: any,
    commissionRate: number,
  ): Promise<void> {
    const eliminatedCount = participants.filter((p) => p.isEliminated).length;

    await this.prisma.completedQuizReports.upsert({
      where: { quizId },
      update: {
        totalParticipants: participants.length,
        totaleEliminated: eliminatedCount,
        gemsPrizePool: gemsPool.total,
        gemCommission: gemsPool.commission,
        moneyPrizePool: moneyPool.total,
        moneyCommission: moneyPool.commission,
      },
      create: {
        quizId, // 👈 this replaces quiz: { connect: ... }
        totalParticipants: participants.length,
        totaleEliminated: eliminatedCount,
        gemsPrizePool: gemsPool.total,
        gemCommission: gemsPool.commission,
        moneyPrizePool: moneyPool.total,
        moneyCommission: moneyPool.commission,
      },
    });
  }

  private async distributePrizes(
    participants: any[],
    gemsPool: { total: number; commission: number },
    moneyPool: { total: number; commission: number },
  ): Promise<void> {
    const gemsWinners = participants.filter(
      (p) => !p.isEliminated && p.entryFeeType === 'GEMS',
    );
    const moneyWinners = participants.filter(
      (p) => !p.isEliminated && p.entryFeeType === 'MONEY',
    );

    const gemsPrize =
      gemsWinners.length > 0
        ? parseFloat((gemsPool.total / gemsWinners.length).toFixed(2))
        : 0;
    const moneyPrize =
      moneyWinners.length > 0
        ? parseFloat((moneyPool.total / moneyWinners.length).toFixed(2))
        : 0;

    // Execute prize distribution in transactions
    await Promise.all([
      this.distributeGemsPrizes(gemsWinners, gemsPrize),
      this.distributeMoneyPrizes(moneyWinners, moneyPrize),
    ]);
  }

  private async distributeGemsPrizes(
    winners: any[],
    prize: number,
  ): Promise<void> {
    if (prize <= 0 || winners.length === 0) return;

    await this.prisma.$transaction(
      winners.map((winner) =>
        this.prisma.user.update({
          where: { id: winner.userId },
          data: { gemsBalance: { increment: prize } },
        }),
      ),
    );
  }

  private async distributeMoneyPrizes(
    winners: any[],
    prize: number,
  ): Promise<void> {
    if (prize <= 0 || winners.length === 0) return;

    await this.prisma.$transaction(
      winners.map((winner) =>
        this.prisma.user.update({
          where: { id: winner.userId },
          data: { walletBalance: { increment: prize } },
        }),
      ),
    );
  }

  private async cleanupQuizData(quizId: number): Promise<void> {
    await Promise.all([
      this.redisService.clearActivePlayers(quizId),
      this.redisService.deleteQuizQuestions(quizId),
    ]);
  }
}
