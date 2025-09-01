import { Module } from '@nestjs/common';
import { PlayerQuizService } from './player-quiz.service';
import { PlayerQuizController } from './player-quiz.controller';
import { PrismaService } from 'src/prisma';

@Module({
  controllers: [PlayerQuizController],
  providers: [PlayerQuizService, PrismaService],
})
export class PlayerQuizModule {}
