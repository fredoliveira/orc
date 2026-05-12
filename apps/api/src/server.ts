import 'dotenv/config';
import { serve } from '@hono/node-server';
import { buildApp } from './app.js';

const app = buildApp();
const port = Number(process.env.PORT ?? 3001);

serve({ fetch: app.fetch, port });
console.log(`orc-api listening on http://localhost:${port}`);
