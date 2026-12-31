import { drizzle } from 'drizzle-orm/node-postgres';
import { pool } from '../config/postgres.ts';
import * as schema from './schema/index.ts';

export { pool };

export const db = drizzle(pool, { schema });

export type Database = typeof db;
