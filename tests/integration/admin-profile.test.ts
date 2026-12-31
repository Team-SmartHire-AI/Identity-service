import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { expect, test } from '@playwright/test';
import { createApp } from '../../src/app.ts';
import { API_ROUTES as routes } from '../../src/constants/index.ts';
import { createContainer } from '../../src/container.ts';
import type { User } from '../../src/models/user.model.ts';
import type { IAdminProfileRepository } from '../../src/repositories/interfaces/admin/admin-profile.repository.interface.ts';
import type { IAuthEventPublisher } from '../../src/services/interfaces/auth-event-publisher.interface.ts';
import { provisionAdmin } from '../admin-account.ts';
import { InMemoryOtpRepository } from '../repositories/in-memory-otp.repository.ts';
import { InMemoryPasswordResetTokenRepository } from '../repositories/in-memory-password-reset-token.repository.ts';
import { InMemoryRefreshTokenRepository } from '../repositories/in-memory-refresh-token.repository.ts';
import { InMemoryUserRepository } from '../repositories/in-memory-user.repository.ts';

class InMemoryAdminProfileRepository implements IAdminProfileRepository {
  constructor(private readonly users: InMemoryUserRepository) {}

  public async findAdminById(adminId: string): Promise<User | null> {
    const user = await this.users.findById(adminId);
    if (!user || user.role !== 'ADMIN') {
      return null;
    }
    return user;
  }

  public async updateAdminName(adminId: string, name: string): Promise<User | null> {
    const user = await this.users.findById(adminId);
    if (!user || user.role !== 'ADMIN' || user.status !== 'ACTIVE') {
      return null;
    }
    return this.users.update(adminId, { name });
  }
}

