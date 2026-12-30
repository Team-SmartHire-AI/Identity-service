import { env } from '../config/env.js';
import { publishRabbitMqEvent } from '../config/rabbitmq.js';
import { RESUME_ROUTING_KEYS } from '../constants/index.js';
import type {
  IResumeEventPublisher,
  ResumeReplacedEventPayload,
  ResumeUploadedEventPayload,
} from './interfaces/resume-event-publisher.interface.js';

const MAX_PUBLISH_ATTEMPTS = 3;
const BASE_RETRY_DELAY_MS = 100;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class RabbitMqResumeEventPublisher implements IResumeEventPublisher {
  public async publishResumeUploaded(payload: ResumeUploadedEventPayload): Promise<void> {
    await this.publishWrappedEvent(RESUME_ROUTING_KEYS.UPLOADED, payload);
  }

  public async publishResumeReplaced(payload: ResumeReplacedEventPayload): Promise<void> {
    await this.publishWrappedEvent(RESUME_ROUTING_KEYS.REPLACED, payload);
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
