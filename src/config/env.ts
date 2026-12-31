import { API_ROUTES } from '../constants/routes.constants.ts';
import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ quiet: true });

const originItemSchema = z.string().refine(
  (value) => {
    if (value === '*') {
      return true;
    }
    try {
      const parsed = new URL(value);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      return false;
    }
  },
  { message: 'Each CORS origin must be "*" or a valid http/https URL' },
);

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  GOOGLE_CLIENT_ID: z.string().trim().optional(),
  GOOGLE_CLIENT_SECRET: z.string().trim().optional(),
  GITHUB_CLIENT_ID: z.string().trim().optional(),
  GITHUB_CLIENT_SECRET: z.string().trim().optional(),
  IDENTITY_ORIGIN: z.string().trim().optional(),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  SERVICE_NAME: z.string().trim().min(1).default('repository-pattern-template'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  CORS_ORIGIN: z.string().trim().min(1).default('http://localhost:5173'),
  DATABASE_URL: z
    .string()
    .trim()
    .min(1, 'DATABASE_URL is required')
    .refine((value) => value.startsWith('postgres://') || value.startsWith('postgresql://'), {
      message: 'DATABASE_URL must be a valid PostgreSQL connection string',
    }),
  RABBITMQ_URL: z
    .string()
    .trim()
    .min(1, 'RABBITMQ_URL is required')
    .refine((value) => value.startsWith('amqp://') || value.startsWith('amqps://'), {
      message: 'RABBITMQ_URL must be a valid AMQP connection string',
    }),
  RABBITMQ_EXCHANGE: z.string().trim().min(1).default('smarthire.identity'),
  JWT_ACCESS_SECRET: z
    .string()
    .trim()
    .min(16, 'JWT_ACCESS_SECRET must be at least 16 characters')
    .default('dev_only_change_me_access_secret_key'),
  JWT_REFRESH_SECRET: z
    .string()
    .trim()
    .min(16, 'JWT_REFRESH_SECRET must be at least 16 characters')
    .default('dev_only_change_me_refresh_secret_key'),
  JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().min(60).max(86400).default(900),
  JWT_REFRESH_TTL_SECONDS: z.coerce.number().int().min(300).max(2592000).default(604800),
  OTP_HMAC_SECRET: z
    .string()
    .trim()
    .min(16, 'OTP_HMAC_SECRET must be at least 16 characters')
    .default('dev_only_change_me_otp_hmac_secret_key'),
  FRONTEND_URL: z
    .string()
    .trim()
    .url('FRONTEND_URL must be a valid URL')
    .default('http://localhost:5173'),
  PASSWORD_RESET_HMAC_SECRET: z
    .string()
    .trim()
    .min(16, 'PASSWORD_RESET_HMAC_SECRET must be at least 16 characters')
    .default('dev_only_change_me_reset_hmac_secret_key'),
  PASSWORD_RESET_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
  PASSWORD_RESET_COOLDOWN_SECONDS: z.coerce.number().int().min(10).max(600).default(30),
  OTP_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(300),
  OTP_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(20).default(5),
  OTP_RESEND_COOLDOWN_SECONDS: z.coerce.number().int().min(5).max(300).default(30),
});

function parseCorsOrigins(rawCorsOrigin: string): string[] {
  const origins = rawCorsOrigin
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);

  if (origins.length === 0) {
    throw new Error(
      'Invalid environment configuration:\n- CORS_ORIGIN: At least one origin is required',
    );
  }

  for (const origin of origins) {
    const result = originItemSchema.safeParse(origin);
    if (!result.success) {
      throw new Error(
        `Invalid environment configuration:\n- CORS_ORIGIN: ${result.error.issues[0]?.message ?? 'Invalid origin'} (${origin})`,
      );
    }
  }

  return origins;
}

export interface GoogleConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  frontend: string;
}

export type GithubConfig = GoogleConfig;

