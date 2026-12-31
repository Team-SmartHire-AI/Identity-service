import { env } from '../config/env.js';
import { publishRabbitMqEvent } from '../config/rabbitmq.js';
import type { AuthUserDto } from '../dtos/auth.dto.js';
import type { OtpPurpose } from '../models/otp.model.js';
import type {
  IAuthEventPublisher,
  OtpEmailNotificationPayload,
  PasswordResetNotificationPayload,
} from './interfaces/auth-event-publisher.interface.js';

const MAX_PUBLISH_ATTEMPTS = 3;
const BASE_RETRY_DELAY_MS = 100;

export const ROUTING_KEYS = {
  USER_REGISTERED: 'identity.user.registered',
  OTP_EMAIL_REQUESTED: 'identity.email.otp.requested',
  PASSWORD_RESET_REQUESTED: 'identity.auth.password_reset_requested',
} as const;

export interface OtpEmailRequestedEvent {
  to: string;
  otp: string;
  expiresAt: string;
  purpose: OtpPurpose;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class RabbitMqAuthEventPublisher implements IAuthEventPublisher {
  public async publishUserRegistered(user: AuthUserDto): Promise<void> {
    await this.publishWrappedEvent(ROUTING_KEYS.USER_REGISTERED, user);
  }

  public async publishOtpEmailRequested(payload: OtpEmailNotificationPayload): Promise<void> {
    const event: OtpEmailRequestedEvent = {
      to: payload.email,
      otp: payload.otp,
      expiresAt: payload.expiresAt,
      purpose: payload.purpose,
    };

    await this.publishWithRetry(ROUTING_KEYS.OTP_EMAIL_REQUESTED, event);
  }

  public async publishPasswordResetRequested(
    payload: PasswordResetNotificationPayload,
  ): Promise<void> {
    await this.publishWrappedEvent(ROUTING_KEYS.PASSWORD_RESET_REQUESTED, payload);
  }

  private async publishWrappedEvent<T>(routingKey: string, data: T): Promise<void> {
    const eventPayload = {
      event: routingKey,
      timestamp: new Date().toISOString(),
      data,
    };

    await this.publishWithRetry(routingKey, eventPayload);
  }

  private async publishWithRetry<TPayload>(routingKey: string, payload: TPayload): Promise<void> {
    if (env.isTest) {
      return;
    }

    let lastError: unknown;
    for (let attempt = 1; attempt <= MAX_PUBLISH_ATTEMPTS; attempt += 1) {
      try {
        await publishRabbitMqEvent(routingKey, payload);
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
