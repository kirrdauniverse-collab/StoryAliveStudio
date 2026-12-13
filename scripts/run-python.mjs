#!/usr/bin/env node
/**
 * scripts/run-python.mjs
 *
 * 4. javítási kör (3. rész): Windows-kompatibilis Python-hívó.
 *
 * A package.json korábban közvetlenül `python3 ...`-at hívott, ami Windows-on
 * gyakran nem létezik (ott a `python` vagy a `py` launcher a szokásos).
 * Ez a szkript sorban kipróbálja az elérhető interpretereket, és a megadott
 * Python-szkriptet az első működővel futtatja.
 *
 * Használat: node scripts/run-python.mjs <script.py> [args...]
 */
import { spawnSync } from 'node:child_process';

const args = process.argv.slice(2);
if (args.length === 0) {
    console.error('Használat: node scripts/run-python.mjs <script.py> [args...]');
    process.exit(1);
}

const candidates = process.platform === 'win32'
    ? ['python', 'python3', 'py']
    : ['python3', 'python'];

for (const cmd of candidates) {
    const probe = spawnSync(cmd, ['--version'], { stdio: 'ignore' });
    if (!probe.error && probe.status === 0) {
        const run = spawnSync(cmd, args, { stdio: 'inherit' });
        process.exit(typeof run.status === 'number' ? run.status : 1);
    }
}

console.error('Nem található Python interpreter (python / python3 / py). Telepítsd a Pythont, vagy futtasd kézzel a szkriptet.');
process.exit(1);
