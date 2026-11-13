// ════════════════════════════════════════════════════════════════════════════
// rtfParser.ts — M14: RTF (Rich Text Format) → HTML átalakító (BÖNGÉSZŐOLDALI)
// ════════════════════════════════════════════════════════════════════════════
// MIÉRT KELL? A korábbi import a .rtf fájlt SIMA SZÖVEGKÉNT olvasta be — a
// fájlban lévő RTF vezérlőkódok ({\rtf1\ansi\fs24...}) így SZÖVEGKÉNT
// jelentek meg a szerkesztőben. Ez a modul egy valódi, állapotgép-alapú
// RTF-olvasó, amely a formázást (félkövér, dőlt, aláhúzott, betűméret,
// betűtípus, szín, igazítás, címsorok, képek) HTML-lé alakítja.
//
// TÁMOGATOTT RTF-ELEMEK (a Word/LibreOffice/WPS RTF-kimenetének gyakorlati
// teljeségéhez):
//   • csoportok { ... }, vezérlőszavak: \b \i \ul \fs \f \cf \cb \qc \ql \qr \qj
//   • \par, \line, \tab, \page, \pard, \plain, \sect
//   • \uN unicode escape (+ \ucN fallback-karakterek kihagyása)
//   • \'hh kódlap-escape (CP1250 közép-európai és CP1252 nyugati táblával)
//   • \fonttbl (betűtípus-tábla), \colortbl (színtábla), \stylesheet
//     (címsor-stílusok: "heading N" / "Címsor N" / "Überschrift N" → h1..h6)
//   • \outlinelevelN — nyelvfüggetlen címsor-felismerés
//   • képek: \pngblip és \jpegblip hexadecimális adat → <img> data-URL
//     (WMF/EMF (\wmetafile/\emfblip) böngészőben nem megjeleníthető —
//     figyelmeztetéssel kihagyjuk)
//   • \info → cím (\title) és szerző (\author) kinyerése
//   • \* jelzésű ("optional destination") csoportok kihagyása — RTF-spec
//     szerint KÖTELEZŐ az olvasónak, ami nem érti őket
//   • kihagyott táblák/célterületek: \fonttbl, \colortbl, \stylesheet, \info,
//     \pict, \object, \header/\footer, \listtable, \rsidtable, \generator,
//     \themedata, \datastore, \latentstyles, \fldinst (mezőkód) stb.
//
// ROBUSZTUSSÁG: hibás/fura RTF esetén SEM dobunk kivételt — a lehető legtöbb
// szöveget mentjük ki. A kimenet mindig érvényes HTML (escape-elt szöveg).
// Teljesítmény: egyetlen végigfutás, korlátolt ablakú vezérlőszó-olvasás
// (nincs nagy substring-másolás) — nagy (10+ MB) fájlokon is lineáris.
// ════════════════════════════════════════════════════════════════════════════

/** RTF → HTML eredmény: HTML + megjegyzések + opcionális cím/szerző. */
export interface RtfParseResult {
    html: string;
    warnings: string[];
    title?: string;
    author?: string;
}

