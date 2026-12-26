import { beforeEach, describe, expect, it, vi } from 'vitest';

const { publishRabbitMqEventMock } = vi.hoisted(() => ({
  publishRabbitMqEventMock: vi.fn(),
}));

vi.mock('../../src/config/env.js', () => ({
  env: {
    isTest: false,
    rabbitmqExchange: 'smarthire.identity',
  },
}));

vi.mock('../../src/config/rabbitmq.js', () => ({
  publishRabbitMqEvent: publishRabbitMqEventMock,
}));

import {
  ROUTING_KEYS,
  RabbitMqAuthEventPublisher,
} from '../../src/services/rabbitmq-auth-event.publisher.js';

describe('RabbitMqAuthEventPublisher', () => {
  beforeEach(() => {
    publishRabbitMqEventMock.mockReset();
  });

  it('publishes flat { to, otp, expiresAt, purpose } payload on identity.email.otp.requested', async () => {
    publishRabbitMqEventMock.mockResolvedValueOnce(undefined);
    const publisher = new RabbitMqAuthEventPublisher();

    await publisher.publishOtpEmailRequested({
      userId: 'user-123',
      email: 'candidate@example.com',
      name: 'Ada Lovelace',
      otp: '482910',
      expiresAt: '2026-12-24T06:00:00.000Z',
      purpose: 'EMAIL_VERIFICATION',
    });

    expect(ROUTING_KEYS.OTP_EMAIL_REQUESTED).toBe('identity.email.otp.requested');
    expect(publishRabbitMqEventMock).toHaveBeenCalledTimes(1);
    expect(publishRabbitMqEventMock).toHaveBeenCalledWith('identity.email.otp.requested', {
      to: 'candidate@example.com',
      otp: '482910',
      expiresAt: '2026-12-24T06:00:00.000Z',
      purpose: 'EMAIL_VERIFICATION',
    });

    publishRabbitMqEventMock.mockResolvedValueOnce(undefined);
    await publisher.publishOtpEmailRequested({
      userId: 'user-123',
      email: 'candidate@example.com',
      name: 'Ada Lovelace',
      otp: '918273',
      expiresAt: '2026-12-24T06:10:00.000Z',
      purpose: 'PASSWORD_RESET',
    });

    expect(publishRabbitMqEventMock).toHaveBeenNthCalledWith(2, 'identity.email.otp.requested', {
      to: 'candidate@example.com',
      otp: '918273',
      expiresAt: '2026-12-24T06:10:00.000Z',
      purpose: 'PASSWORD_RESET',
    });
  });

  it('retries publishing OTP event on transient failure before succeeding', async () => {
    publishRabbitMqEventMock
      .mockRejectedValueOnce(new Error('Temporary broker error'))
      .mockResolvedValueOnce(undefined);

    const publisher = new RabbitMqAuthEventPublisher();

    await publisher.publishOtpEmailRequested({
      userId: 'user-123',
      email: 'candidate@example.com',
      name: 'Ada Lovelace',
      otp: '123456',
      expiresAt: '2026-12-24T06:00:00.000Z',
      purpose: 'EMAIL_VERIFICATION',
    });

    expect(publishRabbitMqEventMock).toHaveBeenCalledTimes(2);
  });
});
