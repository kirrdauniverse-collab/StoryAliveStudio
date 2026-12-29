/**
 * services/backupService.ts
 *
 * A Story Alive teljes biztonsági mentési rendszere.
 *
 * Ez a szolgáltatás a korábban csak a rejtett watchdog overlay-ben elérhető
 * teljes mentési logikát emeli ki egy külön modulba, hogy a Settings UI-ból
 * is elérhető legyen.
 *
 * A teljes mentés tartalmazza:
 *  - A localStorage és sessionStorage nem titkos adatait (a szolgáltatói kulcsok kimaradnak)
 *  - Összes IndexedDB adat (current_project, backup_*, pending_ai_work_*)
 *  - A felhasználó által írt összes tartalom
 *
 * A mentés egyetlen JSON fájlba kerül, ami visszaállítható a restoreFullBackup()
 * függvénnyel. A helyi API-kulcsokat a mentés soha nem tartalmazza;
 * visszaállításkor a jelenlegi gépen tárolt kulcsok megmaradnak.
 */

import localforage from 'localforage';
import { logger } from './loggerService';

export async function readCompleteIndexedDb(
    storage: { keys: () => Promise<string[]>; getItem: (key: string) => Promise<any> }
): Promise<{ keys: string[]; data: Record<string, any> }> {
    const keys = await storage.keys();
    const data: Record<string, any> = {};
    for (const key of keys) data[key] = await storage.getItem(key);
    return { keys, data };
}


const isSensitiveFieldName = (key: string): boolean =>
    /api[_-]?key|token$|^token$|access.?token|refresh.?token|auth.?token|secret|credential|authorization/i.test(key);

const isPlainObject = (value: unknown): value is Record<string, any> =>
    !!value && typeof value === 'object' && !Array.isArray(value);

function stripSensitiveFields(value: any): any {
    if (Array.isArray(value)) return value.map(stripSensitiveFields);
    if (!isPlainObject(value)) return value;
    const safe: Record<string, any> = {};
    for (const [key, entry] of Object.entries(value)) {
        if (!isSensitiveFieldName(key)) safe[key] = stripSensitiveFields(entry);
    }
    return safe;
}

function extractSensitiveFields(value: any): any {
    if (Array.isArray(value)) return value.map(extractSensitiveFields);
    if (!isPlainObject(value)) return undefined;
    const secrets: Record<string, any> = {};
    for (const [key, entry] of Object.entries(value)) {
        if (isSensitiveFieldName(key)) {
            secrets[key] = entry;
        } else {
            const nested = extractSensitiveFields(entry);
            if (hasSensitiveFields(nested)) secrets[key] = nested;
        }
    }
    return secrets;
}

function hasSensitiveFields(value: any): boolean {
    if (Array.isArray(value)) return value.some(hasSensitiveFields);
    return isPlainObject(value) && Object.keys(value).length > 0;
}

/** Removes credential-shaped fields from browser storage before export. */
export function sanitizeStorageForBackup(data: Record<string, string>): Record<string, string> {
    const safe: Record<string, string> = {};
    for (const [key, value] of Object.entries(data)) {
        if (isSensitiveFieldName(key)) continue;
        try {
            const parsed = JSON.parse(value);
            if (parsed && typeof parsed === 'object') {
                safe[key] = JSON.stringify(stripSensitiveFields(parsed));
                continue;
            }
        } catch {
            if (key === 'provider_settings') continue;
        }
        safe[key] = value;
    }
    return safe;
}

/** Restores current local credentials after applying a credential-free backup. */
export function mergeSensitiveStorageValues(
    restoredData: Record<string, string>,
    currentData: Record<string, string>
): Record<string, string> {
    const merged = sanitizeStorageForBackup(restoredData);
    for (const [key, currentValue] of Object.entries(currentData)) {
        if (isSensitiveFieldName(key)) {
            merged[key] = currentValue;
            continue;
        }
        let currentParsed: any;
        try { currentParsed = JSON.parse(currentValue); } catch { continue; }
        const secrets = extractSensitiveFields(currentParsed);
        if (!hasSensitiveFields(secrets)) continue;
        let restoredParsed: any;
        try { restoredParsed = JSON.parse(merged[key] || '{}'); } catch { restoredParsed = {}; }
        merged[key] = JSON.stringify(mergeSensitiveFields(restoredParsed, secrets));
    }
    return merged;
}