// ── Kódlap-táblák (\'hh byte → unicode) ────────────────────────────────────
// A 0xA0–0xFF tartomány a Latin-1-gyel nagyrészt azonos, ezért csak az
// ELTÉRŐ kódpontokat felülírjuk (CP1250: közép-európai — magyar ékezetek).
const CP1252_OVERRIDES: Record<number, string> = {
    0x80: '\u20AC', 0x82: '\u201A', 0x83: '\u0192', 0x84: '\u201E', 0x85: '\u2026',
    0x86: '\u2020', 0x87: '\u2021', 0x88: '\u02C6', 0x89: '\u2030', 0x8A: '\u0160',
    0x8B: '\u2039', 0x8C: '\u0152', 0x8E: '\u017D', 0x91: '\u2018', 0x92: '\u2019',
    0x93: '\u201C', 0x94: '\u201D', 0x95: '\u2022', 0x96: '\u2013', 0x97: '\u2014',
    0x98: '\u02DC', 0x99: '\u2122', 0x9A: '\u0161', 0x9B: '\u203A', 0x9C: '\u0153',
    0x9E: '\u017E', 0x9F: '\u0178',
};
const CP1250_OVERRIDES: Record<number, string> = {
    0x80: '\u20AC', 0x82: '\u201A', 0x84: '\u201E', 0x85: '\u2026', 0x86: '\u2020',
    0x87: '\u2021', 0x89: '\u2030',
    0x8A: '\u0160', 0x8B: '\u2039', 0x8C: '\u015A', 0x8D: '\u0164', 0x8E: '\u017D', 0x8F: '\u0179',
    0x91: '\u2018', 0x92: '\u2019', 0x93: '\u201C', 0x94: '\u201D', 0x95: '\u2022',
    0x96: '\u2013', 0x97: '\u2014', 0x99: '\u2122',
    0x9A: '\u0161', 0x9B: '\u203A', 0x9C: '\u015B', 0x9D: '\u0165', 0x9E: '\u017E', 0x9F: '\u017A',
    0xA1: '\u02C7', 0xA2: '\u02D8', 0xA3: '\u0141', 0xA5: '\u0104', 0xAA: '\u0160', 0xAF: '\u017B',
    0xB2: '\u02DB', 0xB3: '\u0142', 0xB9: '\u0105', 0xBA: '\u0161', 0xBC: '\u0107',
    0xBD: '\u02DD', 0xBE: '\u017E', 0xBF: '\u017C',
    0xC0: '\u0154', 0xC3: '\u0102', 0xC5: '\u0139', 0xC6: '\u0106', 0xC8: '\u010C',
    0xCA: '\u0118', 0xCC: '\u011A', 0xCF: '\u010E',
    0xD0: '\u0110', 0xD1: '\u0143', 0xD2: '\u0147', 0xD5: '\u0150', 0xD8: '\u0158',
    0xD9: '\u016E', 0xDB: '\u0170', 0xDE: '\u0162',
    0xE0: '\u0155', 0xE3: '\u0103', 0xE5: '\u013A', 0xE6: '\u0107', 0xE8: '\u010D',
    0xEA: '\u0119', 0xEC: '\u011B', 0xEF: '\u010F',
    0xF0: '\u0111', 0xF1: '\u0144', 0xF2: '\u0148', 0xF5: '\u0151', 0xF8: '\u0159',
    0xF9: '\u016F', 0xFB: '\u0171', 0xFE: '\u0163', 0xFF: '\u02D9',
};
/** \'hh dekódolása az aktuális kódlapon (CP1250/CP1252; egyéb → CP1252). */
const decodeHexByte = (byte: number, codepage: number): string => {
    if (byte < 0x80) return String.fromCharCode(byte);
    const overrides = codepage === 1250 ? CP1250_OVERRIDES : CP1252_OVERRIDES;
    if (overrides[byte] !== undefined) return overrides[byte];
    // 0xA0–0xFF Latin-1-gyel azonos tartomány (magyar ékezetes kis/nagybetűk
    // java — á é í ó ö ő ú ü ű — így helyesen jön)
    return String.fromCharCode(byte);
};

// ── Formázási állapot ──────────────────────────────────────────────────────
interface RtfFormatState {
    bold: boolean;
    italic: boolean;
    underline: boolean;
    /** fél-pontokban (RTF \fsN — 24 = 12pt) */
    fontSize: number | null;
    fontNum: number | null;
    colorFg: number | null;
    colorBg: number | null;
    align: 'left' | 'center' | 'right' | 'justify';
    /** \sN bekezdés-stílus száma (heading térképből feloldjuk) */
    styleNum: number | null;
    /** \outlinelevelN + 1 (0 = nincs címsor-infó) */
    outlineLevel: number;
}

