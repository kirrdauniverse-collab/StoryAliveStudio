/**
 * K1-környezet (2026-11-08): a @heyputer/puter.js 2.2.15 törött csomag — a
 * src/modules/FileSystem/operations/upload/index.js HIÁNYZIK a npm-csomagból,
 * de a FileSystem/index.js importálja -> a vite build elhasal.
 *
 * A korábbi javítás a shims/ mappában élt, amit a .gitignore kizárt, így
 * környezet-újraindítás után elveszett. Ez a script postinstall-ként fut
 * (npm futtatása után kézzel is hívható: node scripts/fix-puter-stub.mjs), és
 * létrehozza a hiányzó stub-ot, ha nem létezik. A puter.js-t az app egyébként
 * sem használja éles funkcióhoz (a Kiro-verzió öröksége).
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const stubDir = path.join(__dirname, '..', 'node_modules', '@heyputer', 'puter.js', 'src', 'modules', 'FileSystem', 'operations', 'upload');
const stubFile = path.join(stubDir, 'index.js');

const stubContent = `// Stub: a 2.2.15-ös npm-csomagból hiányzó modul (operations/upload).
// Az app nem használja; a buildhez kell, hogy létezzen. Ne töröljétek kézzel
// — a scripts/fix-puter-stub.mjs postinstall újra létrehozza.
export const upload = async () => { throw new Error('puter.js upload stub — not supported in this build'); };
export default upload;
`;

if (!fs.existsSync(stubFile)) {
    fs.mkdirSync(stubDir, { recursive: true });
    fs.writeFileSync(stubFile, stubContent);
    console.log('[fix-puter-stub] hiányzó operations/upload/index.js stub létrehozva:', stubFile);
} else {
    console.log('[fix-puter-stub] a stub már létezik, nincs teendő.');
}