function mergeSensitiveFields(target: any, secrets: any): any {
    if (Array.isArray(secrets)) {
        const base = Array.isArray(target) ? target : [];
        return secrets.map((entry, index) => hasSensitiveFields(entry)
            ? mergeSensitiveFields(base[index], entry)
            : base[index]);
    }
    if (!isPlainObject(secrets)) return target;
    const result: Record<string, any> = isPlainObject(target) ? { ...target } : {};
    for (const [key, value] of Object.entries(secrets)) {
        result[key] = isSensitiveFieldName(key)
            ? value
            : mergeSensitiveFields(result[key], value);
    }
    return result;
}

export function validateFullBackupPayload(value: unknown): {
    localStorageData: Record<string, string>;
    sessionStorageData: Record<string, string>;
    indexedDBData: Record<string, any>;
} {
    if (!isPlainObject(value)) throw new Error('Ez nem egy érvényes Story Alive backup fájl.');
    const localStorageData = value.localStorage;
    const sessionStorageData = value.sessionStorage;
    const indexedDBData = value.indexedDB;
    const meta = value.meta;
    if (!isPlainObject(localStorageData) || !isPlainObject(sessionStorageData) ||
        !isPlainObject(indexedDBData) || !isPlainObject(meta) || meta.backupType !== 'full') {
        throw new Error('A biztonsági mentés hiányos: valamelyik tároló vagy a metaadat hiányzik.');
    }
    const keys = Object.keys(indexedDBData);
    if (keys.length === 0) throw new Error('A biztonsági mentés IndexedDB része üres. A visszaállítás megszakadt; a jelenlegi projektek érintetlenek maradnak.');
    if (typeof meta.indexedDBKeyCount === 'number' && meta.indexedDBKeyCount !== keys.length) {
        throw new Error('A biztonsági mentés hiányos: az IndexedDB rekordok száma nem egyezik a metaadattal.');
    }
    if (typeof meta.totalSize === 'number' && meta.totalSize !== JSON.stringify(indexedDBData).length) {
        throw new Error('A biztonsági mentés sérült vagy csonka: az IndexedDB mérete nem egyezik a metaadattal.');
    }
    for (const [key, entry] of Object.entries(localStorageData)) {
        if (typeof entry !== 'string') throw new Error(`Érvénytelen backup: localStorage["${key}"] nem szöveg.`);
    }
    for (const [key, entry] of Object.entries(sessionStorageData)) {
        if (typeof entry !== 'string') throw new Error(`Érvénytelen backup: sessionStorage["${key}"] nem szöveg.`);
    }
    return {
        localStorageData: sanitizeStorageForBackup(localStorageData),
        sessionStorageData: sanitizeStorageForBackup(sessionStorageData),
        indexedDBData
    };
}

export interface FullBackup {
    version: string;
    timestamp: string;
    localStorage: Record<string, string>;
    sessionStorage: Record<string, string>;
    indexedDB: Record<string, any>;
    meta: {
        appVersion: string;
        backupType: 'full';
        includesApiKeys: boolean;
        projectCount: number;
        totalSize: number;
        indexedDBKeyCount?: number;
    };
}

/**
 * Létrehoz egy teljes biztonsági mentést a böngésző összes adatából.
 *
 * @returns A backup objektum, ami tartalmazza a localStorage-t és az IndexedDB-t is.
 */
