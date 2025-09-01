import { BaseController } from '@Common';
import { Controller, Post, Query } from '@nestjs/common';
import { BroadcastQuizService } from './broadcast-quiz.service';

@Controller('broadcast-quiz')
export class BroadcastQuizController extends BaseController {
  constructor(private readonly broadcastQuizService: BroadcastQuizService) {
    super();
  }

  @Post('quiz-analytics')
  async calculateQuizAnalytics(@Query('quizId') quizId: number) {
    await this.broadcastQuizService.completeQuiz(quizId);
  }
}
