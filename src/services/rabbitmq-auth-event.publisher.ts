import { env } from '../config/env.js';
import { publishRabbitMqEvent } from '../config/rabbitmq.js';
import type { AuthUserDto } from '../dtos/auth.dto.js';
import type {
  IAuthEventPublisher,
  OtpEmailNotificationPayload,
  PasswordResetNotificationPayload,
} from './interfaces/auth-event-publisher.interface.js';

const MAX_PUBLISH_ATTEMPTS = 3;
const BASE_RETRY_DELAY_MS = 100;

const ROUTING_KEYS = {
  USER_REGISTERED: 'identity.user.registered',
  OTP_EMAIL_REQUESTED: 'identity.auth.otp_requested',
  PASSWORD_RESET_REQUESTED: 'identity.auth.password_reset_requested',
} as const;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class RabbitMqAuthEventPublisher implements IAuthEventPublisher {
  public async publishUserRegistered(user: AuthUserDto): Promise<void> {
    await this.publishEvent(ROUTING_KEYS.USER_REGISTERED, user);
  }

  public async publishOtpEmailRequested(payload: OtpEmailNotificationPayload): Promise<void> {
    await this.publishEvent(ROUTING_KEYS.OTP_EMAIL_REQUESTED, payload);
  }

  public async publishPasswordResetRequested(
    payload: PasswordResetNotificationPayload,
  ): Promise<void> {
    await this.publishEvent(ROUTING_KEYS.PASSWORD_RESET_REQUESTED, payload);
  }

  private async publishEvent<T>(routingKey: string, data: T): Promise<void> {
    if (env.isTest) {
      return;
    }

    const eventPayload = {
      event: routingKey,
      timestamp: new Date().toISOString(),
      data,
    };

    let lastError: unknown;
    for (let attempt = 1; attempt <= MAX_PUBLISH_ATTEMPTS; attempt += 1) {
      try {
        await publishRabbitMqEvent(routingKey, eventPayload);
        return;
      } catch (err) {
        lastError = err;
        if (attempt < MAX_PUBLISH_ATTEMPTS) {
          await delay(BASE_RETRY_DELAY_MS * attempt);
        }
      }
    }

    throw lastError;
  }
}