const makeDefaultState = (): RtfFormatState => ({
    bold: false, italic: false, underline: false,
    fontSize: null, fontNum: null, colorFg: null, colorBg: null,
    align: 'left', styleNum: null, outlineLevel: 0,
});

const htmlEscape = (s: string): string =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * Egy bekezdés szövegfutama. A bekezdés igazítása/címsorszintje az ELSŐ
 * tartalom kiírásakor rögzül (pillanatkép), így a csoportzárások utáni
 * állapot-visszaállítás nem rontja el a már lezárult bekezdés formázását.
 */
class HtmlRun {
    private parts: string[] = [];
    align: RtfFormatState['align'] | null = null;
    headingLevel = 0;

    pushText(text: string, st: RtfFormatState, fonts: Map<number, string>, colors: string[], defaultFontSize: number | null): void {
        if (!text) return;
        const tags: string[] = [];
        const styles: string[] = [];
        if (st.bold) tags.push('b');
        if (st.italic) tags.push('i');
        if (st.underline) tags.push('u');
        if (st.fontSize != null) {
            const pt = st.fontSize / 2;
            // defaultFontSize is szintén FÉL-PONTban él (\fsN egység) — az
            // összehasonlítás egységesen fél-pontban történik (1 fél-pont
            // eltérés = 0,5 pt — az emberi szemnek nem látható)
            if (defaultFontSize == null || Math.abs(st.fontSize - defaultFontSize) > 1) {
                styles.push(`font-size: ${pt.toFixed(1).replace(/\.0$/, '')}pt`);
            }
        }
        if (st.fontNum != null && fonts.has(st.fontNum)) {
            styles.push(`font-family: "${fonts.get(st.fontNum)}"`);
        }
        if (st.colorFg != null && colors[st.colorFg]) {
            styles.push(`color: ${colors[st.colorFg]}`);
        }
        if (st.colorBg != null && colors[st.colorBg]) {
            styles.push(`background-color: ${colors[st.colorBg]}`);
        }
        if (styles.length > 0) {
            this.parts.push(`<span style="${styles.join('; ')};">`);
        }
        for (const t of tags) this.parts.push(`<${t}>`);
        this.parts.push(htmlEscape(text));
        for (let k = tags.length - 1; k >= 0; k--) this.parts.push(`</${tags[k]}>`);
        if (styles.length > 0) this.parts.push('</span>');
    }

    pushRaw(html: string): void {
        this.parts.push(html);
    }

    isEmpty(): boolean {
        return this.parts.length === 0;
    }

    toHtml(): string {
        return this.parts.join('');
    }
}

