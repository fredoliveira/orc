import { Hono } from 'hono';
import { logger } from 'hono/logger';
import { projectsRoutes } from './routes/projects.js';
import { runsRoutes } from './routes/runs.js';
import { skillsRoutes } from './routes/skills.js';
import { tasksRoutes } from './routes/tasks.js';

export const buildApp = () => {
  const app = new Hono();

  app.use('*', logger());

  app.get('/health', (c) => c.json({ ok: true }));

  app.route('/projects', projectsRoutes);
  app.route('/tasks', tasksRoutes);
  app.route('/runs', runsRoutes);
  app.route('/skills', skillsRoutes);

  app.onError((err, c) => {
    console.error('unhandled error:', err);
    return c.json({ error: 'internal', message: err.message }, 500);
  });

  return app;
};
