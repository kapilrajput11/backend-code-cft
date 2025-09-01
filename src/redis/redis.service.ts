import {
  Injectable,
  Logger,
  OnModuleInit,
  OnModuleDestroy,
  OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import { EnvironmentVariables } from '@Common';

@Injectable()
export class RedisService
  implements OnModuleInit, OnModuleDestroy, OnApplicationShutdown
{
  private client: Redis;
  private readonly logger = new Logger(RedisService.name);

  constructor(
    private readonly configService: ConfigService<EnvironmentVariables, true>,
  ) {
    this.logger.log('RedisService constructed...');
  }

  async onModuleInit(): Promise<void> {
    const redisUri = this.configService.get<string>('REDIS_URI');
    this.client = new Redis(redisUri, {
      lazyConnect: true,
      maxRetriesPerRequest: 3,
      reconnectOnError: (err) => {
        this.logger.error(`Redis reconnect error: ${err.message}`);
        return true;
      },
      enableReadyCheck: true,
      retryStrategy: (times) => {
        if (times >= 3) return undefined;
        return Math.min(times * 100, 3000);
      },
      connectionName: 'nestjs-redis-client',
    });

    this.client.on('connect', () => this.logger.log('🔌 Connected to Redis'));
    this.client.on('ready', () => this.logger.log('✅ Redis client is ready'));
    this.client.on('error', (err) =>
      this.logger.error('❌ Redis error:', err.message),
    );
    this.client.on('end', () => this.logger.warn('⚠️ Redis connection closed'));

    try {
      await this.client.connect();
    } catch (error) {
      this.logger.error('🚫 Failed to connect to Redis:', error.message);
    }
  }

  getClient(): Redis {
    if (!this.client) {
      throw new Error('Redis client is not initialized');
    }
    return this.client;
  }

  async onModuleDestroy(): Promise<void> {
    await this.safeShutdown();
  }

  async onApplicationShutdown(signal: string): Promise<void> {
    this.logger.log(`🛑 Application shutdown: ${signal}`);
    await this.safeShutdown();
  }

  private async safeShutdown(): Promise<void> {
    if (!this.client) {
      this.logger.warn('Redis client is not initialized.');
      return;
    }

    if (this.client.status === 'ready' || this.client.status === 'connecting') {
      try {
        await this.client.quit();
        this.logger.log('🧹 Redis connection closed gracefully.');
      } catch (error) {
        this.logger.error('Error closing Redis connection:', error.message);
      }
    } else {
      this.logger.warn(
        `Redis client already closed or not ready (status: ${this.client.status}).`,
      );
    }
  }

  // ------------------ Cache Methods ------------------

  // Quiz Questions
  async cacheQuizQuestions(quizId: number, questionMap: Record<string, any>) {
    await this.client.hmset(`quiz:questions:${quizId}`, questionMap);
  }

  async deleteQuizQuestions(quizId: number) {
    await this.client.del(`quiz:questions:${quizId}`);
  }

  // Active players
  async getActivePlayers(quizId: number): Promise<string[]> {
    return this.client.smembers(`quiz:${quizId}:activePlayers`);
  }

  async removeActivePlayer(
    quizId: number,
    userId: string | number,
  ): Promise<number> {
    return this.client.srem(`quiz:${quizId}:activePlayers`, userId.toString());
  }

  async clearActivePlayers(quizId: number): Promise<number> {
    return this.client.del(`quiz:${quizId}:activePlayers`);
  }

  // Answered players
  async getAnsweredPlayers(
    quizId: number,
    questionId: number,
  ): Promise<string[]> {
    return this.client.smembers(`quiz:answers:${quizId}:${questionId}`);
  }

  async addToSortedSet(
    key: string,
    score: number,
    member: string,
  ): Promise<void> {
    await this.client.zadd(key, score, member);
  }

  async removeFromSortedSet(key: string, member: string): Promise<void> {
    await this.client.zrem(key, member);
  }

  async getSortedSetRangeByScore(
    key: string,
    min: number,
    max: number,
  ): Promise<string[]> {
    return this.client.zrangebyscore(key, min, max);
  }

  async setWithExpiry(
    key: string,
    ttlSeconds: number,
    value: string,
  ): Promise<void> {
    await this.client.setex(key, ttlSeconds, value);
  }

  async deleteKey(key: string): Promise<void> {
    await this.client.del(key);
  }

  async exists(key: string): Promise<boolean> {
    return (await this.client.exists(key)) === 1;
  }

  async delete(key: string): Promise<number> {
    try {
      return await this.client.del(key);
    } catch (err) {
      this.logger.error(`Redis delete failed for ${key}: ${err.message}`);
      return 0;
    }
  }

  async get(key: string): Promise<string | null> {
    return await this.client.get(key);
  }

  async set(key: string, value: string, expirySeconds?: number): Promise<void> {
    if (expirySeconds) {
      await this.client.set(key, value, 'EX', expirySeconds);
    } else {
      await this.client.set(key, value);
    }
  }

  async validateAnswer(
    quizId: number,
    questionId: number,
    optionId: number,
  ): Promise<boolean> {
    const correctAnswerKey = `quiz:${quizId}:question:${questionId}:correctOption`;
    const correctOption = await this.client.get(correctAnswerKey);
    return parseInt(correctOption || '-1', 10) === optionId;
  }

  async getQuizQuestionMap(
    quizId: number,
  ): Promise<{ [index: number]: number } | null> {
    const key = `quiz:${quizId}:questionMap`;
    const json = await this.client.get(key);
    if (!json) return null;

    try {
      return JSON.parse(json);
    } catch (e) {
      this.logger.error(`Invalid JSON for questionMap: ${e.message}`);
      return null;
    }
  }

  // Optional helper to preload correct answers
  async setCorrectAnswer(
    quizId: number,
    questionId: number,
    correctOptionId: number,
  ): Promise<void> {
    const key = `quiz:${quizId}:question:${questionId}:correctOption`;
    await this.client.set(key, correctOptionId.toString());
  }

  // Optional helper to set question map
  async setQuestionMap(
    quizId: number,
    questionMap: { [index: number]: number },
  ): Promise<void> {
    const key = `quiz:${quizId}:questionMap`;
    await this.client.set(key, JSON.stringify(questionMap));
  }
}
