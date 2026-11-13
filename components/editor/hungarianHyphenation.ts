// ═══════════════════════════════════════════════════════════════════
// M12 (2026-11-13): MAGYAR SZÓTAGOLÓ SZÓELVÁLASZTÓ MOTOR + NBSP-NORMALIZÁLÓ
// ═══════════════════════════════════════════════════════════════════
// Felhasználói jelzés (M12): „a szavak elválasztása most se az igazi,
// kihagy néhány szót, kellene egy csúszka a kényszerített szóelválasztásra,
// ami jobban átnézné a lehetséges szóelválasztásokat, persze a szabályok
// betartásával!"
//
// A böngésző beépített elválasztása (hyphens:auto + hyph-hu minta-szótár)
// szavakat HAGY KI (összetett szavak, új szavak, színezett/font-spanokba
// vágott szavak). Ez a motor a magyar SZÓTAGOLÁSI szabályok (AkH 12.,
// 174–179. szabály) alapján minden szabályos töréspontba LÁGY KÖTŐJELET
// (U+00AD) injektál — a böngésző ezeket a saját szótárával EGYÜTT
// használja (unió): minden elérhető törési pont közül a sorra legjobban
// illeszkedőt választja. A kényszerítés erőssége a csúszka (minimum
// betűszám a kötőjel előtt/utána, minimum szóhossz).
//
// SZABÁLYOK (a „szabályok betartásával"):
//  • Egy magánhangzó = egy szótag magja (a á e é i í o ó ö ő u ú ü ű).
//  • Két magánhangzó közötti EGYETLEN egyszerű mássalhangzó az ÚJ szótag
//    elejére kerül (ta-ka-rás, ke-re-tek — AkH 175/a).
//  • Több mássalhangzó között a határ az UTOLSÓ egység ELŐTT van
//    (al-ka-lom, asz-tal, küz-de-lem — AkH 175/b).
//  • A digráfok (cs, dz, gy, ly, ny, sz, ty, zs) és a trigráf (dzs) SOSEM
//    vághatók ketté — egy egységként kezeljük őket (AkH 176).
//  • KÉTELMÉSŰ esetek KIHAGYÁSA (biztonság):
//     – két magánhangzó közötti ÖNÁLLÓ digráf/trigráf: a hang hosszát csak
//       szótár tudja — „vá-szon" (rövid) vs „hosz-szú" (hosszú, kettőzendő)
//       → nem jelölünk pontot, a böngésző szótára dönt (AkH 177);
//     – kettőzött mássalhangzók/digráfok („cc", „ssz", „nny", „ggy"…):
//       elválasztásnál KETTŐZVE írandók (koc-cintanak, hosz-szú, meg-gy) —
//       lágy kötőjellel ez nem ábrázolható → nem jelölünk pontot.
//  • A határokra a minimum-betűszabály is érvényes (csúszka).
//
// Az injektált U+00AD karakterek:
//  • Determinisztikusak és idempotensek: a tördelőmotor minden futása
//    elején a resetHyphenationArtifacts() KISZŰRI őket, majd ez a motor
//    ugyanazokat pontosan visszainjektálja → a kurzor-visszaállítás
//    karakteroffsetjei stabilak maradnak (M5/M8 minta).
//  • A PDF-út (M7 collectHyphenationPoints) a sorvégi U+00AD-ot valódi
//    kötőjelre cseréli a klónokban; az EPUB/FB2/txt/docx exportok a
//    cleanContentForExport()-ból kiszűrik; a Keresés (SearchManager)
//    és a TOC-címkék (captureService) már most is szűrik.
//  • A lágy kötőjel a keresésnél/statsznál nem számit: a TextEditor
//    refreshStats() és a SearchManager kiszűri.
// ═══════════════════════════════════════════════════════════════════

const VOWELS = new Set(['a', 'á', 'e', 'é', 'i', 'í', 'o', 'ó', 'ö', 'ő', 'u', 'ú', 'ü', 'ű']);
const HUNGARIAN_DIGRAPHS = ['cs', 'dz', 'gy', 'ly', 'ny', 'sz', 'ty', 'zs'];
const HUNGARIAN_TRIGRAPHS = ['dzs'];

/** Szó egy egysége: magánhangzó vagy mássalhangzó-egység (digráf/trigráf is). */
interface HyphUnit {
    isVowel: boolean;
    text: string;   // az egység eredeti (nem kisbetűs) alakja
    start: number;  // kezdőpozíció a szón belül
}

