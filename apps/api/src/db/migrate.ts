import 'dotenv/config';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { closeDb, getDb } from './client.js';

const main = async () => {
  const db = getDb();
  await migrate(db, { migrationsFolder: './drizzle' });
  await closeDb();
  console.log('migrations applied');
};

main().catch((err) => {
  console.error('migration failed:', err);
  process.exit(1);
});
