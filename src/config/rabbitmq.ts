import amqp, { type ChannelModel, type ConfirmChannel, type Options } from 'amqplib';
import { LOG_MESSAGES } from '../constants/index.js';
import { env } from './env.js';
import { logger } from './logger.js';

let activeConnection: ChannelModel | null = null;
let activeChannel: ConfirmChannel | null = null;
let connectingPromise: Promise<ConfirmChannel> | null = null;

function resetRabbitMqState(): void {
  activeChannel = null;
  activeConnection = null;
}

/**
 * Establish a RabbitMQ connection, open a confirm channel, and assert the domain exchange.
 */
export async function connectRabbitMq(): Promise<ConfirmChannel> {
  if (activeChannel) {
    return activeChannel;
  }

  if (connectingPromise) {
    return connectingPromise;
  }

  connectingPromise = (async (): Promise<ConfirmChannel> => {
    let connection: ChannelModel | null = null;
    try {
      connection = await amqp.connect(env.rabbitmqUrl);
      connection.on('error', (err: Error) => {
        logger.error({ err }, LOG_MESSAGES.RABBITMQ_CONNECTION_ERROR);
        resetRabbitMqState();
      });
      connection.on('close', () => {
        logger.warn(LOG_MESSAGES.RABBITMQ_CONNECTION_CLOSED);
        resetRabbitMqState();
      });

      const channel = await connection.createConfirmChannel();
      channel.on('error', (err: Error) => {
        logger.error({ err }, LOG_MESSAGES.RABBITMQ_CHANNEL_ERROR);
        activeChannel = null;
      });
      channel.on('close', () => {
        activeChannel = null;
      });
      channel.on('return', (msg) => {
        logger.warn(
          {
            exchange: msg.fields.exchange,
            routingKey: msg.fields.routingKey,
          },
          LOG_MESSAGES.RABBITMQ_MESSAGE_RETURNED,
        );
      });

      await channel.assertExchange(env.rabbitmqExchange, 'direct', { durable: true });

      activeConnection = connection;
      activeChannel = channel;

      logger.info({ exchange: env.rabbitmqExchange }, LOG_MESSAGES.RABBITMQ_CONNECTED);
      return channel;
    } catch (err) {
      resetRabbitMqState();
      if (connection) {
        await connection.close().catch(() => {});
      }
      throw err;
    } finally {
      connectingPromise = null;
    }
  })();

  return connectingPromise;
}

/**
 * Return an active RabbitMQ confirm channel, connecting on demand if needed.
 */
export async function getRabbitMqChannel(): Promise<ConfirmChannel> {
  return connectRabbitMq();
}

/**
 * Publish a persistent JSON domain event to the configured RabbitMQ direct exchange.
 */
export async function publishRabbitMqEvent<TPayload>(
  routingKey: string,
  payload: TPayload,
  options: Options.Publish = {},
): Promise<void> {
  const channel = await getRabbitMqChannel();
  const body = Buffer.from(JSON.stringify(payload), 'utf8');

  channel.publish(env.rabbitmqExchange, routingKey, body, {
    persistent: true,
    contentType: 'application/json',
    mandatory: true,
    ...options,
  });

  await channel.waitForConfirms();
}

/**
 * Close the active RabbitMQ channel and connection cleanly during graceful shutdown.
 */
export async function closeRabbitMq(): Promise<void> {
  const channel = activeChannel;
  const connection = activeConnection;
  resetRabbitMqState();

  if (channel) {
    await channel.close().catch(() => {});
  }
  if (connection) {
    await connection.close();
    logger.info(LOG_MESSAGES.RABBITMQ_CLOSED);
  }
}
