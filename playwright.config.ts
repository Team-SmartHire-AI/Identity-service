import dotenv from 'dotenv';
import { defineConfig } from '@playwright/test';

dotenv.config({ quiet: true });
process.env['NODE_ENV'] ??= 'test';
process.env['DATABASE_URL'] ??= 'postgresql://test:test@localhost:5432/identity_test';
process.env['RABBITMQ_URL'] ??= 'amqp://test:test@localhost:5672';

export default defineConfig({
  testDir: './tests/integration',
  testMatch: '**/*.test.ts',
  fullyParallel: true,
  forbidOnly: Boolean(process.env['CI']),
  retries: 0,
  reporter: 'list',
});
