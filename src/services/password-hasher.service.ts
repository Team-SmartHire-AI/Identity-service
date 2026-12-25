import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import type { IPasswordHasher } from './interfaces/password-hasher.interface.js';

const SCRYPT_KEY_LENGTH = 64;
const SALT_BYTES = 16;

function deriveScryptKey(password: string, saltHex: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, saltHex, SCRYPT_KEY_LENGTH, (err, derivedKey) => {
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
    return `${salt}:${derived.toString('hex')}`;
  }

  public async verify(plainTextPassword: string, storedHash: string): Promise<boolean> {
    const parts = storedHash.split(':');
    if (parts.length !== 2) {
      return false;
    }

    const [salt, keyHex] = parts;
    if (!salt || !keyHex) {
      return false;
    }

    const expectedKey = Buffer.from(keyHex, 'hex');
    const derivedKey = await deriveScryptKey(plainTextPassword, salt);
    if (expectedKey.length !== derivedKey.length) {
      return false;
    }

    return timingSafeEqual(expectedKey, derivedKey);
  }
}
