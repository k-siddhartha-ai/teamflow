import path from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';

// Load root .env when running from src/ (tsx) or dist/ (node)
dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });
dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  WEB_ORIGIN: z.string().default('http://localhost:5173'),
  DATABASE_URL: z
    .string()
    .min(1)
    .default('postgresql://teamflow:teamflow@localhost:5432/teamflow?schema=public'),
  TEST_DATABASE_URL: z.string().optional(),
  JWT_ACCESS_SECRET: z
    .string()
    .min(16)
    .default('dev-access-secret-change-in-production-min-32-chars'),
  JWT_REFRESH_SECRET: z
    .string()
    .min(16)
    .default('dev-refresh-secret-change-in-production-min-32-chars'),
  JWT_ACCESS_TTL: z.string().default('15m'),
  JWT_REFRESH_TTL: z.string().default('7d'),
  AI_API_KEY: z.string().optional().default(''),
  AI_BASE_URL: z.string().url().default('https://api.openai.com/v1'),
  AI_MODEL: z.string().default('gpt-4o-mini'),
  AI_IMAGE_MODEL: z.string().default('dall-e-3'),
  // Free OpenAI-compatible endpoints used automatically when AI_API_KEY is empty.
  AI_FREE_BASE_URL: z.string().url().default('https://text.pollinations.ai/openai'),
  AI_FREE_MODEL: z.string().default('openai'),
  AI_IMAGE_FREE_URL: z.string().url().default('https://image.pollinations.ai/prompt'),
  // Optional live web search (Serper-compatible) for real-time prices/news/RAG.
  SEARCH_API_URL: z.string().url().optional(),
  SEARCH_API_KEY: z.string().optional().default(''),
  AI_KNOWLEDGE_OFFLINE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
});

export const env = envSchema.parse(process.env);
