import { existsSync, rmSync } from 'fs';
import { resolve } from 'path';

const pkgManager = process.env.npm_config_user_agent?.includes('pnpm') ? 'pnpm' : 'npm';
if (pkgManager !== 'pnpm') {
  console.error('Error: Please use pnpm install instead of npm install');
  if (existsSync('node_modules')) rmSync('node_modules', { recursive: true });
  if (existsSync('package-lock.json')) rmSync('package-lock.json');
  process.exit(1);
}

console.log('Using pnpm - version check skipped in CI');
