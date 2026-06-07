import { createPointCloudServer } from './server.js';
import dotenv from 'dotenv';

dotenv.config();

const port = process.env.PORT ? parseInt(process.env.PORT) : 3001;
const dataDir = process.env.DATA_DIR || './data';

const { start } = createPointCloudServer({
  port,
  dataDir,
  enableAdaptiveControl: process.env.ENABLE_ADAPTIVE !== 'false',
});

start();

process.on('SIGINT', () => {
  console.log('\nShutting down gracefully...');
  process.exit(0);
});

process.on('SIGTERM', () => {
  console.log('\nShutting down gracefully...');
  process.exit(0);
});
