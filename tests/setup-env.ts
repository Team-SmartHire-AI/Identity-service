// The suites inject in-memory repositories and publishers. Config validation
// still needs well-formed URLs on a clean checkout without a local .env.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL ??= 'postgresql://127.0.0.1/identity_test';
process.env.RABBITMQ_URL ??= 'amqp://127.0.0.1/identity-test';
