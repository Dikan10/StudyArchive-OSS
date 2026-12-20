import { createApp } from './app.js';

/**
 * The entry point on Vercel: the Express app itself. There is no port to listen on and no timer. The work that
 * `index.ts` does on a timer (clearing out abandoned uploads) reaches this app as a scheduled request to
 * /api/internal/maintenance instead, because a serverless instance can be stopped at any moment.
 */
export default createApp();
