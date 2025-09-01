import {
  AccessGuard,
  BaseController,
  JwtAuthGuard,
  Roles,
  RolesGuard,
  UserType,
} from '@Common';
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { QuizService } from './quiz.service';
import { CreateQuizDto } from './dto/create-quize.dto';
import { QuizFilterDto } from './dto/get-quize.dto';
import { QuizStatus } from '@prisma/client';

@ApiTags('Quiz')
@ApiBearerAuth()
@Roles(UserType.Admin)
@UseGuards(JwtAuthGuard, AccessGuard, RolesGuard)
@Controller('api/quiz')
export class QuizController extends BaseController {
  constructor(private readonly quizService: QuizService) {
    super();
  }

  @Post('create')
  create(@Body() createQuizDto: CreateQuizDto) {
    return this.quizService.create(createQuizDto);
  }

  @Put(':id')
  async update(@Param('id') id: string, @Body() updateQuizDto: CreateQuizDto) {
    return this.quizService.update(+id, updateQuizDto);
  }

  @Get()
  async getAllQuizzes(@Query() query: QuizFilterDto) {
    return this.quizService.getAllQuizzes(query);
  }

  @Get(':id')
  async findById(@Param('id', ParseIntPipe) id: number) {
    return await this.quizService.getQuizById(id);
  }

  @Delete(':id')
  async deleteQuizById(@Param('id', ParseIntPipe) id: number) {
    return await this.quizService.deleteQuizById(id);
  }

  @Patch(':id')
  async updateQuizStatus(
    @Param('id', ParseIntPipe) id: number,
    @Query('status') status: QuizStatus,
  ) {
    return await this.quizService.updateQuizStatus(id, status);
  }
}
