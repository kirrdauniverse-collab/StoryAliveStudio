// AI Szövegfeldolgozó segédfüggvények
// import { HarmCategory, HarmBlockThreshold, SafetySetting } from "@google/genai";
export enum HarmCategory {
    HARM_CATEGORY_HARASSMENT = "HARM_CATEGORY_HARASSMENT",
    HARM_CATEGORY_HATE_SPEECH = "HARM_CATEGORY_HATE_SPEECH",
    HARM_CATEGORY_SEXUALLY_EXPLICIT = "HARM_CATEGORY_SEXUALLY_EXPLICIT",
    HARM_CATEGORY_DANGEROUS_CONTENT = "HARM_CATEGORY_DANGEROUS_CONTENT",
    HARM_CATEGORY_CIVIC_INTEGRITY = "HARM_CATEGORY_CIVIC_INTEGRITY"
}
export enum HarmBlockThreshold {
    BLOCK_NONE = "BLOCK_NONE",
    BLOCK_LOW_AND_ABOVE = "BLOCK_LOW_AND_ABOVE",
    BLOCK_MEDIUM_AND_ABOVE = "BLOCK_MEDIUM_AND_ABOVE",
    BLOCK_ONLY_HIGH = "BLOCK_ONLY_HIGH"
}
export interface SafetySetting {
    category: HarmCategory;
    threshold: HarmBlockThreshold;
}


import { logger } from '../loggerService';

export const stripHtml = (html: string): string => {
    if (typeof document === 'undefined') return html;
    const tmp = document.createElement("DIV");
    tmp.innerHTML = html;
    return tmp.textContent || tmp.innerText || "";
};

export const simplifyHtmlForAI = (html: string): string => {
    if (!html) return "";
    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = html;

    // HIBA JAVÍTÁS (2026-10-28): Korábban az ÖSSZES HTML attribútumot
    // megtartottuk (style, class, data-*, src, stb.), ami hatalmas szöveg-
    // növekedést okozott (pl. 18870 kar. → 332092 kar.). A felhasználó
    // panasza szerint "a képeket is elküldi szöveges feldolgozásra" és
    // "egy modell se kapjon felesleges információkat".
    //
    // HIBA JAVÍTÁS (2026-10-28, MÁSODIK KÖR): A korábbi javítás megtartotta
    // az összes HTML tag-et (<span>, <b>, <i>, stb.), csak az attribútumokat
    // távolította el. De a HTML tagek is növelik a szöveg hosszát (pl.
    // "<h1 data-type="title"><b><span><span><span><span><span>Króm és Kéj</span>&nbsp;</span></span></span></span></b></h1>"
    // 58182 kar. lett). A felhasználó szerint a teszt szöveg 18870 kar. —
    // ez a szöveges tartalom (HTML tagek nélkül).
    //
    // MEGOLDÁS: a felesleges HTML tageket "kicsomagoljuk" (csak a szöveget
    // tartjuk meg), csak a strukturálisan fontos tageket hagyjuk meg:
    // - <h1>, <h2>, <h3>, <h4>, <h5>, <h6> — címsorok (attribútum nélkül)
    // - <p> — bekezdések
    // - <br> — sortörések
    // - <img> — képek (csak alt attribútum)
    // - <a> — linkek (csak href attribútum)
    // - <ul>, <ol>, <li> — listák
    // - <blockquote> — idézetek
    // - <table>, <tr>, <td>, <th> — táblázatok
    //
    // KICSOMAGOLJUK (csak a szöveget tartjuk meg):
    // - <span>, <b>, <i>, <strong>, <em>, <u>, <s>, <small>, <sub>, <sup>
    // - <font>, <mark>, <del>, <ins>, <code>, <pre>
    // - <div> — csak a tartalom
    // - minden egyéb ismeretlen tag
    //
    // ELTÁVOLÍTJUK: style, class, id, data-*, és minden attribútum
    // (kivéve href és alt).
    const STRUCTURAL_TAGS = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'br', 'img', 'a', 'ul', 'ol', 'li', 'blockquote', 'table', 'tr', 'td', 'th', 'thead', 'tbody', 'hr']);

    const processNode = (node: Node): string => {
        if (node.nodeType === Node.TEXT_NODE) return node.textContent || '';
        if (node.nodeType === Node.ELEMENT_NODE) {
            const el = node as HTMLElement;
            const tagName = el.tagName.toLowerCase();

            // Képek: csak az alt attribútumot tartjuk meg.
            if (tagName === 'img') {
                const alt = el.getAttribute('alt') || '';
                return alt ? `<img alt="${alt}">` : '<img>';
            }

            // Linkek: csak az href attribútumot tartjuk meg.
            if (tagName === 'a') {
                const href = el.getAttribute('href') || '';
                return `<a href="${href}">${Array.from(node.childNodes).map(processNode).join('')}</a>`;
            }

            // Strukturális tagek: attribútumok nélkül.
            if (STRUCTURAL_TAGS.has(tagName)) {
                if (tagName === 'br' || tagName === 'hr') {
                    return `<${tagName}>`;
                }
                return `<${tagName}>${Array.from(node.childNodes).map(processNode).join('')}</${tagName}>`;
            }

            // Egyéb tagek (span, b, i, strong, em, div, font, stb.):
            // kicsomagoljuk — csak a tartalmat adjuk vissza.
            return Array.from(node.childNodes).map(processNode).join('');
        }
        return '';
    };

    return processNode(tempDiv);
};

