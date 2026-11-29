import mongoose from 'mongoose';
import { seedDatabase } from './seed-data';
import { checkSeedTarget } from './seed-guard';

// Load .env.local if running standalone via tsx
import fs from 'fs';
import path from 'path';

const envPath = path.resolve(process.cwd(), '.env.local');
if (fs.existsSync(envPath)) {
  const content = fs.readFileSync(envPath, 'utf-8');
  for (const line of content.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx > 0) {
      const k = trimmed.slice(0, eqIdx).trim();
      const v = trimmed.slice(eqIdx + 1).trim();
      if (!process.env[k]) {
        process.env[k] = v;
      }
    }
  }
}

if (!process.env.MONGODB_URI) {
  process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/nexushr';
}

const guard = checkSeedTarget({
  uri: process.env.MONGODB_URI,
  nodeEnv: process.env.NODE_ENV,
  force: process.argv.includes('--force'),
});
if (!guard.allowed) {
  console.error(guard.reason);
  process.exit(1);
}

seedDatabase()
  .then(async () => {
    await mongoose.disconnect();
    process.exit(0);
  })
  .catch(async (err) => {
    console.error('Seed failed:', err);
    await mongoose.disconnect();
    process.exit(1);
  });
