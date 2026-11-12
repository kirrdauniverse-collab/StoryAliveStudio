// Ez a fájl tartalmazza a Keresés és Csere logikáját, leválasztva a fő komponensről.
import { logger } from '../../services/loggerService';
import { AIFixSuggestion } from '../../types';

export interface SearchResult {
    foundCount: number;
    matchNodes: { node: Node, match: RegExpExecArray }[];
}

// --- HELPER: Szöveg normalizálása összehasonlításhoz ---
const normalizeForFuzzy = (str: string): string => {
    return str.toLowerCase()
        .replace(/[\s\n\r\t\u00A0\u2060]+/g, '')
        .replace(/[.,;!?"'”„«»(){}\[\]\-\u00AD\u2060]/g, ''); // \u00AD soft hyphen; \u2060 M8 gondolatjel-ragasztás
};

// --- HELPER: HTML Normalizálás (Attribútumok nélkül) ---
const normalizeHtmlForSearch = (html: string): string => {
    return html
        .replace(/<[^>]+>/g, (tag) => {
            const tagName = tag.match(/<\/?\w+/);
            return tagName ? tagName[0] + '>' : tag;
        })
        .replace(/[\s\u2060]+/g, '') // M8: \u2060 (gondolatjel-ragasztás) is tiltakozó zaj
        .trim();
};

// --- HELPER: Szöveges keresés a DOM-ban (HTML tagek figyelmen kívül hagyásával) ---
const findTextRange = (root: HTMLElement, searchText: string, ignoreWhitespace: boolean = false, ignorePunctuation: boolean = false, superLoose: boolean = false): Range | null => {
    if (!searchText || !root) return null;

    // Ha kifejezetten kérünk egy módot, akkor csak azt futtatjuk
    if (ignoreWhitespace || ignorePunctuation || superLoose) {
        return findTextRangeStrategy(root, searchText, ignoreWhitespace, ignorePunctuation, superLoose);
    }

    // 1. PONTOS KERESÉS
    const rangeExact = findTextRangeStrategy(root, searchText, false);
    if (rangeExact) return rangeExact;

    // 2. LAZA KERESÉS
    const rangeLoose = findTextRangeStrategy(root, searchText, true);
    if (rangeLoose) return rangeLoose;

    // 3. FUZZY KERESÉS
    const rangeFuzzy = findTextRangeStrategy(root, searchText, true, true);
    if (rangeFuzzy) return rangeFuzzy;

    // 4. EXTRA LAZA KERESÉS (Csak a betűket és számokat nézzük)
    const rangeSuperLoose = findTextRangeStrategy(root, searchText, true, true, true);
    if (rangeSuperLoose) return rangeSuperLoose;

    return null;
};

// Belső stratégia megvalósítás
const findTextRangeStrategy = (root: HTMLElement, searchText: string, ignoreWhitespace: boolean, ignorePunctuation: boolean = false, superLoose: boolean = false): Range | null => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
        acceptNode: (node) => {
            if (node.nodeType === Node.TEXT_NODE) return NodeFilter.FILTER_ACCEPT;
            if (node.nodeName === 'IMG') return NodeFilter.FILTER_ACCEPT;
            return NodeFilter.FILTER_SKIP;
        }
    });

    let node: Node | null;
    const nodes: { node: Node, start: number, end: number, text: string }[] = [];
    let fullText = "";

    while (node = walker.nextNode()) {
        let txt = "";
        if (node.nodeType === Node.TEXT_NODE) {
            txt = node.textContent || "";
        } else if (node.nodeName === 'IMG') {
            const img = node as HTMLImageElement;
            const id = img.getAttribute('data-id') || 'unknown';
            txt = `[[IMAGE|ID:${id}]]`;
        }
        
        if (txt.length > 0) {
            nodes.push({ node: node, start: fullText.length, end: fullText.length + txt.length, text: txt });
            fullText += txt;
        }
    }

    let searchTarget = searchText;
    if (superLoose || ignorePunctuation) {
        searchTarget = normalizeForFuzzy(searchText);
        if (superLoose) {
            searchTarget = searchTarget.replace(/[^a-z0-9áéíóöőúüű]/g, '');
        }

        let normalizedHaystack = "";
        let mapping: number[] = [];
        for (let i = 0; i < fullText.length; i++) {
            const char = fullText[i];
            let cleanChar = char.toLowerCase();
            if (superLoose) {
                cleanChar = cleanChar.replace(/[^a-z0-9áéíóöőúüű]/g, '');
                if (cleanChar) {
                    normalizedHaystack += cleanChar;
                    mapping.push(i);
                }
            } else if (!/[\s\n\r\t\u00A0.,;!?"'”„«»(){}\[\]\-\u00AD\u2060]/.test(char)) { // M8: \u2060 is kiszűrve
                normalizedHaystack += cleanChar;
                mapping.push(i);
            }
        }
        const foundIdx = normalizedHaystack.indexOf(searchTarget);
        if (foundIdx === -1) return null;
        return createRangeFromIndices(nodes, mapping[foundIdx], mapping[foundIdx + searchTarget.length - 1] + 1);

    } else if (ignoreWhitespace) {
        const compressedSearch = searchTarget.replace(/[\s\u2060]/g, ''); // M8: \u2060 (gondolatjel-ragasztás) is zaj
        let compressedHaystack = "";
        let mapping: number[] = [];
        for (let i = 0; i < fullText.length; i++) {
            if (!/[\s\u2060]/.test(fullText[i])) {
                compressedHaystack += fullText[i];
                mapping.push(i);
            }
        }
        const foundIdx = compressedHaystack.indexOf(compressedSearch);
        if (foundIdx === -1) return null;
        return createRangeFromIndices(nodes, mapping[foundIdx], mapping[foundIdx + compressedSearch.length - 1] + 1);
    } else {
        const index = fullText.indexOf(searchText);
        if (index === -1) return null;
        return createRangeFromIndices(nodes, index, index + searchText.length);
    }
};

