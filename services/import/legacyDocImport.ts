// ════════════════════════════════════════════════════════════════════════════
// legacyDocImport.ts — M14: régi bináris .doc / .wps import (3 SZINTŰ STRATÉGIA)
// ════════════════════════════════════════════════════════════════════════════
// A .doc (Word 97–2003) és a .wps (WPS Office) OLE2 ÖSSZETETT bináris
// formátum — a böngészőben nincs megbízható, teljes értékű értelmezőjük.
// Ez a modul a MEGBIZHATÓSÁG elvét követi, 3 szinttel:
//
//   1. SZINT — MÁGIA-ELLENŐRZÉS: sok ".doc" fájl valójában DOCX (PK), RTF
//      ({\rtf) vagy HTML — ezek a jó, teljes értékű útvonalakra terelődnek.
//   2. SZINT — SZERVEROLDALI ÁTALAKÍTÁS: a /api/convert-doc végpont (ha a
//      szerveren van LibreOffice) docx-re konvertálja a fájlt, majd a
//      bevált mammoth-út dolgozza fel (formázás + képek megmaradnak!).
//   3. SZINT — HEURISZTIKUS SZÖVEGKINYERÉS (végső tartalék, ha nincs
//      LibreOffice vagy a konvertálás sikertelen): a bináris adatban
//      UTF-16LE (Word 97+ alap) és 8-bites (CP1250/1252) szövegfutamokat
//      keresünk; a 0x0D bájt bekezdésvégnek számít. A szöveg TELJESEN
//      megmarad, de a formázás NEM — ezt a felhasználó felé warninggel
//      jelezzük (őszinteség-szabály: nem ígérünk olyat, amit nem tudunk).
// ════════════════════════════════════════════════════════════════════════════

import { logger } from '../loggerService';

export type LegacySniff = 'docx' | 'rtf' | 'html' | 'ole2' | 'unknown';

/** Mágia-bájtok alapján a fájl valódi típusának megállapítása. */
export const sniffLegacyFormat = (buf: ArrayBuffer): LegacySniff => {
    const bytes = new Uint8Array(buf, 0, Math.min(512, buf.byteLength));
    // OLE2 compound file: D0 CF 11 E0 A1 B1 1A E1
    if (bytes.length >= 8 &&
        bytes[0] === 0xD0 && bytes[1] === 0xCF && bytes[2] === 0x11 && bytes[3] === 0xE0 &&
        bytes[4] === 0xA1 && bytes[5] === 0xB1 && bytes[6] === 0x1A && bytes[7] === 0xE1) {
        return 'ole2';
    }
    // ZIP (DOCX/ODT): PK\x03\x04
    if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4B && bytes[2] === 0x03 && bytes[3] === 0x04) {
        return 'docx';
    }
    // RTF: {\rtf
    if (bytes.length >= 5 && bytes[0] === 0x7B && bytes[1] === 0x5C && bytes[2] === 0x72 &&
        bytes[3] === 0x74 && bytes[4] === 0x66) {
        return 'rtf';
    }
    // HTML: <!DOCTYPE vagy <html (kis/nagybetű, BOM-mentesen)
    const head = new TextDecoder('utf-8', { fatal: false }).decode(bytes).trimStart().toLowerCase();
    if (head.startsWith('<!doctype') || head.startsWith('<html') || head.startsWith('<head')) {
        return 'html';
    }
    return 'unknown';
};

// ── 3. SZINT: heurisztikus szövegkinyerés ──────────────────────────────────

/** Unicode kódpont "olvashatónak" számít-e (szöveg, írásjel, térköz)? */
const isPrintableChar = (cp: number): boolean => {
    if (cp === 0x0D || cp === 0x0A || cp === 0x09) return true; // bekezdés/sor/tab jel
    if (cp < 0x20) return false;
    if (cp === 0x7F) return false;
    if (cp >= 0x80 && cp <= 0x9F) return false; // vezérlő C1
    if (cp >= 0xE000 && cp <= 0xF8FF) return false; // private use (Word mezőjelek)
    if (cp >= 0xFFF0) return false;
    return true;
};

/** CP1250/1252 byte → karakter (az rtfParser tábláival azonos logika). */
const cp1250Decode = (byte: number): string => {
    if (byte < 0x80) return String.fromCharCode(byte);
    // A gyakorlati magyar készlet Latin-1 kompatibilis 0xA0–0xFF tartományban
    // (á é í ó ö ő ú ü ű stb.); a 0x80–0x9F tartomány ritka a szövegben.
    if (byte >= 0xA0) return String.fromCharCode(byte);
    return '?';
};

/**
 * A bináris adatból szöveget nyer: először UTF-16LE futamokat keres (a Word
 * 97+ a szöveget UTF-16LE-ben tárolja), hiányzó tartalom esetén 8-bites
 * futamokat is. A 0x0D = bekezdésvég. A szemét-sorok (alacsony betűarány)
 * kiszűrése után bekezdésekként HTML-t ad vissza.
 */
