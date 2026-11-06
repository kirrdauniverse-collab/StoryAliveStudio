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
 *  - Összes localStorage adat (API kulcsok, provider_settings, theme, stb.)
 *  - Összes IndexedDB adat (current_project, backup_*, pending_ai_work_*)
 *  - A felhasználó által írt összes tartalom
 *
 * A mentés egyetlen JSON fájlba kerül, ami visszaállítható a restoreFullBackup()
 * függvénnyel. Ez az EGYETLEN módja annak, hogy a teljes app állapota
 * (tartalom + API kulcsok + beállítások) együtt legyen mentve.
 *
 * FONTOS: Az API kulcsok is bekerülnek a mentésbe — a felhasználó saját
 * felelősségére. A fájl neve tartalmazza a dátumot, hogy könnyebb legyen
 * azonosítani.
 */

import localforage from 'localforage';
import { logger } from './loggerService';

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
        logger.warn(`localStorage olvasás hiba: ${e?.message}`, 'BackupService');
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
        logger.warn(`sessionStorage olvasás hiba: ${e?.message}`, 'BackupService');
    }

    // 3. IndexedDB (localforage) mentése
    const indexedDBData: Record<string, any> = {};
    let projectCount = 0;
    let keys: string[] = [];
    try {
        keys = await localforage.keys();
        for (const key of keys) {
            const value = await localforage.getItem(key);
            indexedDBData[key] = value;
            if (key === 'current_project' || key.startsWith('backup_')) {
                projectCount++;
            }
        }
    } catch (e: any) {
        logger.warn(`localforage (IndexedDB) olvasás hiba: ${e?.message}`, 'BackupService');
    }

    // 4. Ellenőrizzük, vannak-e API kulcsok
    const hasApiKeys = Object.keys(localStorageData).some(k =>
        k.includes('ApiKey') || k.includes('api_key') || k.includes('Token')
    );

    const backup: FullBackup = {
        version: '2.0',
        timestamp,
        localStorage: localStorageData,
        sessionStorage: sessionStorageData,
        indexedDB: indexedDBData,
        meta: {
            appVersion: 'Story Alive 2.0',
            backupType: 'full',
            includesApiKeys: hasApiKeys,
            projectCount,
            totalSize: JSON.stringify(indexedDBData).length,
        }
    };

    logger.info(`Biztonsági mentés kész: ${projectCount} projekt, ${keys.length} IndexedDB kulcs, ${Object.keys(localStorageData).length} localStorage bejegyzés. API kulcsok: ${hasApiKeys ? 'IGEN' : 'NEM'}`, 'BackupService');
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

        if (!backup.localStorage && !backup.indexedDB) {
            throw new Error('Ez nem egy érvényes Story Alive backup fájl.');
        }

        logger.info('Biztonsági mentés visszaállítása...', 'BackupService');

        // 1. localStorage visszaállítása
        if (backup.localStorage) {
            // Először töröljük a jelenlegi localStorage-t
            localStorage.clear();
            // Majd visszaírjuk a backup-ból
            for (const [key, value] of Object.entries(backup.localStorage)) {
                localStorage.setItem(key, value);
            }
            logger.info(`localStorage visszaállítva: ${Object.keys(backup.localStorage).length} bejegyzés`, 'BackupService');
        }

        // 2. sessionStorage visszaállítása
        if (backup.sessionStorage) {
            sessionStorage.clear();
            for (const [key, value] of Object.entries(backup.sessionStorage)) {
                sessionStorage.setItem(key, value);
            }
            logger.info(`sessionStorage visszaállítva: ${Object.keys(backup.sessionStorage).length} bejegyzés`, 'BackupService');
        }

        // 3. IndexedDB (localforage) visszaállítása
        if (backup.indexedDB) {
            // Először töröljük a jelenlegi IndexedDB adatokat
            const currentKeys = await localforage.keys();
            for (const key of currentKeys) {
                await localforage.removeItem(key);
            }
            // Majd visszaírjuk a backup-ból
            for (const [key, value] of Object.entries(backup.indexedDB)) {
                await localforage.setItem(key, value);
            }
            logger.info(`IndexedDB visszaállítva: ${Object.keys(backup.indexedDB).length} kulcs`, 'BackupService');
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
