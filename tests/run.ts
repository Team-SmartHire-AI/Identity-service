import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';

const secret = () => randomBytes(32).toString('hex');
const project = 'identity-ci-' + secret().slice(0, 12);
const compose = ['compose', '-p', project, '-f', '.github/compose.ci.yml'];
const composeEnv = {
  ...process.env,
  POSTGRES_PASSWORD: secret(),
  RABBITMQ_DEFAULT_PASS: secret(),
};

function address(service: string, port: string) {
  return execFileSync('docker', [...compose, 'port', service, port], {
    encoding: 'utf8',
    env: composeEnv,
  }).trim();
}

function runCI() {
  try {
    execFileSync('docker', [...compose, 'up', '-d', '--wait', '--wait-timeout', '180'], {
      env: composeEnv,
      stdio: 'inherit',
    });
    const env = {
      ...process.env,
      DATABASE_URL: `postgresql://identity:${composeEnv.POSTGRES_PASSWORD}@${address('postgres', '5432')}/identity_ci`,
      RABBITMQ_URL: `amqp://identity:${composeEnv.RABBITMQ_DEFAULT_PASS}@${address('rabbitmq', '5672')}/identity-ci`,
      JWT_ACCESS_SECRET: secret(),
      JWT_REFRESH_SECRET: secret(),
      OTP_HMAC_SECRET: secret(),
      PASSWORD_RESET_HMAC_SECRET: secret(),
    };
    execFileSync('npm', ['run', 'db:migrate'], { env, stdio: 'inherit' });
    // The application suppresses RabbitMQ publishing under NODE_ENV=test.
    execFileSync('node', ['--import', 'tsx', 'tests/identity-flow.ts'], {
      env: { ...env, NODE_ENV: 'production' },
      stdio: 'inherit',
    });
    execFileSync('npm', ['run', 'test:suites'], {
      env: { ...env, NODE_ENV: 'test' },
      stdio: 'inherit',
    });
  } finally {
    execFileSync('docker', [...compose, 'down', '--volumes'], {
      env: composeEnv,
      stdio: 'inherit',
    });
  }
}

if (process.env.GITHUB_ACTIONS === 'true') {
  runCI();
} else {
  execFileSync('npm', ['run', 'test:suites'], {
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
}
