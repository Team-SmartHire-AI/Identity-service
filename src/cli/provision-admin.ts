import 'dotenv/config';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { z } from 'zod';
import * as schema from '../db/schema/index.ts';
import { DrizzleUserRepository } from '../repositories/implementations/drizzle-user.repository.ts';
import { ScryptPasswordHasher } from '../services/password-hasher.service.ts';
import { AdminProvisioningService } from '../services/admin-provisioning.service.ts';

async function provision() {
  const connectionString = z
    .string()
    .url()
    .regex(/^postgres(ql)?:\/\//)
    .parse(process.env.DATABASE_URL);
  const pool = new Pool({ connectionString, connectionTimeoutMillis: 5000 });
  try {
    const service = new AdminProvisioningService(
      new DrizzleUserRepository(drizzle(pool, { schema })),
      new ScryptPasswordHasher(),
    );
    const result = await service.provision({
      email: process.env.ADMIN_EMAIL ?? '',
      name: process.env.ADMIN_NAME,
      password: process.env.ADMIN_PASSWORD ?? '',
    });
    if (result.status === 'conflict') {
      console.error('Email belongs to an existing account. No role or status changes made.');
      process.exitCode = 1;
    } else if (result.status === 'existing') {
      console.info('Active admin already exists. Credentials unchanged.');
    } else {
      console.info('Provisioned administrator', result.id);
    }
  } finally {
    await pool.end();
  }
}

provision().catch((error: unknown) => {
  console.error(
    error instanceof z.ZodError
      ? 'Invalid DATABASE_URL or ADMIN_NAME, ADMIN_EMAIL or ADMIN_PASSWORD.'
      : 'Provisioning failed. Check database access, migrations and email uniqueness.',
  );
  process.exitCode = 1;
});
