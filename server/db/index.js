import { config } from '../config.js';
import { createSqliteDb } from './sqlite.js';
import { createSupabaseDb } from './supabase.js';

let dbInstance = null;

export async function getDb() {
  if (dbInstance) return dbInstance;
  dbInstance = config.dbMode === 'supabase' ? createSupabaseDb() : createSqliteDb();
  await dbInstance.init();
  return dbInstance;
}
