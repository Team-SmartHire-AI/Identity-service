import { env } from '../config/env.js';
import { publishRabbitMqEvent } from '../config/rabbitmq.js';
import type { AuthUserDto } from '../dtos/auth.dto.js';
import type { IAuthEventPublisher } from './interfaces/auth-event-publisher.interface.js';

const MAX_PUBLISH_ATTEMPTS = 3;
const BASE_RETRY_DELAY_MS = 100;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class RabbitMqAuthEventPublisher implements IAuthEventPublisher {
  public async publishUserRegistered(user: AuthUserDto): Promise<void> {
    if (env.isTest) {
      return;
    }

    const eventPayload = {
      event: 'identity.user.registered',
      timestamp: new Date().toISOString(),
      data: user,
    };

    let lastError: unknown;
    for (let attempt = 1; attempt <= MAX_PUBLISH_ATTEMPTS; attempt += 1) {
      try {
        await publishRabbitMqEvent('identity.user.registered', eventPayload);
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
