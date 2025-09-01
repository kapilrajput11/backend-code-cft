// quiz-redis.service.ts
import { Injectable } from '@nestjs/common';
import { RedisService } from '../../redis';

@Injectable()
export class QuizRedisService {
  constructor(private readonly redisService: RedisService) {}

  getClient() {
    return this.redisService.getClient();
  }

  getRedisKeys(quizId: number, questionId?: number) {
    return {
      activePlayersKey: `quiz:${quizId}:activePlayers`,
      currentQuestionKey: `quiz:${quizId}:currentQuestion`,
      eliminationKey: questionId
        ? `quiz:${quizId}:question:${questionId}:toEliminate`
        : null,
      answeredKey: questionId ? `quiz:answers:${quizId}:${questionId}` : null,
    };
  }

  // Optional: cleanup user-specific Redis keys
  getQuizUserSpecificKeys(quizId?: number, userId?: number) {
    return {
      userAnswerKey: `quiz:${quizId}:answers:user:${userId}`,
      userEliminationKey: `quiz:${quizId}:elimination:user:${userId}`,
      userProgressKey: `quiz:${quizId}:user:${userId}:progress`,
    };
  }

  getQuizRoomName(quizId: number): string {
    return `quiz-${quizId}`;
  }

  async isUserInQuiz(quizId: number, userId: number): Promise<boolean> {
    const { activePlayersKey } = this.getRedisKeys(quizId);
    const isUser = await this.getClient().sismember(
      activePlayersKey,
      userId.toString(),
    );
    if (isUser) {
      return true;
    }
    return false;
  }

  async addUserToQuiz(quizId: number, userId: number): Promise<void> {
    const { activePlayersKey } = this.getRedisKeys(quizId);
    await this.getClient().sadd(activePlayersKey, userId.toString());
  }

  async removeUserFromQuiz(quizId: number, userId: number): Promise<void> {
    const keys = this.getRedisKeys(quizId);
    await this.getClient().srem(keys.activePlayersKey, userId.toString());
    await this.getClient().del(
      `quiz:${quizId}:answers:user:${userId}`,
      `quiz:${quizId}:elimination:user:${userId}`,
      `quiz:${quizId}:user:${userId}:progress`,
    );
  }

  async validateAnswer(
    quizId: number,
    questionId: number,
    optionId: number,
  ): Promise<boolean> {
    const correctAnswerKey = `quiz:${quizId}:question:${questionId}:correctOption`;
    const correctOption = await this.getClient().get(correctAnswerKey);
    return parseInt(correctOption || '-1', 10) === optionId;
  }

  async getQuizQuestionMap(quizId: number) {
    const key = `quiz:${quizId}:questionMap`;
    const raw = await this.getClient().get(key);
    return raw ? JSON.parse(raw) : null;
  }
}