/** A szót egységekre bontja (mohón: trigráf → digráf → egy betű). */
const tokenizeWord = (word: string): HyphUnit[] => {
    const units: HyphUnit[] = [];
    const lower = word.toLowerCase();
    let i = 0;
    while (i < word.length) {
        let matched = '';
        const three = lower.substring(i, i + 3);
        if (i + 3 <= word.length && HUNGARIAN_TRIGRAPHS.includes(three)) {
            matched = word.substring(i, i + 3);
        } else {
            const two = lower.substring(i, i + 2);
            if (i + 2 <= word.length && HUNGARIAN_DIGRAPHS.includes(two)) {
                matched = word.substring(i, i + 2);
            } else {
                matched = word[i];
            }
        }
        units.push({ isVowel: matched.length === 1 && VOWELS.has(lower[i]), text: matched, start: i });
        i += matched.length;
    }
    return units;
};

export interface HyphenationLimits {
    minWord: number;   // ennél rövidebb szó sosem választódik el
    minBefore: number; // minimum betű a kötőjel ELŐTT
    minAfter: number;  // minimum betű a kötőjel UTÁN
}

/**
 * A kényszerítés erőssége (csúszka 0–100) → minimum-betűszabályok.
 *  • 1–33 (enyhe):   csak hosszabb szavak, kényelmes minimumok
 *  • 34–66 (közepes): kiegyensúlyozott
 *  • 67–100 (erős):   a böngésző '5 2 2' határával egyező, maximális
 *                     kényszerítés — minden szabályos töréspont engedélyezve
 */
export const hyphenationLimitsForLevel = (level: number): HyphenationLimits => {
    const l = Math.min(100, Math.max(0, Math.round(level)));
    if (l >= 67) return { minWord: 5, minBefore: 2, minAfter: 2 };
    if (l >= 34) return { minWord: 6, minBefore: 3, minAfter: 2 };
    return { minWord: 7, minBefore: 3, minAfter: 3 };
};

/** A szó számjegyet / explicit kötőjelet tartalmaz-e (már törhető, nem bántjuk). */
const isWordExempt = (word: string): boolean =>
    /[-–—\u00AD\d]/.test(word);

/**
 * A szó ÖSSZES szabályos elválasztási pontja (karakterpozíciók, ahol
 * U+00AD beszúrható). A limits szűri a minimum-betűszabály szerint.
 */
export const hyphenationPointsForWord = (word: string, limits: HyphenationLimits): number[] => {
    if (!word || word.length < limits.minWord) return [];
    if (isWordExempt(word)) return [];

    const units = tokenizeWord(word);
    const points: number[] = [];
    for (let i = 0; i < units.length; i++) {
        if (!units[i].isVowel) continue;
        if (i + 1 >= units.length) break;

        if (units[i + 1].isVowel) {
            // Két szomszédos magánhangzó: a határ köztük van (i-de-ál).
            points.push(units[i + 1].start);
            continue;
        }

        // Mássalhangzó-fürt: units[i+1..k) az következő magánhangzóig.
        let k = i + 1;
        while (k < units.length && !units[k].isVowel) k++;
        const cluster = units.slice(i + 1, k);

        if (cluster.length === 1) {
            const u = cluster[0];
            if (u.text.length >= 2) {
                // Önálló digráf/trigráf két magánhangzó között: a hang
                // hosszát csak szótár tudja (vá-szon vs hosz-szú) →
                // kétélműsű, NEM jelölünk pontot (a böngésző szótára dönt).
                continue;
            }
            // Egyetlen egyszerű mássalhangzó: az új szótag elejére kerül.
            points.push(u.start);
        } else {
            const last = cluster[cluster.length - 1];
            const prev = cluster[cluster.length - 2];
            // Kettőzött mássalhangzó/digráf (cc, kk, ssz, nny, ggy, szsz…):
            // elválasztásnál kettőzve írandó (koc-cintanak, hosz-szú) —
            // lágy kötőjellel nem ábrázolható → kihagyjuk.
            const isDoubled =
                (last.text.length === 1 && prev.text.length === 1 && last.text.toLowerCase() === prev.text.toLowerCase()) ||
                (last.text.length >= 2 && prev.text.length === 1 && prev.text.toLowerCase() === last.text[0].toLowerCase()) ||
                (last.text.length >= 2 && prev.text.length >= 2 && prev.text.toLowerCase() === last.text.toLowerCase());
            if (isDoubled) continue;
            // Általános szabály (AkH 175/b): az utolsó egység az új szótag
            // elejére kerül — a határ ELŐTTE van.
            points.push(last.start);
        }
    }

    // Minimum-betűszabály a kötőjel két oldalán.
    return points.filter((p) => p >= limits.minBefore && (word.length - p) >= limits.minAfter);
};