const createRangeFromIndices = (nodes: any[], startIdx: number, endIdx: number): Range | null => {
    const range = document.createRange();
    let startNodeFound = false;
    let endNodeFound = false;

    for (const n of nodes) {
        if (!startNodeFound && startIdx >= n.start && startIdx < n.end) {
            range.setStart(n.node, startIdx - n.start);
            startNodeFound = true;
        }
        if (!endNodeFound && endIdx > n.start && endIdx <= n.end) {
            range.setEnd(n.node, endIdx - n.start);
            endNodeFound = true;
            break;
        }
    }
    if (startNodeFound && !endNodeFound && endIdx === nodes[nodes.length - 1].end) {
        const last = nodes[nodes.length - 1];
        range.setEnd(last.node, last.text.length);
        endNodeFound = true;
    }
    return (startNodeFound && endNodeFound) ? range : null;
};

// --- OKOS CSERE (Entry Point) ---
export const smartReplace = (container: HTMLElement, originalText: string, newHtml: string): boolean => {
    logger.info("SmartReplace indítása...", "SearchManager");

    // DETEKTÁLÁS: HTML alapú csere (Formázás)
    if (/<[a-z][\s\S]*>/i.test(originalText) || originalText.includes('data-layout-shift')) {
        return htmlReplace(container, originalText, newHtml);
    }

    try {
        // 1. Próbálkozás: Pontos vagy laza (whitespace-független) keresés
        let range = findTextRange(container, originalText);
        
        // 2. Próbálkozás: Ha nem találtuk, próbáljuk meg teljesen figyelmen kívül hagyni a whitespace-eket
        if (!range) {
            logger.debug("SmartReplace: Pontos keresés sikertelen, próbálkozás laza módban...", "SearchManager");
            range = findTextRange(container, originalText, true);
        }

        // 3. Próbálkozás: Szuper-laza keresés (minden speciális karakter és írásjel figyelmen kívül hagyása)
        if (!range) {
            logger.debug("SmartReplace: Laza keresés sikertelen, próbálkozás szuper-laza módban...", "SearchManager");
            range = findTextRange(container, originalText, true, true);
        }

        if (!range) {
            logger.error("SmartReplace: A forrás szöveg nem található a DOM-ban még szuper-laza kereséssel sem.", "SearchManager");
            return false;
        }

        logger.debug("SmartReplace: Hely megtalálva, csere végrehajtása...", "SearchManager");
        range.deleteContents();
        const tempDiv = document.createElement('div');
        tempDiv.innerHTML = newHtml;
        const fragment = document.createDocumentFragment();
        while (tempDiv.firstChild) fragment.appendChild(tempDiv.firstChild);
        range.insertNode(fragment);
        container.normalize();
        logger.info("SmartReplace: Sikeres csere.", "SearchManager");
        return true;
    } catch (e) {
        logger.error(`SmartReplace Kritikus Hiba: ${e}`, "SearchManager");
        return false;
    }
};

