import { spawnSync } from 'node:child_process';

const [script, ...args] = process.argv.slice(2);
if (!script) {
  console.error('Usage: node scripts/run-python.mjs <script.py> [args...]');
  process.exit(2);
}

const candidates = process.platform === 'win32'
  ? ['python', 'py']
  : ['python3', 'python'];

for (const command of candidates) {
  const result = spawnSync(command, [script, ...args], { stdio: 'inherit' });
  if (result.error?.code === 'ENOENT') continue;
  if (result.error) {
    console.error(`Could not run ${command}: ${result.error.message}`);
    process.exit(1);
  }
  process.exit(typeof result.status === 'number' ? result.status : 1);
}

console.error(`Python 3 interpreter not found (tried: ${candidates.join(', ')}).`);
process.exit(1);
