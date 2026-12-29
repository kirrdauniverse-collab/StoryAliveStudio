import { describe, expect, test } from 'bun:test';
import { mergeSensitiveStorageValues, readCompleteIndexedDb, sanitizeStorageForBackup, validateFullBackupPayload } from '../services/backupService';
const makeBackup = (indexedDB: Record<string, any> = { current_project: { id: 'p1' } }) => ({
    version: '2.0',
    timestamp: new Date(0).toISOString(),
    localStorage: { theme: 'dark' },
    sessionStorage: {},
    indexedDB,
    meta: {
        appVersion: 'Story Alive 2.0',
        backupType: 'full',
        includesApiKeys: false,
        projectCount: Object.keys(indexedDB).filter(key => key === 'current_project' || key.startsWith('backup_')).length,
        totalSize: JSON.stringify(indexedDB).length,
        indexedDBKeyCount: Object.keys(indexedDB).length
    }
});
describe('full backup validation', () => {
    test('accepts a complete backup payload', () => {
        expect(validateFullBackupPayload(makeBackup()).indexedDBData.current_project.id).toBe('p1');
    });
    test('excludes direct and nested API secrets from backup storage', () => {
        const safe = sanitizeStorageForBackup({
            theme: 'dark',
            api_key_mistral: 'do-not-export',
            provider_settings: JSON.stringify({
                uiLanguage: 'hu',
                mistralApiKey: 'do-not-export',
                localLLMApiKey: 'do-not-export',
                customProviders: [{ id: 'x', apiKey: 'do-not-export', name: 'Local' }]
            })
        });
        expect(safe.api_key_mistral).toBeUndefined();
        const settings = JSON.parse(safe.provider_settings);
        expect(settings.uiLanguage).toBe('hu');
        expect(settings.mistralApiKey).toBeUndefined();
        expect(settings.localLLMApiKey).toBeUndefined();
        expect(settings.customProviders[0].apiKey).toBeUndefined();
        expect(settings.customProviders[0].name).toBe('Local');
    });
    test('legacy backups are sanitized during validation and current local keys survive restore merge', () => {
        const backup: any = makeBackup();
        backup.localStorage = {
            theme: 'light',
            api_key_openrouter: 'old-backup-secret',
            provider_settings: JSON.stringify({ uiLanguage: 'en', openRouterApiKey: 'old-backup-secret' })
        };
        const validated = validateFullBackupPayload(backup);
        expect(validated.localStorageData.api_key_openrouter).toBeUndefined();
        expect(JSON.parse(validated.localStorageData.provider_settings).openRouterApiKey).toBeUndefined();
        const merged = mergeSensitiveStorageValues(validated.localStorageData, {
            api_key_openrouter: 'current-local-secret',
            provider_settings: JSON.stringify({ uiLanguage: 'hu', openRouterApiKey: 'current-local-secret' })
        });
        expect(merged.api_key_openrouter).toBe('current-local-secret');
        expect(JSON.parse(merged.provider_settings).uiLanguage).toBe('en');
        expect(JSON.parse(merged.provider_settings).openRouterApiKey).toBe('current-local-secret');
    });
    test('rejects empty IndexedDB before restore can delete local data', () => {
        expect(() => validateFullBackupPayload(makeBackup({}))).toThrow('IndexedDB része üres');
    });
    test('rejects a truncated IndexedDB record set', () => {
        const backup = makeBackup();
        backup.meta.indexedDBKeyCount = 2;
        expect(() => validateFullBackupPayload(backup)).toThrow('rekordok száma');
    });
    test('rejects a backup whose IndexedDB size metadata no longer matches', () => {
        const backup = makeBackup();
        backup.meta.totalSize += 1;
        expect(() => validateFullBackupPayload(backup)).toThrow('sérült vagy csonka');
    });
    test('an IndexedDB read error rejects the entire snapshot, never returns partial data', async () => {
        await expect(readCompleteIndexedDb({
            keys: async () => ['current_project', 'backup_1'],
            getItem: async (key: string) => {
                if (key === 'backup_1') throw new Error('simulated read failure');
                return { id: 'p1' };
            }
        })).rejects.toThrow('simulated read failure');
    });
});
