import { execSync } from 'child_process';
import { readFileSync, existsSync, rmSync } from 'fs';
import { resolve } from 'path';

const pkg = JSON.parse(readFileSync(resolve('package.json'), 'utf8'));
const requiredNode = pkg.engines?.node;
const requiredPnpm = pkg.engines?.pnpm;

const pkgManager = process.env.npm_config_user_agent?.includes('pnpm') ? 'pnpm' : 'npm';
if (pkgManager !== 'pnpm') {
  console.error('Error: Please use pnpm install instead of npm install');
  console.error(`Error: pnpm ${requiredPnpm} required`);
  if (existsSync('node_modules')) rmSync('node_modules', { recursive: true });
  if (existsSync('package-lock.json')) rmSync('package-lock.json');
  process.exit(1);
}

const currentNode = process.version.slice(1);
if (requiredNode && currentNode !== requiredNode) {
  console.error(`Error: Node.js ${requiredNode} required (current: ${currentNode})`);
  process.exit(1);
}

const currentPnpm = execSync('pnpm --version', { encoding: 'utf8' }).trim();
if (requiredPnpm && currentPnpm !== requiredPnpm) {
  console.error(`Error: pnpm ${requiredPnpm} required (current: ${currentPnpm})`);
  process.exit(1);
}
