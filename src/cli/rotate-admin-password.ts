import 'dotenv/config';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { z } from 'zod';
import * as schema from '../db/schema/index.js';
import { DrizzleAdminPasswordRepository } from '../repositories/implementations/drizzle-admin-password.repository.js';
import { AdminPasswordService } from '../services/admin-password.service.js';
import { ScryptPasswordHasher } from '../services/password-hasher.service.js';

async function rotate() {
  const connectionString = z
    .string()
    .url()
    .regex(/^postgres(ql)?:\/\//)
    .parse(process.env.DATABASE_URL);
  const pool = new Pool({ connectionString, connectionTimeoutMillis: 5000 });
  try {
    const service = new AdminPasswordService(
      new DrizzleAdminPasswordRepository(drizzle(pool, { schema })),
      new ScryptPasswordHasher(),
    );
    const changed = await service.rotate({
      email: process.env.ADMIN_EMAIL,
      password: process.env.ADMIN_PASSWORD,
    });
    if (!changed) {
      console.error('No matching active administrator. No changes made.');
      process.exitCode = 1;
      return;
    }
    console.info('Admin password rotated and existing sessions revoked.');
  } finally {
    await pool.end();
  }
}

rotate().catch((error: unknown) => {
  console.error(
    error instanceof z.ZodError
      ? 'Check DATABASE_URL, ADMIN_EMAIL and ADMIN_PASSWORD (15–20 characters including a digit and special character).'
      : 'Rotation failed. Check database access and migrations.',
  );
  process.exitCode = 1;
});
