import { describe, expect, test, beforeAll, afterAll } from 'bun:test';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { redactSecrets, isSensitiveExportPath, isMaskedKeyValue } from '../services/secretRedaction';

// Hamis, csak tesztelésre szolgáló kulcsalakok (nem valódi titkok).
const FAKE_GOOGLE = 'AIza' + 'A'.repeat(35);
const FAKE_OPENROUTER = 'sk-or-v1-' + 'b'.repeat(32);
const FAKE_GENERIC = 'FAKEKEYVALUE1234567890';

describe('kulcs-redaktálás (2026-12-17)', () => {
    test('ismert kulcsformátumok, query, fejléc és JSON mező redaktálódik', () => {
        expect(redactSecrets(`kulcs: ${FAKE_GOOGLE}`)).not.toContain(FAKE_GOOGLE);
        expect(redactSecrets(`kulcs: ${FAKE_OPENROUTER}`)).not.toContain(FAKE_OPENROUTER);
        expect(redactSecrets(`https://pelda.hu/v1?key=${FAKE_GENERIC}&x=1`)).not.toContain(FAKE_GENERIC);
        expect(redactSecrets(`Authorization: Bearer ${FAKE_GENERIC}`)).not.toContain(FAKE_GENERIC);
        expect(redactSecrets(JSON.stringify({ apiKey: FAKE_GENERIC }))).not.toContain(FAKE_GENERIC);
        expect(redactSecrets(JSON.stringify({ googleApiKey: FAKE_GENERIC }))).not.toContain(FAKE_GENERIC);
    });

    test('maszkolt alak és normál szöveg érintetlen marad', () => {
        expect(redactSecrets('Mentve: ••••ab12')).toBe('Mentve: ••••ab12');
        expect(redactSecrets('A modell válasza rendben megérkezett.')).toBe('A modell válasza rendben megérkezett.');
        expect(isMaskedKeyValue('••••ab12')).toBe(true);
        expect(isMaskedKeyValue(FAKE_GENERIC)).toBe(false);
    });

    test('érzékeny export-útvonalak felismerése', () => {
        expect(isSensitiveExportPath('config/ai_config.json')).toBe(true);
        expect(isSensitiveExportPath('config/projects/p1.json')).toBe(true);
        expect(isSensitiveExportPath('.env')).toBe(true);
        expect(isSensitiveExportPath('.env.local')).toBe(true);
        expect(isSensitiveExportPath('storyalive-backup-2026-01-01.json')).toBe(true);
        expect(isSensitiveExportPath('storyalive_ai_backup_2026-01-01_full.json')).toBe(true);
        expect(isSensitiveExportPath('server.log')).toBe(true);
        expect(isSensitiveExportPath('services/ai/aiBase.ts')).toBe(false);
        expect(isSensitiveExportPath('components/ModelManager.tsx')).toBe(false);
        expect(isSensitiveExportPath('.github/workflows/validate.yml')).toBe(false);
    });
});

