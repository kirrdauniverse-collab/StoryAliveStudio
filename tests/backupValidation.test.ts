import { describe, expect, test } from 'bun:test';
import { readCompleteIndexedDb, validateFullBackupPayload } from '../services/backupService';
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
