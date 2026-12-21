import * as docx from 'docx';
import mammoth from 'mammoth';
import JSZip from 'jszip';
import { Project, AIFixSuggestion, BookConfiguration } from '../types';
import { stripHtml } from './geminiService';
import { cleanContentForExport } from '../components/editor/ContentSanitizer';
import { sanitizeEditorHtml, stripSuggestionMarkers } from '../components/editor/HtmlSanitizer';
import { logger } from './loggerService';
// M14: új import-formátumok (RTF richtext, ODT, EPUB, régi .doc/.wps)
import { rtfToHtml, looksLikeRtf } from './import/rtfParser';
import { importOdt } from './import/odtImport';
import { importEpub } from './import/epubImport';
import { sniffLegacyFormat, extractTextFromBinaryDoc, convertViaServer } from './import/legacyDocImport';

// Hozzáadjuk a pdf.js globális típusát a window-hoz
declare global {
    interface Window {
        pdfjsLib: any;
        showSaveFilePicker?: (options?: any) => Promise<any>;
    }
}

// ────────────────────────────────────────────────────────────────────────
// M2 BETÖLTÉSI ROBOSZTUSÍTÁS (2026-11-09): A pdf.js (cdnjs.cloudflare.com)
// mostantól ASYNC <script>-tel töltődik (lásd index.html), ezért egy PDF-import
// kezdetekor még NEM biztos, hogy jelen van. Ez a segédfüggvény 100ms-onként
// ellenőrzi a globált (alap: max 15mp), és a worker forrását is beállítja,
// ha még nem történt meg (az index.html-beli inline próbálkozás mellett).
// ────────────────────────────────────────────────────────────────────────
const waitForPdfJs = (timeoutMs = 15000): Promise<any | null> => {
    return new Promise((resolve) => {
        const started = Date.now();
        const poll = () => {
            if (window.pdfjsLib) {
                // Biztosítjuk a worker beállítást (ha az index.html-beli timer
                // még nem futott le — idempotens, újra beállítás ártalmatlan)
                try {
                    if (!window.pdfjsLib.GlobalWorkerOptions.workerSrc) {
                        window.pdfjsLib.GlobalWorkerOptions.workerSrc =
                            'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.11.338/pdf.worker.min.js';
                    }
                } catch (e) { /* worker beállítási hiba nem halálos */ }
                resolve(window.pdfjsLib);
                return;
            }
            if (Date.now() - started > timeoutMs) {
                resolve(null);
                return;
            }
            setTimeout(poll, 100);
        };
        poll();
    });
};

/**
 * Modern mentési funkció, ami "megfordítja" a betöltést.
 * Visszajelzést ad a folyamat minden lépéséről.
 */
export const saveFile = async (blob: Blob, suggestedName: string, description: string = 'Fájl'): Promise<any> => {
    const sizeKB = (blob.size / 1024).toFixed(2);
    logger.info(`💾 MENTÉSI FOLYAMAT INDÍTÁSA: '${suggestedName}'`, 'FileIO');
    logger.debug(`Részletek: Típus=${blob.type}, Méret=${sizeKB} KB, Leírás=${description}`, 'FileIO');

    // 1. Próbáljuk meg a Modern API-t (Chrome, Edge, Opera)
    // Iframe-ben a showSaveFilePicker tiltott, ezért ott csak a fallback működik.
    const isIframe = window.self !== window.top;
    if (!isIframe && typeof window.showSaveFilePicker === 'function') {
        try {
            logger.debug("Modern Fájlrendszer API (FileSystemAccess) észlelése...", 'FileIO');
            
            const options = {
                suggestedName: suggestedName,
                types: [{
                    description: description,
                    accept: { [blob.type]: ['.' + suggestedName.split('.').pop()] },
                }],
            };

            logger.info("Mentési ablak megnyitása (Várakozás a felhasználóra)...", 'FileIO');
            const fileHandle = await window.showSaveFilePicker(options);
            
            logger.info(`Hely kiválasztva: ${fileHandle.name}. Írás indítása stream-be...`, 'FileIO');
            const writable = await fileHandle.createWritable();
            await writable.write(blob);
            await writable.close();
            
            logger.info(`✅ SIKERES MENTÉS: ${fileHandle.name} írása befejeződött.`, 'FileIO');
            return fileHandle;
        } catch (err: any) {
            if (err.name === 'AbortError') {
                logger.warn("A felhasználó megszakította a mentést (Mégse gomb).", 'FileIO');
                return null; // Nem hiba, csak megszakítás
            }
            logger.error(`Hiba a modern mentésnél: ${err.message}. Visszatérés a hagyományos módszerhez.`, 'FileIO');
            // Ha hiba van (pl. nem támogatott környezet), lemegyünk a fallbackre
        }
    }

    // 2. Hagyományos Fallback (Firefox, Safari, Mobil)
    logger.info("Hagyományos (Letöltés) módszer alkalmazása...", 'FileIO');
    try {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = suggestedName;
        a.style.display = 'none';
        document.body.appendChild(a);
        
        logger.debug("DOM elem létrehozva, klikk esemény szimulálása...", 'FileIO');
        a.click();
        
        setTimeout(() => {
            // M19-javítás: a takarítás (elem eltávolítás) hibája NEM szabad,
            // hogy eldobja a MENTÉST — pl. tesztkörnyezetben a jsdom
            // dokumentum változhat a 1000 ms alatt, és a removeChild
            // "Node was not found"-ot dob (a letöltés maga már megtörtént).
            try {
                document.body.removeChild(a);
            } catch (e) { /* az elem már nem a DOM-ban van — nem gond */ }
            URL.revokeObjectURL(url);
            logger.info("✅ Letöltés elküldve a böngészőnek. Erőforrás felszabadítva.", 'FileIO');
        }, 1000);
        return { name: suggestedName, isFallback: true };
    } catch (e: any) {
        logger.error(`KRITIKUS MENTÉSI HIBA: ${e.message}`, 'FileIO');
        throw e;
    }
};

