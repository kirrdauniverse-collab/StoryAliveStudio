// ─── HELYI FORMÁZÓ-MOTOR (C1, 2026-11-08 — Kiro lib/ai-actions.ts mintája) ───
// Determinisztikus, AI-HÍVÁS NÉLKÜLI formázás: markdown címsorok, NAGYBETŰS
// sorok, idézetek, listák → HTML; speciális módok forgatókönyvre (Hollywoodi
// szabvány) és önéletrajzra. Érték: AZONNALI, ingyenes, offline — a
// forgatókönyv-formázó kifejezetten jól párosul a SCREENPLAY sablonnal.
//
// KIRO-KÜLÖNBSÉG: a Kiro inline stílusokat tett a <p>-kre, amit a MI
// ContentSanitizer-ünk letörölne. Ezért itt CSS-OSZTÁLYOKAT használunk
// (screenplay-* / resume-section), amelyek túlélik a fertőtlenítést — a
// végleges formázást az index.css szabályai adják.

import { BookConfiguration } from '../types';

/** HTML-escape: csak az & karaktert (a többi ritkán fordul elő szövegként). */
const escHtml = (s: string): string =>
    s.replace(/&(?![a-zA-Z#]\w*;)/g, '&amp;');

export const LOCAL_FORMAT_CONFIRMATION = [
    'FIGYELEM: a Gyors formázás a szerkesztőből kinyert egyszerű szövegből építi újra a dokumentumot.',
    'A művelet eltávolítja a képeket, az AI-utasítás-jelöléseket, a hivatkozásokat, a táblázatokat és a kézi HTML-formázást.',
    'Az eredeti kéziraton ne használd biztonsági másolat nélkül. Előbb ments külön .story példányt!',
    'A folytatással elfogadod a felsorolt tartalmi és formázási veszteségeket. Folytatod?'
].join('\n');

// ═════════════════════════════════════════════════════════════════════════
// 1. ÁLTALÁNOS FORMÁZÓ — markdown #, ALL CAPS címek, idézetek, listák
// ═════════════════════════════════════════════════════════════════════════
export const formatGeneralHtml = (text: string): string => {
    const lines = text.split('\n');
    const result: string[] = [];
    let i = 0;

    while (i < lines.length) {
        const line = lines[i].trim();

        // Üres sor – bekezdéshatár
        if (!line) { i++; continue; }

        // Fejléc felismerés: # markdown
        if (line.startsWith('#')) {
            const level = (line.match(/^#+/) ?? [''])[0].length;
            const content = line.replace(/^#+\s*/, '').trim();
            if (content) result.push(`<h${Math.min(level, 3)}>${escHtml(content)}</h${Math.min(level, 3)}>`);
            i++; continue;
        }

        const words = line.split(/\s+/).filter(Boolean);
        const isShort = line.length < 70;
        const noEndPunct = !/[.?!:,;…]$/.test(line);
        const startsUpper = /^[A-ZÁÉÍÓÖŐÚÜŰ"„«]/.test(line);
        const isAllCaps = words.length >= 2 && words.every(w => w === w.toUpperCase() && /[A-ZÁÉÍÓÖŐÚÜŰ]/.test(w));

        // ALL CAPS fejléc
        if (isAllCaps && words.length >= 2 && words.length <= 5 && noEndPunct) {
            result.push(`<h2>${escHtml(line)}</h2>`);
            i++; continue;
        }

        // Fejezet/cím: rövid, nagybetűvel kezd, nincs pont, max 5 szó, üres sor után
        const prevLine = i > 0 ? lines[i - 1].trim() : '';
        const isAfterBlank = !prevLine;
        if (isShort && noEndPunct && startsUpper && words.length <= 5 && isAfterBlank && words.length >= 2) {
            result.push(`<h3>${escHtml(line)}</h3>`);
            i++; continue;
        }

        // Idézet
        if (line.startsWith('>') || (line.startsWith('„') && line.endsWith('"')) || (line.startsWith('"') && line.endsWith('"'))) {
            const content = line.replace(/^>\s*/, '');
            result.push(`<blockquote><p>${escHtml(content)}</p></blockquote>`);
            i++; continue;
        }

        // Lista: - * •
        // (Az innerText bekezdéshatáron DUPLA újsort tesz — a listaelemek
        // közti üres sorokat átugorjuk, hogy egybefüggő listát kapjunk.)
        if (/^[-*•]\s+/.test(line)) {
            const items: string[] = [];
            while (i < lines.length) {
                const l = lines[i].trim();
                if (!l) { i++; continue; }
                if (!/^[-*•]\s+/.test(l)) break;
                items.push(`<li>${escHtml(l.replace(/^[-*•]\s+/, ''))}</li>`);
                i++;
            }
            result.push(`<ul>${items.join('')}</ul>`);
            continue;
        }

        // Számozott lista
        if (/^\d+\.\s+/.test(line)) {
            const items: string[] = [];
            while (i < lines.length) {
                const l = lines[i].trim();
                if (!l) { i++; continue; }
                if (!/^\d+\.\s+/.test(l)) break;
                items.push(`<li>${escHtml(l.replace(/^\d+\.\s+/, ''))}</li>`);
                i++;
            }
            result.push(`<ol>${items.join('')}</ol>`);
            continue;
        }

        // Normál bekezdés (a következő nem-üres sorokkal együtt)
        const paraLines: string[] = [line];
        i++;
        while (i < lines.length) {
            const next = lines[i].trim();
            if (!next) break;
            if (/^#+/.test(next) || /^[-*•]\s+/.test(next) || /^\d+\.\s+/.test(next)) break;
            paraLines.push(next);
            i++;
        }

        const paraText = paraLines.join(' ').trim();
        if (paraText) result.push(`<p>${escHtml(paraText)}</p>`);
    }

    return result.join('\n');
};

// ═════════════════════════════════════════════════════════════════════════
// 2. FORGATÓKÖNYV-FORMÁZÓ — Hollywoodi szabvány (osztály-alapú stílusokkal)
// ═════════════════════════════════════════════════════════════════════════
export const formatScreenplayHtml = (text: string): string => {
    const lines = text.split('\n');
    const result: string[] = [];

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line) { result.push('<p>&nbsp;</p>'); continue; }

        // Jelenetfejléc: INT. / EXT. kezdetű
        if (/^(INT\.|EXT\.|INT\/EXT\.|I\/E\.)/i.test(line)) {
            result.push(`<p class="screenplay-scene"><b>${escHtml(line.toUpperCase())}</b></p>`);
            continue;
        }

        // Átmenet: CUT TO, FADE IN, FADE OUT stb.
        if (/^(CUT TO:|FADE (IN|OUT|TO):|DISSOLVE TO:|SMASH CUT:|MATCH CUT:)/i.test(line)) {
            result.push(`<p class="screenplay-transition"><b>${escHtml(line.toUpperCase())}</b></p>`);
            continue;
        }

        // Zárójelben: (V.O.) (O.S.) (CONT'D) stb.
        if (/^\(.*\)$/.test(line)) {
            result.push(`<p class="screenplay-parenthetical">${escHtml(line)}</p>`);
            continue;
        }

        // Karakternév: rövid, ALL CAPS, nincs írásjel
        const words = line.split(/\s+/).filter(Boolean);
        const isAllCaps = words.length >= 1 && words.length <= 4 && words.every(w => w === w.toUpperCase() && /[A-ZÁÉÍÓÖŐÚÜŰ]/.test(w));
        if (isAllCaps && !/[.?!,;:]$/.test(line)) {
            result.push(`<p class="screenplay-character"><b>${escHtml(line)}</b></p>`);
            continue;
        }

        // Dialógus: ha az előző ÉRTELMEZŐ sor karakternév vagy zárójelben volt
        // (a köztes üres sorokat — <p>&nbsp;</p> — átugorjuk: a belső
        // forgatókönyv-formátumban a karakter és a dialógus közt gyakran
        // van üres sor).
        const prevIsChar = (() => {
            for (let j = result.length - 1; j >= 0; j--) {
                const s = result[j];
                if (s === '<p>&nbsp;</p>' || s === '') continue;
                return s.includes('screenplay-character') || s.includes('screenplay-parenthetical');
            }
            return false;
        })();
        if (prevIsChar) {
            result.push(`<p class="screenplay-dialogue">${escHtml(line)}</p>`);
            continue;
        }

        // Akció sor
        result.push(`<p>${escHtml(line)}</p>`);
    }

    return result.join('\n');
};

// ═════════════════════════════════════════════════════════════════════════
// 3. ÖNÉLETRAJZ-FORMÁZÓ — szekciófejlécek + listák
// ═════════════════════════════════════════════════════════════════════════
export const formatResumeHtml = (text: string): string => {
    const lines = text.split('\n');
    const result: string[] = [];
    let i = 0;

    while (i < lines.length) {
        const line = lines[i].trim();
        if (!line) { i++; continue; }

        // Szekció fejléc: ALL CAPS, rövid
        const words = line.split(/\s+/).filter(Boolean);
        const isAllCaps = words.length >= 1 && words.length <= 5 && words.every(w => w === w.toUpperCase() && /[A-ZÁÉÍÓÖŐÚÜŰ]/.test(w));
        if (isAllCaps && line.length < 40) {
            result.push(`<h2 class="resume-section">${escHtml(line)}</h2>`);
            i++; continue;
        }

        // Lista elem
        if (/^[-•]\s+/.test(line)) {
            const items: string[] = [];
            while (i < lines.length) {
                const l = lines[i].trim();
                if (!l) { i++; continue; }
                if (!/^[-•]\s+/.test(l)) break;
                items.push(`<li>${escHtml(l.replace(/^[-•]\s+/, ''))}</li>`);
                i++;
            }
            result.push(`<ul>${items.join('')}</ul>`);
            continue;
        }

        // Normál sor
        result.push(`<p>${escHtml(line)}</p>`);
        i++;
    }

    return result.join('\n');
};

// ═════════════════════════════════════════════════════════════════════════
// BELÉPÉSI PONT — a publikáció típusa szerint választ formázót
// ═════════════════════════════════════════════════════════════════════════
export const localFormat = (text: string, config?: BookConfiguration): string => {
    const pubType = config?.publicationType;
    if (pubType === 'SCREENPLAY') return formatScreenplayHtml(text);
    if (pubType === 'CV_RESUME') return formatResumeHtml(text);
    return formatGeneralHtml(text);
};
