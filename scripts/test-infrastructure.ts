
import "dotenv/config";
import { Pool } from "pg";
import amqp from "amqplib";
import { randomUUID } from "node:crypto";

// PostgreSQL connectivity test
async function testPostgres() {
  console.log("\nTesting PostgreSQL...");

  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is missing");
  }

  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 5000,
  });

  try {
    const result = await pool.query(`
      SELECT current_database() AS database,
             current_user AS username
    `);

    console.log("[PASS] PostgreSQL connected");
    console.log(result.rows[0]);
  } finally {
    await pool.end();
  }
}

// RabbitMQ connectivity and messaging test
async function testRabbitMQ() {
  console.log("\nTesting RabbitMQ...");

  if (!process.env.RABBITMQ_URL) {
    throw new Error("RABBITMQ_URL is missing");
  }

  const connection = await amqp.connect(
    process.env.RABBITMQ_URL,
    { timeout: 5000 }
  );

  try {
    console.log("[PASS] RabbitMQ connected");

    const channel = await connection.createConfirmChannel();

    try {
      const queue = await channel.assertQueue("", {
        exclusive: true,
        autoDelete: true,
      });

      const message = randomUUID();

      channel.sendToQueue(
        queue.queue,
        Buffer.from(message)
      );

      await channel.waitForConfirms();

      console.log("[PASS] Message published");

      const received = await channel.get(queue.queue, {
        noAck: false,
      });

      if (!received) {
        throw new Error("Message not received");
      }

      if (received.content.toString() !== message) {
        throw new Error("Message content mismatch");
      }

      console.log("[PASS] Message received");

      channel.ack(received);

      console.log("[PASS] Message acknowledged");
    } finally {
      await channel.close();
    }
  } finally {
    await connection.close();
  }
}

// Execute infrastructure tests
async function main() {
  console.log("Starting Identity infrastructure tests...");

  let failures = 0;

  for (const [name, test] of [
    ["PostgreSQL", testPostgres],
    ["RabbitMQ", testRabbitMQ],
  ] as const) {
    try {
      await test();
    } catch (error) {
      failures++;

      const message =
        error instanceof Error ? error.message : "Unknown error";

      const safeMessage = message.replace(
        /(?:postgres(?:ql)?|amqps?):\/\/[^\s]+/gi,
        "[REDACTED CONNECTION URL]"
      );

      console.error(`[FAIL] ${name}: ${safeMessage}`);
    }
  }

  if (failures > 0) {
    console.error(`\n[FAIL] ${failures} infrastructure test(s) failed`);
    process.exitCode = 1;
  } else {
    console.log("\n[PASS] All infrastructure tests passed");
  }
}

void main();