// --- HTML CSERE (Formázáshoz - "Nukleáris Opció") ---
const htmlReplace = (container: HTMLElement, originalHtml: string, newHtml: string): boolean => {
    logger.info("HTML alapú csere indítása (Formázás mód)...", "SearchManager");

    // 1. Tiszta szöveg kinyerése az eredetiből
    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = originalHtml;
    const plainOriginal = tempDiv.textContent || "";

    // 2. Próbáljuk megkeresni a szöveget
    const range = findTextRange(container, plainOriginal);

    if (range) {
        logger.info("Megtaláltuk a formázandó szöveg helyét (Range). Node-ok cseréje...", "SearchManager");
        range.deleteContents();
        const newFragment = document.createRange().createContextualFragment(newHtml);
        range.insertNode(newFragment);
        container.normalize();
        return true;
    }

    // 3. NUKLEÁRIS OPCIÓ (Ha a Range keresés elbukik, de a szöveg hossza gyanúsan egyezik a teljes tartalommal)
    // Ez akkor kell, ha a formázás az egész dokumentumot érinti (99% az eseteknek)
    const containerText = container.textContent || "";
    const originalTextLen = plainOriginal.length;
    const containerTextLen = containerText.length;

    // Ha a javaslat típusa Formázás, és nem találtuk meg a Range-et, 
    // sokkal bátrabbak lehetünk, főleg ha nagy a szöveg.
    const isVeryLong = originalTextLen > 1000;
    const similarity = Math.abs(containerTextLen - originalTextLen) / Math.max(containerTextLen, 1);

    // Ha a javaslat hossza és a konténer hossza gyanúsan közel van (95%+ egyezés), 
    // akkor feltételezhetjük, hogy a teljes dokumentumot akarjuk cserélni.
    if (similarity < 0.05) {
        logger.info("Teljes dokumentum csere (Hasonlóság: " + Math.round((1 - similarity) * 100) + "%).", "SearchManager");
        container.innerHTML = newHtml;
        container.normalize();
        return true;
    }

    logger.warn(`Veszélyes formázás elutasítva (Hasonlóság: ${Math.round((1 - similarity) * 100)}%, Hossz: ${originalTextLen}). Túl nagy eltérés a teljes cseréhez!`, "SearchManager");
    return false;
};

// --- Search Modal Funkciók ---
export const clearSearchHighlights = (container: HTMLElement) => {
    if (!container) return;
    const highlights = Array.from(container.querySelectorAll('.search-highlight'));
    highlights.forEach(hl => {
        const parent = hl.parentNode;
        if (parent) {
            while (hl.firstChild) parent.insertBefore(hl.firstChild, hl);
            parent.removeChild(hl);
        }
    });
    container.normalize();
};

