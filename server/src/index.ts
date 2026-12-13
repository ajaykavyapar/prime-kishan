import fs from 'node:fs';
import { createApp } from './app.js';
import { createDbClient } from './db.js';
import { runMigrations } from './schema.js';

if (fs.existsSync('.env') && typeof process.loadEnvFile === 'function') {
  try {
    process.loadEnvFile('.env');
  } catch {
    // Ignore .env parse errors and fall back to process.env
  }
}

async function main() {
  const port = Number(process.env.PORT || 4000);
  const db = await createDbClient();
  await runMigrations(db);

  const app = createApp(db);
  const server = app.listen(port, '0.0.0.0', () => {
    console.log(`VyaparCloud API listening on http://localhost:${port} (db: ${db.dialect})`);
  });

  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await db.close();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('Failed to start VyaparCloud server:', err);
  process.exit(1);
});
