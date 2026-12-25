import { describe, expect, it } from 'vitest';
import { parseEnv } from '../../src/config/env.js';

const baseValidEnv: NodeJS.ProcessEnv = {
  NODE_ENV: 'production',
  PORT: '3001',
  SERVICE_NAME: 'identity-service',
  LOG_LEVEL: 'info',
  CORS_ORIGIN: 'https://app.smarthire.example',
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/identity_db',
  RABBITMQ_URL: 'amqp://user:pass@localhost:5672',
  RABBITMQ_EXCHANGE: 'smarthire.identity',
};

describe('parseEnv production JWT validation', () => {
  it('rejects missing or placeholder JWT secrets in production', () => {
    expect(() => parseEnv(baseValidEnv)).toThrow(/JWT_ACCESS_SECRET/);

    expect(() =>
      parseEnv({
        ...baseValidEnv,
        JWT_ACCESS_SECRET: 'change_me_production_access_secret',
        JWT_REFRESH_SECRET: 'dev_only_production_refresh_secret',
      }),
    ).toThrow(/explicit non-placeholder secret is required in production/);
    expect(() =>
      parseEnv({
        ...baseValidEnv,
        JWT_ACCESS_SECRET: 'real_random_access_secret_value_12345',
        JWT_REFRESH_SECRET: 'real_random_refresh_secret_value_12345',
        OTP_HMAC_SECRET: 'change_me_production_otp_secret',
        PASSWORD_RESET_HMAC_SECRET: 'real_random_reset_secret_value_123',
      }),
    ).toThrow(/OTP_HMAC_SECRET/);

    expect(() =>
      parseEnv({
        ...baseValidEnv,
        JWT_ACCESS_SECRET: 'real_random_access_secret_value_12345',
        JWT_REFRESH_SECRET: 'real_random_refresh_secret_value_12345',
        OTP_HMAC_SECRET: 'real_random_otp_hmac_secret_value_123',
        PASSWORD_RESET_HMAC_SECRET: 'change_me_production_reset_secret',
      }),
    ).toThrow(/PASSWORD_RESET_HMAC_SECRET/);
  });

  it('accepts explicit non-placeholder JWT, OTP, and reset secrets in production', () => {
    const config = parseEnv({
      ...baseValidEnv,
      JWT_ACCESS_SECRET: 'real_random_access_secret_value_12345',
      JWT_REFRESH_SECRET: 'real_random_refresh_secret_value_12345',
      OTP_HMAC_SECRET: 'real_random_otp_hmac_secret_value_123',
      PASSWORD_RESET_HMAC_SECRET: 'real_random_reset_hmac_secret_value_123',
    });

    expect(config.isProduction).toBe(true);
    expect(config.jwtAccessSecret).toBe('real_random_access_secret_value_12345');
    expect(config.otpHmacSecret).toBe('real_random_otp_hmac_secret_value_123');
    expect(config.passwordResetHmacSecret).toBe('real_random_reset_hmac_secret_value_123');
  });
});
