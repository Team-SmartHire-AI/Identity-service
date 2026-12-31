export interface IPasswordHasher {
  hash(plainTextPassword: string): Promise<string>;
  verify(plainTextPassword: string, storedHash: string): Promise<boolean>;
}
