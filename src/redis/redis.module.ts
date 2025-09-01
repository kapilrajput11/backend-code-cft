// redis.module.ts
import { Module } from '@nestjs/common';
import { RedisService } from './redis.service';
import { redisProvider } from './redis.provider';

@Module({
  providers: [RedisService, redisProvider],
  exports: [RedisService], // Make RedisService available in other modules
})
export class RedisModule {}