function oauthProviderConfig(
  clientId: string | undefined,
  clientSecret: string | undefined,
  callbackPath: string,
  envVarPrefix: 'GOOGLE' | 'GITHUB',
  providerLabel: string,
  data: z.infer<typeof envSchema>,
  corsOrigins: string[],
): GoogleConfig | undefined {
  if (!clientId && !clientSecret) return undefined;
  if (!clientId || !clientSecret)
    throw new Error(`Set both ${envVarPrefix}_CLIENT_ID and ${envVarPrefix}_CLIENT_SECRET`);
  const identity = data.IDENTITY_ORIGIN ?? `http://localhost:${data.PORT}`;
  const frontend = data.FRONTEND_URL.replace(/\/+$/, '');
  for (const origin of [identity, frontend]) {
    const url = new URL(origin);
    const loopback =
      data.NODE_ENV !== 'production' && ['localhost', '127.0.0.1'].includes(url.hostname);
    if (
      url.origin !== origin ||
      !(url.protocol === 'https:' || (loopback && url.protocol === 'http:'))
    )
      throw new Error(`${providerLabel} sign-in requires HTTPS origins or local development HTTP`);
  }
  if (corsOrigins.includes('*') || !corsOrigins.includes(frontend))
    throw new Error('CORS_ORIGIN must explicitly allow FRONTEND_URL');
  const redirectUri = identity + API_ROUTES.API_V1_PREFIX + API_ROUTES.AUTH_PREFIX + callbackPath;
  return { clientId, clientSecret, redirectUri, frontend };
}

function googleConfig(
  data: z.infer<typeof envSchema>,
  corsOrigins: string[],
): GoogleConfig | undefined {
  return oauthProviderConfig(
    data.GOOGLE_CLIENT_ID,
    data.GOOGLE_CLIENT_SECRET,
    API_ROUTES.AUTH_GOOGLE_CALLBACK,
    'GOOGLE',
    'Google',
    data,
    corsOrigins,
  );
}

function githubConfig(
  data: z.infer<typeof envSchema>,
  corsOrigins: string[],
): GithubConfig | undefined {
  return oauthProviderConfig(
    data.GITHUB_CLIENT_ID,
    data.GITHUB_CLIENT_SECRET,
    API_ROUTES.AUTH_GITHUB_CALLBACK,
    'GITHUB',
    'GitHub',
    data,
    corsOrigins,
  );
}

export interface EnvConfig {
  google?: GoogleConfig;
  github?: GithubConfig;
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  serviceName: string;
  logLevel: 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace' | 'silent';
  corsOrigins: string[];
  databaseUrl: string;
  rabbitmqUrl: string;
  rabbitmqExchange: string;
  jwtAccessSecret: string;
  jwtRefreshSecret: string;
  jwtAccessTtlSeconds: number;
  jwtRefreshTtlSeconds: number;
  otpHmacSecret: string;
  otpTtlSeconds: number;
  frontendUrl: string;
  passwordResetHmacSecret: string;
  passwordResetTtlSeconds: number;
  passwordResetCooldownSeconds: number;
  otpMaxAttempts: number;
  otpResendCooldownSeconds: number;
  isDevelopment: boolean;
  isTest: boolean;
  isProduction: boolean;
}

const DEV_DEFAULT_JWT_ACCESS_SECRET = 'dev_only_change_me_access_secret_key';
const DEV_DEFAULT_JWT_REFRESH_SECRET = 'dev_only_change_me_refresh_secret_key';
const DEV_DEFAULT_OTP_HMAC_SECRET = 'dev_only_change_me_otp_hmac_secret_key';
const DEV_DEFAULT_RESET_HMAC_SECRET = 'dev_only_change_me_reset_hmac_secret_key';

function isUnsafeSecretPlaceholder(value: string): boolean {
  const lowered = value.trim().toLowerCase();
  return lowered.startsWith('dev_only_') || lowered.startsWith('change_me_');
}

