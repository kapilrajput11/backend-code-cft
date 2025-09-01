// redis.provider.ts
import { Provider } from '@nestjs/common';
import { RedisService } from './redis.service';
import { Redis } from 'ioredis';

export const REDIS_CLIENT = 'REDIS_CLIENT';

export const redisProvider: Provider = {
  provide: REDIS_CLIENT,
  useFactory: async (redisService: RedisService): Promise<Redis> => {
    // Ensure Redis client is initialized before use
    await redisService.onModuleInit(); // Initialize Redis client if it's not initialized
    return redisService.getClient(); // Return the client
  },
  inject: [RedisService], // Inject RedisService to use its client initialization
};