// ─────────────────────────────────────────────────────────────────────
// DOM-injektálás: a szavak ELEMEKRE is átnyúlhatnak (színező/font-spanok
// vághatják őket darabokra) — ezért blokkonként ÖSSZEFŰZÖTT szövegen
// számoljuk a pontokat, majd a beszúrásokat a megfelelő szövegcsomópontokba
// visszatükörözzük.
// ─────────────────────────────────────────────────────────────────────

interface TextSegment {
    node: Text;
    start: number; // kezdő index az összefűzött szövegben
}

const collectSegments = (block: Element): { full: string; segs: TextSegment[] } | null => {
    const segs: TextSegment[] = [];
    let full = '';
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    let tn: Node | null;
    while ((tn = walker.nextNode())) {
        const t = (tn as Text).textContent || '';
        if (!t) continue;
        segs.push({ node: tn as Text, start: full.length });
        full += t;
    }
    if (!segs.length || !full.trim()) return null;
    return { full, segs };
};

/**
 * Kényszerített szóelválasztás: minden szabályos töréspontba lágy kötőjel.
 * A root GYEREK-blokkjain (p, blockquote, h1..h6, sablonok…) dolgozik;
 * a címsorokat tipográfiai konvenció szerint kihagyja.
 */
export const applyForcedHyphenation = (root: Element, level: number): void => {
    if (!root || !level || level <= 0) return;
    const limits = hyphenationLimitsForLevel(level);

    Array.from(root.children).forEach((block) => {
        // Címsorban nincs elválasztás (tipográfiai konvenció).
        if (/^H[1-6]$/.test(block.tagName)) return;

        const collected = collectSegments(block);
        if (!collected) return;
        const { full, segs } = collected;

        // Szavak az összefűzött szövegben (betűk+sámok — számot/kötőjeles
        // szót az isWordExempt úgyis kihagy).
        const wordRe = /[^\s\u00A0\u2060!.,;:!?()[\]{}"'«»„”…\-–—]+/g;
        const insertions: number[] = [];
        let m: RegExpExecArray | null;
        while ((m = wordRe.exec(full)) !== null) {
            const word = m[0];
            if (!/[a-záéíóöőúüű]/i.test(word)) continue; // csak betűs szavak
            const points = hyphenationPointsForWord(word, limits);
            for (const p of points) insertions.push(m.index + p);
        }
        if (!insertions.length) return;

        // Beszúrások szövegcsomópontonként (csökkenő sorrendben, hogy az
        // offsetek ne tolódjanak el a korábbi beszúrások alatt).
        const perSeg = new Map<Text, number[]>();
        for (const pos of insertions) {
            // Az a szegmens tartalmazza a pos-t, amelynek startja <= pos
            // és a pos a szövegébe esik (a blokk végére eső pont nem létezik).
            let seg: TextSegment | null = null;
            for (let i = 0; i < segs.length; i++) {
                const nextStart = i + 1 < segs.length ? segs[i + 1].start : full.length;
                if (pos >= segs[i].start && pos < nextStart) { seg = segs[i]; break; }
            }
            if (!seg) continue;
            const local = pos - seg.start;
            const t = seg.node.textContent || '';
            if (local <= 0 || local >= t.length) continue; // szegmens szélére ne
            if (!perSeg.has(seg.node)) perSeg.set(seg.node, []);
            perSeg.get(seg.node)!.push(local);
        }

        perSeg.forEach((locals, node) => {
            locals.sort((a, b) => b - a); // hátulról előre
            let text = node.textContent || '';
            for (const l of locals) {
                text = text.slice(0, l) + '\u00AD' + text.slice(l);
            }
            node.textContent = text;
        });
    });
};

// ═══════════════════════════════════════════════════════════════════
// M12: NBSP-BLOB NORMALIZÁLÓ („feleslegesen korán kezdett új sorok")
// ═══════════════════════════════════════════════════════════════════
// Felhasználói jelzés (M12): „több helyen előfordul, hogy feleslegesen
// kezd új sort a szöveg… akkor is, ha bőven lenne hely további szavaknak."
//
// Gyökérok (élő mérés a valódi könyvön): a SZÍNEZŐ funkció a szóközöket
// &nbsp; (U+00A0) entitásként írja be (hogy az egykarakteres span ne
// collapsoljon) — a színezett szakaszokban így EVERY szóköz törhetetlen
// lett: a könyvben egy 88 szóból álló, 573 karakteres ÖSSZERAGASZTOTT
// blob volt, amit a böngésző nem tudott törni → a környező sorok korán
// értek véget, hatalmas résekkel.
//
// Ez a normalizáló a blokkok összefűzött szövegében megkeresi az
// NEM VÉDETT NBSP-ekkel összeragasztott szófutamokat, és a 3+ szóból
// álló futamokban a ragasztó NBSP-eket normál szóközzé alakítja:
//  • az M8 gondolatjel-ragasztás („–\u2060\u00A0szó") NBSP-je VÉDETT
//    (megelőzi U+2060) — az érintetlen marad;
//  • az 1–2 szavas ragasztások (szándékos tipográfiai NBSP: „ez\u00A0az",
//    „6.\u00A0oldal") megtartják a ragasztást;
//  • az átalakítás HOSSZMEGTARTÓ (1 karakter → 1 karakter), így a
//    kurzor-visszaállítás karakteroffsetjei érintetlenek;
//  • a mentett tartalomba is beég a javítás (idempotens: újrafuttatva
//    már nincs mit alakítani).
// ═══════════════════════════════════════════════════════════════════

export const normalizeWordGlueNbsp = (root: Element): void => {
    if (!root) return;

    Array.from(root.children).forEach((block) => {
        const collected = collectSegments(block);
        if (!collected) return;
        const { full, segs } = collected;

        // Védett NBSP: előtte U+2060 (M8 gondolatjel-ragasztás).
        const isProtectedNbsp = (i: number): boolean =>
            full[i] === '\u00A0' && i > 0 && full[i - 1] === '\u2060';
        // Futam-karakter: nem térköz — de a NEM védett NBSP sem (az elválaszt).
        const isRunChar = (ch: string): boolean => !/\s/.test(ch) && ch !== '\u00A0';

        // Az átalakítandó NBSP-ek indexei az összefűzött szövegben.
        const toConvert: number[] = [];
        let i = 0;
        while (i < full.length) {
            // Futam kezdete: futam-karakter.
            if (!isRunChar(full[i])) { i++; continue; }
            // Futam végigpásztázása: futam-karakterek és bármilyen NBSP
            // (a védett is — a futam átnyúlhat az M8-ragasztott „– szó"
            // egységen) váltakozhatnak, de rendes szóköz/újsor ZÁRJA.
            const runStart = i;
            const nbspPositions: number[] = [];
            while (i < full.length) {
                const ch = full[i];
                if (isRunChar(ch)) { i++; continue; }
                if (ch === '\u00A0') {
                    // Utána futam-karakter kell (ragasztás), különben zár.
                    if (i + 1 < full.length && isRunChar(full[i + 1])) {
                        nbspPositions.push(i);
                        i++;
                        continue;
                    }
                    break;
                }
                break; // rendes térköz → futam vége
            }
            // 3+ szó (legalább 2 nem védett ragasztó NBSP) → a nem védett
            // ragasztókat szóközzé alakítjuk.
            const unprot = nbspPositions.filter((p) => !isProtectedNbsp(p));
            if (unprot.length >= 2) toConvert.push(...unprot);
        }
        if (!toConvert.length) return;

        // Szegmensenkénti alkalmazás (karakterpozíció → lokál offset).
        const perSeg = new Map<Text, number[]>();
        for (const pos of toConvert) {
            let seg: TextSegment | null = null;
            for (let s = 0; s < segs.length; s++) {
                const nextStart = s + 1 < segs.length ? segs[s + 1].start : full.length;
                if (pos >= segs[s].start && pos < nextStart) { seg = segs[s]; break; }
            }
            if (!seg) continue;
            if (!perSeg.has(seg.node)) perSeg.set(seg.node, []);
            perSeg.get(seg.node)!.push(pos - seg.start);
        }
        perSeg.forEach((locals, node) => {
            let text = node.textContent || '';
            for (const l of locals) {
                text = text.slice(0, l) + ' ' + text.slice(l + 1);
            }
            node.textContent = text;
        });
    });
};