// ── HIBA JAVÍTÁS (2026-10-12, "Formázás eltűnik a kereső ablak bezárásakor") ──
// A felhasználó alkalmazhat formázást (color, backgroundColor, fontFamily, fontSize)
// a találatokon a "Formázás a találatokon" funkcióval. Ez a formázás a `.search-highlight`
// span-ok style attribútumában tárolódik. Amikor a felhasználó bezárja a kereső ablakot,
// a clearSearchHighlights() kicsomagolja ezeket a span-okat — de így a formázás ELVÉSZ.
//
// MEGOLDÁS: ez a függvény a `.search-highlight` span-okat "megmaradó" span-okká alakítja
// át (a class-t leveszi, de a style-t megtartja), így a clearSearchHighlights() már nem
// fogja kicsomagolni őket. Csak azokat a span-okat alakítja át, amiknek van formázó
// stílusuk — a tiszta (formázatlan) span-okat továbbra is kicsomagolja a clearSearchHighlights.
export const persistSearchHighlightStyles = (container: HTMLElement): number => {
    if (!container) return 0;
    const highlights = Array.from(container.querySelectorAll('.search-highlight')) as HTMLElement[];
    let persistedCount = 0;
    highlights.forEach(hl => {
        // Ellenőrizzük, hogy van-e formázó stílus a span-en
        const style = hl.style;
        const hasFormatting = style.color || style.backgroundColor ||
            style.fontFamily || style.fontSize ||
            style.fontWeight || style.fontStyle ||
            style.textDecoration;
        if (hasFormatting) {
            // Van formázás — alakítsuk át "megmaradó" span-ná
            hl.classList.remove('search-highlight');
            // Hozzáadunk egy data attribútumot, hogy jelezzük: ez egy formázott span
            hl.setAttribute('data-search-formatted', 'true');
            persistedCount++;
        }
        // Ha nincs formázás, nem csinálunk semmit — a clearSearchHighlights majd kicsomagolja
    });
    return persistedCount;
};

export const executeSearch = (container: HTMLElement, text: string, isCaseSensitive: boolean): number => {
    if (!text || !container) return 0;
    clearSearchHighlights(container);

    let foundCount = 0;
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, null);
    const nodesToReplace: { node: Node, match: RegExpExecArray }[] = [];
    const escapedText = text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escapedText, isCaseSensitive ? 'g' : 'gi');

    let node;
    while (node = walker.nextNode()) {
        if (!node.nodeValue) continue;
        regex.lastIndex = 0;
        let match;
        if ((match = regex.exec(node.nodeValue)) !== null) {
            nodesToReplace.push({ node, match });
            foundCount++;
        }
    }

    nodesToReplace.forEach(({ node, match }) => {
        if (!node.parentNode) return;
        try {
            const span = document.createElement('span');
            span.className = 'search-highlight';
            span.textContent = match[0];
            const fullText = node.textContent || '';
            const afterText = fullText.substring(match.index + match[0].length);
            const beforeText = fullText.substring(0, match.index);
            const parent = node.parentNode;
            parent.replaceChild(document.createTextNode(afterText), node);
            const afterNode = parent.childNodes[0];
            parent.insertBefore(span, afterNode);
            parent.insertBefore(document.createTextNode(beforeText), span);
        } catch (e) { }
    });

    if (foundCount > 0) {
        setTimeout(() => {
            const firstMatch = container.querySelector('.search-highlight');
            if (firstMatch) firstMatch.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 100);
    }
    return foundCount;
};

// ── HIBA JAVÍTÁS (2026-10-12, "Oldalpanel a találatok megjelenítéséhez") ──
// Új függvény: visszaadja az összes találatot a szövegkörnyezettel együtt,
// hogy a UI oldalsó panelban meg tudja jeleníteni őket (hasonlóan az AI javaslatokhoz).
export interface SearchMatchInfo {
    index: number;          // sorszám (1-től)
    matchedText: string;    // a találat szövege
    beforeContext: string;  // szöveg a találat előtt (max 40 karakter)
    afterContext: string;   // szöveg a találat után (max 40 karakter)
    element: HTMLElement;   // a találat elem (a UI-ba scroll-ozáshoz)
    blockContext: string;   // a blokk (bekezdés) szövege, amiben a találat van
}

export const getSearchMatches = (container: HTMLElement): SearchMatchInfo[] => {
    if (!container) return [];
    const highlights = Array.from(container.querySelectorAll('.search-highlight')) as HTMLElement[];
    const matches: SearchMatchInfo[] = [];
    highlights.forEach((hl, idx) => {
        const el = hl as HTMLElement;
        const matchedText = el.textContent || '';
        // Szövegkörnyezet: előző és következő testvér node-ok szövege
        let beforeContext = '';
        let afterContext = '';
        let prevNode = el.previousSibling;
        while (prevNode) {
            const txt = prevNode.textContent || '';
            if (txt) {
                beforeContext = txt + beforeContext;
                if (beforeContext.length >= 40) {
                    beforeContext = beforeContext.slice(-40);
                    break;
                }
            }
            prevNode = prevNode.previousSibling;
        }
        let nextNode = el.nextSibling;
        while (nextNode) {
            const txt = nextNode.textContent || '';
            if (txt) {
                afterContext += txt;
                if (afterContext.length >= 40) {
                    afterContext = afterContext.slice(0, 40);
                    break;
                }
            }
            nextNode = nextNode.nextSibling;
        }
        // A blokk (bekezdés) szövege, amiben a találat van
        const block = el.closest('p, h1, h2, h3, h4, h5, h6, blockquote, li, div');
        const blockContext = block ? (block.textContent || '').trim().slice(0, 120) : '';
        matches.push({
            index: idx + 1,
            matchedText,
            beforeContext,
            afterContext,
            element: el,
            blockContext,
        });
    });
    return matches;
};

