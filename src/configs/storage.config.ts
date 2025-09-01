import { registerAs } from '@nestjs/config';

export const storageConfigFactory = registerAs('storage', () => ({
  diskDestination: process.env.STORAGE_DIR,
  url: process.env.STORAGE_URL,
  videoExtensions: ['.mp4', '.mov', '.avi', '.wmv', '.flv', '.webm', '.mkv'],
  fileExtensions: ['.png', '.jpg', '.jpeg'],
  maxVideoSize: 100 * 1024 * 1024, // 100 MB
  maxFileSize: 15 * 1024 * 1024, // 15 MB
}));
