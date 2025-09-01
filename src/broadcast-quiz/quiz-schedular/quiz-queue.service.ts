// src/quiz/quiz-queue.service.ts

import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';
import { Quiz, QuizStatus } from '@prisma/client';
import { PrismaService } from 'src/prisma';
import { RedisService } from 'src/redis';

@Injectable()
export class QuizQueueService implements OnModuleInit {
  private readonly logger = new Logger(QuizQueueService.name);
  private activeTimers = new Map<number, NodeJS.Timeout>();
  private readonly REDIS_QUIZ_SET_KEY = 'quiz:scheduleQueue';
  private isPolling = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly eventEmitter: EventEmitter2,
    private readonly redisService: RedisService,
  ) {}

  async onModuleInit() {
    await this.populateRedisWithScheduledQuizzes();
    this.startPolling();
  }

  private async populateRedisWithScheduledQuizzes() {
    const scheduledQuizzes = await this.prisma.quiz.findMany({
      where: {
        status: QuizStatus.SCHEDULED,
        scheduledAt: { gt: new Date() },
      },
      select: { id: true, scheduledAt: true },
    });

    for (const quiz of scheduledQuizzes) {
      const timestamp = new Date(quiz.scheduledAt).getTime();
      await this.redisService.addToSortedSet(
        this.REDIS_QUIZ_SET_KEY,
        timestamp,
        quiz.id.toString(),
      );
    }

    this.logger.log(
      `📦 Loaded ${scheduledQuizzes.length} scheduled quizzes into Redis`,
    );
  }

  private startPolling() {
    setInterval(async () => {
      if (this.isPolling) return;
      this.isPolling = true;

      try {
        const now = Date.now();
        const next24h = now + 24 * 60 * 60 * 1000;

        const dueQuizIds = await this.redisService.getSortedSetRangeByScore(
          this.REDIS_QUIZ_SET_KEY,
          now,
          next24h,
        );

        for (const quizIdStr of dueQuizIds) {
          const quizId = parseInt(quizIdStr);
          if (this.activeTimers.has(quizId)) continue;

          const quiz = await this.prisma.quiz.findUnique({
            where: { id: quizId },
            include: {
              questions: {
                include: { options: true },
                orderBy: { id: 'asc' },
              },
            },
          });

          if (!quiz) continue;

          await this.redisService.setWithExpiry(
            `quiz:${quiz.id}:tracking`,
            3600,
            '1',
          );

          this.logger.log(`🎯 Tracking quiz "${quiz.title}" (ID: ${quiz.id})`);
          this.startCountdown(quiz);
        }
      } catch (err) {
        this.logger.error('Error during polling:', err);
      } finally {
        this.isPolling = false;
      }
    }, 3000);
  }

  private startCountdown(quiz: Quiz): void {
    const timer = setInterval(async () => {
      const now = Date.now();
      const scheduledTime = new Date(quiz.scheduledAt).getTime();
      const timeLeft = scheduledTime - now;

      if (timeLeft <= 0) {
        clearInterval(this.activeTimers.get(quiz.id));
        this.activeTimers.delete(quiz.id);

        await this.prisma.quiz.update({
          where: { id: quiz.id },
          data: { status: QuizStatus.LIVE },
        });

        this.eventEmitter.emit('dailyquiz.prepareAndStartQuiz', quiz);

        await this.redisService.removeFromSortedSet(
          this.REDIS_QUIZ_SET_KEY,
          quiz.id.toString(),
        );

        await this.redisService.deleteKey(`quiz:${quiz.id}:tracking`);

        this.logger.log(`🚀 Quiz "${quiz.title}" (ID: ${quiz.id}) is now LIVE`);
        return;
      }

      this.eventEmitter.emit('dailyquiz.sendReverseCountdown', {
        title: quiz.title,
        quizId: quiz.id,
        remainingMs: timeLeft,
      });
    }, 1000);

    this.activeTimers.set(quiz.id, timer);
  }

  @OnEvent('dailyquiz.resetScheduledQuizPoolinCache')
  async resetScheduledQuizPoolinCache(quizId: number) {
    const timer = this.activeTimers.get(quizId);
    if (timer) {
      clearInterval(timer);
      this.activeTimers.delete(quizId);
    }

    await this.redisService.removeFromSortedSet(
      this.REDIS_QUIZ_SET_KEY,
      quizId.toString(),
    );

    await this.redisService.deleteKey(`quiz:${quizId}:tracking`);

    this.logger.log(`🧹 Cleared tracking for quiz ID: ${quizId}`);
  }

  @OnEvent('dailyquiz.addScheduledQuizToCache')
  async addScheduledQuizToCache(payload: { id: number; scheduleAt: Date }) {
    const timestamp = new Date(payload.scheduleAt).getTime();

    await this.redisService.addToSortedSet(
      this.REDIS_QUIZ_SET_KEY,
      timestamp,
      payload.id.toString(),
    );

    this.logger.log(`🆕 Added quiz ${payload.id} to Redis cache`);
  }
}