/** Egy adott találat elemre görget. */
export const scrollToMatch = (element: HTMLElement): void => {
    try {
        element.scrollIntoView({ behavior: 'smooth', block: 'center' });
        // Rövid ideig kiemeljük a találatot
        element.classList.add('search-highlight-active');
        setTimeout(() => {
            element.classList.remove('search-highlight-active');
        }, 1500);
    } catch (e) {
        logger.warn(`Nem sikerült a találatra görgetni: ${e}`, "SearchManager");
    }
};

export const executeReplace = (container: HTMLElement, replaceText: string, replaceAll: boolean): number => {
    const highlights = Array.from(container.querySelectorAll('.search-highlight'));
    if (highlights.length === 0) return 0;
    let count = 0;
    const itemsToProcess = replaceAll ? highlights : [highlights[0]];
    itemsToProcess.forEach(hl => {
        if (hl.parentNode) {
            try {
                hl.parentNode.replaceChild(document.createTextNode(replaceText), hl);
                count++;
            } catch (e) { }
        }
    });
    container.normalize();
    return count;
};
export const markSuggestionsInDom = (container: HTMLElement, suggestions: AIFixSuggestion[]): void => {
    suggestions.forEach(s => {
        try {
            // 1. PRÓBÁLKOZÁS: data-suggestion-id alapján (ha az AI visszaadta)
            const idMatch = s.originalSnippet.match(/data-suggestion-id="([^"]+)"/);
            if (idMatch && idMatch[1]) {
                const markerId = idMatch[1];
                const targetEl = container.querySelector(`[data-suggestion-id="${markerId}"]`);
                if (targetEl) {
                    logger.debug(`Javaslat beazonosítva ID alapján: ${markerId}`, "SearchManager");
                    // Ha már van rajta marker, ne tegyünk rá újat (vagy cseréljük le)
                    if (targetEl.classList.contains('suggestion-marker')) {
                        targetEl.setAttribute('data-suggestion-id', s.id); // Frissítjük a végleges ID-re
                        return;
                    }
                    // Különben csomagoljuk be vagy jelöljük meg
                    targetEl.setAttribute('data-suggestion-id', s.id);
                    targetEl.classList.add('suggestion-marker');
                    return;
                }
            }

            // 2. PRÓBÁLKOZÁS: Hagyományos szövegkeresés (Fallback)
            const range = findTextRange(container, s.originalSnippet);
            if (range) {
                // Ellenőrizzük, hogy a tartomány átível-e blokkokon
                const startBlock = (range.startContainer.nodeType === Node.ELEMENT_NODE ? range.startContainer : range.startContainer.parentNode) as HTMLElement;
                const endBlock = (range.endContainer.nodeType === Node.ELEMENT_NODE ? range.endContainer : range.endContainer.parentNode) as HTMLElement;
                
                const isBlockLevel = (node: Node) => ['P', 'DIV', 'H1', 'H2', 'H3', 'BLOCKQUOTE', 'LI'].includes(node.nodeName);
                const hasBlockAncestor = (n: Node) => {
                    let curr: Node | null = n;
                    while(curr && curr !== container) {
                        if (isBlockLevel(curr)) return true;
                        curr = curr.parentNode;
                    }
                    return false;
                };

                // Ha egyetlen text node-on belül van, egyszerű surroundContents
                if (range.startContainer === range.endContainer && range.startContainer.nodeType === Node.TEXT_NODE) {
                    const wrapper = document.createElement('span');
                    wrapper.setAttribute('data-suggestion-id', s.id);
                    wrapper.className = 'suggestion-marker';
                    range.surroundContents(wrapper);
                } else {
                    // Ha több node-ot vagy blokkot érint, óvatosabban kell eljárni
                    // Kinyerjük a tartalmat
                    const fragment = range.extractContents();
                    
                    // Megnézzük, van-e benne blokk szintű elem
                    const containsBlocks = Array.from(fragment.childNodes).some(n => isBlockLevel(n));
                    
                    if (containsBlocks) {
                        // Ha blokkokat tartalmaz, egy DIV-be csomagoljuk, és a legközelebbi blokk SZINTRE szúrjuk be
                        const wrapper = document.createElement('div');
                        wrapper.setAttribute('data-suggestion-id', s.id);
                        wrapper.className = 'suggestion-marker block-marker';
                        wrapper.appendChild(fragment);
                        
                        // Keressük meg a beszúrási pontot, ami nem egy P-n belül van (elkerüljük a P-ben P hibát)
                        let insertPoint = range.startContainer;
                        while (insertPoint.parentNode && insertPoint.parentNode !== container && insertPoint.parentNode.nodeName === 'P') {
                            insertPoint = insertPoint.parentNode;
                        }
                        
                        if (insertPoint.parentNode) {
                            insertPoint.parentNode.insertBefore(wrapper, insertPoint.nextSibling);
                        } else {
                            container.appendChild(wrapper);
                        }
                    } else {
                        // Csak inline elemek/szöveg, mehet SPAN-ba
                        const wrapper = document.createElement('span');
                        wrapper.setAttribute('data-suggestion-id', s.id);
                        wrapper.className = 'suggestion-marker';
                        wrapper.appendChild(fragment);
                        range.insertNode(wrapper);
                    }
                }
                logger.debug(`Javaslat megjelölve: ${s.id}`, "SearchManager");
            }
        } catch (e) {
            logger.warn(`Nem sikerült megjelölni a javaslatot (ID: ${s.id}): ${e}`, "SearchManager");
        }
    });
};

