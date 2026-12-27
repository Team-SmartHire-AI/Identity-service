export interface CreateOAuthStateInput {
  provider: string;
  stateHash: string;
  expiresAt: Date;
}

export interface IOAuthStateRepository {
  create(input: CreateOAuthStateInput): Promise<void>;
  consumeIfValid(provider: string, stateHash: string, now: Date): Promise<boolean>;
  deleteExpired(now: Date): Promise<void>;
}
