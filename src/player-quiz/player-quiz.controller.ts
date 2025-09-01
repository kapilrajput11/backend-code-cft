import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  UseGuards,
  Query,
} from '@nestjs/common';
import { PlayerQuizService } from './player-quiz.service';
import { JoinQuizDto } from './dto/create-player-quiz.dto';
import {
  AccessGuard,
  BaseController,
  JwtAuthGuard,
  Roles,
  RolesGuard,
  UserType,
} from '@Common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { EntryFeeType } from '@prisma/client';
import { UpdateQuizParticipantDto } from './dto/update-quiz-participant.dto';

@ApiTags('Player-Quiz')
@ApiBearerAuth()
@Roles(UserType.User, UserType.Admin)
@UseGuards(JwtAuthGuard, AccessGuard, RolesGuard)
@Controller('api/player-quiz')
export class PlayerQuizController extends BaseController {
  constructor(private readonly playerQuizService: PlayerQuizService) {
    super();
  }

  @Get()
  QuizForPlayer() {
    return this.playerQuizService.QuizForPlayer();
  }

  @Patch(':userId')
  async update(
    @Param('userId') userId: string,
    @Body() dto: UpdateQuizParticipantDto,
  ) {
    return this.playerQuizService.update(Number(userId), dto);
  }

  @Get('participants')
  async getParticipants(
    @Query('quizId') quizId?: string,
    @Query('userId') userId?: string,
  ) {
    const participants = await this.playerQuizService.findParticipants({
      quizId: quizId ? Number(quizId) : undefined,
      userId: userId ? Number(userId) : undefined,
    });

    return { data: participants };
  }
}