describe('forráskód-szintű regressziók (2026-12-17)', () => {
    const read = async (rel: string) => Bun.file(new URL(`../${rel}`, import.meta.url)).text();

    test('kulcs nem éghet a bundle-be és nem utazik URL query-ben', async () => {
        const vite = await read('vite.config.ts');
        expect(vite).not.toContain("'process.env.GEMINI_API_KEY'");
        expect(vite).not.toContain('loadEnv');
        expect(vite).not.toContain("host: '0.0.0.0'");
        const aiBase = await read('services/ai/aiBase.ts');
        expect(aiBase).not.toContain('process.env.GEMINI_API_KEY');
        expect(aiBase).not.toContain('&token=${');
        expect(aiBase).not.toContain('revealKeys=1');
        const aiImage = await read('services/ai/aiImage.ts');
        expect(aiImage).not.toContain('&token=${');
        const settings = await read('components/SettingsModule.tsx');
        expect(settings).not.toContain('&token=${');
    });

    test('CDN script nem töltődik oldalletöltéskor, AI-kód nem fut app-originben', async () => {
        const html = await read('index.html');
        expect(html).not.toMatch(/<script src="https:\/\//);
        expect(html).not.toContain('type="importmap"');
        const modelManager = await read('components/ModelManager.tsx');
        expect(modelManager).not.toContain('document.write(result.code');
        expect(modelManager).toContain("setAttribute('sandbox', 'allow-scripts')");
    });

    test('Electron csomag config mappát nem tartalmaz', async () => {
        const builder = JSON.parse(await read('electron-builder.json'));
        expect(builder.files).not.toContain('config/**/*');
        expect(builder.files).toContain('!config/**');
    });

    test('.gitignore fedi a kulcsos fájlokat', async () => {
        const ignore = await read('.gitignore');
        for (const pattern of ['config/', '.env', '**/ai_config.json', 'storyalive-backup*.json']) {
            expect(ignore).toContain(pattern);
        }
    });
});

describe('Python mentőscriptek nem szivárogtatnak (2026-12-17)', () => {
    test('config, .env és backup kimarad, forrásba írt kulcs redaktálódik', () => {
        const root = mkdtempSync(path.join(tmpdir(), 'sa-backup-test-'));
        mkdirSync(path.join(root, 'config'), { recursive: true });
        mkdirSync(path.join(root, 'services'), { recursive: true });
        writeFileSync(path.join(root, 'config', 'ai_config.json'), JSON.stringify({ apiKeys: { google: FAKE_GOOGLE } }));
        writeFileSync(path.join(root, '.env'), `GEMINI_API_KEY=${FAKE_GOOGLE}\n`);
        writeFileSync(path.join(root, 'storyalive-backup-2026.json'), JSON.stringify({ apiKey: FAKE_OPENROUTER }));
        writeFileSync(path.join(root, 'services', 'pelda.ts'), `export const x = "${FAKE_GOOGLE}";\n`);
        writeFileSync(path.join(root, 'package.json'), '{"name":"pelda"}');

        for (const script of ['generate_backup.py', 'generate_full_backup.py']) {
            const output = path.join(root, `out-${script}.txt`);
            const proc = Bun.spawnSync(['python3', path.join(import.meta.dir, '..', script)], {
                env: {
                    ...process.env,
                    SA_BACKUP_ROOT: root,
                    SA_BACKUP_NX_ROOT: root,
                    SA_BACKUP_OUTPUT: output,
                },
                stderr: 'pipe',
            });
            expect(proc.exitCode).toBe(0);
            const text = readFileSync(output, 'utf-8');
            expect(text).not.toContain(FAKE_GOOGLE);
            expect(text).not.toContain(FAKE_OPENROUTER);
            expect(text).toContain('pelda.ts');
        }
    });
});

describe('szerver végpontok kulcsvédelme (2026-12-17)', () => {
    const PORT = 3217;
    const BASE = `http://127.0.0.1:${PORT}`;
    let proc: ReturnType<typeof Bun.spawn> | null = null;
    let root = '';
    let cookie = '';

    beforeAll(async () => {
        root = mkdtempSync(path.join(tmpdir(), 'sa-server-test-'));
        mkdirSync(path.join(root, 'dist'), { recursive: true });
        mkdirSync(path.join(root, 'config', 'projects'), { recursive: true });
        mkdirSync(path.join(root, 'services'), { recursive: true });
        writeFileSync(path.join(root, 'dist', 'index.html'), '<html>ok</html>');
        writeFileSync(path.join(root, 'config', 'ai_config.json'), JSON.stringify({
            apiKeys: { google: FAKE_GENERIC },
            providerSettings: { googleApiKey: FAKE_GENERIC, uiLanguage: 'hu' },
        }));
        writeFileSync(path.join(root, '.env'), `GEMINI_API_KEY=${FAKE_GOOGLE}\n`);
        writeFileSync(path.join(root, 'storyalive-backup-2026.json'), JSON.stringify({ apiKey: FAKE_OPENROUTER }));
        writeFileSync(path.join(root, 'services', 'pelda.ts'), `export const x = "${FAKE_GOOGLE}";\n`);
        writeFileSync(path.join(root, 'package.json'), '{"name":"pelda"}');

        proc = Bun.spawn(['bun', 'server.ts'], {
            cwd: path.join(import.meta.dir, '..'),
            env: {
                ...process.env,
                PORT: String(PORT),
                STORYALIVE_ROOT_DIR: root,
                STORYALIVE_DATA_DIR: root,
                STORYALIVE_DIST_DIR: path.join(root, 'dist'),
            },
            stdout: 'pipe',
            stderr: 'pipe',
        });
        for (let i = 0; i < 50; i++) {
            try {
                const res = await fetch(`${BASE}/api/desktop-health`);
                if (res.ok) break;
            } catch { /* még indul */ }
            await Bun.sleep(200);
        }
        const doc = await fetch(`${BASE}/`);
        cookie = (doc.headers.get('set-cookie') || '').split(';')[0];
        expect(cookie).toContain('sa_session=');
    }, 30000);

    afterAll(() => {
        try { proc?.kill(); } catch { /* már leállt */ }
    });

    test('session nélkül az API zárt, rossz Host elutasítva', async () => {
        expect((await fetch(`${BASE}/api/load-ai-config`)).status).toBe(401);
        const evil = await fetch(`${BASE}/api/load-ai-config`, {
            headers: { cookie, host: 'evil.example' },
        });
        expect(evil.status).toBe(403);
    });

    test('load-ai-config alapból maszkol, providerSettings kulcsmezőt nem ad vissza', async () => {
        const res = await fetch(`${BASE}/api/load-ai-config`, { headers: { cookie } });
        const body = await res.json() as any;
        expect(body.data.apiKeys.google).toBe('••••7890');
        expect(body.data.providerSettings.googleApiKey).toBeUndefined();
        expect(JSON.stringify(body)).not.toContain(FAKE_GENERIC);
    });

    test('teljes kulcs csak loopback reveal-fejléccel jön vissza (helyi kulcstár megmarad)', async () => {
        const res = await fetch(`${BASE}/api/load-ai-config`, {
            headers: { cookie, 'x-sa-reveal-keys': '1' },
        });
        const body = await res.json() as any;
        expect(body.data.apiKeys.google).toBe(FAKE_GENERIC);
    });

    test('maszkolt kulcs mentése nem írja felül a valódi kulcsot', async () => {
        const save = await fetch(`${BASE}/api/save-ai-config`, {
            method: 'POST',
            headers: { cookie, 'content-type': 'application/json' },
            body: JSON.stringify({
                providerSettings: { uiLanguage: 'hu' },
                apiKeys: { google: '••••7890', mistral: 'FAKEMISTRALKEY123456' },
            }),
        });
        expect(save.ok).toBe(true);
        const stored = JSON.parse(readFileSync(path.join(root, 'config', 'ai_config.json'), 'utf-8'));
        expect(stored.apiKeys.google).toBe(FAKE_GENERIC);
        expect(stored.apiKeys.mistral).toBe('FAKEMISTRALKEY123456');
    });

    test('config statikusan nem tölthető le', async () => {
        const res = await fetch(`${BASE}/config/ai_config.json`, { headers: { cookie } });
        expect(res.status).toBe(404);
        expect(await res.text()).not.toContain(FAKE_GENERIC);
    });

    test('ZIP és TXT export nem tartalmaz kulcsot, configot, .env-et, backupot', async () => {
        const zipRes = await fetch(`${BASE}/api/export-zip`, { headers: { cookie } });
        expect(zipRes.ok).toBe(true);
        const zipText = Buffer.from(await zipRes.arrayBuffer()).toString('latin1');
        expect(zipText).not.toContain(FAKE_GENERIC);
        expect(zipText).not.toContain(FAKE_GOOGLE);
        expect(zipText).not.toContain(FAKE_OPENROUTER);
        expect(zipText).not.toContain('ai_config.json');
        expect(zipText).toContain('pelda.ts');

        const txtRes = await fetch(`${BASE}/api/export-txt`, { headers: { cookie } });
        const txt = await txtRes.text();
        expect(txt).not.toContain(FAKE_GENERIC);
        expect(txt).not.toContain(FAKE_GOOGLE);
        expect(txt).not.toContain(FAKE_OPENROUTER);
    });

    test('config fájl jogosultsága szűk (POSIX)', () => {
        if (process.platform === 'win32') return;
        const { statSync } = require('node:fs');
        const mode = statSync(path.join(root, 'config', 'ai_config.json')).mode & 0o777;
        expect(mode & 0o077).toBe(0);
        expect(existsSync(path.join(root, 'config', 'ai_config.json'))).toBe(true);
    });
});
