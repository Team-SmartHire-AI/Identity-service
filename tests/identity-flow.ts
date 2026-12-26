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
  const { authService, tokenService, userRepository, googleAuthService, googleUserRepository } =
    createContainer({
      // Only the browser and Google exchange are simulated. Use the production repositories.
      googleProvider: {
        authorizationUrl: (state) => state,
        exchange: async () => identity,
      },
    });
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