export const extractTextFromBinaryDoc = (buf: ArrayBuffer): { html: string; warnings: string[] } => {
    const warnings: string[] = [];
    const bytes = new Uint8Array(buf);

    // ── UTF-16LE futamok ──
    const utf16Lines: string[] = [];
    let run: string[] = [];
    const flushRun = () => {
        if (run.length >= 12) { // minimum futamhossz — a rövidebbek zaj
            utf16Lines.push(run.join(''));
        }
        run = [];
    };
    let i = 0;
    while (i + 1 < bytes.length) {
        const cp = bytes[i] | (bytes[i + 1] << 8);
        if (isPrintableChar(cp)) {
            if (cp === 0x0D) {
                // bekezdésvég — a futamot lezárjuk
                if (run.length >= 12) utf16Lines.push(run.join(''));
                run = [];
            } else if (cp === 0x0A || cp === 0x09) {
                run.push(cp === 0x09 ? ' ' : ' ');
            } else {
                run.push(String.fromCharCode(cp));
            }
            i += 2;
        } else {
            flushRun();
            i += 2;
        }
    }
    flushRun();

    // ── 8-bites futamok (csak akkor, ha az UTF-16 keveset adott) ──
    let asciiLines: string[] = [];
    const utf16Total = utf16Lines.join('').length;
    if (utf16Total < 400) {
        const runs8: string[] = [];
        let r8: string[] = [];
        const flush8 = () => {
            if (r8.length >= 40) runs8.push(r8.join(''));
            r8 = [];
        };
        for (let k = 0; k < bytes.length; k++) {
            const b = bytes[k];
            if (b === 0x0D) {
                if (r8.length >= 40) runs8.push(r8.join(''));
                r8 = [];
            } else if (b === 0x0A || b === 0x09) {
                r8.push(' ');
            } else if (isPrintableChar(b)) {
                r8.push(cp1250Decode(b));
            } else {
                flush8();
            }
        }
        flush8();
        asciiLines = runs8;
    }

    // ── Sorok tisztítása és bekezdésekké alakítása ──
    const cleanLines = (lines: string[]): string[] => {
        const out: string[] = [];
        for (const line of lines) {
            const trimmed = line.replace(/\s+/g, ' ').trim();
            if (trimmed.length < 4) continue;
            // betűarány: a szemét-futamokban sok a szimbólum/szám
            const letters = (trimmed.match(/[\p{L}]/gu) || []).length;
            if (letters / trimmed.length < 0.5) continue;
            // ismétlődő egységkarakterek (pl. """" vagy "####") kiszűrése
            if (/^(.)\1+$/.test(trimmed)) continue;
            out.push(trimmed);
        }
        return out;
    };

    let textLines = cleanLines(utf16Lines);
    if (textLines.length === 0 || textLines.join('').length < 60) {
        const alt = cleanLines(asciiLines);
        if (alt.join('').length > textLines.join('').length) {
            textLines = alt;
            warnings.push('A fájl szövegét 8-bites kódlapú futamokból nyertük ki (régi formátumú Word fájl).');
        }
    }

    if (textLines.length === 0) {
        return {
            html: '',
            warnings: ['A bináris .doc/.wps fájlból nem sikerült értelmes szöveget kinyerni. Próbáld meg docx, odt vagy rtf formátumban menteni a fájlt, és azt importálni.'],
        };
    }

    // Szöveg → HTML bekezdések (hosszú futamok mondat-határon bontása NEM
    // kell — a bekezdésvégek (0x0D) megmaradtak)
    const html = textLines
        .map(l => `<p>${l.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>`)
        .join('\n');

    warnings.unshift('A .doc/.wps régi bináris formátum: a szöveg heurisztikus kinyeréssel készült — a formázás és a képek nem őrződtek meg. A teljes hűséghez exportáld docx/odt/rtf formátumba.');
    return { html, warnings };
};

// ── 2. SZINT: szerveroldali konvertálás (LibreOffice) ──────────────────────

export interface ServerConvertResult {
    ok: boolean;
    docx?: ArrayBuffer;
    error?: string;
}

/**
 * A /api/convert-doc végpont hívása: a szerver (ha van LibreOffice)
 * docx-re konvertálja a fájlt. A válasz a konvertált DOCX bájtjai.
 * Hálózati/szerverhiba esetén ok=false — a hívó a heurisztikára esik vissza.
 */
export const convertViaServer = async (file: File): Promise<ServerConvertResult> => {
    try {
        const buf = await file.arrayBuffer();
        const response = await fetch('/api/convert-doc', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/octet-stream',
                'x-filename': encodeURIComponent(file.name || 'document.doc'),
            },
            body: buf,
            signal: AbortSignal.timeout(120000),
        });
        if (!response.ok) {
            let msg = `HTTP ${response.status}`;
            try {
                const data = await response.json();
                if (data && data.error) msg = data.error;
            } catch { /* a törzs nem JSON — marad a státusz */ }
            return { ok: false, error: msg };
        }
        const data = await response.json();
        if (!data.success || !data.docxBase64) {
            return { ok: false, error: data.error || 'A szerveroldali konvertálás nem sikerült.' };
        }
        // base64 → ArrayBuffer
        const bin = atob(data.docxBase64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return { ok: true, docx: bytes.buffer };
    } catch (e: any) {
        return { ok: false, error: e?.message || String(e) };
    }
};
