import { Module } from '@nestjs/common';
import { PrismaService } from 'src/prisma';
import { BroadcastQuizService } from './broadcast-quiz.service';
import { RedisService } from 'src/redis';
import { BroadcastQuizController } from './broadcast-quiz.controller';
import { JwtService } from '@nestjs/jwt';
import { BroadcastQuizGateway } from './gatways/broadcast-quiz.gateway';
import { QuizQueueService } from './quiz-schedular/quiz-queue.service';
import { redisProvider } from 'src/redis/redis.provider';
import { QuizRedisService } from './gatways/quiz-redis.service';

@Module({
  controllers: [BroadcastQuizController],
  providers: [
    BroadcastQuizService,
    PrismaService,
    RedisService,
    JwtService,
    BroadcastQuizGateway,
    redisProvider,
    RedisService,
    QuizQueueService,
    QuizRedisService,
  ],
})
export class BroadcastQuizModule {}
