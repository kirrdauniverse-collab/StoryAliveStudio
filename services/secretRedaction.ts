/**
 * services/secretRedaction.ts
 *
 * Központi kulcs-redaktálás és érzékeny-útvonal felismerés (2026-12-17,
 * kulcsszivárgási kör). Cél: API-kulcs soha ne kerüljön naplóba,
 * hibaüzenetbe, forrás-exportba (ZIP/TXT) vagy mentőfájlba véletlenül.
 *
 * A modul szándékosan függőségmentes és környezetfüggetlen (böngésző,
 * Node szerver és bun teszt egyaránt használja). A Python mentőscriptek
 * ugyanezt a mintakészletet tükrözik — módosításkor ott is frissíteni kell.
 */

export const REDACTED = '[API-KULCS ELREJTVE]';

/** Ismert szolgáltatói kulcsformátumok. */
const KEY_PATTERNS: RegExp[] = [
    // Google API kulcs
    /AIza[0-9A-Za-z_-]{30,}/g,
    // OpenRouter / Anthropic / OpenAI stílusú kulcsok
    /sk-or-v1-[A-Za-z0-9]{20,}/g,
    /sk-ant-[A-Za-z0-9_-]{20,}/g,
    /sk-(?:proj-)?[A-Za-z0-9_-]{20,}/g,
    // GitHub tokenek
    /(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}/g,
    /github_pat_[A-Za-z0-9_]{20,}/g,
    // AWS access key id
    /AKIA[0-9A-Z]{16}/g,
    // Slack token
    /xox[baprs]-[A-Za-z0-9-]{10,}/g,
    // Hugging Face token
    /hf_[A-Za-z0-9]{20,}/g,
    // JWT
    /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g,
];

/** Kulcsot hordozó URL query paraméterek értéke. */
const QUERY_SECRET = /([?&](?:key|api_key|apikey|api-key|token|auth|access_token|password|secret)=)[^&\s"'<>]+/gi;
/** Authorization / x-goog-api-key / x-api-key fejlécek értéke szövegben. */
const HEADER_SECRET = /((?:authorization|x-goog-api-key|x-api-key|api-key)\s*[:=]\s*(?:bearer\s+)?)[^\s"',;<>}]+/gi;
/** JSON/objektum mezők kulcsértékkel: "apiKey": "...", 'googleApiKey': '...' stb. */
const FIELD_SECRET = /((?:"|')?(?:[A-Za-z0-9_]*?(?:api[_-]?key|apikey|access[_-]?token|auth[_-]?token|secret|password|passwd|huggingFaceToken|localLLMApiKey))(?:"|')?\s*[:=]\s*(?:"|'))[^"'\s]{8,}((?:"|'))/gi;
/** PEM privát kulcs blokk. */
const PEM_BLOCK = /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----[\s\S]*?-----END (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g;

/**
 * Szövegből minden felismerhető kulcsértéket kivesz. Maszkolt alakot
 * (••••ab12) nem bánt, a diagnosztikához szükséges szolgáltató/mezőnév
 * megmarad.
 */
export function redactSecrets(text: unknown): string {
    let out = typeof text === 'string' ? text : String(text ?? '');
    if (!out) return out;
    out = out.replace(PEM_BLOCK, REDACTED);
    out = out.replace(QUERY_SECRET, `$1${REDACTED}`);
    out = out.replace(HEADER_SECRET, `$1${REDACTED}`);
    out = out.replace(FIELD_SECRET, `$1${REDACTED}$2`);
    for (const pattern of KEY_PATTERNS) {
        out = out.replace(pattern, REDACTED);
    }
    return out;
}

/** Igaz, ha a szöveg felismerhető kulcsmintát tartalmaz. */
export function containsSecretPattern(text: string): boolean {
    return redactSecrets(text) !== text;
}

/** Maszkolt kulcsalak (szerverről visszaadott ••••ab12) felismerése. */
export function isMaskedKeyValue(value: unknown): boolean {
    return typeof value === 'string' && /^•{2,}/.test(value.trim());
}

/**
 * Érzékeny fájl/mappa felismerése exporthoz (ZIP/TXT/mentés/installer).
 * A relPath perjellel elválasztott, projektgyökérhez viszonyított út.
 * Igaz esetén a fájl SEMMILYEN forrás-exportba nem kerülhet be.
 */
const SENSITIVE_DIR_NAMES = new Set([
    'config', '.git', 'node_modules', 'dist', '.next', 'installer-output',
    '.assets_prev', 'tool-results', 'testfiles', 'backup_restore',
    'temp_docx', '_archive', '.vs', '.agent', '.kilo', '.kilocode',
    '.superdesign', 'migrated_prompt_history',
]);

export function isSensitiveExportPath(relPath: string): boolean {
    const normalized = String(relPath || '').replace(/\\/g, '/').replace(/^\.\//, '');
    if (!normalized) return true;
    const parts = normalized.split('/').filter(Boolean);
    const base = (parts[parts.length - 1] || '').toLowerCase();
    for (const part of parts.slice(0, -1)) {
        const dir = part.toLowerCase();
        if (SENSITIVE_DIR_NAMES.has(dir)) return true;
        if (dir.startsWith('backup_') || dir.startsWith('backup-')) return true;
        if (dir.startsWith('.') && dir !== '.github') return true;
    }
    if (base === '.env' || base.startsWith('.env.')) return true;
    if (base === 'ai_config.json' || /^ai_config.*\.json$/.test(base)) return true;
    if (/^(credentials|secrets?)(\.|$)/.test(base)) return true;
    if (/\.(pem|key|p12|pfx|keystore|log|story)$/.test(base)) return true;
    if (/^id_(rsa|ed25519|ecdsa|dsa)/.test(base)) return true;
    // A felhasználó saját mentései kulcsokat tartalmazhatnak — forrás-
    // exportba soha nem kerülhetnek, még ha a projektmappában fekszenek is.
    if (/backup/.test(base) && /\.(json|txt|zip)$/.test(base)) return true;
    if (/^storyalive.*\.(json|txt|zip)$/.test(base) && /(backup|mentes|export)/.test(base)) return true;
    if (/\.tmp(\.|$)/.test(base) || base.endsWith('~') || base.endsWith('.bak')) return true;
    return false;
}

/** ProviderSettings kulcsmezői, amelyek exportba/szerverre nyíltan nem mehetnek. */
export const PROVIDER_SETTINGS_KEY_FIELDS = [
    'googleApiKey', 'openaiApiKey', 'deepseekApiKey', 'grokApiKey',
    'mistralApiKey', 'qwenApiKey', 'glmApiKey', 'kimiApiKey', 'ernieApiKey',
    'togetherApiKey', 'puterApiKey', 'openRouterApiKey', 'huggingFaceToken',
    'localLLMApiKey',
] as const;
