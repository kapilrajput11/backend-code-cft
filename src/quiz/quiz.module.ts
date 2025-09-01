import { Module } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service'; // Assuming you have PrismaService
import { QuizService } from './quiz.service';
import { QuizController } from './quiz.controller';
import { StorageService } from '@Common';

@Module({
  imports: [],
  controllers: [QuizController],
  providers: [QuizService, PrismaService, StorageService],
})
export class QuizModule {}
