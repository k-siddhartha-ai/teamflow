import { execSync } from 'node:child_process';
import path from 'node:path';
import dotenv from 'dotenv';

export default async () => {
  dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
  const testUrl = process.env.TEST_DATABASE_URL;
  if (!testUrl) throw new Error('TEST_DATABASE_URL is not set in .env');

  execSync('npx prisma migrate deploy', {
    cwd: path.resolve(__dirname, '..'),
    env: { ...process.env, DATABASE_URL: testUrl },
    stdio: 'pipe',
  });
};
