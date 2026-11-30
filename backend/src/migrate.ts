import { loadDatabaseUrl } from './config.js';
import { migrate } from './db/migrate.js';
import { createPool } from './db/pool.js';

const pool = createPool(loadDatabaseUrl());
try {
  const applied = await migrate(pool, { log: (message) => console.log(`[migrate] ${message}`) });
  console.log(`[migrate] done (${applied.length} applied)`);
} catch (err) {
  console.error('[migrate]', err);
  process.exitCode = 1;
} finally {
  await pool.end();
}
