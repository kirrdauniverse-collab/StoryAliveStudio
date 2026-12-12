#!/usr/bin/env node
/**
 * scripts/test-runner.mjs
 *
 * 2. kör (2026-12-12): a `npm test` ne függjön attól, hogy a bun bináris
 * globálisan elérhető-e. Ha van bun → közvetlenül futtatjuk; ha nincs →
 * az npx-en keresztül húzzuk be a bun@1.2 csomagot (a tesztek továbbra is
 * bun test-tel futnak, mert a .ts top-level await/import miatt a node --test
 * nem elég).
 */
import { spawnSync } from 'node:child_process';

const local = spawnSync('bun', ['--version'], { stdio: 'ignore' });
if (!local.error && local.status === 0) {
    const run = spawnSync('bun', ['test'], { stdio: 'inherit' });
    process.exit(typeof run.status === 'number' ? run.status : 1);
}

const fallback = spawnSync('npx --yes bun@1.2 test', { stdio: 'inherit', shell: true });
process.exit(typeof fallback.status === 'number' ? fallback.status : 1);