export function parseEnv(rawEnv: NodeJS.ProcessEnv = process.env): EnvConfig {
  const parsed = envSchema.safeParse(rawEnv);

  if (!parsed.success) {
    const formattedIssues = parsed.error.issues
      .map((issue) => `- ${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${formattedIssues}`);
  }

  if (parsed.data.NODE_ENV === 'production') {
    const rawAccess = rawEnv['JWT_ACCESS_SECRET']?.trim() ?? '';
    const rawRefresh = rawEnv['JWT_REFRESH_SECRET']?.trim() ?? '';
    const rawOtpSecret = rawEnv['OTP_HMAC_SECRET']?.trim() ?? '';
    const rawResetSecret = rawEnv['PASSWORD_RESET_HMAC_SECRET']?.trim() ?? '';
    const secretErrors: string[] = [];

    if (
      !rawAccess ||
      rawAccess === DEV_DEFAULT_JWT_ACCESS_SECRET ||
      isUnsafeSecretPlaceholder(rawAccess)
    ) {
      secretErrors.push(
        '- JWT_ACCESS_SECRET: An explicit non-placeholder secret is required in production',
      );
    }
    if (
      !rawRefresh ||
      rawRefresh === DEV_DEFAULT_JWT_REFRESH_SECRET ||
      isUnsafeSecretPlaceholder(rawRefresh)
    ) {
      secretErrors.push(
        '- JWT_REFRESH_SECRET: An explicit non-placeholder secret is required in production',
      );
    }
    if (
      !rawOtpSecret ||
      rawOtpSecret === DEV_DEFAULT_OTP_HMAC_SECRET ||
      isUnsafeSecretPlaceholder(rawOtpSecret)
    ) {
      secretErrors.push(
        '- OTP_HMAC_SECRET: An explicit non-placeholder secret is required in production',
      );
    }
    if (
      !rawResetSecret ||
      rawResetSecret === DEV_DEFAULT_RESET_HMAC_SECRET ||
      isUnsafeSecretPlaceholder(rawResetSecret)
    ) {
      secretErrors.push(
        '- PASSWORD_RESET_HMAC_SECRET: An explicit non-placeholder secret is required in production',
      );
    }

    if (secretErrors.length > 0) {
      throw new Error(`Invalid environment configuration:\n${secretErrors.join('\n')}`);
    }
  }

  const corsOrigins = parseCorsOrigins(parsed.data.CORS_ORIGIN);

  return {
    nodeEnv: parsed.data.NODE_ENV,
    google: googleConfig(parsed.data, corsOrigins),
    github: githubConfig(parsed.data, corsOrigins),
    port: parsed.data.PORT,
    serviceName: parsed.data.SERVICE_NAME,
    logLevel: parsed.data.LOG_LEVEL,
    corsOrigins,
    databaseUrl: parsed.data.DATABASE_URL,
    rabbitmqUrl: parsed.data.RABBITMQ_URL,
    rabbitmqExchange: parsed.data.RABBITMQ_EXCHANGE,
    jwtAccessSecret: parsed.data.JWT_ACCESS_SECRET,
    jwtRefreshSecret: parsed.data.JWT_REFRESH_SECRET,
    jwtAccessTtlSeconds: parsed.data.JWT_ACCESS_TTL_SECONDS,
    jwtRefreshTtlSeconds: parsed.data.JWT_REFRESH_TTL_SECONDS,
    otpHmacSecret: parsed.data.OTP_HMAC_SECRET,
    otpTtlSeconds: parsed.data.OTP_TTL_SECONDS,
    frontendUrl: parsed.data.FRONTEND_URL.replace(/\/+$/, ''),
    passwordResetHmacSecret: parsed.data.PASSWORD_RESET_HMAC_SECRET,
    passwordResetTtlSeconds: parsed.data.PASSWORD_RESET_TTL_SECONDS,
    passwordResetCooldownSeconds: parsed.data.PASSWORD_RESET_COOLDOWN_SECONDS,
    otpMaxAttempts: parsed.data.OTP_MAX_ATTEMPTS,
    otpResendCooldownSeconds: parsed.data.OTP_RESEND_COOLDOWN_SECONDS,
    isDevelopment: parsed.data.NODE_ENV === 'development',
    isTest: parsed.data.NODE_ENV === 'test',
    isProduction: parsed.data.NODE_ENV === 'production',
  };
}

export const env: EnvConfig = parseEnv();
