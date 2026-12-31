import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';
import type { IPasswordHasher } from './interfaces/password-hasher.interface.ts';

const SCRYPT_KEY_LENGTH = 64;
const SALT_BYTES = 16;
const CURRENT = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const LEGACY = { N: 16384, r: 8, p: 1 };
const PREFIX = 'scrypt-v2:';

function deriveScryptKey(
  password: string,
  saltHex: string,
  params: ScryptOptions = CURRENT,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, saltHex, SCRYPT_KEY_LENGTH, params, (err, derivedKey) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(derivedKey);
    });
  });
}

export class ScryptPasswordHasher implements IPasswordHasher {
  public async hash(plainTextPassword: string): Promise<string> {
    const salt = randomBytes(SALT_BYTES).toString('hex');
    const derived = await deriveScryptKey(plainTextPassword, salt);
    return `${PREFIX}${salt}:${derived.toString('hex')}`;
  }

  public async verify(plainTextPassword: string, storedHash: string): Promise<boolean> {
    const current = storedHash.startsWith(PREFIX);
    const parts = (current ? storedHash.slice(PREFIX.length) : storedHash).split(':');
    if (parts.length !== 2) {
      return false;
    }

    const [salt, keyHex] = parts;
    if (!salt || !keyHex) {
      return false;
    }

    const expectedKey = Buffer.from(keyHex, 'hex');
    const derivedKey = await deriveScryptKey(plainTextPassword, salt, current ? CURRENT : LEGACY);
    if (expectedKey.length !== derivedKey.length) {
      return false;
    }

    return timingSafeEqual(expectedKey, derivedKey);
  }
}
