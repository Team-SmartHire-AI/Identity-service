import { drizzle } from 'drizzle-orm/node-postgres';
import { pool } from '../config/postgres';
import * as schema from './schema/index';

export { pool };

export const db = drizzle(pool, { schema });

export type Database = typeof db;