test('admin profile endpoints enforce authorization, validate input, hide secrets, and support shared password reset flow', async ({
  request,
}) => {
  const users = new InMemoryUserRepository();
  const refreshTokens = new InMemoryRefreshTokenRepository(users);
  const otps = new InMemoryOtpRepository(users);
  const passwordResetTokens = new InMemoryPasswordResetTokenRepository(users, refreshTokens);
  const adminProfileRepo = new InMemoryAdminProfileRepository(users);

  let lastOtp = '';
  const authEventPublisher: IAuthEventPublisher = {
    publishUserRegistered: async () => undefined,
    publishOtpEmailRequested: async (event) => {
      lastOtp = event.otp;
    },
    publishPasswordResetRequested: async () => undefined,
  };

  const container = createContainer({
    userRepository: users,
    refreshTokenRepository: refreshTokens,
    otpRepository: otps,
    passwordResetTokenRepository: passwordResetTokens,
    adminProfileRepository: adminProfileRepo,
    authEventPublisher,
  });

  const admin = await provisionAdmin(container);
  const otherAdminPassword = await container.passwordHasher.hash('OtherAdmin@123');
  const otherAdmin = await users.createUser({
    name: 'Second Admin',
    email: 'other-admin@smarthire.ai',
    password: otherAdminPassword,
    role: 'ADMIN',
    status: 'ACTIVE',
  });

  const candidatePassword = await container.passwordHasher.hash('Candidate@123');
  await users.createUser({
    name: 'Candidate User',
    email: 'candidate@smarthire.ai',
    password: candidatePassword,
    role: 'CANDIDATE',
    status: 'ACTIVE',
  });

  const server = createApp(container).listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Missing server address');
    }

    const base = `http://127.0.0.1:${address.port}${routes.API_V1_PREFIX}`;
    const profileUrl = `${base}${routes.ADMIN_PREFIX}${routes.ADMIN_PROFILE}`;

    // Unauthenticated requests are denied
    expect((await request.get(profileUrl)).status()).toBe(401);
    expect((await request.patch(profileUrl, { data: { name: 'Hack' } })).status()).toBe(401);

    // Non-admin user is denied
    const candLoginRes = await request.post(`${base}${routes.AUTH_PREFIX}${routes.AUTH_LOGIN}`, {
      data: { email: 'candidate@smarthire.ai', password: 'Candidate@123' },
    });
    expect(candLoginRes.status()).toBe(200);
    const candToken = (await candLoginRes.json()).data.accessToken as string;
    expect(
      (
        await request.get(profileUrl, { headers: { Authorization: `Bearer ${candToken}` } })
      ).status(),
    ).toBe(403);

    // Admin login
    const adminLoginRes = await request.post(`${base}${routes.ADMIN_PREFIX}${routes.AUTH_LOGIN}`, {
      data: { email: admin.email, password: admin.password },
    });
    expect(adminLoginRes.status()).toBe(200);
    const adminToken = (await adminLoginRes.json()).data.accessToken as string;
    const authHeaders = { Authorization: `Bearer ${adminToken}` };

    // View profile without sensitive fields
    const getRes = await request.get(profileUrl, { headers: authHeaders });
    expect(getRes.status()).toBe(200);
    const getBody = await getRes.json();
    expect(getBody.success).toBe(true);
    expect(getBody.data.profile.id).toBe(admin.id);
    expect(getBody.data.profile.email).toBe(admin.email);
    expect(getBody.data.profile.password).toBeUndefined();
    expect(getBody.data.profile.tokenVersion).toBeUndefined();

    // Validation failures & strict rejection of privileged/client-supplied ID fields
    expect(
      (await request.patch(profileUrl, { headers: authHeaders, data: { name: 'A' } })).status(),
    ).toBe(400);
    expect(
      (
        await request.patch(profileUrl, {
          headers: authHeaders,
          data: { name: 'Valid Name', id: otherAdmin.id, role: 'CANDIDATE' },
        })
      ).status(),
    ).toBe(400);

    // Update profile updates only the authenticated admin
    const patchRes = await request.patch(profileUrl, {
      headers: authHeaders,
      data: { name: '  Updated Platform Admin  ' },
    });
    expect(patchRes.status()).toBe(200);
    const patchBody = await patchRes.json();
    expect(patchBody.data.profile.name).toBe('Updated Platform Admin');
    expect(patchBody.data.profile.id).toBe(admin.id);
    expect((await users.findById(otherAdmin.id))?.name).toBe('Second Admin');

    // Admin reuses existing forgot-password -> verify-otp -> reset-password workflow
    const forgotRes = await request.post(
      `${base}${routes.AUTH_PREFIX}${routes.AUTH_FORGOT_PASSWORD}`,
      { data: { email: admin.email } },
    );
    expect(forgotRes.status()).toBe(200);
    expect(lastOtp).toMatch(/^\d{6}$/);

    const verifyOtpRes = await request.post(
      `${base}${routes.AUTH_PREFIX}${routes.AUTH_VERIFY_OTP}`,
      { data: { email: admin.email, otp: lastOtp, purpose: 'PASSWORD_RESET' } },
    );
    expect(verifyOtpRes.status()).toBe(200);
    const resetToken = (await verifyOtpRes.json()).data.resetToken as string;

    const newPassword = `NewAdmin@${randomUUID().slice(0, 6)}1`;
    const resetRes = await request.post(
      `${base}${routes.AUTH_PREFIX}${routes.AUTH_RESET_PASSWORD}`,
      { data: { token: resetToken, newPassword } },
    );
    expect(resetRes.status()).toBe(200);

    // Previous access token is immediately rejected after password reset
    expect((await request.get(profileUrl, { headers: authHeaders })).status()).toBe(401);

    // Old password fails, new password succeeds
    expect(
      (
        await request.post(`${base}${routes.ADMIN_PREFIX}${routes.AUTH_LOGIN}`, {
          data: { email: admin.email, password: admin.password },
        })
      ).status(),
    ).toBe(401);
    expect(
      (
        await request.post(`${base}${routes.ADMIN_PREFIX}${routes.AUTH_LOGIN}`, {
          data: { email: admin.email, password: newPassword },
        })
      ).status(),
    ).toBe(200);
  } finally {
    server.close();
  }
});
