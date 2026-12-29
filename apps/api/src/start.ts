import { buildApp } from './app.js';
import { readLocalListenConfig } from './config.js';

const config = readLocalListenConfig(process.env);
const app = buildApp();

async function shutdown(): Promise<void> {
  try {
    await app.close();
  } catch {
    process.exitCode = 1;
  }
}
process.once('SIGTERM', () => { void shutdown(); });
process.once('SIGINT', () => { void shutdown(); });

try {
  const location = await app.listen(config);
  console.log(`OA-010A loopback liveness only: ${location}`);
} catch {
  console.error('Local liveness server could not start');
  process.exitCode = 1;
  await shutdown();
}
