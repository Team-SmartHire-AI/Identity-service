import { describe, expect, it } from 'vitest';
import { HTTP_STATUS } from '../../src/constants/index.js';
import type { Database } from '../../src/db/index.js';
import { DrizzleUserRepository } from '../../src/repositories/implementations/drizzle-user.repository.js';

describe('DrizzleUserRepository', () => {
  it('maps nested DrizzleQueryError cause code 23505 to 409 AppError.conflict', async () => {
    const pgCause = Object.assign(new Error('duplicate key value violates unique constraint'), {
      code: '23505',
    });
    const drizzleErr = Object.assign(new Error('Failed query: insert into "users" ...'), {
      cause: pgCause,
    });

    const fakeDb = {
      insert: () => ({
        values: () => ({
          returning: () => Promise.reject(drizzleErr),
        }),
      }),
    } as unknown as Database;

    const repo = new DrizzleUserRepository(fakeDb);

    await expect(
      repo.createUser({
        name: 'Race User',
        email: 'race@example.com',
        password: 'hashed-password',
      }),
    ).rejects.toMatchObject({
      statusCode: HTTP_STATUS.CONFLICT,
      message: 'An account with this email already exists',
    });
  });
});
