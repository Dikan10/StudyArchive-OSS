import { config } from './config.js';
import { createApp } from './app.js';
import { pool } from './db.js';
import { startCleanupJob } from './services/cleanup.js';

const app = createApp();
const server = app.listen(config.port, () => {
  console.log(`StudyArchive API listening on port ${config.port}`);
});
const cleanup = startCleanupJob();

function shutdown() {
  clearInterval(cleanup);
  server.close(() => void pool.end().then(() => process.exit(0)));
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