export type ExportFormat = 'story' | 'docx' | 'txt' | 'html' | 'md';

export const saveStoryFile = async (project: Project, fileName?: string, suggestions?: AIFixSuggestion[]): Promise<any> => {
    logger.info(`PROJEKT EXPORT (.story) INDÍTÁSA. Projekt ID: ${project.id}`, 'FileService');
    try {
        const dataToSave = {
            project: { ...project, content: stripSuggestionMarkers(project.content || '') },
            suggestions: suggestions || [],
            bookSettings: project.bookSettings
        };
        const content = JSON.stringify(dataToSave, null, 2);
        const blob = new Blob([content], { type: 'application/json' });
        
        logger.debug(`JSON Blob létrehozva. Méret: ${(blob.size / 1024).toFixed(2)} KB`, 'FileService');
        
        const cleanTitle = (fileName || project.title || 'nev_nelkuli_tortenet').replace(/[^a-z0-9áéíóöőúüűÁÉÍÓÖŐÚÜŰ _-]/gi, '_');
        const finalName = `${cleanTitle}.story`;
        
        return await saveFile(blob, finalName, 'Story Alive Projekt');
    } catch (error: any) {
        logger.error(`Story Export Hiba: ${error.message}`, 'FileService');
        throw error;
    }
};

const cssColorToDocx = (color: string): string | undefined => {
    const m = /^#([0-9a-f]{6})$/i.exec(color.trim());
    if (m) return m[1];
    const rgb = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(color.trim());
    if (rgb) {
        return [rgb[1], rgb[2], rgb[3]].map(v => Math.min(255, parseInt(v)).toString(16).padStart(2, '0')).join('');
    }
    return undefined;
};