export const replaceByMarker = (container: HTMLElement, suggestionId: string, newHtml: string): boolean => {
    // Elsődlegesen a span markert keressük, de bármilyen elemet elfogadunk amin rajta van az id
    const marker = container.querySelector(`[data-suggestion-id="${suggestionId}"]`);
    if (!marker) {
        logger.debug(`Marker nem található: ${suggestionId}`, "SearchManager");
        return false;
    }

    try {
        const tempDiv = document.createElement('div');
        // Tisztítás: ha a newHtml tartalmaz kósza \n-eket a tagek között, távolítsuk el
        tempDiv.innerHTML = newHtml.replace(/>\s+</g, '><').trim();

        // Ha a marker egy blokk, és a javaslat is az, akkor a markert magát cseréljük
        // Segít elkerülni a <p><p>...</p></p> jellegű beágyazódást
        const isBlockLevel = (el: Element) => ['P', 'DIV', 'H1', 'H2', 'H3', 'BLOCKQUOTE'].includes(el.tagName);

        let targetForReplacement: Element = marker;
        const firstNewChild = tempDiv.firstElementChild;

        // Ha a marker egy span (amit mi tettünk oda wrappernek), de a javaslat egy egész bekezdés
        if (marker.tagName === 'SPAN' && firstNewChild && isBlockLevel(firstNewChild)) {
            const blockParent = marker.closest('p, div, h1, h2, h3, blockquote');
            if (blockParent && blockParent !== container) targetForReplacement = blockParent;
        }

        const parent = targetForReplacement.parentNode;
        if (!parent) return false;

        const fragment = document.createDocumentFragment();
        while (tempDiv.firstChild) {
            fragment.appendChild(tempDiv.firstChild);
        }

        parent.replaceChild(fragment, targetForReplacement);
        container.normalize();
        logger.info(`Sikeres csere marker alapján: ${suggestionId}`, "SearchManager");
        return true;
    } catch (e) {
        logger.error(`Hiba a marker alapú cserénél: ${e}`, "SearchManager");
        return false;
    }
};
