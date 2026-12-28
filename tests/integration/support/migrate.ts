import { execFileSync } from 'node:child_process';
import { testDatabaseUrl } from './database.ts';

/** Runs once before all files, with the same migrations used in production. */
export default function migrate(): void {
  execFileSync(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy'], {
    env: { ...process.env, DATABASE_URL: testDatabaseUrl() },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
}
