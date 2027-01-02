import { randomUUID } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import { CandidateAccountService } from '../../src/services/candidate-account.service';
import { HmacTokenService } from '../../src/services/token.service';
import type { CandidateAccount } from '../../src/repositories/interfaces/candidate/candidate-account.repository.interface';

function setup() {
  const account: CandidateAccount = {
    id: randomUUID(),
    name: 'Candidate',
    status: 'ACTIVE',
    role: 'CANDIDATE',
    tokenVersion: 2,
  };
  const tokens = new HmacTokenService({
    accessSecret: randomUUID(),
    refreshSecret: randomUUID(),
    accessTtlSeconds: 600,
    refreshTtlSeconds: 3600,
  });
  const findByUserId = vi.fn(async (): Promise<CandidateAccount | null> => account);
  const service = new CandidateAccountService(tokens, { findByUserId });
  const email = account.id + '@example.invalid';
  const token = tokens.signAccessToken(account.id, email, account.tokenVersion);
  return { account, tokens, token, service, findByUserId, email };
}

it('reads only the token subject and returns only the public account fields', async () => {
  const { service, token, account, findByUserId } = setup();
  expect(await service.getCurrent(token)).toEqual({
    id: account.id,
    name: account.name,
    role: account.role,
    status: account.status,
  });
  expect(findByUserId).toHaveBeenCalledTimes(1);
  expect(findByUserId).toHaveBeenCalledWith(account.id);
});

it('rejects invalid and refresh tokens before accessing storage', async () => {
  const { service, tokens, token, account, email, findByUserId } = setup();
  for (const invalid of [
    token + 'x',
    tokens.signRefreshToken(account.id, email),
    tokens.signAccessToken('invalid', email),
  ]) {
    await expect(service.getCurrent(invalid)).rejects.toMatchObject({ statusCode: 401 });
  }
  expect(findByUserId).not.toHaveBeenCalled();
});

it('rejects missing accounts and revoked versions', async () => {
  const { service, token, account, findByUserId } = setup();
  account.tokenVersion++;
  await expect(service.getCurrent(token)).rejects.toMatchObject({ statusCode: 401 });
  findByUserId.mockResolvedValueOnce(null);
  await expect(service.getCurrent(token)).rejects.toMatchObject({ statusCode: 401 });
});

it.each([
  { role: 'ADMIN' },
  { role: 'RECRUITER' },
  { status: 'SUSPENDED' },
  { status: 'UNVERIFIED' },
] as const)('rejects %o', async (change) => {
  const { account, token, service } = setup();
  Object.assign(account, change);
  await expect(service.getCurrent(token)).rejects.toMatchObject({ statusCode: 403 });
});