// Rekurzív run-gyűjtés: megőrzi a félkövér/dőlt/aláhúzott/színes/betűméret/betűtípus formázást
const collectDocxRuns = (node: Node, base: any = {}): docx.TextRun[] => {
    const runs: docx.TextRun[] = [];
    if (node.nodeType === Node.TEXT_NODE) {
        const text = node.textContent || '';
        if (text.trim()) runs.push(new docx.TextRun({ text, ...base }));
        return runs;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return runs;
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();
    const opts: any = { ...base };
    if (tag === 'b' || tag === 'strong' || parseFloat(el.style.fontWeight || '0') >= 600) opts.bold = true;
    if (tag === 'i' || tag === 'em' || el.style.fontStyle === 'italic') opts.italics = true;
    if (tag === 'u' || (el.style.textDecoration || '').includes('underline')) opts.underline = {};
    const color = cssColorToDocx(el.style.color || '');
    if (color) opts.color = color;
    const sizeMatch = /([\d.]+)\s*(pt|px)?/i.exec(el.style.fontSize || '');
    if (sizeMatch) {
        const v = parseFloat(sizeMatch[1]);
        const unit = (sizeMatch[2] || 'pt').toLowerCase();
        const sizeHalf = Math.round((unit === 'px' ? v * 0.75 : v) * 2);
        if (sizeHalf > 0) opts.size = sizeHalf;
    }
    if (el.style.fontFamily) opts.font = el.style.fontFamily.split(',')[0].replace(/['"]/g, '');
    el.childNodes.forEach(child => { runs.push(...collectDocxRuns(child, opts)); });
    return runs;
};

const parseHtmlToDocx = (html: string): docx.Paragraph[] => {
    logger.debug("HTML -> DOCX szerkezet konverzió indítása...", 'FileService');
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');
    const nodes = Array.from(doc.body.childNodes);
    const paragraphs: docx.Paragraph[] = [];
    let count = 0;

    nodes.forEach(node => {
        if (node.nodeType === Node.ELEMENT_NODE) {
            const el = node as HTMLElement;
            const runs = collectDocxRuns(el);
            if (runs.length === 0) return;

            let heading: any = undefined;
            if (el.tagName === 'H1') heading = docx.HeadingLevel.HEADING_1;
            if (el.tagName === 'H2') heading = docx.HeadingLevel.HEADING_2;
            if (el.tagName === 'H3') heading = docx.HeadingLevel.HEADING_3;

            const alignMap: Record<string, any> = { left: docx.AlignmentType.LEFT, center: docx.AlignmentType.CENTER, right: docx.AlignmentType.RIGHT, justify: docx.AlignmentType.JUSTIFIED };
            const alignment = alignMap[el.style.textAlign] || undefined;

            paragraphs.push(new docx.Paragraph({
                children: runs,
                heading: heading,
                alignment: alignment,
                spacing: { after: 120 }
            }));
            count++;
        } else if (node.nodeType === Node.TEXT_NODE) {
            const text = node.textContent?.trim();
            if (text) {
                paragraphs.push(new docx.Paragraph({ text }));
                count++;
            }
        }
    });
    
    logger.debug(`Konverzió kész. Generált bekezdések száma: ${count}`, 'FileService');
    return paragraphs;
};

export const exportToDocx = async (project: Project, fileName?: string): Promise<void> => {
    logger.info("DOCX Export folyamat indítása...", 'FileService');
    try {
        const doc = new docx.Document({
            sections: [{
                properties: {},
                children: [
                    new docx.Paragraph({
                        text: project.title || "Cím Nélkül",
                        heading: docx.HeadingLevel.TITLE,
                        alignment: docx.AlignmentType.CENTER,
                        spacing: { after: 300 }
                    }),
                    new docx.Paragraph({
                        text: `Szerző: ${project.author || "Ismeretlen"}`,
                        alignment: docx.AlignmentType.CENTER,
                        spacing: { after: 500 }
                    }),
                    ...parseHtmlToDocx(cleanContentForExport(project.content))
                ],
            }],
        });

        logger.debug("DOCX Blob csomagolása...", 'FileService');
        const blob = await docx.Packer.toBlob(doc);
        logger.debug(`DOCX Csomag kész. Méret: ${(blob.size / 1024).toFixed(2)} KB`, 'FileService');
        
        const cleanTitle = (fileName || project.title || 'dokumentum').replace(/[^a-z0-9áéíóöőúüűÁÉÍÓÖŐÚÜŰ _-]/gi, '_');
        await saveFile(blob, `${cleanTitle}.docx`, 'Microsoft Word Dokumentum');
    } catch (error: any) {
        logger.error(`DOCX Export Hiba: ${error.message}`, 'FileService');
        throw error;
    }
};

export const exportToTextFile = async (project: Project, format: 'txt' | 'html' | 'md', fileName?: string): Promise<void> => {
    logger.info(`Szöveges exportálás (${format}) előkészítése...`, 'FileService');
    let content = "";
    let mime = "text/plain";
    let ext = format;
    let desc = "Szövegfájl";

    if (format === 'html') {
        content = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${project.title}</title></head><body><h1>${project.title}</h1>${cleanContentForExport(project.content)}</body></html>`;
        mime = "text/html";
        desc = "Weboldal";
    } else if (format === 'txt') {
        content = `${project.title}\n\n${stripHtml(cleanContentForExport(project.content))}`;
    } else if (format === 'md') {
        content = `# ${project.title}\n\n${stripHtml(cleanContentForExport(project.content))}`;
        mime = "text/markdown";
        desc = "Markdown Dokumentum";
    }

    const blob = new Blob([content], { type: mime + ";charset=utf-8" });
    logger.debug(`Export blob generálva. Méret: ${(blob.size / 1024).toFixed(2)} KB`, 'FileService');
    
    const cleanTitle = (fileName || project.title || 'export').replace(/[^a-z0-9áéíóöőúüűÁÉÍÓÖŐÚÜŰ _-]/gi, '_');
    await saveFile(blob, `${cleanTitle}.${ext}`, desc);
};

// ─────────────────────────────────────────────────────────────────────────
// HIBA JAVÍTÁS (2026-10-12, Szerkesztő mentések — RTF és ODT formátumok):
// A felhasználó kérése: RTF (Rich Text), ODT (LibreOffice) formátumok
// támogatása a szerkesztő mentésekben.
// ─────────────────────────────────────────────────────────────────────────

/**
 * RTF (Rich Text Format) export — egyszerű, széles körben támogatott formátum.
 * A Word, LibreOffice, WPS Office és sok más szerkesztő is megnyitja.
 * Inicializálja a betűtípust, méretet, és az alapvető formázást (félkövér, dőlt, stb.).
 */
export const exportToRtf = async (project: Project, fileName?: string): Promise<void> => {
    logger.info('RTF Export folyamat indítása...', 'FileService');
    try {
        const cleanContentHtml = cleanContentForExport(project.content);
        // HTML → RTF konverzió (egyszerű, bekezdésenkénti feldolgozás)
        const parser = new DOMParser();
        const doc = parser.parseFromString(cleanContentHtml, 'text/html');
        const rtfParts: string[] = [];

        // RTF fejléc — alapértelmezett betűtípus és méret
        const fontFamily = project.bookSettings?.defaultFontFamily || 'Times New Roman';
        const fontSize = (project.bookSettings?.defaultFontSize || 12) * 2; // RTF félpontokban
        rtfParts.push('{\\rtf1\\ansi\\deff0 {\\fonttbl {\\f0 ' + fontFamily + ';}}');
        rtfParts.push('\\f0\\fs' + fontSize + ' ');

        // Bekezdések feldolgozása
        const paragraphs = doc.body.querySelectorAll('p, h1, h2, h3');
        paragraphs.forEach(p => {
            let text = p.textContent || '';
            if (!text.trim()) {
                rtfParts.push('\\par\n');
                return;
            }
            // Címsorok mérete
            const tag = p.tagName.toLowerCase();
            let sizeOverride = '';
            if (tag === 'h1') sizeOverride = '\\fs48 ';
            else if (tag === 'h2') sizeOverride = '\\fs36 ';
            else if (tag === 'h3') sizeOverride = '\\fs28 ';

            // RTF speciális karakterek escape-elése
            text = text.replace(/\\/g, '\\\\').replace(/\{/g, '\\{').replace(/\}/g, '\\}');

            // Unicode karakterek (magyar ékezetek)
            const unicodeParts: string[] = [];
            for (const ch of text) {
                const code = ch.charCodeAt(0);
                if (code > 127) {
                    unicodeParts.push('\\u' + code + '?');
                } else {
                    unicodeParts.push(ch);
                }
            }
            rtfParts.push(sizeOverride + unicodeParts.join('') + '\\par\n');
        });

        rtfParts.push('}');

        const rtfContent = rtfParts.join('');
        const blob = new Blob([rtfContent], { type: 'application/rtf' });
        const cleanTitle = (fileName || project.title || 'export').replace(/[^a-z0-9áéíóöőúüűÁÉÍÓÖŐÚÜŰ _-]/gi, '_');
        await saveFile(blob, `${cleanTitle}.rtf`, 'Rich Text Dokumentum');
        logger.info('RTF Export sikeres.', 'FileService');
    } catch (error: any) {
        logger.error(`RTF Export Hiba: ${error.message}`, 'FileService');
        throw error;
    }
};

/**
 * ODT (OpenDocument Text) export — LibreOffice, OpenOffice, WPS Office formátum.
 * Az ODT egy ZIP csomag, ami XML fájlokat tartalmaz. A JSZip segítségével
 * hozzuk létre a csomagot.
 */
export const exportToOdt = async (project: Project, fileName?: string): Promise<void> => {
    logger.info('ODT Export folyamat indítása...', 'FileService');
    try {
        const cleanContentHtml = cleanContentForExport(project.content);
        const fontFamily = project.bookSettings?.defaultFontFamily || 'Times New Roman';
        const fontSize = project.bookSettings?.defaultFontSize || 12;

        // HTML → ODT content.xml konverzió (egyszerű, bekezdésenkénti)
        const parser = new DOMParser();
        const doc = parser.parseFromString(cleanContentHtml, 'text/html');
        const odtParagraphs: string[] = [];

        const paragraphs = doc.body.querySelectorAll('p, h1, h2, h3');
        paragraphs.forEach(p => {
            let text = (p.textContent || '').trim();
            if (!text) {
                odtParagraphs.push('<text:p text:style-name="Standard"/>');
                return;
            }
            // XML escape
            text = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
            const tag = p.tagName.toLowerCase();
            let styleName = 'Standard';
            if (tag === 'h1') styleName = 'Heading_20_1';
            else if (tag === 'h2') styleName = 'Heading_20_2';
            else if (tag === 'h3') styleName = 'Heading_20_3';
            odtParagraphs.push(`<text:p text:style-name="${styleName}">${text}</text:p>`);
        });

        const contentXml = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" office:version="1.2">
<office:automatic-styles>
<style:style style:name="Standard" style:family="paragraph">
<style:paragraph-properties fo:margin-top="0cm" fo:margin-bottom="0.2cm"/>
<style:text-properties style:font-name="${fontFamily}" fo:font-size="${fontSize}pt"/>
</style:style>
<style:style style:name="Heading_20_1" style:family="paragraph">
<style:text-properties style:font-name="${fontFamily}" fo:font-size="24pt" fo:font-weight="bold"/>
</style:style>
<style:style style:name="Heading_20_2" style:family="paragraph">
<style:text-properties style:font-name="${fontFamily}" fo:font-size="18pt" fo:font-weight="bold"/>
</style:style>
<style:style style:name="Heading_20_3" style:family="paragraph">
<style:text-properties style:font-name="${fontFamily}" fo:font-size="14pt" fo:font-weight="bold"/>
</style:style>
</office:automatic-styles>
<office:body><office:text>
${odtParagraphs.join('\n')}
</office:text></office:body>
</office:document-content>`;

        // meta.xml
        const metaXml = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-meta xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" office:version="1.2">
<office:meta>
<meta:generator xmlns:meta="urn:oasis:names:tc:opendocument:xmlns:meta:1.0">Story Alive</meta:generator>
<meta:initial-creator xmlns:meta="urn:oasis:names:tc:opendocument:xmlns:meta:1.0">${project.author || 'Ismeretlen'}</meta:initial-creator>
<dc:title xmlns:dc="http://purl.org/dc/elements/1.1/">${project.title || 'Névtelen'}</dc:title>
</office:meta>
</office:document-meta>`;

        // styles.xml (üres, de kötelező)
        const stylesXml = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-styles xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" office:version="1.2">
<office:styles/>
<office:automatic-styles/>
<office:master-styles/>
</office:document-styles>`;

        // mimetype (kötelező, tömörítetlenül az elején)
        const mimetype = 'application/vnd.oasis.opendocument.text';

        // manifest.xml
        const manifestXml = `<?xml version="1.0" encoding="UTF-8"?>
<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2">
<manifest:file-entry manifest:media-type="${mimetype}" manifest:full-path="/"/>
<manifest:file-entry manifest:media-type="text/xml" manifest:full-path="content.xml"/>
<manifest:file-entry manifest:media-type="text/xml" manifest:full-path="meta.xml"/>
<manifest:file-entry manifest:media-type="text/xml" manifest:full-path="styles.xml"/>
</manifest:manifest>`;

        // ZIP csomag létrehozása JSZip segítségével
        const zip = new JSZip();
        // A mimetype fájl NEM tömöríthető (ODT specifikáció)
        zip.file('mimetype', mimetype, { compression: 'STORE' });
        zip.file('content.xml', contentXml);
        zip.file('meta.xml', metaXml);
        zip.file('styles.xml', stylesXml);
        zip.folder('META-INF')?.file('manifest.xml', manifestXml);

        const blob = await zip.generateAsync({ type: 'blob', mimeType: mimetype });
        const cleanTitle = (fileName || project.title || 'export').replace(/[^a-z0-9áéíóöőúüűÁÉÍÓÖŐÚÜŰ _-]/gi, '_');
        await saveFile(blob, `${cleanTitle}.odt`, 'LibreOffice Dokumentum');
        logger.info('ODT Export sikeres.', 'FileService');
    } catch (error: any) {
        logger.error(`ODT Export Hiba: ${error.message}`, 'FileService');
        throw error;
    }
};

const readJsonFile = (file: File): Promise<{ project: Project, suggestions: AIFixSuggestion[], bookSettings?: any }> => {
    logger.debug(`JSON/Story olvasó indítása: ${file.name}`, 'FileService');
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                const text = e.target?.result as string;
                const json = JSON.parse(text);
                
                // Új struktúra kezelése
                if (json.project) {
                    logger.info(`Új struktúrájú story fájl beolvasva. Cím: ${json.project.title || 'N/A'}`, 'FileService');
                    resolve({
                        project: json.project,
                        suggestions: json.suggestions || [],
                        bookSettings: json.bookSettings || json.project.bookSettings
                    });
                } else if (json.content || json.scenes) {
                    // Régi struktúra támogatása
                    logger.info(`Régi struktúrájú projekt fájl beolvasva. Cím: ${json.title || 'N/A'}`, 'FileService');
                    resolve({
                        project: json,
                        suggestions: [],
                        bookSettings: json.bookSettings
                    });
                } else {
                    throw new Error("Érvénytelen projekt fájl struktúra.");
                }
            } catch (err: any) {
                logger.error(`JSON Parse Hiba: ${err.message}`, 'FileService');
                reject(err);
            }
        };
        reader.onerror = () => {
            logger.error("FileReader hiba (JSON)", 'FileService');
            reject(new Error("Olvasási hiba"));
        }
        reader.readAsText(file);
    });
};

const cleanImportedHtml = (html: string): string => {
    logger.debug("Importált HTML tisztítása (sanitize)...", 'FileService');
    const res = html
        // 1. Remove paragraphs that contain ONLY whitespace, nbsp, or empty tags (nested spans etc)
        // BUT keep them if they contain an <img> tag
        .replace(/<p[^>]*>(?:(?!<img)<[^>]+>|\s|&nbsp;)*<\/p>/gi, "")
        // 2. Reduce multiple sequences of <br> to max 2
        .replace(/(<br\s*\/?>\s*){3,}/gi, "<br><br>");
    logger.debug(`Tisztítás kész. Eredeti hossz: ${html.length}, Új hossz: ${res.length}`, 'FileService');
    return res;
}

const readDocxFile = async (file: File): Promise<{ project: Partial<Project>, bookSettings?: Partial<BookConfiguration> }> => {
    logger.debug(`DOCX olvasó indítása (Mammoth + JSZip): ${file.name}`, 'FileService');
    
    // 1. Metaadatok kinyerése a ZIP-ből
    let bookSettings: Partial<BookConfiguration> = {};
    try {
        const zip = await JSZip.loadAsync(file);
        const documentXml = await zip.file("word/document.xml")?.async("text");
        if (documentXml) {
            const twipToMm = 25.4 / 1440;
            
            // Margók (PG MAR)
            const pgMarMatch = documentXml.match(/<w:pgMar[^>]+w:top="(\d+)"[^>]+w:right="(\d+)"[^>]+w:bottom="(\d+)"[^>]+w:left="(\d+)"/);
            if (pgMarMatch) {
                bookSettings.marginTopMm = Math.round(parseInt(pgMarMatch[1]) * twipToMm);
                bookSettings.marginRightMm = Math.round(parseInt(pgMarMatch[2]) * twipToMm);
                bookSettings.marginBottomMm = Math.round(parseInt(pgMarMatch[3]) * twipToMm);
                bookSettings.marginLeftMm = Math.round(parseInt(pgMarMatch[4]) * twipToMm);
            }
            
            // Papírméret (PG SZ)
            const pgSzMatch = documentXml.match(/<w:pgSz[^>]+w:w="(\d+)"[^>]+w:h="(\d+)"/);
            if (pgSzMatch) {
                const wMm = Math.round(parseInt(pgSzMatch[1]) * twipToMm);
                const hMm = Math.round(parseInt(pgSzMatch[2]) * twipToMm);
                bookSettings.customWidthMm = wMm;
                bookSettings.customHeightMm = hMm;
                bookSettings.size = 'custom';
            }
        }

        const stylesXml = await zip.file("word/styles.xml")?.async("text");
        if (stylesXml) {
            // Alapértelmezett betűtípus keresése
            const fontMatch = stylesXml.match(/<w:rFonts[^>]+w:ascii="([^"]+)"/);
            if (fontMatch) {
                bookSettings.defaultFontFamily = fontMatch[1];
            }
            // Alapértelmezett betűméret keresése (félpontokban: 24 = 12pt)
            const szMatch = stylesXml.match(/<w:sz w:val="(\d+)"\/>/);
            if (szMatch) {
                bookSettings.defaultFontSize = Math.round(parseInt(szMatch[1]) / 2);
            }
        }
    } catch (e) {
        logger.warn("DOCX metaadat kinyerés sikertelen (nem kritikus)", "FileService");
    }

    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = async (e) => {
            try {
                const arrayBuffer = e.target?.result as ArrayBuffer;
                logger.debug("DOCX ArrayBuffer betöltve, konverzió indítása...", 'FileService');
                
                // Mammoth opciók a formázás megőrzéséhez
                const options = {
                    styleMap: [
                        "u => u",
                        "strike => s",
                        "p[style-name='Title'] => h1:fresh",
                        "p[style-name='Heading 1'] => h1:fresh",
                        "p[style-name='Heading 2'] => h2:fresh",
                        "p[style-name='Heading 3'] => h3:fresh",
                        "p[style-name='Quote'] => blockquote:fresh",
                        "p[style-name='Intense Quote'] => blockquote:fresh"
                    ],
                    convertImage: mammoth.images.imgElement(function(image) {
                        return image.read("base64").then(function(imageBuffer) {
                            return {
                                src: "data:" + image.contentType + ";base64," + imageBuffer
                            };
                        });
                    })
                };

                const result = await mammoth.convertToHtml({ arrayBuffer }, options);
                
                if (result.messages && result.messages.length > 0) {
                    result.messages.forEach(m => logger.warn(`Mammoth: ${m.message}`, 'FileService'));
                }
                
                const cleanContent = cleanImportedHtml(result.value);

                resolve({
                    project: {
                        title: file.name.replace('.docx', ''),
                        content: cleanContent,
                        lastModified: Date.now()
                    },
                    bookSettings: Object.keys(bookSettings).length > 0 ? bookSettings : undefined
                });
            } catch (err: any) {
                logger.error(`Mammoth hiba: ${err.message}`, 'FileService');
                reject(new Error("Nem sikerült beolvasni a DOCX fájlt."));
            }
        };
        reader.onerror = () => reject(new Error("Fájl olvasási hiba"));
        reader.readAsArrayBuffer(file);
    });
};

const readPdfFile = (file: File): Promise<Partial<Project>> => {
    logger.debug(`PDF olvasó indítása (PDF.js): ${file.name}`, 'FileService');
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = async (e) => {
            try {
                const arrayBuffer = e.target?.result as ArrayBuffer;
                // M2: async CDN betöltés miatt várjunk a pdf.js globálra (max 15mp)
                const pdfjs = await waitForPdfJs(15000);
                if (!pdfjs) {
                    throw new Error("A PDF feldolgozó könyvtár (cdnjs.cloudflare.com) nem töltődött be. Ellenőrizze az internetkapcsolatot, és próbálja újra.");
                }
                const pdf = await pdfjs.getDocument({ data: arrayBuffer }).promise;
                logger.info(`PDF dokumentum megnyitva. Oldalak száma: ${pdf.numPages}`, 'FileService');
                
                let fullText = '';
                for (let i = 1; i <= pdf.numPages; i++) {
                    const page = await pdf.getPage(i);
                    const textContent = await page.getTextContent();
                    
                    // Intelligensebb szövegösszevonás
                    let lastY;
                    let pageLines = [];
                    let currentLine = "";
                    
                    for (let item of textContent.items) {
                        if (lastY !== undefined && Math.abs(item.transform[5] - lastY) > 5) {
                            pageLines.push(currentLine);
                            currentLine = item.str;
                        } else {
                            currentLine += (currentLine ? " " : "") + item.str;
                        }
                        lastY = item.transform[5];
                    }
                    if (currentLine) pageLines.push(currentLine);
                    
                    fullText += pageLines.join('\n') + '\n\n'; 
                }

                // Bekezdések detektálása üres sorok mentén
                const content = fullText
                    .split(/\n\s*\n/)
                    .filter(p => p.trim())
                    .map(p => `<p>${p.trim().replace(/\n/g, ' ')}</p>`)
                    .join('');

                const cleanContent = cleanImportedHtml(content);

                resolve({
                    title: file.name.replace(/\.pdf$/i, ''),
                    content: cleanContent,
                    lastModified: Date.now()
                });
            } catch (err: any) {
                logger.error(`PDF.js hiba: ${err.message}`, 'FileService');
                reject(new Error("PDF beolvasása sikertelen."));
            }
        };
        reader.onerror = () => reject(new Error("Fájl olvasási hiba"));
        reader.readAsArrayBuffer(file);
    });
};

const readTextFile = (file: File, ext: string): Promise<Partial<Project>> => {
    logger.debug(`Szövegfájl olvasó indítása (${ext}): ${file.name}`, 'FileService');
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e) => {
            const text = e.target?.result as string;
            let content = "";

            if (ext === 'html') {
                const parser = new DOMParser();
                const doc = parser.parseFromString(text, 'text/html');
                // 4. kör (3. rész): az importált HTML-t DOMPurify-val tisztítjuk,
                // mert a nyers .html fájl script/onerror vektorokat tartalmazhat.
                content = sanitizeEditorHtml(doc.body.innerHTML);
            } else {
                // MD vagy TXT - bekezdések keresése
                content = text
                    .split(/\n\s*\n/)
                    .filter(p => p.trim())
                    .map(p => `<p>${p.trim().replace(/\n/g, ' ')}</p>`)
                    .join('');
            }

            logger.info(`Szöveges fájl beolvasva. Hossz: ${content.length}`, 'FileService');
            resolve({
                title: file.name.split('.')[0],
                content: cleanImportedHtml(content),
                lastModified: Date.now()
            });
        };
        reader.onerror = () => reject(new Error("Olvasási hiba"));
        reader.readAsText(file);
    });
};

// ─────────────────────────────────────────────────────────────────────────
// M14 (2026-11-13): ÚJ IMPORT-FORMÁTUMOK
//   • RTF  — valódi richtext-olvasó (services/import/rtfParser.ts), nem
//     sima szöveg: a formázás és a képek megmaradnak
//   • ODT  — OpenDocument/LibreOffice (services/import/odtImport.ts)
//   • EPUB — e-könyv visszaolvasás (services/import/epubImport.ts)
//   • DOC/WPS — régi bináris: mágia-ellenőrzés → szerveroldali LibreOffice-
//     konvertálás → heurisztikus szövegkinyerés (services/import/legacyDocImport.ts)
// Minden olvasó warnings listát adhat — a UI megjeleníti őket.
// ─────────────────────────────────────────────────────────────────────────

export interface ImportFileResult {
    project: Partial<Project>;
    suggestions: AIFixSuggestion[];
    bookSettings?: any;
    /** M14: figyelmeztetések (pl. heurisztikus kinyerés) — a UI toastban mutatja */
    warnings?: string[];
}

const readRtfFile = async (file: File): Promise<ImportFileResult> => {
    logger.debug(`RTF olvasó indítása (richtext): ${file.name}`, 'FileService');
    const text = await file.text();
    if (!looksLikeRtf(text)) {
        // .rtf kiterjesztés, de nem RTF tartalom — sima szövegként olvassuk
        logger.warn('A fájl .rtf kiterjesztésű, de nem RTF formátumú — sima szövegként beolvasva.', 'FileService');
        const res = await readTextFile(file, 'txt');
        return { project: res, suggestions: [], warnings: ['A fájl .rtf kiterjesztésű, de nem Rich Text formátumú — sima szövegként lett beolvasva.'] };
    }
    const result = rtfToHtml(text);
    const cleanContent = cleanImportedHtml(result.html);
    logger.info(`RTF beolvasva: ${cleanContent.length} karakter, ${result.warnings.length} megjegyzés`, 'FileService');
    return {
        project: {
            title: result.title || file.name.replace(/\.rtf$/i, ''),
            author: result.author || '',
            content: cleanContent,
            lastModified: Date.now(),
        },
        suggestions: [],
        warnings: result.warnings.length > 0 ? result.warnings : undefined,
    };
};

const readOdtFile = async (file: File): Promise<ImportFileResult> => {
    logger.debug(`ODT olvasó indítása: ${file.name}`, 'FileService');
    const result = await importOdt(file);
    const cleanContent = cleanImportedHtml(result.content);
    const bookSettings: Partial<BookConfiguration> = {};
    if (result.defaultFontFamily) bookSettings.defaultFontFamily = result.defaultFontFamily;
    if (result.defaultFontSize) bookSettings.defaultFontSize = result.defaultFontSize;
    logger.info(`ODT beolvasva: ${cleanContent.length} karakter`, 'FileService');
    return {
        project: {
            title: result.title || file.name.replace(/\.odt$/i, ''),
            author: result.author || '',
            content: cleanContent,
            lastModified: Date.now(),
        },
        suggestions: [],
        bookSettings: Object.keys(bookSettings).length > 0 ? bookSettings : undefined,
        warnings: result.warnings.length > 0 ? result.warnings : undefined,
    };
};

const readEpubFile = async (file: File): Promise<ImportFileResult> => {
    logger.debug(`EPUB olvasó indítása: ${file.name}`, 'FileService');
    const result = await importEpub(file);
    const cleanContent = cleanImportedHtml(result.content);
    const bookSettings: Partial<BookConfiguration> = {};
    if (result.coverImageFront) bookSettings.coverImageFront = result.coverImageFront;
    logger.info(`EPUB beolvasva: ${cleanContent.length} karakter, borító: ${result.coverImageFront ? 'van' : 'nincs'}`, 'FileService');
    return {
        project: {
            title: result.title || file.name.replace(/\.epub$/i, ''),
            author: result.author || '',
            content: cleanContent,
            lastModified: Date.now(),
        },
        suggestions: [],
        bookSettings: Object.keys(bookSettings).length > 0 ? bookSettings : undefined,
        warnings: result.warnings.length > 0 ? result.warnings : undefined,
    };
};

const readLegacyDocFile = async (file: File): Promise<ImportFileResult> => {
    logger.info(`Régi bináris formátum olvasása (3 szintű stratégia): ${file.name}`, 'FileService');
    const buf = await file.arrayBuffer();

    // 1. SZINT — mágia-ellenőrzés: sok „.doc" valójában DOCX/RTF/HTML
    const sniff = sniffLegacyFormat(buf);
    if (sniff === 'docx') {
        logger.info('A fájl valójában DOCX (ZIP-alapú) — a teljes értékű DOCX-úton dolgozzuk fel.', 'FileService');
        const fakeDocx = new File([buf], file.name.replace(/\.(doc|wps|dot)$/i, '') + '.docx',
            { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
        const res = await readDocxFile(fakeDocx);
        return { project: res.project, suggestions: [], bookSettings: res.bookSettings, warnings: ['A fájl .doc/.wps kiterjesztésű, de valójában modern DOCX formátum — teljes formázásmegőrzéssel beolvasva.'] };
    }
    if (sniff === 'rtf') {
        logger.info('A fájl valójában RTF — az RTF-úton dolgozzuk fel.', 'FileService');
        return await readRtfFile(new File([buf], file.name.replace(/\.(doc|wps|dot)$/i, '') + '.rtf', { type: 'application/rtf' }));
    }
    if (sniff === 'html') {
        logger.info('A fájl valójában HTML — a HTML-úton dolgozzuk fel.', 'FileService');
        const res = await readTextFile(new File([buf], file.name.replace(/\.(doc|wps|dot)$/i, '') + '.html', { type: 'text/html' }), 'html');
        return { project: res, suggestions: [], warnings: ['A fájl .doc kiterjesztésű, de valójában HTML formátum.'] };
    }

    // 2. SZINT — szerveroldali konvertálás (LibreOffice → DOCX → mammoth)
    const conv = await convertViaServer(file);
    if (conv.ok && conv.docx) {
        logger.info('A .doc/.wps szerveroldali konvertálása (LibreOffice) SIKERÜLT — formázásmegőrző út.', 'FileService');
        const converted = new File([conv.docx], file.name.replace(/\.(doc|wps|dot)$/i, '') + '.docx',
            { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
        const res = await readDocxFile(converted);
        return {
            project: res.project,
            suggestions: [],
            bookSettings: res.bookSettings,
            warnings: ['A régi .doc/.wps fájlt a szerver DOCX-re konvertálta (LibreOffice) — a formázás és a képek a lehető legjobban megőrizve.'],
        };
    }

    // 3. SZINT — heurisztikus szövegkinyerés (végső tartalék)
    logger.warn(`Szerveroldali konvertálás nem sikerült (${conv.error}) — heurisztikus szövegkinyerés.`, 'FileService');
    const extracted = extractTextFromBinaryDoc(buf);
    const warnings = [...extracted.warnings];
    if (conv.error) warnings.push(`Szerveroldali konvertálás: ${conv.error}`);
    return {
        project: {
            title: file.name.replace(/\.(doc|wps|dot)$/i, ''),
            content: cleanImportedHtml(extracted.html),
            lastModified: Date.now(),
        },
        suggestions: [],
        warnings,
    };
};

export const importFile = async (file: File): Promise<ImportFileResult> => {
    logger.info(`FÁJL IMPORT INDÍTÁSA: ${file.name} (${file.size} bytes)`, 'FileService');
    const extension = file.name.split('.').pop()?.toLowerCase();

    try {
        if (extension === 'story' || extension === 'json') {
            return await readJsonFile(file);
        } else if (extension === 'docx') {
            const res = await readDocxFile(file);
            return { project: res.project, suggestions: [], bookSettings: res.bookSettings };
        } else if (extension === 'doc' || extension === 'wps' || extension === 'dot') {
            // M14: régi bináris Word/WPS — 3 szintű stratégia (mágia → szerver → heurisztika)
            return await readLegacyDocFile(file);
        } else if (extension === 'odt') {
            // M14: OpenDocument/LibreOffice
            return await readOdtFile(file);
        } else if (extension === 'epub') {
            // M14: e-könyv visszaolvasás
            return await readEpubFile(file);
        } else if (extension === 'rtf') {
            // M14: valódi richtext RTF-olvasó (a régi sima szöveges olvasás helyett)
            return await readRtfFile(file);
        } else if (extension === 'pdf') {
            const res = await readPdfFile(file);
            return { project: res, suggestions: [] };
        } else if (['txt', 'md', 'html', 'htm'].includes(extension || '')) {
            const res = await readTextFile(file, extension === 'htm' ? 'html' : (extension as string));
            return { project: res, suggestions: [] };
        }
    } catch (e: any) {
        logger.error(`Importálási hiba a ${extension} kezelőben: ${e.message}`, 'FileService');
        throw e;
    }

    logger.error(`Ismeretlen kiterjesztés: ${extension}`, 'FileService');
    throw new Error("Ismeretlen vagy nem támogatott fájlformátum.");
};