export async function createFullBackup(): Promise<FullBackup> {
    const timestamp = new Date().toISOString();
    logger.info('Teljes biztonsági mentés készítése...', 'BackupService');

    // 1. localStorage mentése
    const localStorageData: Record<string, string> = {};
    try {
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key) {
                localStorageData[key] = localStorage.getItem(key) || '';
            }
        }
    } catch (e: any) {
        logger.error(`Teljes backup megszakítva: localStorage olvasás sikertelen: ${e?.message}`, 'BackupService');
        throw new Error(`A teljes biztonsági mentés nem készült el: localStorage olvasási hiba. ${e?.message || ''}`);
    }

    // 2. sessionStorage mentése
    const sessionStorageData: Record<string, string> = {};
    try {
        for (let i = 0; i < sessionStorage.length; i++) {
            const key = sessionStorage.key(i);
            if (key) {
                sessionStorageData[key] = sessionStorage.getItem(key) || '';
            }
        }
    } catch (e: any) {
        logger.error(`Teljes backup megszakítva: sessionStorage olvasás sikertelen: ${e?.message}`, 'BackupService');
        throw new Error(`A teljes biztonsági mentés nem készült el: sessionStorage olvasási hiba. ${e?.message || ''}`);
    }

    // 3. IndexedDB (localforage) mentése
    const indexedDBData: Record<string, any> = {};
    let projectCount = 0;
    let keys: string[] = [];
    try {
        const snapshot = await readCompleteIndexedDb(localforage);
        keys = snapshot.keys;
        Object.assign(indexedDBData, snapshot.data);
        for (const key of keys) {
            if (key === 'current_project' || key.startsWith('backup_')) projectCount++;
        }
    } catch (e: any) {
        logger.error(`Teljes backup megszakítva: IndexedDB olvasás sikertelen: ${e?.message}`, 'BackupService');
        throw new Error(`A teljes biztonsági mentés nem készült el: IndexedDB olvasási hiba. ${e?.message || ''}`);
    }

    // 4. A titkos mezőket a letöltött backupból is kizárjuk.
    const safeLocalStorageData = sanitizeStorageForBackup(localStorageData);
    const safeSessionStorageData = sanitizeStorageForBackup(sessionStorageData);

    const backup: FullBackup = {
        version: '2.0',
        timestamp,
        localStorage: safeLocalStorageData,
        sessionStorage: safeSessionStorageData,
        indexedDB: indexedDBData,
        meta: {
            appVersion: 'Story Alive 2.0',
            backupType: 'full',
            includesApiKeys: false,
            projectCount,
            totalSize: JSON.stringify(indexedDBData).length,
            indexedDBKeyCount: keys.length,
        }
    };

    logger.info(`Biztonsági mentés kész: ${projectCount} projekt, ${keys.length} IndexedDB kulcs, ${Object.keys(safeLocalStorageData).length} localStorage bejegyzés. API kulcsok: NEM (kizárva)`, 'BackupService');
    return backup;
}

/**
 * Letölti a teljes biztonsági mentést egy JSON fájlként.
 *
 * @param filename Opcionális fájlnév (alapértelmezett: storyalive-backup-YYYY-MM-DD-HH-MM-SS.json)
 */
export async function downloadFullBackup(filename?: string): Promise<void> {
    try {
        const backup = await createFullBackup();
        const json = JSON.stringify(backup, null, 2);
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);

        const dateStr = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
        const fname = filename || `storyalive-backup-${dateStr}.json`;

        const a = document.createElement('a');
        a.href = url;
        a.download = fname;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);

        logger.info(`Biztonsági mentés letöltve: ${fname}`, 'BackupService');
    } catch (e: any) {
        logger.error(`Biztonsági mentés hiba: ${e?.message}`, 'BackupService');
        alert('Biztonsági mentés sikertelen: ' + (e?.message || 'Ismeretlen hiba'));
        throw e;
    }
}

/**
 * Visszaállít egy teljes biztonsági mentést egy JSON fájlból.
 *
 * FIGYELEM: Ez a művelet FELÜLÍRJA az összes jelenlegi adatot!
 * A felhasználónak meg kell erősítenie a műveletet.
 *
 * @param file A backup JSON fájl
 * @returns true ha sikeres volt a visszaállítás
 */
