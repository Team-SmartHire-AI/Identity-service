import { env } from '../config/env.js';
import { publishRabbitMqEvent } from '../config/rabbitmq.js';
import type { OtpRequestedEventDto } from '../dtos/auth.dto.js';
import type { IAuthEventPublisher } from './interfaces/auth-event-publisher.interface.js';

const MAX_PUBLISH_ATTEMPTS = 3;
const BASE_RETRY_DELAY_MS = 100;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class RabbitMqAuthEventPublisher implements IAuthEventPublisher {
  private async publishWithRetry(routingKey: string, eventPayload: unknown): Promise<void> {
    if (env.isTest) {
      return;
    }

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

  public async publishOtpRequested(payload: OtpRequestedEventDto): Promise<void> {
    await this.publishWithRetry('identity.user.otp_requested', {
      event: 'identity.user.otp_requested',
      timestamp: new Date().toISOString(),
      data: payload,
    });
  }
}
