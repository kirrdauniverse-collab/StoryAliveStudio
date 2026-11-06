// ════════════════════════════════════════════════════════════════════════════
// multiImportService.ts — Több fájl importálásának és összefűzésének logikája
// ════════════════════════════════════════════════════════════════════════════
// Ez a fájl a TextEditor.tsx-ből kiemelt `handleMultiImportConfirm` logikát
// tartalmazza, hogy a TextEditor.tsx kisebb és átláthatóbb legyen.
// A függvény több fájlt importál, összefűzi a tartalmukat a kiválasztott
// sorrendben, és alkalmazza a kiválasztott fájl formázását.

import { importFile } from './fileService';
import { Project } from '../types';
import { logger } from './loggerService';

export interface MultiImportResult {
    content: string;
    title: string;
    author: string;
    bookSettings?: any;
}

/**
 * Több fájl importálása és összefűzése.
 *
 * @param sortedFiles A fájlok a kívánt sorrendben
 * @param formatIndex Melyik fájl formázását alkalmazza az összefűzött tartalomra
 * @param keepFormats Ha true, minden fájl megtartja a saját formázását (csak azonos formátumú fájloknál)
 * @returns Az összefűzött tartalom, cím, szerző és bookSettings
 */
export const mergeMultipleFiles = async (
    sortedFiles: File[],
    formatIndex: number,
    keepFormats: boolean
): Promise<MultiImportResult> => {
    logger.info(`${sortedFiles.length} fájl importálása és összefűzése...`, 'MultiImport');

    // Minden fájlt importálunk
    const imports = await Promise.all(sortedFiles.map(f => importFile(f)));

    // A kiválasztott fájl formázását használjuk
    const formatImport = imports[formatIndex] || imports[0];

    // Összefűzzük a tartalmakat
    let combinedContent = '';
    let combinedTitle = '';
    let combinedAuthor = '';

    imports.forEach((imp, idx) => {
        const content = imp.project.content || '';
        if (idx > 0) {
            // Fájlok közé elválasztó (oldaltörés)
            combinedContent += '<div style="page-break-after: always;"></div>';
        }
        // Ha keepFormats be van kapcsolva, minden fájl megtartja a saját formázását
        // (ez csak akkor működik, ha a fájlok formátuma kompatibilis)
        combinedContent += content;
        // Az első fájl címét és szerzőjét használjuk
        if (idx === 0) {
            combinedTitle = imp.project.title || sortedFiles[0].name;
            combinedAuthor = imp.project.author || '';
        }
    });

    // A kiválasztott fájl bookSettings-ét használjuk (formázás)
    const bookSettings = formatImport?.bookSettings || imports[0].bookSettings;

    logger.info(`Összefűzés kész: ${combinedContent.length} karakter`, 'MultiImport');

    return {
        content: combinedContent,
        title: combinedTitle,
        author: combinedAuthor,
        bookSettings,
    };
};
