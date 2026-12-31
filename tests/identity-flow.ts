import { db as database } from '../src/db/index.js';
import { AdminPasswordService } from '../src/services/admin-password.service.js';
import { DrizzleAdminPasswordRepository } from '../src/repositories/implementations/drizzle-admin-password.repository.js';
import { provisionAdmin } from './admin-account.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { env } from '../src/config/env.js';
import { closePostgresPool } from '../src/config/postgres.js';
import { closeRabbitMq, getRabbitMqChannel } from '../src/config/rabbitmq.js';
import { createContainer } from '../src/container.js';
import { ROUTING_KEYS } from '../src/services/rabbitmq-auth-event.publisher.js';

const db = new URL(env.databaseUrl);
const broker = new URL(env.rabbitmqUrl);
if (
  db.hostname !== '127.0.0.1' ||
  db.pathname !== '/identity_ci' ||
  broker.hostname !== '127.0.0.1' ||
  broker.pathname !== '/identity-ci' ||
  !env.isProduction
) {
  throw new Error('This flow requires the disposable CI database and broker');
}

try {
  const identity = { sub: randomUUID(), email: randomUUID() + '@example.invalid' };
  const container = createContainer({
    // Only the browser and Google exchange are simulated. Use the production repositories.
    googleProvider: {
      authorizationUrl: (state) => state,
      exchange: async () => identity,
    },
  });
  const {
    authService,
    tokenService,
    userRepository,
    googleAuthService,
    googleUserRepository,
    adminLogin,
    adminAuthorization,
  } = container;
  const channel = await getRabbitMqChannel();
  const { queue } = await channel.assertQueue('', { exclusive: true });
  await channel.bindQueue(queue, env.rabbitmqExchange, ROUTING_KEYS.OTP_EMAIL_REQUESTED);
  const email = randomUUID() + '@example.invalid';
  const password = randomUUID();
  const { user } = await authService.register({ fullName: 'CI Candidate', email, password });
  assert.equal(user.status, 'UNVERIFIED');

  const message = await channel.get(queue, { noAck: false });
  assert(message, 'No OTP event received from RabbitMQ');
  const event = JSON.parse(message.content.toString());
  assert.equal(event.to, email);
  assert.equal(event.purpose, 'EMAIL_VERIFICATION');
  await authService.verifyOtp({ email, otp: event.otp, purpose: event.purpose });
  channel.ack(message);
  assert.equal((await userRepository.findById(user.id))?.status, 'ACTIVE');

  const login = await authService.login({ email, password });
  const rotated = await authService.refreshToken(login.refreshToken);
  assert.equal(tokenService.verifyAccessToken(rotated.response.accessToken)?.sub, user.id);
  assert(rotated.refreshToken !== login.refreshToken);
  await authService.logout({ refreshToken: rotated.refreshToken });
  await assert.rejects(authService.refreshToken(rotated.refreshToken), { statusCode: 401 });
  console.log(
    'PostgreSQL registration, RabbitMQ OTP verification, login, rotation and logout passed',
  );
  const { id, email: adminEmail, password: adminPassword } = await provisionAdmin(container);
  const credentials = { email: adminEmail, password: adminPassword };
  await assert.rejects(adminLogin.login({ email, password }), { statusCode: 401 });
  await assert.rejects(authService.login(credentials), { statusCode: 401 });
  const admin = await adminLogin.login(credentials);
  const authorize = (token: string) => adminAuthorization.authorize(token);
  assert.equal((await authorize(admin.response.accessToken)).id, id);
  const renewed = await authService.refreshToken(admin.refreshToken);
  await assert.rejects(authorize(admin.response.accessToken), { statusCode: 401 });
  assert.equal((await authorize(renewed.response.accessToken)).id, id);
  await authService.logout({ refreshToken: renewed.refreshToken });
  await assert.rejects(authorize(renewed.response.accessToken), { statusCode: 401 });
  console.log('PostgreSQL admin provisioning, login, rotation and revocation passed');
  const independent = await adminLogin.login(credentials);
  const original = await adminLogin.login(credentials);
  const child = await authService.refreshToken(original.refreshToken);
  const leaf = await authService.refreshToken(child.refreshToken);
  await assert.rejects(authService.refreshToken(original.refreshToken), { statusCode: 401 });
  await assert.rejects(authService.refreshToken(leaf.refreshToken), { statusCode: 401 });
  await assert.rejects(authorize(leaf.response.accessToken), { statusCode: 401 });
  await authService.refreshToken(independent.refreshToken);
  for (const change of [{ status: 'SUSPENDED' }, { role: 'CANDIDATE' }] as const) {
    const session = await adminLogin.login(credentials);
    await userRepository.update(id, change);
    await userRepository.update(id, { status: 'ACTIVE', role: 'ADMIN' });
    await assert.rejects(authorize(session.response.accessToken), { statusCode: 401 });
    await assert.rejects(authService.refreshToken(session.refreshToken), { statusCode: 401 });
  }
  console.log('Session isolation and permanent invalidation passed');
  const rotation = new AdminPasswordService(
    new DrizzleAdminPasswordRepository(database),
    container.passwordHasher,
  );
  const before = await adminLogin.login(credentials);
  const next = { email: adminEmail, password: randomUUID().slice(0, 16) + '!8' };
  await assert.rejects(rotation.rotate({ ...next, password: 'short' }));
  assert.equal(await rotation.rotate({ ...next, email }), false);
  assert.equal(await rotation.rotate(next), true);
  await assert.rejects(adminLogin.login(credentials), { statusCode: 401 });
  await assert.rejects(authorize(before.response.accessToken), { statusCode: 401 });
  await assert.rejects(authService.refreshToken(before.refreshToken), { statusCode: 401 });
  const after = await adminLogin.login(next);
  assert.equal((await authorize(after.response.accessToken)).id, id);
  await authService.logout({ refreshToken: after.refreshToken });
  console.log('Admin password rotation and session invalidation passed');
  assert(googleAuthService);
  const signIn = () => {
    const { cookie, url: state } = googleAuthService.begin();
    return googleAuthService.complete(cookie, state, randomUUID());
  };
  const first = await signIn();
  const stored = await googleUserRepository.findBySubject(identity.sub);
  assert.equal(stored?.id, first.response.user.id);
  assert.equal(stored?.email, identity.email);
  const second = await signIn();
  assert.equal(second.response.user.id, first.response.user.id);
  const session = await authService.refreshToken(second.refreshToken);
  assert.equal(tokenService.verifyAccessToken(session.response.accessToken)?.sub, stored?.id);
  await authService.logout({ refreshToken: session.refreshToken, allSessions: true });
  await assert.rejects(authService.refreshToken(first.refreshToken), { statusCode: 401 });
  console.log('Google account creation, repeat login and session persistence passed');
} finally {
  await Promise.all([closeRabbitMq(), closePostgresPool()]);
}
