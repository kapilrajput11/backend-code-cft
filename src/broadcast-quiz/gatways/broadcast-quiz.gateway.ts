import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { RedisService } from '../../redis';
import { PrismaService } from 'src/prisma';
import { JwtService } from '@nestjs/jwt';
import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { EntryFeeType, Prisma, QuizStatus } from '@prisma/client';
import { OnEvent } from '@nestjs/event-emitter';
import { QuizRedisService } from './quiz-redis.service';

interface TokenPayload {
  sub: number;
  [key: string]: any;
}

@Injectable()
@WebSocketGateway({
  cors: { origin: '*' },
  transports: ['websocket'], // Optimize by preferring websocket transport
})
export class BroadcastQuizGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server: Server;

  private readonly userSockets = new Map<number, Socket>();
  private readonly logger = new Logger(BroadcastQuizGateway.name);

  constructor(
    private readonly redisService: RedisService,
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly quizRedisService: QuizRedisService,
  ) {
    this.logger.log('BroadcastQuizGateway initialized');
  }

  // Handle connection with improved error handling
  async handleConnection(client: Socket): Promise<void> {
    try {
      const userId = this.getUserIdFromSocket(client);

      if (!userId) {
        this.logger.warn('Connection attempted without valid token');
        client.disconnect(true);
        return;
      }

      this.userSockets.set(userId, client);
      this.logger.debug(`Client connected: User ${userId}`);
    } catch (error) {
      this.logger.error(`Connection error: ${error.message}`, error.stack);
      client.disconnect(true);
    }
  }

  // Handle disconnection with improved error handling
  handleDisconnect(client: Socket): void {
    try {
      const userId = this.getUserIdFromSocket(client);

      if (userId && this.userSockets.has(userId)) {
        this.logger.debug(`Client disconnected: User ${userId}`);

        this.redisService
          .getClient()
          .keys(`quiz:*:activePlayers`)
          .then(async (keys) => {
            for (const key of keys) {
              const isMember = await this.redisService
                .getClient()
                .sismember(key, userId.toString());
              if (isMember) {
                const quizId = parseInt(key.split(':')[1], 10);

                const { activePlayersKey } =
                  this.quizRedisService.getRedisKeys(quizId);

                const { userAnswerKey, userEliminationKey, userProgressKey } =
                  this.quizRedisService.getQuizUserSpecificKeys(quizId);

                // Remove from active players
                await this.redisService
                  .getClient()
                  .srem(activePlayersKey, userId.toString());

                // Optional: cleanup user-specific Redis keys
                await this.redisService.delete(userAnswerKey);
                await this.redisService.delete(userEliminationKey);
                await this.redisService.delete(userProgressKey);

                break; // Exit after finding the user's quiz
              }
            }
          });

        this.userSockets.delete(userId);
      }
    } catch (error) {
      this.logger.error(`Disconnect error: ${error.message}`, error.stack);
    }
  }

  // Helper method to extract user ID from the socket with improved token handling
  private getUserIdFromSocket(client: Socket): number | null {
    try {
      const token = client.handshake.headers.authorization?.replace(
        'Bearer ',
        '',
      );

      if (!token) {
        return null;
      }

      const decoded = this.jwtService.decode(token) as TokenPayload | null;
      return decoded?.sub || null;
    } catch (error) {
      this.logger.error(`Token decode error: ${error.message}`);
      return null;
    }
  }

  // Get client by userId with type safety
  private getClientByUserId(userId: number): Socket | undefined {
    return this.userSockets.get(userId);
  }

  // Room name generator helper
  private getQuizRoomName(quizId: number): string {
    return `quiz-${quizId}`;
  }

  // Participant creation with optimized error handling
  async addParticipantInQuiz(body: {
    client: Socket;
    quizId: number;
    userId: number;
    entryFees: number;
    entryFeeType: EntryFeeType;
  }) {
    const { quizId, userId, entryFees, entryFeeType, client } = body;

    // 1. Fetch quiz by ID and status only
    const quiz = await this.prisma.quiz.findFirst({
      where: {
        id: quizId,
        status: QuizStatus.SCHEDULED,
      },
      select: {
        id: true,
        status: true,
        quizEntryFees: {
          select: {
            entryFeeAmount: true,
            entryFeeType: true,
          },
        },
      },
    });

    if (!quiz) {
      client.emit('error', `Scheduled quiz with ID ${quizId} not found.`);
      return;
    }

    // 2. Check entry fee validity
    const isValidFee = quiz.quizEntryFees.some(
      (fee) =>
        fee.entryFeeAmount === entryFees && fee.entryFeeType === entryFeeType,
    );

    if (!isValidFee) {
      client.emit(
        'error',
        `Entry fee (${entryFees} - ${entryFeeType}) does not match any allowed fee for this quiz.`,
      );
      return;
    }

    // 3. Fetch user and check if already joined
    const [user, existingParticipant] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: userId },
        select: { id: true },
      }),
      this.prisma.quizParticipants.findUnique({
        where: {
          quizId_userId: {
            quizId,
            userId,
          },
        },
      }),
    ]);

    if (!user) {
      client.emit('error', `User with ID ${userId} not found.`);
      return;
    }

    if (existingParticipant) {
      return existingParticipant;
    }

    // Step 2: Create participant entry using upsert for atomic operation
    try {
      const participant = await this.prisma.quizParticipants.upsert({
        where: {
          quizId_userId: {
            quizId,
            userId,
          },
        },
        update: {}, // No updates if exists
        create: {
          quizId,
          userId,
          entryFeeAmount: entryFees,
          entryFeeType,
          usedLifeTokens: 0,
          attemptedQnCount: 0,
          currentQuestion: 0,
          score: 0,
          isEliminated: false,
          joinedAt: new Date(),
        },
      });

      return participant;
    } catch (error) {
      this.logger.error(
        `Failed to add participant: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  // Join quiz with better error handling and performance
  async joinQuiz(
    client: Socket,
    quizId: number,
    entryFees: number,
    entryFeeType: EntryFeeType,
  ): Promise<boolean> {
    const userId = this.getUserIdFromSocket(client);

    if (!userId) {
      client.emit('error', { message: 'Not authenticated' });
      return false;
    }

    const connectedClient = this.getClientByUserId(userId);

    if (!connectedClient) {
      client.emit('error', { message: 'No active socket connection' });
      return false;
    }

    const roomName = this.getQuizRoomName(quizId);
    const { activePlayersKey } = this.quizRedisService.getRedisKeys(quizId);

    try {
      // Use multi to group Redis operations (though unused here unless you execute it)
      this.redisService.getClient().multi();

      const isAlreadyInRedis = await this.redisService
        .getClient()
        .sismember(activePlayersKey, userId.toString());

      // Check if the user is already in the quiz
      if (isAlreadyInRedis) {
        client.emit('info', { message: 'Already participating in the quiz' });
        return true; // Do not treat as an error or disconnect
      }

      // Check if the user is already in the socket room
      if (client.rooms.has(roomName)) {
        client.emit('info', { message: 'You are already in the quiz room' });
        return true;
      }

      // Add to database
      await this.addParticipantInQuiz({
        client,
        quizId,
        userId,
        entryFees,
        entryFeeType,
      });

      // Add to Redis active players set
      await this.redisService
        .getClient()
        .sadd(activePlayersKey, userId.toString());

      // Join socket.io room
      client.join(roomName);
      this.logger.debug(`User ${userId} joined quiz room ${roomName}`);

      return true;
    } catch (error) {
      this.logger.error(`Failed to join quiz: ${error.message}`, error.stack);
      client.emit('error', {
        message: 'Failed to join quiz: ' + error.message,
      });
      return false;
    }
  }

  @SubscribeMessage('join-quiz')
  async handleJoinQuiz(
    @ConnectedSocket() client: Socket,
    @MessageBody()
    data: {
      quizId: number;
      entryFees: number;
      entryFeeType: EntryFeeType;
    },
  ) {
    return await this.joinQuiz(
      client,
      data.quizId,
      data.entryFees,
      data.entryFeeType,
    );
  }

  // Apply life token with optimized database queries
  async applyLifeToken(
    client: Socket,
    quizId: number,
    questionId: number,
    userId: number,
  ): Promise<{ success: boolean; message: string }> {
    const { eliminationKey } = this.quizRedisService.getRedisKeys(
      quizId,
      questionId,
    );

    try {
      // Get participant with minimal required data
      const participant = await this.prisma.quizParticipants.findUnique({
        where: { quizId_userId: { quizId, userId } },
        select: {
          usedLifeTokens: true,
          currentQuestion: true,
          user: { select: { lifeToken: true } },
          quiz: {
            select: {
              isExtraLifeApplicable: true,
              extraLifeCutoffIndex: true,
            },
          },
        },
      });

      // Validation checks with early returns
      if (!participant?.quiz?.isExtraLifeApplicable) {
        return {
          success: false,
          message: 'Life tokens not applicable for this quiz',
        };
      }

      if (participant.user.lifeToken <= 0) {
        return { success: false, message: 'No life tokens available' };
      }

      // Fetch question map for cutoff check
      const questionMap = await this.redisService.getQuizQuestionMap(quizId);

      if (!questionMap) {
        return { success: false, message: 'Question map not found' };
      }

      const questionIds = Object.values(questionMap).sort((a, b) => a - b);

      if (questionIds.length <= participant.quiz.extraLifeCutoffIndex) {
        return {
          success: false,
          message: 'Invalid cutoff question configuration',
        };
      }

      const cutoffQuestionId =
        questionIds[participant.quiz.extraLifeCutoffIndex];

      if (questionId > cutoffQuestionId) {
        return {
          success: false,
          message: 'Past cutoff point for using life tokens',
        };
      }

      // Execute database transaction and Redis operation in parallel
      const [,] = await Promise.all([
        // Database transaction
        this.prisma.$transaction([
          this.prisma.user.update({
            where: { id: userId },
            data: { lifeToken: { decrement: 1 } },
          }),
          this.prisma.quizParticipants.update({
            where: { quizId_userId: { quizId, userId } },
            data: { usedLifeTokens: { increment: 1 } },
          }),
        ]),
        // Redis operation
        eliminationKey
          ? this.redisService
              .getClient()
              .srem(eliminationKey, userId.toString())
          : Promise.resolve(),
      ]);

      client.emit('lifeTokenApplied', {
        message: 'Life token applied successfully',
      });

      return { success: true, message: 'Life token applied successfully' };
    } catch (error) {
      this.logger.error(
        `Error applying life token: ${error.message}`,
        error.stack,
      );
      client.emit('error', {
        message: 'Internal server error while applying life token',
      });
      return {
        success: false,
        message: 'Internal server error while applying life token',
      };
    }
  }

  @SubscribeMessage('applyLifeToken')
  async handleApplyLifeToken(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { quizId: number; questionId: number },
  ) {
    const userId = this.getUserIdFromSocket(client);

    if (!userId) {
      client.emit('error', { message: 'Not authenticated' });
      return { success: false };
    }

    return await this.applyLifeToken(
      client,
      data.quizId,
      data.questionId,
      userId,
    );
  }

  @OnEvent('dailyquiz.start')
  async emitQuizStart(payload: { quizId: number; videoURL: string }) {
    const { quizId, videoURL } = payload;
    const room = this.getQuizRoomName(quizId);
    const { activePlayersKey } = this.quizRedisService.getRedisKeys(quizId);

    try {
      // Get active players count for logging
      const userIds = await this.redisService
        .getClient()
        .smembers(activePlayersKey);
      this.logger.debug(
        `Quiz ${quizId} starting with ${userIds.length} active players`,
      );
      // Emit start event
      this.server.to(room).emit('quiz-start', { videoURL });
    } catch (error) {
      this.logger.error(
        `Failed to emit quiz start: ${error.message}`,
        error.stack,
      );
    }
  }

  @OnEvent('dailyquiz.questions')
  async emitQuestion(payload: { quizId: number; question: any }) {
    const { quizId, question } = payload;
    const room = this.getQuizRoomName(quizId);
    const { currentQuestionKey } = this.quizRedisService.getRedisKeys(quizId);

    try {
      // Save current question ID in Redis
      await this.redisService
        .getClient()
        .set(currentQuestionKey, question.id.toString());

      this.logger.debug(`Emitting question ${question.id} to quiz ${quizId}`);
      this.server.to(room).emit('quiz-question', question);
    } catch (error) {
      this.logger.error(
        `Failed to emit question: ${error.message}`,
        error.stack,
      );
    }
  }

  @OnEvent('dailyquiz.countdown')
  async emitCountdown(payload: { quizId: number; secondsLeft: number }) {
    const { quizId, secondsLeft } = payload;
    const room = this.getQuizRoomName(quizId);

    try {
      this.server.to(room).emit('quiz-countdown', { secondsLeft });
    } catch (error) {
      this.logger.error(
        `Failed to emit countdown: ${error.message}`,
        error.stack,
      );
    }
  }

  @OnEvent('dailyquiz.QuizEnd')
  async emitQuizEnd(quizId: number) {
    const room = this.getQuizRoomName(quizId);
    const { activePlayersKey } = this.quizRedisService.getRedisKeys(quizId);

    try {
      // Execute database and Redis operations concurrently
      await Promise.all([
        // Update quiz status in database
        this.prisma.quiz.update({
          where: { id: quizId },
          data: { status: QuizStatus.COMPLETED },
        }),
        // Clear Redis active players set
        this.redisService.getClient().del(activePlayersKey),
      ]);

      // Emit end event
      this.server.to(room).emit('quiz-end', {
        message:
          'Quiz completed. Congratulations! You are a winner of the quiz!',
      });

      this.logger.log(`Quiz ${quizId} has ended successfully`);
    } catch (error) {
      this.logger.error(
        `Failed to process quiz end: ${error.message}`,
        error.stack,
      );
    }
  }

  @SubscribeMessage('submit-answer')
  async handleSubmitAnswer(
    @ConnectedSocket() client: Socket,
    @MessageBody()
    data: { quizId: number; questionId: number; optionId: number },
  ) {
    const userId = this.getUserIdFromSocket(client);

    if (!userId) {
      client.emit('error', { message: 'Not authenticated' });
      return;
    }

    const { quizId, questionId, optionId } = data;
    const { eliminationKey, answeredKey } = this.quizRedisService.getRedisKeys(
      quizId,
      questionId,
    );

    if (!answeredKey) {
      client.emit('error', { message: 'Invalid question ID' });
      return;
    }

    try {
      // Check if already answered
      const hasAnswered = await this.redisService
        .getClient()
        .sismember(answeredKey, userId.toString());

      if (hasAnswered) {
        client.emit('info', { message: 'Already answered this question' });
        return true;
      }

      // Validate answer
      const isCorrect = await this.redisService.validateAnswer(
        quizId,
        questionId,
        optionId,
      );

      // Mark as answered first (prevent double submissions)
      await this.redisService.getClient().sadd(answeredKey, userId.toString());
      await this.redisService.getClient().expire(answeredKey, 600);

      // Handle incorrect answer
      if (!isCorrect && eliminationKey) {
        await this.redisService
          .getClient()
          .sadd(eliminationKey, userId.toString());

        // Try to apply life token
        const lifeResult = await this.applyLifeToken(
          client,
          quizId,
          questionId,
          userId,
        );

        if (!lifeResult.success) {
          await this.eliminatePlayer(quizId, userId);
          return;
        }
      }

      // Update participant stats
      await this.prisma.quizParticipants.update({
        where: { quizId_userId: { quizId, userId } },
        data: {
          score: isCorrect ? { increment: 1 } : undefined,
          attemptedQnCount: { increment: 1 },
          currentQuestion: questionId,
          lastAnsweredAt: new Date(),
        },
      });

      // Send result back to client
      client.emit('answer-result', {
        correct: isCorrect,
        ...(isCorrect ? {} : { eliminated: false }),
      });
    } catch (error) {
      this.logger.error(
        `Answer submission error: ${error.message}`,
        error.stack,
      );
      client.emit('error', { message: 'Failed to process answer' });
    }
  }

  @OnEvent('dailyquiz.eliminatePlayer')
  async eliminatePlayer(quizId: number, userId: number) {
    const room = this.getQuizRoomName(quizId);
    const { activePlayersKey } = this.quizRedisService.getRedisKeys(quizId);
    const socket = this.getClientByUserId(userId);

    if (!socket) {
      this.logger.warn(`Socket for user ${userId} not found when eliminating`);
      return;
    }

    try {
      // Execute database and Redis operations concurrently
      await Promise.all([
        // Update database
        this.prisma.quizParticipants.update({
          where: { quizId_userId: { quizId, userId } },
          data: {
            isEliminated: true,
            finishedAt: new Date(),
          },
        }),
        // Remove from active players
        this.redisService.getClient().srem(activePlayersKey, userId.toString()),
      ]);

      // Notify user of elimination
      socket.emit('answer-result', {
        correct: false,
        eliminated: true,
        message:
          'Incorrect answer or question not attempted. You have been eliminated from the quiz.',
      });

      // Remove from room
      socket.leave(room);
      this.logger.debug(`User ${userId} eliminated from quiz ${quizId}`);
    } catch (error) {
      this.logger.error(
        `Failed to eliminate player: ${error.message}`,
        error.stack,
      );
    }
  }

  @OnEvent('dailyquiz.socketsleaveroom')
  async handleSocketLeaveRoom(quizId: number) {
    const room = this.getQuizRoomName(quizId);

    try {
      // Use socket.io's adapter for more efficient room operations
      const sockets = await this.server.in(room).fetchSockets();

      // Create an array of promises for all leave operations
      const leavePromises = sockets.map((socket) => socket.leave(room));

      // Execute all leave operations concurrently
      await Promise.all(leavePromises);

      this.logger.log(`All sockets (${sockets.length}) left room ${room}`);
    } catch (error) {
      this.logger.error(
        `Error clearing quiz room: ${error.message}`,
        error.stack,
      );
    }
  }

  @OnEvent('dailyquiz.sendReverseCountdown')
  sendReverseCountdown(payload: { title: string; remainingMs: number }): void {
    const { title, remainingMs } = payload;
    const countdown = this.formatCountdownMessage(remainingMs);

    this.server.emit('quiz:upcoming', {
      title: title,
      countdown, // example: "00:09:58"
    });

    this.logger.debug(`⏳ Countdown for quiz "${title}": ${countdown}`);
  }

  private formatCountdownMessage(ms: number): string {
    const hours = Math.floor(ms / 3600000);
    const minutes = Math.floor((ms % 3600000) / 60000);
    const seconds = Math.floor((ms % 60000) / 1000);

    const pad = (num: number) => num.toString().padStart(2, '0');

    return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  }
}