export async function restoreFullBackup(file: File): Promise<boolean> {
    try {
        const text = await file.text();
        const backup = JSON.parse(text) as FullBackup;

        // A teljes tárolókészletet és a metaadatban rögzített méretet még
        // bármilyen törlés előtt validáljuk. Üres/csonka IndexedDB nem
        // állítható vissza, így nem törölheti a helyi projektek adatbázisát.
        const { localStorageData, sessionStorageData, indexedDBData } = validateFullBackupPayload(backup);

        // Másolat (snapshot) a jelenlegi állapotról — rollbackhez és a helyi
        // API-kulcsok megőrzéséhez, amelyek nem részei a backup fájlnak.
        const snapshot = {
            localStorage: {} as Record<string, string>,
            sessionStorage: {} as Record<string, string>,
            indexedDB: {} as Record<string, any>,
        };
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key) snapshot.localStorage[key] = localStorage.getItem(key) || '';
        }
        for (let i = 0; i < sessionStorage.length; i++) {
            const key = sessionStorage.key(i);
            if (key) snapshot.sessionStorage[key] = sessionStorage.getItem(key) || '';
        }
        const currentKeys = await localforage.keys();
        for (const key of currentKeys) {
            snapshot.indexedDB[key] = await localforage.getItem(key);
        }

        const rollback = async () => {
            logger.warn('Visszaállítás félbeszakadt — a korábbi állapot helyreállítása...', 'BackupService');
            try {
                localStorage.clear();
                for (const [key, value] of Object.entries(snapshot.localStorage)) {
                    localStorage.setItem(key, value);
                }
                sessionStorage.clear();
                for (const [key, value] of Object.entries(snapshot.sessionStorage)) {
                    sessionStorage.setItem(key, value);
                }
                const keysNow = await localforage.keys();
                for (const key of keysNow) {
                    await localforage.removeItem(key);
                }
                for (const [key, value] of Object.entries(snapshot.indexedDB)) {
                    await localforage.setItem(key, value);
                }
                logger.info('A korábbi állapot helyreállítva.', 'BackupService');
            } catch (rollbackError: any) {
                logger.error(`A helyreállítás (rollback) is sikertelen: ${rollbackError?.message}`, 'BackupService');
            }
        };

        logger.info('Biztonsági mentés visszaállítása...', 'BackupService');

        try {
            // 1. localStorage visszaállítása; a jelenlegi gép API-kulcsai megmaradnak.
            const restoredLocalStorage = mergeSensitiveStorageValues(localStorageData, snapshot.localStorage);
            localStorage.clear();
            for (const [key, value] of Object.entries(restoredLocalStorage)) {
                localStorage.setItem(key, value);
            }
            logger.info(`localStorage visszaállítva: ${Object.keys(restoredLocalStorage).length} bejegyzés; helyi kulcsok megőrizve`, 'BackupService');

            // 2. sessionStorage visszaállítása, titkos helyi értékek megőrzésével.
            const restoredSessionStorage = mergeSensitiveStorageValues(sessionStorageData, snapshot.sessionStorage);
            sessionStorage.clear();
            for (const [key, value] of Object.entries(restoredSessionStorage)) {
                sessionStorage.setItem(key, value);
            }
            logger.info(`sessionStorage visszaállítva: ${Object.keys(restoredSessionStorage).length} bejegyzés`, 'BackupService');

            // 3. IndexedDB (localforage) visszaállítása
            for (const key of currentKeys) {
                await localforage.removeItem(key);
            }
            for (const [key, value] of Object.entries(indexedDBData)) {
                await localforage.setItem(key, value);
            }
            logger.info(`IndexedDB visszaállítva: ${Object.keys(indexedDBData).length} kulcs`, 'BackupService');
        } catch (applyError) {
            await rollback();
            throw applyError;
        }

        logger.info('Biztonsági mentés visszaállítása befejeződött. Oldal újratöltése...', 'BackupService');

        // Oldal újratöltése, hogy a React state frissüljön
        setTimeout(() => {
            window.location.reload();
        }, 1000);

        return true;
    } catch (e: any) {
        logger.error(`Biztonsági mentés visszaállítása sikertelen: ${e.message}`, 'BackupService');
        throw e;
    }
}

/**
 * Visszaadja a backup metaadatait egy fájl betöltése nélkül.
 * Csak a fájl első néhány KB-ját olvassa, hogy ne terhelje a memóriát.
 */
export async function getBackupMetadata(file: File): Promise<FullBackup['meta'] | null> {
    try {
        const text = await file.text();
        const backup = JSON.parse(text) as FullBackup;
        return backup.meta || null;
    } catch {
        return null;
    }
}