export function normalizeInput(raw: string): string {
    if (!raw) return "";
    return raw
        .replace(/[\u200B-\u200D\uFEFF]/g, '')
        .replace(/\r\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

export function splitIntoParagraphChunks(text: string, maxLength = 4000): string[] {
    if (!text || !text.trim()) return [];

    // HIBA 1 JAVÍTÁS: Mindig teljes mondatokkal dolgozunk — sose vágjunk mondat közepén.
    // - Ha egy chunk túl hosszú lenne, kerekítsük LE (a következő mondat határáig vágjuk)
    // - Ha egy chunk túl rövid lenne, kerekítsük FEL (a következő bekezdésből fűzzünk hozzá mondatokat)
    // - Egyetlen mondatot sose vágunk el, még akkor sem, ha önmagában hosszabb maxLength-nél.

    // HIBA JAVÍTÁS (2026-10-22): A mondat regex nem bonthat pontokat számok
    // között (pl. "1.5em", "0.5px", "font-size: 1.15"). A HTML attribútumokban
    // lévő CSS értékek pontjait NE tekintsük mondatvégnek. Ehhez a regex
    // használ lookbehind-ot: a pont csak akkor mondatvég, ha NEM szám előzi meg.
    // Támogatás: modern böngészők (ES2018+). Ha a lookbehind nem támogatott,
    // fallback a régi regexre.
    let sentenceRegex: RegExp;
    try {
        // ES2018+ lookbehind: pont csak akkor mondatvég, ha nem szám előzi meg.
        // Ez megakadályozza, hogy a "1.5em", "0.5px", "font-size: 1.15" értékek
        // mondat-határokként legyenek értelmezve.
        sentenceRegex = /(?<![0-9])[^.!?]*[.!?]+["'""'')\]]*|\S[^.!?]*$/g;
    } catch {
        // Fallback: régi regex (lookbehind nem támogatott, pl. régi Safari)
        sentenceRegex = /[^.!?]*[.!?]+["'""'')\]]*|\S[^.!?]*$/g;
    }

    // 1. Tokenizálás: bekezdésekre, majd azokon belül mondatokra.
    // A bekezdés-határokat (\n\n) külön tokenként kezeljük, hogy a struktúra megmaradjon.
    type Token = { text: string; isParagraphBreak: boolean };
    const tokens: Token[] = [];

    // Bekezdésekre bontás (2+ újsor = bekezdés-határ)
    const paragraphs = text.split(/\n{2,}/);
    for (let pi = 0; pi < paragraphs.length; pi++) {
        const p = paragraphs[pi];
        if (!p) continue;

        // Ha a bekezdés csak whitespace, kihagyjuk (a \n{2,} már elválasztotta)
        if (!p.trim()) continue;

        // Mondatokra bontás a javított regex-szel
        const matches = p.match(sentenceRegex) || [p];

        for (const s of matches) {
            if (s && s.trim()) {
                tokens.push({ text: s, isParagraphBreak: false });
            }
        }

        // Bekezdés határ jelölése (kivéve az utolsó után)
        if (pi < paragraphs.length - 1) {
            tokens.push({ text: '\n\n', isParagraphBreak: true });
        }
    }

    // 2. Tokenek halmozása chunkokba, a maxLength tiszteletben tartásával.
    const chunks: string[] = [];
    let currentChunk = '';

    const flush = () => {
        if (currentChunk.trim()) {
            chunks.push(currentChunk.trim());
        }
        currentChunk = '';
    };

    for (const token of tokens) {
        const prospectiveLength = currentChunk.length + token.text.length;
        const tokenTooLong = token.text.length > maxLength;

        if (!tokenTooLong && prospectiveLength > maxLength && currentChunk.length > 0) {
            // HIBA JAVÍTÁS (2026-10-22): RUGALMAS csomagméret — a felhasználó
            // kérése: "Ha a 10000. karakternél épp még 3 szó van a megkezdett
            // mondatba, akkor ne vágja le szigorúan a mondatot! Ha túl sok van
            // hátra a mondatból, akkor viszont vágja vissza az előző mondat
            // végéig. Tehát legyen egy kicsit rugalmas a beállított karakterszám."
            //
            // Új logika: a maxLength elérésekor a KÖVETKEZŐ mondat hosszát
            // nézzük (nem a jelenlegi csomag hosszát, mint a régi logika):
            // - Ha a következő mondat RÖVID (pár szó, < 100 karakter vagy
            //   < 15 szó), hozzáadjuk (kicsit túllépve a maxLength-et). Ez a
            //   "pár szó hátra" eset — a csomag mérete rugalmasan túllép.
            // - Ha a következő mondat HOSSZÚ (sok hátra van), nem adjuk hozzá —
            //   flush, új csomag a következő mondattal. Ez a "túl sok hátra"
            //   eset — a jelenlegi csomag a jelenlegi mondatokkal zárul.
            //
            // A régi logika (currentChunk.length < maxLength * 0.25) a csomag
            // hosszát nézte — ha a csomag rövid, hozzáadjuk a következő mondatot.
            // De ez hibás volt: ha a csomag már majdnem tele, és a következő
            // mondat rövid, a régi logika nem adta hozzá. Az új logika a
            // következő mondat hosszát nézi, ami ésszerűbb.
            const tokenWordCount = token.text.trim().split(/\s+/).filter(Boolean).length;
            const tokenCharCount = token.text.length;
            // "Rövid" mondat: < 100 karakter VAGY < 15 szó.
            // Ez a "pár szó hátra" küszöb — a csomag mérete rugalmasan túlléphet.
            const isShortSentence = tokenCharCount < 100 || tokenWordCount < 15;

            if (isShortSentence) {
                // A következő mondat rövid — hozzáadjuk, kicsit túllépve.
                // Ez a "3 szó hátra" eset — a csomag mérete rugalmas.
                currentChunk += token.text;
            } else {
                // A következő mondat hosszú — flush, új csomag a következő
                // mondattal. Ez a "túl sok hátra" eset — a jelenlegi csomag
                // a jelenlegi mondatokkal zárul.
                flush();
                currentChunk = token.text;
            }
        } else {
            currentChunk += token.text;
        }
    }
    flush();

    // 3. Ha az utolsó chunk túl rövid (< 15% maxLength), fűzzük az előzőhöz.
    // Ez biztosítja, hogy ne maradjon egy apró "maradék" chunk a végén.
    if (chunks.length >= 2) {
        const lastChunk = chunks[chunks.length - 1];
        if (lastChunk.length < maxLength * 0.15) {
            chunks[chunks.length - 2] = (chunks[chunks.length - 2] + '\n\n' + lastChunk).trim();
            chunks.pop();
        }
    }

    // HIBA JAVÍTÁS (2026-10-22): FALLBACK — ha a mondat-alapú vágás túl sok
    // apró csomagot hoz létre (a várt szám többszörösét), az azt jelenti, hogy
    // a szöveg HTML/CSS pontokat tartalmaz, amiket a regex nem tudott megfelelően
    // kezelni. Ilyenkor egyszerű karakter-alapú vágást használunk, ami garantáltan
    // maxLength körüli csomagokat hoz létre (mondatok közepén is vághat, de ez
    // jobb, mint 27 apró csomag 10000 karakteres beállításnál).
    //
    // A "várható csomagszám" = ceil(textLength / maxLength). Ha a tényleges
    // csomagszám > várható * 2 (és a várható > 2), használjuk a fallback-et.
    // A 2× küszöb (nem 3×) konzervatívabb — elég egy kis túllépés is.
    const expectedChunks = Math.ceil(text.length / maxLength);
    if (expectedChunks > 2 && chunks.length > expectedChunks * 2) {
        console.warn(`[AIText] Csomagolási hiba észlelve: ${chunks.length} csomag (várható: ~${expectedChunks}). HTML/CSS pontok miatt túl sok apró csomag. Fallback: karakter-alapú vágás.`);
        const fallbackChunks: string[] = [];
        for (let i = 0; i < text.length; i += maxLength) {
            fallbackChunks.push(text.substring(i, i + maxLength));
        }
        return fallbackChunks.filter(val => val.trim().length > 0);
    }

    return chunks.filter(val => val.trim().length > 0);
}

export const extractJson = (text: string): any[] => {
    if (!text) return [];

    const safeJsonParse = (str: string): any => {
        try {
            return JSON.parse(str);
        } catch (e) {
            const repaired = str.replace(/"([^"\\]*(?:\\.[^"\\]*)*)"/gs, (match) => {
                return match.replace(/\r?\n/g, '\\n');
            });
            try {
                return JSON.parse(repaired);
            } catch (e2) {
                throw e;
            }
        }
    };

    // HIBA 6 JAVÍTÁS: Ha a modell wrapper objektumban adja vissza a tömböt
    // (pl. { "suggestions": [...] } vagy { "results": [...] }), kicsomagoljuk.
    const unwrapIfWrapped = (parsed: any): any[] => {
        if (Array.isArray(parsed)) return parsed;
        if (parsed && typeof parsed === 'object') {
            // Gyakori wrapper kulcsok ellenőrzése
            const wrapperKeys = ['suggestions', 'results', 'items', 'data', 'changes', 'edits', 'output'];
            for (const key of wrapperKeys) {
                if (Array.isArray(parsed[key])) return parsed[key];
            }
            // Ha egyetlen objektumot kaptunk, csomagoljuk tömbbe
            return [parsed];
        }
        return [];
    };

    let cleanText = text
        .replace(/"""/g, '"')
        .replace(/''/g, '"')
        .replace(/`/g, '"')
        .replace(/"{2,}/g, '"');

    const candidates: any[] = [];

    try {
        const direct = safeJsonParse(cleanText.trim());
        const unwrapped = unwrapIfWrapped(direct);
        if (Array.isArray(unwrapped) && unwrapped.length > 0) candidates.push(unwrapped);
    } catch (e) {}

    const jsonBlocks = cleanText.match(/```(?:json)?\s*([\s\S]*?)\s*```/gi);
    if (jsonBlocks) {
        for (const block of jsonBlocks) {
            try {
                const content = block.replace(/```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
                const parsed = safeJsonParse(content);
                const unwrapped = unwrapIfWrapped(parsed);
                if (Array.isArray(unwrapped) && unwrapped.length > 0) candidates.push(unwrapped);
            } catch (e) {}
        }
    }

    const findBlocks = (input: string) => {
        const results: any[] = [];
        const arrayRegex = /\[\s*\{[\s\S]*\}\s*\]/g;
        let aMatch;
        while ((aMatch = arrayRegex.exec(input)) !== null) {
            try {
                const parsed = safeJsonParse(aMatch[0]);
                if (Array.isArray(parsed)) results.push(parsed);
            } catch (e) {}
        }
        const objectRegex = /\{[\s\S]*?\}/g;
        let oMatch;
        while ((oMatch = objectRegex.exec(input)) !== null) {
            try {
                const parsed = safeJsonParse(oMatch[0]);
                if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
                    const unwrapped = unwrapIfWrapped(parsed);
                    if (Array.isArray(unwrapped) && unwrapped.length > 0) {
                        results.push(unwrapped);
                    } else {
                        results.push([parsed]);
                    }
                }
            } catch (e) {}
        }
        return results;
    };

    candidates.push(...findBlocks(cleanText));
    if (candidates.length > 0) {
        return candidates.sort((a, b) => b.length - a.length)[0];
    }
    return [];
};

export const chunkHtmlContent = (html: string, limit: number): string[] => {
    if (html.length <= limit) return [html];
    const chunks: string[] = [];
    const regex = /(<\/p>|<\/div>|<br\s*\/?>|<\/h[1-6]>)/i;
    const parts = html.split(regex);
    let currentChunk = "";
    for (let i = 0; i < parts.length; i++) {
        const part = parts[i];
        if ((currentChunk.length + part.length) > limit && currentChunk.length > 0) {
            chunks.push(currentChunk);
            currentChunk = part;
        } else {
            currentChunk += part;
        }
    }
    if (currentChunk.length > 0) chunks.push(currentChunk);
    return chunks;
};

export const protectImages = (html: string): { protectedHtml: string, imageMap: Map<string, string> } => {
    // HIBA 5 JAVÍTÁS: A képek helyőrzőkre cserélése, mielőtt az API-hoz küldenénk.
    // Új, egyszerűbb helyőrző formátum: [IMAGE: fájlnév] — könnyen felismerhető az AI számára,
    // és nem téveszthető össze HTML/XML tag-ekkel (régi formátum: [[IMAGE|SIZE:...|ID:0]]).
    // A map-ben a helyőrzőhöz tartozik az eredeti <img> tag, amit később visszaállítunk.
    const imageMap = new Map<string, string>();
    let counter = 0;
    const protectedHtml = html.replace(/<img([^>]+)>/gi, (match, attrs: string) => {
        const id = counter++;
        // Hasznos metaadatok kinyerése a helyőrzőhöz
        const srcMatch = attrs.match(/\bsrc=["']([^"']+)["']/i);
        const altMatch = attrs.match(/\balt=["']([^"']*)["']/i);
        const filename = srcMatch
            ? (srcMatch[1].split('/').pop()?.split('?')[0] || srcMatch[1])
            : `image-${id}`;
        const alt = altMatch ? altMatch[1] : '';

        // Egyedi helyőrző formátum: [IMAGE:id: fájlnév]
        // Az id biztosítja az egyediséget (esetleges azonos fájlnév esetén is).
        const placeholder = alt
            ? `[IMAGE:${id}: ${filename} | ${alt}]`
            : `[IMAGE:${id}: ${filename}]`;
        imageMap.set(placeholder, match);
        return placeholder;
    });
    return { protectedHtml, imageMap };
};

export const restoreImages = (text: string, imageMap: Map<string, string>): string => {
    if (typeof text !== 'string') return text || "";
    let restored = text;
    imageMap.forEach((val, key) => { 
        const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const regex = new RegExp(escapedKey, 'gi');
        restored = restored.replace(regex, val);
    });
    return restored;
};

export const applySafiRule = (html: string): string => {
    if (typeof html !== 'string') return html || "";
    let processed = html.replace(/(<p[^>]*>|<br\s*\/?>|^)\s*(-|—|–)/g, '$1–');
    processed = processed.replace(/(<p[^>]*>|<br\s*\/?>|^)\s*–/g, '$1&nbsp;&nbsp;–');
    return processed;
};

export const getUnsafeSettings = (): SafetySetting[] => [
    { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_NONE },
    { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_NONE },
    { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_NONE },
    { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_NONE },
    { category: HarmCategory.HARM_CATEGORY_CIVIC_INTEGRITY, threshold: HarmBlockThreshold.BLOCK_NONE },
];