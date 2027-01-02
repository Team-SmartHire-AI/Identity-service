interface PostgresDriverError {
  code?: string;
  cause?: unknown;
}

export function hasPostgresErrorCode(error: unknown, targetCode: string): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && typeof current === 'object' && current !== null; depth += 1) {
    const candidate = current as PostgresDriverError;
    if (candidate.code === targetCode) {
      return true;
    }
    current = candidate.cause;
  }
  return false;
}