/** Gyors előellenőrzés: tényleg RTF-e a szöveg? */
export const looksLikeRtf = (text: string): boolean => {
    return /^\s*\{\\rtf\d/i.test(text.substring(0, 64));
};

/** Hexadecimális bájtsorozat → base64 (kép beágyazáshoz). */
const hexToBase64 = (hexStr: string): string | null => {
    const clean = hexStr.replace(/[^0-9a-fA-F]/g, '');
    if (clean.length < 8 || clean.length % 2 !== 0) {
        // Páratlan hossz: levágjuk az utolsó fél bájtot
        const even = clean.substring(0, clean.length - (clean.length % 2));
        if (even.length < 8) return null;
        const bytes = new Uint8Array(even.length / 2);
        for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(even.substring(i * 2, i * 2 + 2), 16);
        return bytesToBase64(bytes);
    }
    const bytes = new Uint8Array(clean.length / 2);
    for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(clean.substring(i * 2, i * 2 + 2), 16);
    return bytesToBase64(bytes);
};

const bytesToBase64 = (bytes: Uint8Array): string => {
    let bin = '';
    const CHUNK = 0x8000;
    for (let i = 0; i < bytes.length; i += CHUNK) {
        bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
    }
    if (typeof btoa === 'function') return btoa(bin);
    // Bun/Node környezet (teszt):
    return Buffer.from(bytes).toString('base64');
};

/**
 * RTF szöveg → HTML. A bemenet a fájl NYERS szövege — az RTF 7-bites
 * formátum, a nem-ASCII karakterek \'hh vagy \uN escape-ként érkeznek.
 */
export const rtfToHtml = (rtf: string): RtfParseResult => {
    const warnings: string[] = [];
    const paragraphs: { run: string; align: RtfFormatState['align']; headingLevel: number }[] = [];

    // ── Táblák ──
    const fonts = new Map<number, string>();          // \fN → betűtípusnév
    const colors: string[] = [];                       // \cfN → #rrggbb (0. = auto)
    const headingStyles = new Map<number, number>();   // \sN → címsorszint

    // ── Gyűjtő-változók ──
    let currentRun = new HtmlRun();

    // Állapot (csoportnyitáskor veremre, záraskor vissza)
    let st = makeDefaultState();
    const stateStack: RtfFormatState[] = [];

    // Destination: hova megy az aktuális adat
    type Dest = 'body' | 'fonttbl' | 'colortbl' | 'stylesheet' | 'info' | 'pict' | 'skip' | 'field' | 'footnote' | 'listtext' | 'shp';
    let dest: Dest = 'body';
    const destStack: Dest[] = [];

    // \ucN — a \uN után kihagyandó fallback karakterek száma (alap 1)
    let skipAfterUnicode = 1;
    // Kódlap (\ansicpg1250 a magyar)
    let codepage = 1252;
    // \* jelzés — a KÖVETKEző vezérlőszóhoz tartozó destination kihagyandó
    let pendingSkipMark = false;

    // Alap betűméret (root \fsN) — az ettől való ELTÉRÉST írjuk csak ki
    let defaultFontSize: number | null = null;
    let sawRootFs = false;

    // \info kinyerés
    let infoCapture: 'title' | 'author' | null = null;
    let infoTitle = '';
    let infoAuthor = '';

    // \pict gyűjtés
    let pictHex: string[] = [];
    let pictType: 'png' | 'jpeg' | 'wmf' | 'emf' | null = null;

    // fonttbl / colortbl / stylesheet részeredmények
    let fontNum: number | null = null;
    let fontNameBuf: string[] = [];
    let colorRgb = { r: -1, g: -1, b: -1 };
    let styleNum: number | null = null;
    let styleNameBuf: string[] = [];

    const finishStyleCapture = (): void => {
        const name = styleNameBuf.join('').trim().toLowerCase();
        // Stílusnevek: "heading N" (EN), "címsor N" (HU), "berschrift N" (DE),
        // "título N" (ES), "nagłówek N" (PL), "Titre N"/"Heading N" (FR/EN)
        const m = /(?:heading|címsor|berschrift|t\u00edtulo|nag\u0142\u00f3wek|titre|rubrik)\s*(\d)/.exec(name);
        if (styleNum != null && m) {
            const lvl = parseInt(m[1], 10);
            if (lvl >= 1 && lvl <= 6) headingStyles.set(styleNum, lvl);
        }
        if (styleNum != null && (name === 'title' || name === 'cím' || name === 'titel')) {
            headingStyles.set(styleNum, 1);
        }
        styleNum = null;
        styleNameBuf = [];
    };

    const finishFontCapture = (): void => {
        let name = fontNameBuf.join('').trim().replace(/;+$/, '').trim();
        if (fontNum != null && name) fonts.set(fontNum, name);
        fontNum = null;
        fontNameBuf = [];
    };

    const finishColorCapture = (): void => {
        if (colorRgb.r >= 0 && colorRgb.g >= 0 && colorRgb.b >= 0) {
            const hex = (v: number) => v.toString(16).padStart(2, '0');
            colors.push(`#${hex(colorRgb.r)}${hex(colorRgb.g)}${hex(colorRgb.b)}`);
        } else {
            colors.push(''); // "auto" szín helyőrző
        }
        colorRgb = { r: -1, g: -1, b: -1 };
    };

    const pushPict = (): void => {
        if (pictType === 'wmf' || pictType === 'emf') {
            warnings.push('Az RTF-fájl WMF/EMF típusú képet tartalmaz — a böngészők ezt nem jelenítik meg, ez a kép kihagyva.');
        } else if ((pictType === 'png' || pictType === 'jpeg') && pictHex.length > 0) {
            const b64 = hexToBase64(pictHex.join(''));
            if (b64) {
                const mime = pictType === 'png' ? 'image/png' : 'image/jpeg';
                currentRun.pushRaw(`<img src="data:${mime};base64,${b64}" style="max-width: 100%;">`);
            } else {
                warnings.push('Egy RTF-be ágyazott kép dekódolása nem sikerült (a szöveg érintetlen maradt).');
            }
        }
        pictHex = [];
        pictType = null;
    };

    const flushParagraph = (): void => {
        const runHtml = currentRun.toHtml();
        if (runHtml.length > 0) {
            const align = currentRun.align || 'left';
            paragraphs.push({ run: runHtml, align, headingLevel: currentRun.headingLevel });
        }
        currentRun = new HtmlRun();
    };

    // ── Fő ciklus ──────────────────────────────────────────────────────────
    let i = 0;
    const n = rtf.length;
    let textBuf = '';

    /** A futam eleji igazítás/címsor rögzítése az ELSŐ kiírásnál. */
    const markRunStart = (): void => {
        if (currentRun.align === null) {
            currentRun.align = st.align;
            // Címsorszint: először a stílus-térkép, majd \outlinelevel
            let lvl = 0;
            if (st.styleNum != null && headingStyles.has(st.styleNum)) {
                lvl = headingStyles.get(st.styleNum)!;
            } else if (st.outlineLevel >= 1 && st.outlineLevel <= 6) {
                lvl = st.outlineLevel;
            }
            currentRun.headingLevel = lvl;
        }
    };

    const flushTextBuf = (): void => {
        if (textBuf.length === 0) return;
        if (dest === 'body' || dest === 'field') {
            markRunStart();
            currentRun.pushText(textBuf, st, fonts, colors, defaultFontSize);
        } else if (dest === 'fonttbl') {
            fontNameBuf.push(textBuf);
        } else if (dest === 'stylesheet') {
            styleNameBuf.push(textBuf);
        } else if (dest === 'info' && infoCapture === 'title') {
            infoTitle += textBuf;
        } else if (dest === 'info' && infoCapture === 'author') {
            infoAuthor += textBuf;
        }
        textBuf = '';
    };

    while (i < n) {
        const ch = rtf[i];

        if (ch === '{') {
            flushTextBuf();
            infoCapture = null; // info-alcsoport vége
            stateStack.push({ ...st });
            destStack.push(dest);
            i++;
            continue;
        }
        if (ch === '}') {
            flushTextBuf();
            infoCapture = null;
            if (dest === 'fonttbl') finishFontCapture();
            else if (dest === 'colortbl') finishColorCapture();
            else if (dest === 'stylesheet') finishStyleCapture();
            else if (dest === 'pict') pushPict();
            st = stateStack.pop() || makeDefaultState();
            dest = destStack.pop() || 'body';
            i++;
            continue;
        }
        if (ch === '\\') {
            flushTextBuf();
            const next = rtf[i + 1];
            if (next === undefined) break;

            // ── Vezérlőszimbólum (nem betű) ──
            if (!/[a-zA-Z]/.test(next)) {
                if (next === "'") {
                    const h1 = rtf[i + 2];
                    const h2 = rtf[i + 3];
                    if (h1 !== undefined && h2 !== undefined && /[0-9a-fA-F]/.test(h1) && /[0-9a-fA-F]/.test(h2)) {
                        const decoded = decodeHexByte((parseInt(h1, 16) << 4) | parseInt(h2, 16), codepage);
                        if (dest === 'body' || dest === 'field') {
                            markRunStart();
                            textBuf += decoded;
                        } else if (dest === 'fonttbl') fontNameBuf.push(decoded);
                        else if (dest === 'stylesheet') styleNameBuf.push(decoded);
                        else if (dest === 'info' && infoCapture === 'title') infoTitle += decoded;
                        else if (dest === 'info' && infoCapture === 'author') infoAuthor += decoded;
                        i += 4;
                        continue;
                    }
                    i += 2;
                    continue;
                }
                switch (next) {
                    case '{': case '}': case '\\':
                        if (dest === 'body' || dest === 'field') { markRunStart(); textBuf += next; }
                        else if (dest === 'fonttbl') fontNameBuf.push(next);
                        else if (dest === 'stylesheet') styleNameBuf.push(next);
                        break;
                    case '~': // nem törhető szóköz
                        if (dest === 'body') { markRunStart(); textBuf += '\u00A0'; }
                        break;
                    case '-': // opcionális elválasztási pont — nem jelenik meg
                        break;
                    case '_': // nem törhető kötőjel
                        if (dest === 'body') { markRunStart(); textBuf += '\u2011'; }
                        break;
                    case '*':
                        // Optional destination jelölő — a következő vezérlőszó
                        // által nyitott célterületet KIHAGYJUK (RTF-spec).
                        pendingSkipMark = true;
                        i += 2;
                        break;
                    default:
                        i += 2;
                        break;
                }
                continue;
            }

            // ── Vezérlőszó: \szó[szám][szóköz] — KORLÁTOZOTT ablakból olvasunk
            //    (max. 40 karakter — a leghosszabb RTF vezérlőszó is rövidebb;
            //    így nincs O(n²) substring-másolás nagy fájloknál)
            const window = rtf.substring(i + 1, i + 41);
            const m = /^([a-zA-Z]+)(-?\d+)?[ ]?/.exec(window);
            if (!m) { i++; continue; }
            const word = m[1].toLowerCase();
            const hasParam = m[2] !== undefined;
            const param = hasParam ? parseInt(m[2], 10) : null;
            i += 1 + m[0].length; // '\' + a teljes egyezés (záró szóközzel együtt)

            // \* jelzés feldolgozása: minden "optional destination" kihagyandó
            if (pendingSkipMark) {
                pendingSkipMark = false;
                dest = 'skip';
                continue;
            }

            switch (word) {
                // ── Destination-nyitók ──
                case 'fonttbl': dest = 'fonttbl'; continue;
                case 'colortbl': dest = 'colortbl'; colors.length = 0; continue;
                case 'stylesheet': dest = 'stylesheet'; continue;
                case 'info': dest = 'info'; continue;
                case 'title': if (dest === 'info') { infoCapture = 'title'; infoTitle = ''; } continue;
                case 'author': if (dest === 'info') { infoCapture = 'author'; infoAuthor = ''; } continue;
                case 'pict': dest = 'pict'; pictHex = []; pictType = null; continue;
                case 'object': dest = 'skip'; continue;
                case 'header': case 'headerl': case 'headerr': case 'headerf':
                case 'footer': case 'footerl': case 'footerr': case 'footerf':
                case 'listtable': case 'listoverridetable': case 'revtbl': case 'rsidtable':
                case 'generator': case 'xmlnstbl': case 'themedata': case 'colorschememapping':
                case 'datastore': case 'latentstyles': case 'listpictures': case 'mmath':
                case 'wgrffmtfilter': case 'template': case 'protusertbl': case 'fchars':
                case 'lchars': case 'panose': case 'falt': case 'faltbi': case 'bkmkstart':
                case 'bkmkend': case 'nonshppict': case 'spv': case 'private':
                    dest = 'skip'; continue;
                case 'footnote': dest = 'footnote'; continue;
                case 'listtext': dest = 'listtext'; continue;
                case 'shp': case 'shprslt': case 'shpinst': case 'shptxt':
                    // Rajzok/alakzatok — a szöveges tartalmuk rendszerint
                    // díszítés; a biztonság kedvéért kihagyjuk
                    dest = 'shp'; continue;
                case 'field': dest = 'field'; continue;
                case 'fldinst': dest = 'skip'; continue;   // mező KÓDJA kihagyva
                case 'fldrslt': dest = 'field'; continue;  // mező EREDMÉNYE = szöveg

                // ── Karakterformázás ──
                case 'b': st.bold = !hasParam || param !== 0; continue;
                case 'i': st.italic = !hasParam || param !== 0; continue;
                case 'ul': st.underline = !hasParam || param !== 0; continue;
                case 'ulnone': st.underline = false; continue;
                case 'uld': case 'uldb': case 'ulth': case 'ulw': case 'ulwave': case 'ulhwave':
                case 'uldash': case 'uldashd': case 'uldashdd': case 'uldbd':
                    st.underline = !hasParam || param !== 0; continue;
                case 'fs':
                    st.fontSize = hasParam ? param : null;
                    if (!sawRootFs && destStack.length <= 1) {
                        defaultFontSize = st.fontSize;
                        sawRootFs = true;
                    }
                    continue;
                case 'f': st.fontNum = hasParam ? param : null; continue;
                case 'cf': st.colorFg = hasParam ? param : null; continue;
                case 'cb': st.colorBg = hasParam ? param : null; continue;
                case 'plain':
                    st.bold = false; st.italic = false; st.underline = false;
                    st.fontSize = null; st.fontNum = null; st.colorFg = null; st.colorBg = null;
                    continue;
                case 'ansicpg':
                    if (hasParam && (param === 1250 || param === 1252 || param === 1251)) codepage = param;
                    continue;

                // ── Bekezdésformázás ──
                case 'ql': st.align = 'left'; continue;
                case 'qc': st.align = 'center'; continue;
                case 'qr': st.align = 'right'; continue;
                case 'qj': case 'qd': st.align = 'justify'; continue;
                case 's':
                    st.styleNum = hasParam ? param : null;
                    continue;
                case 'outlinelevel':
                    st.outlineLevel = hasParam ? Math.max(0, param! + 1) : 0;
                    continue;
                case 'pard':
                    // Bekezdés-tulajdonságok visszaállítása (karakterformázást
                    // NEM törli — az a \plain feladata)
                    st.align = 'left'; st.styleNum = null; st.outlineLevel = 0;
                    continue;

                // ── Strukturális ──
                case 'par':
                    if (dest === 'body' || dest === 'field') {
                        flushTextBuf();
                        flushParagraph();
                    }
                    continue;
                case 'line':
                    if (dest === 'body' || dest === 'field') {
                        markRunStart();
                        currentRun.pushRaw('<br>');
                    }
                    continue;
                case 'tab':
                    if (dest === 'body' || dest === 'field') {
                        markRunStart();
                        textBuf += '\u00A0\u00A0\u00A0\u00A0';
                    }
                    continue;
                case 'page':
                    if (dest === 'body') {
                        markRunStart();
                        currentRun.pushRaw('<div style="page-break-after: always;"></div>');
                    }
                    continue;
                case 'sect': case 'sectd':
                    if (dest === 'body') {
                        flushTextBuf();
                        flushParagraph();
                    }
                    continue;

                // ── Unicode ──
                case 'u': {
                    if (!hasParam) continue;
                    let cp = param!;
                    if (cp < 0) cp += 65536; // RTF előjeles 16-bites érték
                    const chStr = String.fromCharCode(cp);
                    if (dest === 'body' || dest === 'field') {
                        markRunStart();
                        textBuf += chStr;
                    } else if (dest === 'fonttbl') fontNameBuf.push(chStr);
                    else if (dest === 'stylesheet') styleNameBuf.push(chStr);
                    else if (dest === 'info' && infoCapture === 'title') infoTitle += chStr;
                    else if (dest === 'info' && infoCapture === 'author') infoAuthor += chStr;
                    // A \ucN darab fallback karakter kihagyása
                    let toSkip = Math.max(0, skipAfterUnicode);
                    while (toSkip > 0 && i < n) {
                        const c2 = rtf[i];
                        if (c2 === '{' || c2 === '}') break; // csoporthatár — ne fogyasszuk el
                        if (c2 === '\\') {
                            // M14-javítás: a fallback leggyakoribb alakja a \'hh
                            // hexa escape (pl. LibreOffice: "\u337\'3f") — a régi
                            // reguláris csak betűs vezérlőszót ismert, ezért a
                            // \' jelet lenyelve a hexa számjegyek ("f3", "3f")
                            // SZÖVEGKÉNT szivárogtak ki. A hexa escape 1
                            // fallback karakternek számít (4 bájt a bemenetben).
                            if (rtf[i + 1] === "'" && /^[0-9a-fA-F]{2}/.test(rtf.substring(i + 2, i + 4))) {
                                i += 4; toSkip--;
                                continue;
                            }
                            const mm = /^\\([a-zA-Z]+)(-?\d+)? ?/.exec(rtf.substring(i, i + 42));
                            if (mm) { i += mm[0].length; toSkip--; }
                            else { i += 2; toSkip--; }
                        } else {
                            i++; toSkip--;
                        }
                    }
                    continue;
                }
                case 'uc': skipAfterUnicode = hasParam ? Math.max(0, param!) : 1; continue;

                // ── Kép-adatok (\pict-ben) ──
                case 'pngblip': if (dest === 'pict') pictType = 'png'; continue;
                case 'jpegblip': if (dest === 'pict') pictType = 'jpeg'; continue;
                case 'wmetafile': if (dest === 'pict') pictType = 'wmf'; continue;
                case 'emfblip': if (dest === 'pict') pictType = 'emf'; continue;

                case 'bin':
                    // \binN — N bájt nyers bináris adat (ritka; hex helyett)
                    if (hasParam) i += Math.max(0, param!);
                    continue;

                default:
                    // Minden egyéb vezérlőszó (rtf, ansi, deff, lang, li, ri,
                    // sb, sa, brdrb, …): figyelmen kívül hagyjuk
                    continue;
            }
        }

        // ── Sima szöveges karakter ──
        if (dest === 'body' || dest === 'field') {
            markRunStart();
            textBuf += ch;
        } else if (dest === 'fonttbl') {
            if (ch === ';') finishFontCapture();
            else if (ch !== '\n' && ch !== '\r') fontNameBuf.push(ch);
        } else if (dest === 'colortbl') {
            if (ch === ';') finishColorCapture();
        } else if (dest === 'stylesheet') {
            if (ch === ';') finishStyleCapture();
            else if (ch !== '\n' && ch !== '\r') styleNameBuf.push(ch);
        } else if (dest === 'pict') {
            if (/[0-9a-fA-F]/.test(ch)) pictHex.push(ch);
        } else if (dest === 'info') {
            if (infoCapture === 'title') infoTitle += ch;
            else if (infoCapture === 'author') infoAuthor += ch;
        }
        // skip / footnote / listtext / shp: szöveg eldobva
        i++;
    }

    // Záró kiírás
    flushTextBuf();
    flushParagraph();

    if (paragraphs.length === 0) {
        warnings.push('Az RTF-fájlban nem található olvasható szöveg.');
    }

    // Bekezdések → HTML
    const htmlParts: string[] = [];
    for (const p of paragraphs) {
        const styleAttr = p.align !== 'left' ? ` style="text-align: ${p.align};"` : '';
        if (p.headingLevel >= 1 && p.headingLevel <= 6) {
            htmlParts.push(`<h${p.headingLevel}${styleAttr}>${p.run || '<br>'}</h${p.headingLevel}>`);
        } else {
            htmlParts.push(`<p${styleAttr}>${p.run || '<br>'}</p>`);
        }
    }

    return {
        html: htmlParts.join('\n'),
        warnings,
        title: infoTitle.trim() || undefined,
        author: infoAuthor.trim() || undefined,
    };
};
