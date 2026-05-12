import 'dotenv/config';

if (!process.env.DATABASE_URL) {
  throw new Error(
    'DATABASE_URL is not set for tests. Copy apps/api/.env.example to apps/api/.env or export it.',
  );
}
