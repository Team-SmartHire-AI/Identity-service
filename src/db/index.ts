import { drizzle } from 'drizzle-orm/node-postgres';
import { pool } from '../config/postgres.js';
import * as schema from './schema/index.js';

export { pool };

export const db = drizzle(pool, { schema });

export type Database = typeof db;
