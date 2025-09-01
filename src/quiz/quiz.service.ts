import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { CreateQuizDto } from './dto/create-quize.dto';
import { Language, Prisma, QuizStatus, QuizType, Region } from '@prisma/client';
import { StorageService } from '@Common';
import { basename } from 'path';
import { EventEmitter2 } from '@nestjs/event-emitter';

@Injectable()
export class QuizService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storageService: StorageService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async create(createQuizDto: CreateQuizDto) {
    if (createQuizDto.scheduledAt < new Date()) {
      return {
        status: false,
        message: 'Schedule time must be in the future.',
      };
    }

    return this.prisma.$transaction(async (tx) => {
      const { questions, quizEntryFee, ...quizData } = createQuizDto;

      // 1. Create main quiz
      const quiz = await tx.quiz.create({
        data: {
          ...quizData,
          scheduledAt: new Date(quizData.scheduledAt),
          status: quizData.status as QuizStatus,
          region: quizData.region as Region,
          language: quizData.language as Language,
        },
      });

      // 2. Create quiz entry fees
      await Promise.all(
        quizEntryFee.map((entryFee) =>
          tx.quizEntryFee.create({
            data: {
              quizId: quiz.id,
              entryFeeAmount: entryFee.entryFeeAmount,
              entryFeeType: entryFee.entryFeeType,
            },
          }),
        ),
      );

      // 3. Create questions and options
      for (const question of questions) {
        const createdQuestion = await tx.question.create({
          data: {
            quizId: quiz.id,
            text: question.text,
          },
        });

        const createdOptions = await Promise.all(
          question.options.map((opt) =>
            tx.qnOption.create({
              data: {
                questionId: createdQuestion.id,
                text: opt.text,
                isCorrectAnswer: opt.isCorrectAnswer,
              },
            }),
          ),
        );

        // 4. Find and set correct option (based on `isCorrectAnswer`)
        const correct = createdOptions.find((o) => o.isCorrectAnswer);
        if (!correct) {
          throw new Error(
            `No correct option found for question: ${question.text}`,
          );
        }

        await tx.question.update({
          where: { id: createdQuestion.id },
          data: {
            correctOptionId: correct.id,
          },
        });
      }

      if (quiz) {
        this.eventEmitter.emit('dailyquiz.addScheduledQuizToCache', {
          id: quiz.id,
          scheduleAt: quiz.scheduledAt,
        });
      }

      return {
        status: true,
        message: 'Quiz created successfully',
        id: quiz.id,
      };
    });
  }

  async update(quizId: number, updateQuizDto: CreateQuizDto) {
    if (updateQuizDto.scheduledAt < new Date()) {
      return {
        status: false,
        message: 'Schedule time must be in the future.',
      };
    }

    const existingQuiz = await this.prisma.quiz.findUnique({
      where: { id: quizId },
      select: { status: true },
    });

    if (!existingQuiz) {
      return {
        status: false,
        message: 'Quiz not found.',
      };
    }

    if (existingQuiz.status === QuizStatus.LIVE) {
      return {
        status: false,
        message: 'Live quizzes cannot be updated.',
      };
    }

    return this.prisma.$transaction(async (tx) => {
      // Destructure DTO fields
      const {
        questions,
        quizEntryFee,
        status,
        region,
        language,
        type,
        ...rest
      } = updateQuizDto;

      // 1. Update main quiz
      const updatedQuiz = await tx.quiz.update({
        where: { id: quizId },
        data: {
          ...rest,
          scheduledAt: new Date(rest.scheduledAt),
          type: type as QuizType,
          language: language as Language,
          status: status as unknown as QuizStatus,
          region: region as unknown as Region,
        },
      });

      // 2. Remove existing questions and options
      const oldQuestions = await tx.question.findMany({
        where: { quizId },
        select: { id: true },
      });

      const oldQuestionIds = oldQuestions.map((q) => q.id);

      if (oldQuestionIds.length) {
        await tx.qnOption.deleteMany({
          where: { questionId: { in: oldQuestionIds } },
        });

        await tx.question.deleteMany({
          where: { id: { in: oldQuestionIds } },
        });
      }

      // 3. Re-create updated questions and options
      for (const question of questions) {
        const createdQuestion = await tx.question.create({
          data: {
            quizId,
            text: question.text,
          },
        });

        const createdOptions = await Promise.all(
          question.options.map((opt) =>
            tx.qnOption.create({
              data: {
                questionId: createdQuestion.id,
                text: opt.text,
                isCorrectAnswer: opt.isCorrectAnswer,
              },
            }),
          ),
        );

        const correct = createdOptions.find((o) => o.isCorrectAnswer);
        if (!correct) {
          throw new Error(
            `No correct option found for question: ${question.text}`,
          );
        }

        await tx.question.update({
          where: { id: createdQuestion.id },
          data: {
            correctOptionId: correct.id,
          },
        });
      }

      // 4. Update Entry Fees (Important)
      await tx.quizEntryFee.deleteMany({ where: { quizId } });

      for (const entry of quizEntryFee) {
        await tx.quizEntryFee.create({
          data: {
            quizId,
            entryFeeAmount: entry.entryFeeAmount,
            entryFeeType: entry.entryFeeType,
          },
        });
      }

      if (updatedQuiz) {
        this.eventEmitter.emit(
          'dailyquiz.resetScheduledQuizPoolinCache',
          updatedQuiz.id,
        );
      }

      if (updatedQuiz.status === QuizStatus.SCHEDULED) {
        this.eventEmitter.emit('dailyquiz.addScheduledQuizToCache', {
          id: updatedQuiz.id,
          scheduleAt: updatedQuiz.scheduledAt,
        });
      }

      return {
        status: true,
        message: 'Quiz updated successfully',
        id: updatedQuiz.id,
      };
    });
  }

  async getAllQuizzes(filters: {
    fromDate?: string;
    toDate?: string;
    region?: string;
    language?: string;
    status?: string;
    quizId?: string;
    skip?: number;
    take?: number;
    search?: string;
  }) {
    const {
      fromDate,
      toDate,
      region,
      language,
      status,
      quizId,
      search,
      skip = 0,
      take = 10,
    } = filters;
    const pagination = { skip: skip || 0, take: take || 10 };
    const isValidRegion =
      region && (Object.values(Region) as string[]).includes(region);
    const isValidLanguage =
      language && (Object.values(Language) as string[]).includes(language);
    const isValidStatus =
      status && (Object.values(QuizStatus) as string[]).includes(status);

    const whereClause: Prisma.QuizWhereInput = {
      createdAt: {
        ...(fromDate && { gte: new Date(fromDate) }),
        ...(toDate && { lte: new Date(toDate) }),
      },
      ...(isValidRegion && {
        region: region as Region,
      }),
      ...(isValidLanguage && {
        language: language as Language,
      }),
      ...(isValidStatus && {
        status: status as QuizStatus,
      }),
      ...(quizId && { quizId }),
    };

    if (search) {
      const buildSearchFilter = (part: string): Prisma.QuizWhereInput[] => [
        {
          quizId: {
            contains: part,
            mode: 'insensitive',
          },
        },
        {
          title: {
            contains: part,
            mode: 'insensitive',
          },
        },
      ];

      const parts = search.split(' ').filter((part) => part.trim());

      if (parts.length > 0) {
        whereClause.AND = parts.map((part) => ({
          OR: buildSearchFilter(part.trim()),
        }));
      }
    }

    const [quizzes, total] = await this.prisma.$transaction([
      this.prisma.quiz.findMany({
        where: whereClause,
        skip: pagination.skip,
        take: pagination.take,
        orderBy: { scheduledAt: 'desc' },
        include: {
          questions: {
            include: {
              options: true,
            },
          },
          quizEntryFees: true,
        },
      }),
      this.prisma.quiz.count({ where: whereClause }),
    ]);

    return {
      status: true,
      data: quizzes,
      meta: {
        total,
        skip,
        take,
        totalPages: Math.ceil(total / take),
      },
    };
  }

  async getQuizById(id: number) {
    return this.prisma.quiz.findUnique({
      where: { id: id },
      include: {
        questions: {
          orderBy: { updatedAt: 'desc' },
          include: {
            options: {
              orderBy: { updatedAt: 'desc' },
            },
          },
        },
        quizEntryFees: true,
      },
    });
  }

  async deleteQuizById(id: number) {
    const existingQuiz = await this.prisma.quiz.findUnique({
      where: { id },
      select: { status: true },
    });

    if (!existingQuiz) {
      return {
        status: false,
        message: 'Quiz not found.',
      };
    }

    if (existingQuiz.status === QuizStatus.LIVE) {
      return {
        status: false,
        message: 'Live quizzes cannot be updated.',
      };
    }

    // Fetch quiz with related data
    const quiz = await this.prisma.quiz.findUnique({
      where: { id },
      include: {
        questions: true,
        quizEntryFees: true,
      },
    });

    if (!quiz) {
      throw new NotFoundException(`Quiz with ID ${id} not found`);
    }

    // Remove video file if exists
    const videoPath = quiz?.videoUrl;
    if (videoPath?.startsWith('http')) {
      const urlParts = new URL(videoPath);
      const filename = decodeURIComponent(basename(urlParts.pathname));
      if (filename) {
        await this.storageService.removeFile(filename);
      }
    }

    // Delete child records first
    await this.prisma.$transaction([
      this.prisma.quizEntryFee.deleteMany({ where: { quizId: id } }),
      this.prisma.question.deleteMany({ where: { quizId: id } }),
      this.prisma.quiz.delete({ where: { id } }),
    ]);

    return {
      status: true,
      message: `Quiz with ID ${id} deleted successfully.`,
    };
  }

  async updateQuizStatus(id: number, status: QuizStatus) {
    const existingQuiz = await this.prisma.quiz.findUnique({
      where: { id: id },
      select: { status: true },
    });

    if (!existingQuiz) {
      return {
        status: false,
        message: 'Quiz not found.',
      };
    }

    if (existingQuiz.status === QuizStatus.LIVE) {
      return {
        status: false,
        message: 'Live quizzes cannot be updated.',
      };
    }

    await this.prisma.quiz.update({
      where: {
        id: id,
      },
      data: {
        status: status as QuizStatus,
      },
    });

    return { status: true, message: `Quiz status updated successfully.` };
  }
}
