import { AudioSegment, MovieScene, VideoAspectRatio, VideoTransition, Project, BookConfiguration, TextOnCoverConfig, formatPageNumber } from '../types';
import { SAMPLE_RATE, stripHtml } from './geminiService';
import { logger } from './loggerService';
import { buildPageNode, captureNode, collectHeadingPages, buildTocPageNode, collectHyphenationPoints } from './captureService';
import { saveFile } from './fileService';
import { requireCapturedPage, requireSavedExport } from './exportSafety';
import { executeLayout, roundLayoutDimensions, LayoutDimensions } from '../components/editor/EditorLayoutEngine';
import { GAP_SIZE } from '../components/BookBinderConstants';
import { cleanContentForExport } from '../components/editor/ContentSanitizer';
import { generatePrintCoverBMP, generateCoverExport, encodeCanvasToBmp } from './coverExport';
import { wrapText } from './mediaExportUtils';
import { printCaptureScale, effectiveDpi, capturedPixelSize, resolveBleeds } from './printResolution';
import * as lamejs from 'lamejs';

// Global declarations
declare const FFmpeg: {
    createFFmpeg: (options: any) => any;
    fetchFile: (source: string | Blob | File) => Promise<Uint8Array>;
};
declare const jspdf: any;

// ────────────────────────────────────────────────────────────────────────
// M2 BETÖLTÉSI ROBOSZTUSÍTÁS (2026-11-09): Az FFmpeg (unpkg.com) és a jsPDF
// (cdnjs.cloudflare.com) mostantól ASYNC <script>-tel töltődik (lásd index.html),
// ezért ELŐFORDULHAT, hogy egy export-kérelemkor még nem érkezett meg.
// A waitForGlobal poll-olja a globált (100ms-onként), így az export addig
// türelmesen vár — ha a CDN hálózati okból nem érkezik meg a határidőre,
// egyértelmű, magyar nyelvű hibaüzenetet ad (nincs nyers ReferenceError).
// ────────────────────────────────────────────────────────────────────────
const waitForGlobal = (name: string, timeoutMs = 10000): Promise<boolean> => {
    return new Promise((resolve) => {
        const started = Date.now();
        const poll = () => {
            const w = window as any;
            if ((typeof (w as any)[name] !== 'undefined') || (typeof (globalThis as any)[name] !== 'undefined')) {
                resolve(true);
                return;
            }
            if (Date.now() - started > timeoutMs) {
                resolve(false);
                return;
            }
            setTimeout(poll, 100);
        };
        poll();
    });
};

export type ExportFormat = 'wav' | 'mp3';

// --- UTILITIES ---

const fetchBlob = async (url: string): Promise<ArrayBuffer> => {
    const response = await fetch(url);
    return await response.arrayBuffer();
};

export const getWavDuration = (buffer: ArrayBuffer): number => {
    const dataLength = buffer.byteLength - 44;
    const bytesPerSecond = SAMPLE_RATE * 2;
    return dataLength / bytesPerSecond;
}

// --- SAVE LOGIC ---

export const saveProjectFile = async (project: Project) => {
    logger.info("Projekt mentés (.story) indítása...", "MediaExport");
    const json = JSON.stringify(project, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    await saveFile(blob, `${project.title || 'nev_nelkuli'}.story`, 'Story Alive Projekt');
};

export const createDocBlob = (content: string, title: string, author: string): Blob => {
    logger.info("MS Word blob létrehozása...", "MediaExport");
    const htmlDoc = `
    <html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
    <head><meta charset='utf-8'><title>${title}</title></head><body>
    <div style="text-align:center; margin-bottom: 20px;">
        <h1>${title}</h1>
        <h3>${author}</h3>
    </div>
    ${content}
    </body></html>`;

    return new Blob(['\ufeff', htmlDoc], { type: 'application/msword' });
};

export const createRtfBlob = (content: string, title: string, author: string): Blob => {
    logger.info("RTF blob létrehozása...", "MediaExport");
    let rtfContent = content
        .replace(/<h1>(.*?)<\/h1>/gi, '\\pard\\sa200\\sl276\\slmult1\\qc\\b\\f0\\fs48 $1 \\par\\pard\\sa200\\sl276\\slmult1\\b0\\fs24 ')
        .replace(/<h2>(.*?)<\/h2>/gi, '\\pard\\sa200\\sl276\\slmult1\\qc\\b\\f0\\fs36 $1 \\par\\pard\\sa200\\sl276\\slmult1\\b0\\fs24 ')
        .replace(/<h3>(.*?)<\/h3>/gi, '\\pard\\sa200\\sl276\\slmult1\\b\\f0\\fs28 $1 \\par\\pard\\sa200\\sl276\\slmult1\\b0\\fs24 ')
        .replace(/<p>(.*?)<\/p>/gi, '$1 \\par ')
        .replace(/<br\s*\/?>/gi, '\\line ')
        .replace(/<b>(.*?)<\/b>|<strong>(.*?)<\/strong>/gi, '\\b $1$2 \\b0 ')
        .replace(/<i>(.*?)<\/i>|<em>(.*?)<\/em>/gi, '\\i $1$2 \\i0 ')
        .replace(/<\/?[^>]+(>|$)/g, ""); 

    rtfContent = rtfContent.replace(/[^\x00-\x7F]/g, (c) => `\\u${c.charCodeAt(0)}?`);

    const rtf = `{\\rtf1\\ansi\\ansicpg1252\\deff0\\nouicompat\\deflang1033{\\fonttbl{\\f0\\fnil\\fcharset0 Times New Roman;}}
{\\*\\generator StoryAliveAI;}\\viewkind4\\uc1 
\\pard\\sa200\\sl276\\slmult1\\qc\\b\\f0\\fs48 ${title} \\par
\\fs32 ${author} \\par
\\pard\\sa200\\sl276\\slmult1\\b0\\fs24 
${rtfContent}
}`;

    return new Blob([rtf], { type: 'application/rtf' });
};

export interface PrintExportOptions {
    exportType: 'print' | 'ebook' | 'simple';
    colorMode: 'rgb' | 'cmyk';
    dpi: number;
    hyphenation: boolean;
    /** Előlap borító beillesztése a belív elé */
    includeCoverFront: boolean;
    /** Hátlap borító beillesztése */
    includeCoverBack: boolean;
    /** Hátlap pozíciója: 'afterFront' = az előlap után, 'atEnd' = a szöveg végére */
    backCoverPosition: 'afterFront' | 'atEnd';
    /** H5 (2026-11-08): látható tartalomjegyzék-oldal — PDF-nél alapból BE,
     *  e-könyvnél alapból KI (a PrintExportDialog-ból jön). A jegyzék KÜLÖN
     *  EXTRA oldal a tartalom előtt: a tartalom oldalszámai így pontosan a
     *  belívvel maradnak, a TOC pedig a nyomtatott (formázott) számokra hivatkozik. */
    includeToc?: boolean;
    /** M14: oldalak képrögzítésének formátuma — 'png' (veszteségmentes, alap
     *  nyomdai úton) vagy 'jpeg' (akár 5-10-szer kisebb PDF). A szöveg-
     *  tördelésre NINCS hatása (ugyanaz a motor, ugyanazok a sorok) — csak a
     *  becsomagolt kép tömörítése változik. */
    imageFormat?: 'png' | 'jpeg';
    /** M14: JPEG minőség 0.5–0.95 (alap 0.85) — csak imageFormat='jpeg' esetén. */
    jpegQuality?: number;
    onProgress?: (done: number, total: number) => void;
}

export const DEFAULT_PRINT_OPTIONS: PrintExportOptions = {
    exportType: 'print',
    colorMode: 'cmyk',
    dpi: 300,
    hyphenation: false,
    includeCoverFront: true,
    includeCoverBack: false,
    backCoverPosition: 'atEnd',
};

// RGB (#rrggbb) -> CMYK array (0-255 scale for jsPDF setFillColor [c,m,y,k])
const rgbToCmyk = (hex: string): [number, number, number, number] => {
    const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex || '');
    if (!m) return [0, 0, 0, 0];
    const r = parseInt(m[1], 16) / 255;
    const g = parseInt(m[2], 16) / 255;
    const b = parseInt(m[3], 16) / 255;
    const k = 1 - Math.max(r, g, b);
    const c = (1 - r - k) / (1 - k || 1);
    const y = (1 - b - k) / (1 - k || 1);
    const mq = (1 - g - k) / (1 - k || 1);
    return [Math.round(c * 255), Math.round(mq * 255), Math.round(y * 255), Math.round(k * 255)];
};

export const generateBookPDF = async (project: Project, options?: Partial<PrintExportOptions>) => {
    const opts: PrintExportOptions = { ...DEFAULT_PRINT_OPTIONS, ...(options || {}) };
    const isPrint = opts.exportType === 'print';
    logger.info(`PDF generálása (${opts.exportType}/${opts.colorMode}/${opts.dpi} DPI)...`, "MediaExport");
    if (isPrint && opts.colorMode === 'cmyk') {
        logger.info(
            'CMYK mód: a papír/kifutó kitöltés valódi CMYK értéket kap; a raszteres oldalképek RGB-ben ágyazódnak be (a jsPDF nem ír CMYK JPEG-et) — a nyomdai RIP ezt konvertálja.',
            'MediaExport'
        );
    }
    const config = project.bookSettings || ({} as BookConfiguration);

    // M2: async CDN betöltés miatt várjunk a jsPDF globálra (max 15mp)
    const jspdfReady = await waitForGlobal('jspdf', 15000);
    if (!jspdfReady || !(window as any).jspdf?.jsPDF) {
        logger.error('jsPDF könyvtár nem elérhető (cdnjs.cloudflare.com CDN nem töltődött be).', 'MediaExport');
        throw new Error("A PDF-export nem elérhető: a jsPDF könyvtár (cdnjs.cloudflare.com) nem töltődött be. Ellenőrizze az internetkapcsolatot, és próbálja újra.");
    }
    // @ts-expect-error - jsPDF runtime-ban töltődik be CDN-ről
    const { jsPDF } = window.jspdf;
    
    const SIZES: Record<string, { w: number, h: number, label: string }> = {
        'a4': { w: 210, h: 297, label: 'a4' }, 'a5': { w: 148, h: 210, label: 'a5' },
        '5x8': { w: 127, h: 203, label: '5x8' }, '6x9': { w: 152, h: 229, label: '6x9' },
        'custom': { w: config.customWidthMm || 148, h: config.customHeightMm || 210, label: 'custom' }
    };
    
    const sizeDef = SIZES[config.size] || SIZES['a5'];
    const paperColor = config.paperColor || '#ffffff';
    const isDarkPaper = paperColor.toLowerCase() === '#1a1a1a' || paperColor.toLowerCase() === '#000000';
    const baseTextColor = isDarkPaper ? '#dddddd' : '#000000';
    // B7 (2026-11-07): a jsPDF csak a szabvány formátumokat (a4, a5, letter…)
    // ismeri — az '5x8'/'6x9' CÍMKE nem közte van, ilyenkor nála meg nem
    // határozott méretre esett vissza. MOSTANTÓL mindig explicit [szélesség,
    // magasság] mm párost adunk át — minden formátumra pontos.
    //
    // M20-3a (2026-11-14): NYOMDAI KIFUTÓ — SZAKMAI HELYES ÉRTELMEZÉS.
    // A kifutó (bleed) a vágási (trim) méreten TÚL nyúlik (Wikipedia
    // „Bleed (printing)": trim + bleed = nyomtatott lapméret; a levágásnál
    // a kifutó kerül le — így nem keletkezik nyomtatatlan fehér él).
    // EDDIG a PDF lapja a TRIM-méret volt és a bleed csak NÖVELTE a margót
    // → a „kifutó" valójában belső üres sáv lett, szín sosem futott a lap
    // széléig. MOSTANTÓL a nyomdai ('print') PDF lapja trim + 2×bleed,
    // az oldalkép a vágási vonalra kerül (bleed-eltolással), a kifutósávot
    // a papírszín tölti (egységes él), és VÁGÁSI JELEKET is rajzolunk.
    // Az e-könyv / egyszerű PDF út változatlan (képernyőre készül).
    // 3. kör: a kifutó EGYETLEN forrása a szerkesztőben megadott érték.
    // A belív (config.bleedMm) és a borító (config.coverBleedMm) kifutója
    // KÜLÖN állítható; ha a borítóé nincs megadva, a belív értékére esik
    // vissza (régi projektek). A PDF-generálásnak nincs saját beállítása.
    const bleeds = resolveBleeds(config, isPrint);
    const bleed = bleeds.interiorMm;
    const coverBleed = bleeds.coverMm;
    const pdfPageW = sizeDef.w + 2 * bleed;
    const pdfPageH = sizeDef.h + 2 * bleed;
    const coverPageW = sizeDef.w + 2 * coverBleed;
    const coverPageH = sizeDef.h + 2 * coverBleed;

    const mmToPx = 3.7795275591;
    
    // B7 (2026-11-07): GUTTER-PARITÁS minden exporttípusnál. Korábban CSAK a
    // 'print' típus számolta a config.gutterMm-t, az ebook/egyszerű PDF 0-val
    // tördelt → SZŰKEBB szövegoszlop, más sortörések, mint a szerkesztőben
    // (WYSIWYG sértülés — a felhasználó gyanúja jogos volt). A gutter mostantól
    // MINDIG a könyvbeállításból jön, minden exporttípusnál.
    // M9 (2026-11-13) FELÜLÍRÁS a felhasználó kérésére: a nyomdai fogalmak
    // (kötéstáv, tükörmargó, kifutó) CSAK a nyomdai ('print') PDF-be valók —
    // az E-BOOK és egyszerű PDF képernyőre készül, ott félrevezető üres
    // margósávokat adnak. A nyomdai út VÁLTOZATLAN (a belívvel pixel-pontos
    // egyezés megmarad).
    const gutter = isPrint ? (config.gutterMm ?? 0) : 0;
    // M20-3a: a fenti doc-létrehozásnál már definiáltuk; itt csak a dims-szel
    // való kapcsolatát dokumentáljuk: a dims margói TOVÁBBRA IS a belívvel
    // egyeznek (WYSIWYG) — a vágási vonal a PDF-en a (bleed, bleed) pontban
    // van, a belív-oldal képe oda kerül.

    // JAVÍTÁS (HIBA 1): A nyomdai PDF mentésnek PIXEL-PONTOSAN egyeznie kell a belívvel.
    // A belív a config.hyphenation beállítást használja, de a PDF export eddig mindig
    // opts.hyphenation-t használt (ami a PrintExportDialog-ból mindig false jön).
    // Ez azt eredményezte, hogy a PDF-ben nem volt szóelválasztás, így teljesen máshova
    // törtek a sorok, más oldalszám, más szövegelrendezés — nem egyezett a belívvel.
    // Megoldás: a "print" export típusnál használjuk a config.hyphenation-t (ugyanaz,
    // mint a belív). Az "ebook" és "simple" típusoknál marad az opts.hyphenation
    // (false), mert az e-könyv olvasók maguk kezelik a szóelválasztást.
    const useHyphenation = opts.exportType === 'print' ? (config.hyphenation || false) : (opts.hyphenation || false);

    // PONTOSAN a TextEditor.tsx dims useMemo képlete — a roundLayoutDimensions
    // KÖZÖS kerekítőn keresztül (Task B2). KORÁBBAN törtes értékek mentek át,
    // amivel a PDF kivágási ablakai törtes rácsra ültek a motor 874-es
    // egész-rácsa helyett → oldalankénti drift, félbevágott betűk.
    const dims: LayoutDimensions = roundLayoutDimensions({
        pageWidthPx: sizeDef.w * mmToPx,
        pageHeightPx: sizeDef.h * mmToPx,
        mTop: ((config.marginTopMm ?? 20) + bleed) * mmToPx,
        mBottom: ((config.marginBottomMm ?? 20) + bleed) * mmToPx,
        mLeft: ((config.marginLeftMm ?? 20) + bleed) * mmToPx,
        mRight: ((config.marginRightMm ?? 20) + bleed) * mmToPx,
        gutter: gutter * mmToPx,
        mirrorMargins: isPrint ? (config.mirrorMargins || false) : false,
        startPageNumber: config.startPageNumber || 1,
        blankFirstPage: config.blankFirstPage || false,
        columns: config.columns,
        columnGapMm: config.columnGapMm,
        hyphenation: useHyphenation,
        // M12: kényszerített szóelválasztás (csúszka) — CSAK a nyomdai
        // (print) úton, a belívvel azonos töréspontkészlettel (WYSIWYG);
        // az e-könyv út reflowable, az olvasó saját elválasztását használja.
        hyphenationForce: useHyphenation ? (config.hyphenationForce ?? 0) : 0,
        indentFirstLine: config.indentFirstLine,
        pageBreakStrictness: config.pageBreakStrictness,
        lineBreakStrictness: config.lineBreakStrictness
    });

    // A mm-alapú jsPDF oldalméret a PAPÍR mm-mérete marad (nyomdai igény),
    // de a belső px-rács a kerekített dims-é — így a vágás pontosan illeszkedik.
    const pwPx = dims.pageWidthPx;
    const phPx = dims.pageHeightPx;

    // ─── 3. kör (2026-12-12): VALÓDI NYOMDAI DPI ──────────────────────────
    // HIBA VOLT: a "300 DPI" valójában 2× rögzítést jelentett, azaz 192 DPI-t
    // (a tördelő px-rács 96 DPI-s CSS-pixel). A 600 DPI pedig csak 288-at.
    // A helyes összefüggés: rögzítési scale = kért DPI / 96 — így a kép a
    // vágási méreten pontosan a kért felbontású lesz (A5 @300 DPI = 1748×2480).
    const pdfScale = printCaptureScale(opts.dpi, pwPx, phPx);
    const pxSize = capturedPixelSize(pwPx, phPx, pdfScale);
    logger.info(
        `Nyomdai felbontás: kért ${opts.dpi} DPI → tényleges ${effectiveDpi(pdfScale)} DPI ` +
        `(oldal: ${pxSize.width}×${pxSize.height} px)`,
        'MediaExport'
    );

    const commonFontFamily = config.fontFamily || 'Times New Roman';
    const commonFontSize = config.fontSize || 12;
    const commonLineHeight = config.lineSpacing || 1.5;

    const container = document.createElement('div');
    container.style.cssText = `width:${dims.pageWidthPx}px; position:absolute; top:0; left:-10000px; background:${paperColor}; color:${baseTextColor};`;

    // Ugyanazok az osztályok és inline stílusok, mint a szerkesztőben → a globális
    // index.css .editor-content szabályai szerint tördel, pontosan úgy, mint a belív.
    const pubType = (config.publicationType || 'book').toLowerCase();
    const wrapper = document.createElement('div');
    wrapper.className = `content-wrapper editor-content ${pubType}${useHyphenation ? ' hyphenate' : ''}`;
    wrapper.style.cssText = `width:${dims.pageWidthPx}px; box-sizing:border-box; font-family:${commonFontFamily}; font-size:${commonFontSize}pt; line-height:${commonLineHeight};`;
    wrapper.style.setProperty('--editor-text-color', baseTextColor);
    
    let sanitized = cleanContentForExport((project.content || '').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F]/g, "")).trim();

    // H5 (2026-11-08): A tartalomjegyzék már NEM a tördelt tartalom része (az
    // régi megoldás eltolta az összes oldalszámot a belívhez képest — WYSIWYG
    // sértülés). Most KÜLÖN EXTRA oldal a tartalom előtt, a címek fizikai
    // oldalának méréséből — az oldalszámok a láblécben sütöttekkel egyeznek.
    wrapper.innerHTML = sanitized;
    container.appendChild(wrapper);
    
    wrapper.querySelectorAll('img').forEach(img => {
        img.style.maxWidth = '100%';
        img.style.height = 'auto';
    });

    document.body.appendChild(container);

    // ─── B7 (2026-11-07): BETŰTÍPUS-ELŐRETÖLTÉS a tördelés ELŐTT ──────────
    // A tördetőmotor (executeLayout) a wrapper KÉSZÉRI metrikáival méri a
    // sorokat. Ha egy egyedi betűtípus (a szövegben használt span-ok vagy a
    // beállított fontFamily) még NINCS betöltve ebben a pillanatban, a mérés
    // a VISSZATARTÓ betűtípussal fut — a rögzítésnél viszont már a valódi
    // rajzol → más sortörések → a tartalom túllóg az oldal alján → LEVÁGOTT
    // BETŰK AZ ALSÓ MARGÓNÁL. Ez a „fotó módban több helyen vág” hiba
    // legvalószínűbb oka. MEGOLDÁS: minden érintett fontot KÉNYSZERÍTŐEN
    // betöltünk (document.fonts.load) MIELŐTT a tördelőmotor fut.
    try {
        const fontsToLoad = new Set<string>();
        const addFamily = (raw: string) => {
            raw.split(',').forEach(f => {
                const name = f.trim().replace(/["']/g, '');
                if (name && !name.startsWith('var(') && name !== 'serif' && name !== 'sans-serif' &&
                    name !== 'monospace' && name !== 'inherit' && name !== 'initial') fontsToLoad.add(name);
            });
        };
        addFamily(commonFontFamily);
        // A szövegben inline (eszközsávval) alkalmazott egyedi fontok:
        wrapper.querySelectorAll('[style*="font-family"]').forEach(el => {
            const m = /font-family:\s*([^;"]+)/i.exec(el.getAttribute('style') || '');
            if (m) addFamily(m[1]);
        });
        await Promise.all([...fontsToLoad].flatMap(f => [
            document.fonts.load(`12pt "${f}"`).catch(() => {}),
            document.fonts.load(`bold 12pt "${f}"`).catch(() => {}) 
        ]));
        if ((document as any).fonts?.ready) await (document as any).fonts.ready;
    } catch { /* nem végzetes — a tördelés fallback metrikákkal futna, de megy tovább */ }

    let calculatedPageCount = 1;
    executeLayout(wrapper, dims, (count) => { calculatedPageCount = count; });

    const cycleHeight = dims.pageHeightPx + GAP_SIZE;

    // ── M7 (2026-11-12): AUTO-ELVÁLASZTÁSI PONTOK BEGYŰJTÉSE ──────────────
    // A html2canvas a CSS auto-elválasztás festett kötőjelét nem tudja megrajzolni
    // (nem része a szövegnek) — a PDF-ben a sorvégek kötőjel nélkül álltak, a
    // következő sor elején pedig egy karakternyi hézag volt. Az élő, eltördelt
    // wrapperből kiolvassuk a böngésző tényleges törési pontjait; az oldal-klónokba
    // (buildPageNode) valódi '-' kerül, a kötőjelek így MEGJELENNEK, a sorok
    // pedig a belívvel glifusra azonosak maradnak.
    const hyphenPoints = useHyphenation ? collectHyphenationPoints(wrapper) : [];

    // ── H5 (2026-11-08): TARTALOMJEGYZÉK-OLDAL lefotózása (külön extra lap) ──
    // M7 (2026-11-12): ha a tartalom SZEREPelt in-flow .story-toc-container-t
    // (a felhasználó a TOC menüben generált jegyzéket — pl. „Könyv végére —
    // szöveg után, új oldalon" beállítással), az a tördelt lapok RÉSZE és a
    // belívvel betűre azonos helyen jelenik meg. Ilyenkor a külön újraépített
    // jegyzék-oldal DUPLIKÁCIÓ lenne, és rossz helyre kerülne (a borító utánra) —
    // ezért mostantól ELKIMARAD. Csak TOC-blokk nélküli könyvnél készül extra lap.
    const contentHasToc = !!wrapper.querySelector('.story-toc-container');
    let tocData: string | null = null;
    if (opts.includeToc && !contentHasToc) {
        const tocEntries = collectHeadingPages(wrapper, cycleHeight, config.startPageNumber || 1, calculatedPageCount);
        if (tocEntries.length > 0) {
            try {
                const tocNode = buildTocPageNode({ dims, config, entries: tocEntries, paperColor, textColor: baseTextColor });
                tocData = await captureNode(tocNode, Math.round(dims.pageWidthPx), Math.round(dims.pageHeightPx), pdfScale);
            } catch (e) {
                logger.warn("Tartalomjegyzék-oldal generálása sikertelen — TOC nélkül folytatódik.", "MediaExport");
            }
        }
    }

    // ═════ BORÍTÓ GENERÁLÁS — külön előlap és hátlap, külön canvas-okkal ═════
    // Minden borító egy teljes oldalnyi canvas-ra kerül, a kép és a szöveg
    // pontosan a megfelelő pozícióban. A hátlap pozíciója opcióként választható.

    /**
     * Egyetlen borító oldal generálása canvas-ra.
     * @param imageUrl - a borítókép URL-je (opcionális)
     * @param titleText - cím szöveg (opcionális)
     * @param authorText - szerző szöveg (opcionális)
     * @param blurbText - hátlap szöveg (opcionális, csak hátlaphoz)
     * @param isBackCover - true = hátlap (blurb lent), false = előlap (cím/szerző középen)
     */
    const generateCoverCanvas = async (
        imageUrl: string | undefined,
        titleText: string,
        authorText: string,
        blurbText: string,
        isBackCover: boolean
    ): Promise<string | null> => {
        const coverW = sizeDef.w;
        const coverH = sizeDef.h;
        // ─── 3. kör: KIFUTÓ A BORÍTÓN ─────────────────────────────────────
        // A vászon a TRIM-méret + 2×kifutó (a nyomdai PDF lapjával azonos).
        // A háttér és a borítókép a TELJES (kifutós) vásznat tölti — így a
        // vágás után nem marad fehér él. A szövegek/képelemek viszont a
        // TRIM-koordináta-rendszerben (0..designW) maradnak, ezért a
        // rajzolást a kifutó mértékével eltoljuk — a szerkesztőbeli
        // elrendezés pontosan megmarad.
        const bleedPx = Math.round(coverBleed * mmToPx * pdfScale);
        const designW = Math.round(coverW * mmToPx * pdfScale);
        const designH = Math.round(coverH * mmToPx * pdfScale);
        const coverCanvas = document.createElement('canvas');
        coverCanvas.width = designW + 2 * bleedPx;
        coverCanvas.height = designH + 2 * bleedPx;
        const ctx = coverCanvas.getContext('2d');
        if (!ctx) return null;

        // 1. Háttér kitöltése (spineColor vagy sötét szürke) — a kifutósávig
        ctx.fillStyle = config.spineColor || '#334155';
        ctx.fillRect(0, 0, coverCanvas.width, coverCanvas.height);

        // 2. Borítókép rajzolása (ha van) — a KÉP TELJES MÉRETBEN, cover mód (object-fit: cover)
        // Ez azt jelenti, hogy a kép kitölti a teljes canvas-t, és ha szükséges, levágja
        // a széleket, de a kép aránya megmarad. Ez a szabványos borító megjelenítés.
        if (imageUrl) {
            try {
                const img = await new Promise<HTMLImageElement>((resolve, reject) => {
                    const img = new Image();
                    img.crossOrigin = 'Anonymous';
                    img.onload = () => resolve(img);
                    img.onerror = () => reject(new Error('Image load failed'));
                    img.src = imageUrl;
                });
                // JAVÍTÁS: Cover mód — a kép kitölti a canvas-t, levágja a széleket
                // (mint a CSS object-fit: cover). Ez biztosítja, hogy a kép teljesen
                // kitöltse a borítót, és ne legyenek fehér sávok.
                const imgRatio = img.width / img.height;
                const canvasRatio = coverCanvas.width / coverCanvas.height;
                let drawW, drawH, drawX, drawY;
                if (imgRatio > canvasRatio) {
                    // A kép szélesebb — a magassághoz igazítjuk, a széleket levágjuk
                    drawH = coverCanvas.height;
                    drawW = drawH * imgRatio;
                    drawX = (coverCanvas.width - drawW) / 2;
                    drawY = 0;
                } else {
                    // A kép magasabb — a szélességhez igazítjuk, a tetejét/alját levágjuk
                    drawW = coverCanvas.width;
                    drawH = drawW / imgRatio;
                    drawX = 0;
                    drawY = (coverCanvas.height - drawH) / 2;
                }
                ctx.drawImage(img, drawX, drawY, drawW, drawH);
            } catch (e) {
                // Ha a kép betöltése sikertelen, folytatjuk háttérrel
            }
        }

        // 3. Szövegek rárajzolása — a config beállításaival (tűpontosan a tervezőnek megfelelően)
        // JAVÍTÁS: A drawCoverText függvény pontosan a DraggableText komponens viselkedését
        // reprodukálja canvas-ra. A korábbi verzió három hibája:
        //   (a) Forgatási origó: canvas a bal-felső sarok körül forgat, de CSS transform-origin:
        //       50% 50% (elem közepe) körül forgat. Ha volt forgatás, a szöveg teljesen
        //       máshova került.
        //   (b) textAlign: ctx.textAlign='center' + wrapText(...,x=0,...) az x=0 körül
        //       középre igazít — ez a doboz bal széle, nem a közepe. Hatalmas vízszintes
        //       elcsúszást okozott center/right igazításnál.
        //   (c) Padding: DraggableText padding:'4px' — a canvas kód nem vette figyelembe.
        //
        // A DraggableText a szöveget így jeleníti meg:
        //   left: x%, top: y%, width: width%, transform: rotate(rotation deg) [origin: 50% 50%],
        //   fontSize: (fontSize/100) * containerWidth px, padding: 4px, lineHeight: 1.2,
        //   textAlign, color, fontFamily, fontWeight, fontStyle, whiteSpace: pre-wrap
        const drawCoverText = (conf: any, text: string) => {
            if (!conf || !text) return;
            ctx.save();
            // 3. kör: a kifutósáv eltolása — a szöveg a TRIM-koordinátákban él
            ctx.translate(bleedPx, bleedPx);

            // Doboz méretek (DraggableText: left=x%, top=y%, width=width%)
            const absX = designW * (conf.x / 100);
            const absY = designH * (conf.y / 100);
            const boxW = designW * (conf.width / 100);

            // Betűméret: (fontSize/100) * canvasWidth — ugyanaz, mint DraggableText
            const fontSizePx = designW * (conf.fontSize / 100);
            const weight = conf.isBold ? 'bold' : 'normal';
            const style = conf.isItalic ? 'italic' : 'normal';
            ctx.font = `${style} ${weight} ${fontSizePx}px ${conf.fontFamily || 'serif'}`;
            ctx.fillStyle = conf.color || '#ffffff';

            // Padding: DraggableText padding:'4px' (CSS pixel az editor preview-ben).
            // A preview magassága 480px, így a preview szélessége = pageW * (480/pageH).
            // A canvas szélessége = coverW * mmToPx * pdfScale.
            // A padding-arány = canvas.width / preview.width, tehát canvas padding = 4 * arány.
            const previewWidth = sizeDef.w * (480 / sizeDef.h);
            const paddingScale = designW / previewWidth;
            const paddingPx = 4 * paddingScale;

            // Effektív szövegterület (padding után)
            const textAreaX = paddingPx;
            const textAreaW = Math.max(1, boxW - 2 * paddingPx);

            // Első menet: szöveg tördelese és magasság mérése
            const lineHeight = fontSizePx * 1.2;
            const lines: string[] = [];
            const words = text.split(/\s+/);
            let line = '';
            for (const word of words) {
                const testLine = line + word + ' ';
                if (ctx.measureText(testLine).width > textAreaW && line) {
                    lines.push(line.trim());
                    line = word + ' ';
                } else {
                    line = testLine;
                }
            }
            if (line.trim()) lines.push(line.trim());
            const totalHeight = lines.length * lineHeight;

            // CSS transform-origin: 50% 50% — az elem közepe.
            // Az elem magassága = totalHeight (szöveg blokk), szélessége = boxW.
            // A forgatást a doboz közepe körül végezzük, nem a bal-felső sarok körül.
            const elemCenterX = boxW / 2;
            const elemCenterY = totalHeight / 2;
            ctx.translate(absX, absY);
            ctx.translate(elemCenterX, elemCenterY);
            ctx.rotate((conf.rotation * Math.PI) / 180);
            ctx.translate(-elemCenterX, -elemCenterY);

            // Szöveg igazítás (CSS text-align megfelelője)
            // CSS left → canvas left, x = textAreaX
            // CSS center → canvas center, x = textAreaX + textAreaW/2
            // CSS right → canvas right, x = textAreaX + textAreaW
            const align = conf.textAlign || 'left';
            let drawX = textAreaX;
            if (align === 'center') {
                ctx.textAlign = 'center';
                drawX = textAreaX + textAreaW / 2;
            } else if (align === 'right') {
                ctx.textAlign = 'right';
                drawX = textAreaX + textAreaW;
            } else {
                ctx.textAlign = 'left';
                drawX = textAreaX;
            }
            ctx.textBaseline = 'top';

            // Sorok rajzolása — lineHeight 1.2, függőleges pozíció a padding-tól kezdve
            lines.forEach((lineText, i) => {
                ctx.fillText(lineText, drawX, paddingPx + i * lineHeight);
            });

            ctx.restore();
        };

        // Előlap: cím és szerző a config pozíciói szerint
        // Hátlap: blurb a config pozíciója szerint
        if (isBackCover) {
            drawCoverText(config.backBlurbConfig, blurbText);
        } else {
            drawCoverText(config.frontTitleConfig, titleText);
            drawCoverText(config.frontAuthorConfig, authorText);
        }

        // M20-3b (2026-11-14): KÉPELEMek (JPG/PNG/GIF/BMP) a nyomdai PDF
        // borítójára is — a szerkesztőben felrakott képek ugyanott, ugyanakkora
        // méretben, z-rend szerint (a szövegek UTÁN, így felülre kerülnek).
        const sideImgs = (config.coverImages || []).filter(im => im.side === (isBackCover ? 'back' : 'front'));
        if (sideImgs.length > 0) {
            const ordered = [...sideImgs].sort((a, b) => (a.z || 0) - (b.z || 0));
            for (const el of ordered) {
                await new Promise<void>((resolve) => {
                    const img = new Image();
                    img.crossOrigin = 'Anonymous';
                    img.onload = () => {
                        const wPx = designW * (el.width / 100);
                        const hPx = img.naturalWidth > 0 ? wPx * (img.naturalHeight / img.naturalWidth) : wPx;
                        const xPx = designW * (el.x / 100);
                        const yPx = designH * (el.y / 100);
                        ctx.save();
                        // 3. kör: kifutó-eltolás (a képelem a trim-koordinátákban él)
                        ctx.translate(bleedPx, bleedPx);
                        ctx.translate(xPx + wPx / 2, yPx + hPx / 2);
                        ctx.rotate((el.rotation * Math.PI) / 180);
                        if (el.opacity != null && el.opacity < 1) ctx.globalAlpha = el.opacity;
                        if (el.borderRadius > 0) {
                            // preview-px → canvas-px skála (a padding-számításhoz hasonlóan)
                            const previewW = sizeDef.w * (480 / sizeDef.h);
                            const cScale = designW / previewW;
                            const r = el.borderRadius * cScale;
                            const w2 = wPx / 2, h2 = hPx / 2;
                            ctx.beginPath();
                            ctx.moveTo(-w2 + r, -h2);
                            ctx.arcTo(w2, -h2, w2, h2, r);
                            ctx.arcTo(w2, h2, -w2, h2, r);
                            ctx.arcTo(-w2, h2, -w2, -h2, r);
                            ctx.arcTo(-w2, -h2, w2, -h2, r);
                            ctx.closePath();
                            ctx.clip();
                        }
                        ctx.drawImage(img, -wPx / 2, -hPx / 2, wPx, hPx);
                        ctx.restore();
                        resolve();
                    };
                    img.onerror = () => resolve();
                    img.src = el.src;
                });
            }
        }

        return coverCanvas.toDataURL('image/jpeg', 0.92);
    };

    // JAVÍTÁS (HIBA 2): A lokális wrapText (karakteralapú) el van távolítva.
    // A drawCoverText a module-szintű wrapText(ctx, text, x, y, maxWidth, lineHeight)
    // függvényt használja, ami pixelalapú szövegtördelést végez — pontosan úgy,
    // mint a DraggableText a szerkesztőben (CSS alapú tördelés).

    const coverTitleText = config.coverTitle || project.title || '';
    const coverAuthorText = config.coverAuthor || project.author || '';
    const coverBlurbText = config.coverBlurb || '';

    // Előlap generálása (ha kérték)
    let frontCoverData: string | null = null;
    if (opts.includeCoverFront && (config.coverImageFront || coverTitleText || coverAuthorText)) {
        try {
            frontCoverData = await generateCoverCanvas(
                config.coverImageFront, coverTitleText, coverAuthorText, '', false
            );
        } catch (e) {
            logger.warn("Előlap borító generálása sikertelen.", "MediaExport");
        }
    }

    // Hátlap generálása (ha kérték)
    let backCoverData: string | null = null;
    if (opts.includeCoverBack && (config.coverImageBack || coverBlurbText || coverTitleText)) {
        try {
            backCoverData = await generateCoverCanvas(
                config.coverImageBack, coverTitleText, coverAuthorText, coverBlurbText, true
            );
        } catch (e) {
            logger.warn("Hátlap borító generálása sikertelen.", "MediaExport");
        }
    }

    // ─── 3. kör: a jsPDF példány a borítók előállítása UTÁN jön létre ──────
    // A jsPDF az ELSŐ lap formátumát a létrehozáskor rögzíti, a további
    // lapokat viszont `addPage([w, h])`-val oldalanként más mérettel is tudja
    // venni. Ezért az első laphoz igazítjuk: borító → borító-kifutós méret,
    // egyébként (jegyzék/belív) → belív-kifutós méret.
    const firstPageIsCover = !!frontCoverData || (!!backCoverData && opts.backCoverPosition === 'afterFront');
    const doc = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: firstPageIsCover ? [coverPageW, coverPageH] : [pdfPageW, pdfPageH]
    });
    // PDF-metaadatok (a nyomda/nyomtatóműhely ebből azonosítja a kiadványt).
    try {
        doc.setProperties({
            title: project.title || 'Story Alive kiadvány',
            subject: config.coverTitle || project.title || '',
            author: config.coverAuthor || project.author || '',
            creator: 'StoryAliveAI',
            keywords: 'StoryAliveAI, könyv, nyomdai PDF'
        });
    } catch { /* a metaadat nem végzetes */ }

    // M20-3a: segédfüggvény — egy oldal képe a VÁGÁSI VONALRA kerül
    // (bleed-eltolás), trim-méretben; a kifutósávot a papírszín tölti,
    // és vágási jeleket rajzolunk a négy sarokon (a nyomda guillotine-ja
    // ezeket tájékozódik). Nem-nyomdai úton bleed=0 → viselkedés változatlan.
    const drawPdfPage = (dataUrl: string, format: 'PNG' | 'JPEG', compression?: string) => {
        // 3. kör: a papírszín-kitöltés a választott színtérben történik.
        // FONTOS, TISZTA TÁJÉKOZTATÁS: a jsPDF a RASTER oldalképeket RGB-ben
        // ágyazza be (CMYK JPEG-et nem tud írni) — ez a nyomdák 95%-ánál
        // elfogadott; a szöveg fekete, a színteret a RIP alakítja. A vektoros
        // kitöltés (kifutósáv) viszont valódi CMYK értéket kap, hogy a
        // színelválasztás ott pontos legyen.
        if (bleed > 0) {
            if (opts.colorMode === 'cmyk' && isPrint) {
                const [c, m, y, k] = rgbToCmyk(paperColor);
                doc.setFillColor(c, m, y, k);
            } else {
                doc.setFillColor(paperColor);
            }
            doc.rect(0, 0, pdfPageW, pdfPageH, 'F');
            // 3. kör: 'SLOW' = a legjobb (deflate) tömörítés a PNG-oldalakra —
            // a korábbi 'NONE' tömörítetlenül ágyazta be a ~4 MP-es oldalakat
            // (oldalanként több MB, 100+ oldalnál 1 GB feletti PDF).
            doc.addImage(dataUrl, format, bleed, bleed, sizeDef.w, sizeDef.h, undefined, (compression || 'SLOW') as any);
            // Vágási jelek: 3 mm-es vonalak a trim-sarkoknál, a kifutósávon át
            doc.setDrawColor(0);
            doc.setLineWidth(0.1);
            const m = 2; // jel hossza (mm) a vágási vonal mentén
            const off = Math.min(bleed - 0.5, 1.5); // jel távolsága a vágási vonaltól
            const xs = [bleed, bleed + sizeDef.w];
            const ys = [bleed, bleed + sizeDef.h];
            for (const x of xs) {
                doc.line(x, off - m + 0.5, x, off);            // felső jel
                doc.line(x, pdfPageH - off, x, pdfPageH - off + m - 0.5); // alsó jel
            }
            for (const y of ys) {
                doc.line(off - m + 0.5, y, off, y);            // bal jel
                doc.line(pdfPageW - off, y, pdfPageW - off + m - 0.5, y); // jobb jel
            }
        } else {
            doc.addImage(dataUrl, format, 0, 0, sizeDef.w, sizeDef.h, undefined, (compression || 'SLOW') as any);
        }
    };

    // 3. kör: borítók — a borítóvászon MÁR tartalmazza a (borító-)kifutót
    // (a háttér a széléig ér), ezért a TELJES borító-lapra kerül
    // (0,0 → trim + 2×borító-kifutó), nem a vágási vonalra.
    const drawPdfFullPage = (dataUrl: string, format: 'PNG' | 'JPEG', compression?: string) => {
        doc.addImage(dataUrl, format, 0, 0, coverPageW, coverPageH, undefined, (compression || 'SLOW') as any);
    };

    // Előlap a PDF-be — a belív elé
    let coverDrawn = false;
    if (frontCoverData) {
        drawPdfFullPage(frontCoverData, 'JPEG');
        coverDrawn = true;
    }

    // Hátlap a PDF-be — pozíciótól függően
    // 'afterFront' = az előlap után (közvetlenül), 'atEnd' = a szöveg végére (a ciklus után)
    // M7: ez a blokk a jegyzék ELŐTT fut — így a jegyzék SOHA nem kerül az
    // előlap és a hátlap KÖZÉ (a felhasználó jelzése: „berakta az első és hátsó
    // borító közé"). Sorrend: előlap → hátlap(afterFront) → [jegyzék] → tartalom.
    let backCoverAfterFront = false;
    if (backCoverData && opts.backCoverPosition === 'afterFront') {
        if (coverDrawn) doc.addPage([coverPageW, coverPageH]);
        drawPdfFullPage(backCoverData, 'JPEG');
        coverDrawn = true;
        backCoverAfterFront = true;
    }

    // H5: tartalomjegyzék-oldal (csak in-flow TOC-blokk NÉLKÜLI könyvnél — lásd
    // fent) — a borítók UTÁN, a tartalom ELŐTT (extra lap — a tartalom
    // oldalszámozása változatlanul a belívvel egyezik).
    if (tocData) {
        if (coverDrawn) doc.addPage([pdfPageW, pdfPageH]);
        drawPdfPage(tocData, 'PNG');
        coverDrawn = true;
    }

    // Oldalankénti NATÍV rögzítés (SVG foreignObject): a tördelőmotor már elrendezte
    // a tartalmat → nincs újrarenderelés/újratördelés, a PDF ugyanazokra a sorokra
    // tör, mint a szerkesztő. A header/footer a buildPageNode-ba épül (mirror-margókkal).
    const pageW = Math.round(dims.pageWidthPx);
    const pageH = Math.round(dims.pageHeightPx);
    const imageCache = new Map<string, string>();

    let pageAdded = coverDrawn;
    // M14: oldalrögzítés képformátuma — alap: nyomdai úton PNG (veszteségmentes),
    // képernyő/könyv úton JPEG (kis fájl); a felhasználó felülírhatja a dialógusban.
    const pageImageFormat: 'png' | 'jpeg' = opts.imageFormat || (isPrint ? 'png' : 'jpeg');
    const pageJpegQuality = opts.jpegQuality ?? 0.85;
    logger.info(`Oldalképek formátuma: ${pageImageFormat.toUpperCase()}${pageImageFormat === 'jpeg' ? ` (q=${pageJpegQuality})` : ''}`, 'MediaExport');
    for (let i = 0; i < calculatedPageCount; i++) {
        if (pageAdded) doc.addPage([pdfPageW, pdfPageH]);
        pageAdded = true;

        const pageNode = buildPageNode({
            dims, pageIndex: i, cycleHeight, wrapper,
            config, project, paperColor, textColor: baseTextColor,
            hyphenPoints
        });
        let dataUrl: string;
        try {
            dataUrl = requireCapturedPage(await captureNode(pageNode, pageW, pageH, pdfScale, imageCache, {
                imageFormat: pageImageFormat,
                jpegQuality: pageJpegQuality,
            }), i + 1);
        } catch (captureError) {
            container.parentNode?.removeChild(container);
            throw captureError;
        }
        drawPdfPage(dataUrl, pageImageFormat === 'jpeg' ? 'JPEG' : 'PNG', 'SLOW');

        if (opts.onProgress) opts.onProgress(i + 1, calculatedPageCount);
        // 3. kör: egy földobott kör oldalanként — a folyamatjelző frissül, és
        // a böngésző nem tűnik befagyottnak a hosszú (300 oldalas) PDF alatt.
        await new Promise<void>(resolve => setTimeout(resolve, 0));
    }

    // Hátlap "atEnd" pozíció — a szöveg végére (a ciklus után)
    if (backCoverData && opts.backCoverPosition === 'atEnd') {
        doc.addPage([coverPageW, coverPageH]);
        drawPdfFullPage(backCoverData, 'JPEG');
    }

    const suffix = opts.exportType === 'print' ? 'nyomdai' : opts.exportType === 'ebook' ? 'ebook' : 'pdf';
    const filename = `${project.title.replace(/\s+/g, '_')}_${suffix}.pdf`;
    const pdfBlob = doc.output('blob');
    const saveResult = await saveFile(pdfBlob, filename, 'PDF Dokumentum');
    if (saveResult === null || typeof saveResult === 'undefined') {
        container.parentNode?.removeChild(container);
        requireSavedExport(saveResult, filename);
    }
    document.body.removeChild(container);
    return filename;
};

export const generateFullBookPDF = async (project: Project, isPrintReady: boolean = false) => {
    return generateBookPDF(project, {
        exportType: isPrintReady ? 'print' : 'simple',
        colorMode: isPrintReady ? 'cmyk' : 'rgb',
        dpi: isPrintReady ? 300 : 150,
    });
};

export const generatePrintInteriorPDF = async (project: Project) => {
    return generateFullBookPDF(project, true);
};

// --- VIDEO EXPORT HELPERS ---
const splitTextForSubtitles = (text: string): string[] => {
    const matches = text.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [text];
    const chunks: string[] = [];
    matches.forEach(m => {
        if (m.length > 80) {
            const words = m.split(' ');
            let current = '';
            words.forEach(w => {
                if ((current + w).length > 80) {
                    chunks.push(current.trim());
                    current = w + ' ';
                } else {
                    current += w + ' ';
                }
            });
            if (current) chunks.push(current.trim());
        } else {
            chunks.push(m.trim());
        }
    });
    return chunks.filter(c => c.length > 0);
}

const createAudiobookTitleCard = (title: string, aspectRatio: VideoAspectRatio): string => {
    const dimensions = aspectRatio === '9:16' ? [720, 1280] : aspectRatio === '1:1' ? [1080, 1080] : [1280, 720];
    const canvas = document.createElement('canvas');
    canvas.width = dimensions[0];
    canvas.height = dimensions[1];
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Nem sikerült elkészíteni a hangoskönyv MP4 címkártyáját.');
    const gradient = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
    gradient.addColorStop(0, '#111827');
    gradient.addColorStop(1, '#312e81');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#a5b4fc';
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText('STORY ALIVE · HANGOSKÖNYV', canvas.width / 2, canvas.height * 0.38, canvas.width * 0.82);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 42px sans-serif';
    ctx.fillText(title || 'Hangoskönyv', canvas.width / 2, canvas.height * 0.52, canvas.width * 0.82);
    return canvas.toDataURL('image/png');
};

const getPlayableAudioDuration = async (audioUrl: string): Promise<number> => {
    const AudioContextCtor = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextCtor) throw new Error('A böngésző hangdekódolása nem érhető el.');
    const response = await fetch(audioUrl);
    if (!response.ok) throw new Error(`Nem olvasható a hangfájl (HTTP ${response.status}).`);
    const bytes = await response.arrayBuffer();
    const context: AudioContext = new AudioContextCtor();
    try {
        return (await context.decodeAudioData(bytes.slice(0))).duration;
    } finally {
        await context.close();
    }
};

const canvasToPngBytes = (canvas: HTMLCanvasElement): Promise<Uint8Array> => new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
        if (!blob) {
            reject(new Error('A videóképkocka összeállítása nem sikerült.'));
            return;
        }
        blob.arrayBuffer().then(buffer => resolve(new Uint8Array(buffer)), reject);
    }, 'image/png');
});

const loadFrameImage = (bytes: Uint8Array): Promise<HTMLImageElement> => new Promise((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([bytes], { type: 'image/png' }));
    const image = new Image();
    image.onload = () => { URL.revokeObjectURL(url); resolve(image); };
    image.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Egy átmeneti képkocka nem olvasható.')); };
    image.src = url;
});

const createBlendedFrame = async (fromBytes: Uint8Array, toBytes: Uint8Array, amount: number): Promise<Uint8Array> => {
    const [fromImage, toImage] = await Promise.all([loadFrameImage(fromBytes), loadFrameImage(toBytes)]);
    const canvas = document.createElement('canvas');
    canvas.width = fromImage.width;
    canvas.height = fromImage.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('A fejezetátmenet képkockája nem állítható elő.');
    context.drawImage(fromImage, 0, 0);
    context.globalAlpha = amount;
    context.drawImage(toImage, 0, 0, canvas.width, canvas.height);
    context.globalAlpha = 1;
    return canvasToPngBytes(canvas);
};

const createBlackFrame = async (source: Uint8Array): Promise<Uint8Array> => {
    const image = await loadFrameImage(source);
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('A fekete átmeneti képkocka nem állítható elő.');
    context.fillStyle = '#000';
    context.fillRect(0, 0, canvas.width, canvas.height);
    return canvasToPngBytes(canvas);
};

const createTransitionFrames = async (
    fromFrame: Uint8Array,
    toFrame: Uint8Array,
    transition: VideoTransition
): Promise<Uint8Array[]> => {
    const frames: Uint8Array[] = [];
    const count = 8;
    if (transition === 'fade') {
        const blackFrame = await createBlackFrame(fromFrame);
        for (let index = 1; index <= count / 2; index++) {
            frames.push(await createBlendedFrame(fromFrame, blackFrame, index / (count / 2)));
        }
        for (let index = 1; index <= count / 2; index++) {
            frames.push(await createBlendedFrame(blackFrame, toFrame, index / (count / 2)));
        }
        return frames;
    }
    for (let index = 1; index <= count; index++) {
        frames.push(await createBlendedFrame(fromFrame, toFrame, index / count));
    }
    return frames;
};

const processFrame = async (
    imageUrl: string,
    text: string,
    aspectRatio: VideoAspectRatio,
    burnSubtitles: boolean
): Promise<Uint8Array> => {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.crossOrigin = 'Anonymous';
        img.onload = async () => {
            let targetWidth = 1280;
            let targetHeight = 720;
            if (aspectRatio === '9:16') { targetWidth = 720; targetHeight = 1280; }
            if (aspectRatio === '1:1') { targetWidth = 1080; targetHeight = 1080; }

            const canvas = document.createElement('canvas');
            canvas.width = targetWidth;
            canvas.height = targetHeight;
            const ctx = canvas.getContext('2d');
            if (!ctx) return reject(new Error('Canvas nem érhető el.'));

            ctx.fillStyle = '#000000';
            ctx.fillRect(0, 0, targetWidth, targetHeight);

            const scale = Math.min(targetWidth / img.width, targetHeight / img.height);
            const x = (targetWidth / 2) - (img.width / 2) * scale;
            const y = (targetHeight / 2) - (img.height / 2) * scale;
            ctx.drawImage(img, x, y, img.width * scale, img.height * scale);

            if (burnSubtitles && text) {
                const fontSize = Math.floor(targetHeight * 0.04);
                ctx.font = `bold ${fontSize}px sans-serif`;
                ctx.textAlign = 'center';
                ctx.textBaseline = 'bottom';
                const words = text.split(' ');
                let line = '';
                const lines: string[] = [];
                const maxWidth = targetWidth * 0.8;
                for (let n = 0; n < words.length; n++) {
                    const testLine = line + words[n] + ' ';
                    if (ctx.measureText(testLine).width > maxWidth && n > 0) {
                        lines.push(line);
                        line = words[n] + ' ';
                    } else {
                        line = testLine;
                    }
                }
                lines.push(line);
                const lineHeight = fontSize * 1.3;
                const totalTextHeight = lines.length * lineHeight;
                const bottomPadding = targetHeight * 0.05;
                const startY = targetHeight - bottomPadding - totalTextHeight;
                ctx.fillStyle = 'rgba(0,0,0,0.75)';
                const boxPad = fontSize * 0.6;
                const boxWidth = Math.min(targetWidth * 0.9, maxWidth + boxPad * 4);
                ctx.fillRect((targetWidth - boxWidth) / 2, startY - boxPad, boxWidth, totalTextHeight + boxPad * 2);
                ctx.fillStyle = '#ffffff';
                ctx.shadowColor = 'rgba(0,0,0,0.8)';
                ctx.shadowBlur = 4;
                ctx.shadowOffsetX = 2;
                ctx.shadowOffsetY = 2;
                lines.forEach((captionLine, index) => ctx.fillText(captionLine, targetWidth / 2, startY + (index + 1) * lineHeight - (lineHeight * 0.2)));
            }
            try {
                resolve(await canvasToPngBytes(canvas));
            } catch (error) {
                reject(error);
            }
        };
        img.onerror = () => reject(new Error('A jelenet illusztrációja nem tölthető be.'));
        img.src = imageUrl;
    });
};

// --- VIDEO EXPORT (FFmpeg) ---

let ffmpeg: any = null;

const loadFFmpeg = async () => {
    if (ffmpeg) return ffmpeg;

    // M2: async CDN betöltés miatt várjunk a FFmpeg globálra (max 15mp)
    const ffmpegReady = await waitForGlobal('FFmpeg', 15000);
    if (!ffmpegReady || typeof FFmpeg === 'undefined') {
        logger.error('FFmpeg könyvtár nem elérhető (unpkg.com CDN nem töltődött be).', 'FFmpeg');
        throw new Error("A videógenerálás nem elérhető: az FFmpeg könyvtár (unpkg.com) nem töltődött be. Ellenőrizze az internetkapcsolatot, és próbálja újra.");
    }

    logger.system("FFmpeg betöltése...", "FFmpeg");

    const instance = FFmpeg.createFFmpeg({
        log: true,
        logger: ({ message }: { message: string }) => {
            if (message.toLowerCase().includes('error')) {
                logger.error(message, 'FFmpegCore');
            } else {
                // logger.debug(message, 'FFmpegCore'); 
            }
        },
        mainName: 'main',
        corePath: 'https://unpkg.com/@ffmpeg/core-st@0.11.1/dist/ffmpeg-core.js'
    });

    try {
        await instance.load();
        ffmpeg = instance;
        logger.system("FFmpeg sikeresen betöltve.", "FFmpeg");
        return ffmpeg;
    } catch (e: any) {
        logger.error(`FFmpeg betöltési hiba: ${e.message}`, "FFmpeg");
        console.error("Failed to load FFmpeg", e);
        throw new Error("A videógenerálás nem elérhető ebben a környezetben. (FFmpeg Load Error)");
    }
};

export const generateMovieMP4 = async (
    scenes: MovieScene[],
    aspectRatio: VideoAspectRatio,
    onProgress?: (current: number, total: number, title: string) => void
): Promise<Blob> => {
    const readyScenes = scenes.filter(scene => scene.status === 'success' && (scene.videoUrl || scene.imageUrl));
    if (readyScenes.length === 0) throw new Error('Nincs exportálható filmjelenet. Készíts legalább egy jelenet képét vagy videóját.');

    const ffmpeg = await loadFFmpeg();
    const prefix = `movie_${Date.now()}`;
    const dimensions = aspectRatio === '9:16' ? [720, 1280]
        : aspectRatio === '1:1' ? [1080, 1080]
            : aspectRatio === '21:9' ? [1680, 720]
                : [1280, 720];
    const filter = `scale=${dimensions[0]}:${dimensions[1]}:force_original_aspect_ratio=decrease,pad=${dimensions[0]}:${dimensions[1]}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30`;
    const clipNames: string[] = [];

    for (let index = 0; index < readyScenes.length; index++) {
        const scene = readyScenes[index];
        const duration = Math.max(1, Math.min(Number(scene.duration) || 5, 120));
        const clipName = `${prefix}_clip_${index}.mp4`;
        const isGif = scene.videoUrl?.startsWith('data:image/gif');

        if (scene.videoUrl && !isGif) {
            const response = await fetch(scene.videoUrl);
            if (!response.ok) throw new Error(`A(z) ${scene.title || `jelenet ${index + 1}`} videója nem tölthető le (HTTP ${response.status}).`);
            const sourceBlob = await response.blob();
            if (!sourceBlob.size) throw new Error(`A(z) ${scene.title || `jelenet ${index + 1}`} videója üres.`);
            const extension = sourceBlob.type.includes('webm') ? 'webm' : sourceBlob.type.includes('quicktime') ? 'mov' : 'mp4';
            const sourceName = `${prefix}_source_${index}.${extension}`;
            ffmpeg.FS('writeFile', sourceName, await FFmpeg.fetchFile(sourceBlob));
            await ffmpeg.run(
                '-stream_loop', '-1', '-i', sourceName,
                '-t', String(duration), '-vf', filter, '-an', '-r', '30',
                '-c:v', 'mpeg4', '-q:v', '3', '-pix_fmt', 'yuv420p', clipName
            );
            try { ffmpeg.FS('unlink', sourceName); } catch { /* temporary input may already be removed */ }
        } else {
            const frameSource = scene.videoUrl || scene.imageUrl;
            if (!frameSource) continue;
            const imageName = `${prefix}_frame_${index}.png`;
            const frame = await processFrame(frameSource, scene.description || scene.title || '', aspectRatio, true);
            ffmpeg.FS('writeFile', imageName, frame);
            await ffmpeg.run(
                '-loop', '1', '-framerate', '30', '-i', imageName,
                '-t', String(duration), '-vf', filter, '-an', '-r', '30',
                '-c:v', 'mpeg4', '-q:v', '3', '-pix_fmt', 'yuv420p', clipName
            );
            try { ffmpeg.FS('unlink', imageName); } catch { /* temporary frame may already be removed */ }
        }

        clipNames.push(clipName);
        onProgress?.(index + 1, readyScenes.length, scene.title || scene.chapterTitle || `Jelenet ${index + 1}`);
    }

    if (clipNames.length === 0) throw new Error('A filmjelenetekből nem sikerült MP4-klipeket készíteni.');
    const listName = `${prefix}_clips.txt`;
    const outputName = `${prefix}.mp4`;
    ffmpeg.FS('writeFile', listName, clipNames.map(name => `file '${name}'`).join('\n'));
    try {
        await ffmpeg.run('-f', 'concat', '-safe', '0', '-i', listName, '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '22', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', outputName);
    } catch (error) {
        logger.warn('Az x264 MP4 kódoló nem érhető el; MPEG-4 fallback következik.', 'MediaExport');
        try { ffmpeg.FS('unlink', outputName); } catch { /* no partial output */ }
        await ffmpeg.run('-f', 'concat', '-safe', '0', '-i', listName, '-c:v', 'mpeg4', '-q:v', '3', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', outputName);
    }

    const data = ffmpeg.FS('readFile', outputName) as Uint8Array;
    for (const name of [...clipNames, listName, outputName]) {
        try { ffmpeg.FS('unlink', name); } catch { /* cleanup best-effort */ }
    }
    return new Blob([data.slice()], { type: 'video/mp4' });
};

export const generateSingleVideo = async (
    segment: AudioSegment,
    aspectRatio: VideoAspectRatio,
    burnSubtitles: boolean,
    format: 'webm' | 'mp4' = 'webm'
): Promise<Blob> => {
    if (!segment.audioUrl || !segment.imageUrl) {
        throw new Error("Hiányzó hang vagy kép adat.");
    }
    logger.info(`Videó generálás indítása (${format})...`, 'MediaExport');

    const ffmpeg = await loadFFmpeg();
    const { fetchFile } = FFmpeg;

    const audioName = 'input.wav';
    const outputName = `output.${format}`;

    ffmpeg.FS('writeFile', audioName, await fetchFile(segment.audioUrl));

    const segAudioBlob = await (await fetch(segment.audioUrl)).arrayBuffer();
    const totalDuration = getWavDuration(segAudioBlob) || 10;

    let concatList = '';

    if (burnSubtitles) {
        const textChunks = splitTextForSubtitles(segment.text);
        const totalChars = textChunks.reduce((acc, val) => acc + val.length, 0);

        for (let i = 0; i < textChunks.length; i++) {
            const chunk = textChunks[i];
            const imageName = `frame_${i}.png`;
            const chunkDuration = (chunk.length / totalChars) * totalDuration;

            const processedImage = await processFrame(segment.imageUrl, chunk, aspectRatio, true);
            ffmpeg.FS('writeFile', imageName, processedImage);

            concatList += `file '${imageName}'\n`;
            concatList += `duration ${chunkDuration}\n`;
        }
        concatList += `file 'frame_${textChunks.length - 1}.png'\n`;
    } else {
        const imageName = 'frame_base.png';
        const processedImage = await processFrame(segment.imageUrl, '', aspectRatio, false);
        ffmpeg.FS('writeFile', imageName, processedImage);
        concatList += `file '${imageName}'\n`;
        concatList += `duration ${totalDuration}\n`;
        concatList += `file '${imageName}'\n`;
    }

    ffmpeg.FS('writeFile', 'frames.txt', concatList);

    const args = [
        '-f', 'concat',
        '-safe', '0',
        '-i', 'frames.txt',
        '-i', audioName,
        '-pix_fmt', 'yuv420p',
        '-shortest'
    ];

    if (format === 'mp4') {
        args.push('-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '20', '-c:a', 'aac', '-b:v', '8M');
    } else {
        args.push('-c:v', 'libvpx', '-b:v', '8M', '-c:a', 'libvorbis', '-deadline', 'realtime', '-cpu-used', '4');
    }

    args.push(outputName);

    try {
        await ffmpeg.run(...args);
    } catch (e) {
        if (format === 'mp4') {
            logger.warn("libx264 sikertelen, fallback mpeg4 kodekre...", "FFmpeg");
            await ffmpeg.run(
                '-f', 'concat', '-safe', '0', '-i', 'frames.txt', '-i', audioName,
                '-pix_fmt', 'yuv420p', '-shortest',
                '-c:v', 'mpeg4', '-q:v', '2', '-c:a', 'aac',
                outputName
            );
        } else {
            logger.error("FFmpeg futtatási hiba", "FFmpeg");
            throw e;
        }
    }

    const data = ffmpeg.FS('readFile', outputName);
    logger.info("Videó generálás kész.", "MediaExport");
    return new Blob([data.buffer], { type: format === 'mp4' ? 'video/mp4' : 'video/webm' });
};

export const generateFullVideo = async (
    segments: AudioSegment[],
    masterAudioBlob: Blob,
    aspectRatio: VideoAspectRatio,
    burnSubtitles: boolean,
    format: 'webm' | 'mp4' = 'webm',
    transition: VideoTransition = 'cut'
): Promise<Blob> => {
    logger.info("Teljes videó összeállítása...", "MediaExport");
    const ffmpeg = await loadFFmpeg();

    const successfulSegments = segments.filter(s => s.status === 'success' && s.audioUrl && s.audioUrl !== 'webspeech:live');
    if (successfulSegments.length === 0) throw new Error("Nincs exportálható, elmentett hang a videóhoz.");

    const prefix = `audiobook_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const masterAudioName = `${prefix}_audio.wav`;
    const listName = `${prefix}_images.txt`;
    const outputName = `${prefix}.${format}`;
    const temporaryFiles = [masterAudioName, listName, outputName];

    try {
        const audioBuffer = await masterAudioBlob.arrayBuffer();
        ffmpeg.FS('writeFile', masterAudioName, new Uint8Array(audioBuffer));

        const groups: Array<{ chapterKey?: string; frames: Array<{ bytes: Uint8Array; duration: number }> }> = [];
        for (let segmentIndex = 0; segmentIndex < successfulSegments.length; segmentIndex++) {
            const segment = successfulSegments[segmentIndex];
            const duration = await getPlayableAudioDuration(segment.audioUrl!);
            const frameSource = segment.imageUrl || createAudiobookTitleCard(segment.chapterTitle || `Fejezet ${segmentIndex + 1}`, aspectRatio);
            const frames: Array<{ bytes: Uint8Array; duration: number }> = [];
            if (burnSubtitles) {
                const captions = splitTextForSubtitles(segment.text);
                const chunks = captions.length > 0 ? captions : [segment.chapterTitle || `Fejezet ${segmentIndex + 1}`];
                const totalCharacters = chunks.reduce((sum, chunk) => sum + chunk.length, 0) || 1;
                for (const chunk of chunks) {
                    frames.push({
                        bytes: await processFrame(frameSource, chunk, aspectRatio, true),
                        duration: (chunk.length / totalCharacters) * duration
                    });
                }
            } else {
                frames.push({ bytes: await processFrame(frameSource, '', aspectRatio, false), duration });
            }
            groups.push({ chapterKey: segment.chapterId || segment.chapterTitle || undefined, frames });
        }

        const outputFrames: Array<{ bytes: Uint8Array; duration: number }> = [];
        for (let groupIndex = 0; groupIndex < groups.length; groupIndex++) {
            const group = groups[groupIndex];
            const previousGroup = groups[groupIndex - 1];
            if (transition !== 'cut' && previousGroup?.chapterKey && group.chapterKey && previousGroup.chapterKey !== group.chapterKey) {
                const previousFrame = outputFrames[outputFrames.length - 1];
                const nextFrame = group.frames[0];
                const halfTransition = Math.min(0.3, (previousFrame?.duration || 0) * 0.4, (nextFrame?.duration || 0) * 0.4);
                if (previousFrame && nextFrame && halfTransition >= 0.04) {
                    previousFrame.duration -= halfTransition;
                    nextFrame.duration -= halfTransition;
                    const transitionFrames = await createTransitionFrames(previousFrame.bytes, nextFrame.bytes, transition);
                    const frameDuration = (halfTransition * 2) / transitionFrames.length;
                    outputFrames.push(...transitionFrames.map(bytes => ({ bytes, duration: frameDuration })));
                }
            }
            outputFrames.push(...group.frames);
        }

        let concatList = '';
        outputFrames.forEach((frame, index) => {
            const imageName = `${prefix}_img_${index}.png`;
            temporaryFiles.push(imageName);
            ffmpeg.FS('writeFile', imageName, frame.bytes);
            concatList += `file '${imageName}'\nduration ${Math.max(0.01, frame.duration)}\n`;
        });
        if (outputFrames.length > 0) concatList += `file '${prefix}_img_${outputFrames.length - 1}.png'\n`;
        ffmpeg.FS('writeFile', listName, concatList);

        const args = [
            '-f', 'concat',
            '-safe', '0',
            '-i', listName,
            '-i', masterAudioName,
            '-pix_fmt', 'yuv420p',
            '-shortest'
        ];

        if (format === 'mp4') {
            args.push('-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '20', '-c:a', 'aac', '-b:v', '8M');
        } else {
            args.push('-c:v', 'libvpx', '-b:v', '8M', '-c:a', 'libvorbis', '-deadline', 'realtime', '-cpu-used', '4');
        }

        args.push(outputName);

        try {
            await ffmpeg.run(...args);
        } catch (error) {
            if (format !== 'mp4') {
                logger.error("FFmpeg futtatási hiba (Full Video)", "FFmpeg");
                throw error;
            }
            logger.warn("libx264 sikertelen, fallback mpeg4...", "FFmpeg");
            try { ffmpeg.FS('unlink', outputName); } catch { /* a sikertelen kódolás nem feltétlenül hozott létre fájlt */ }
            await ffmpeg.run(
                '-f', 'concat', '-safe', '0', '-i', listName, '-i', masterAudioName,
                '-pix_fmt', 'yuv420p', '-shortest',
                '-c:v', 'mpeg4', '-q:v', '2', '-c:a', 'aac',
                outputName
            );
        }

        const data = ffmpeg.FS('readFile', outputName) as Uint8Array;
        if (data.length === 0) throw new Error('Az FFmpeg üres videófájlt készített.');
        logger.info("Teljes videó kész.", "MediaExport");
        return new Blob([data.slice()], { type: format === 'mp4' ? 'video/mp4' : 'video/webm' });
    } finally {
        for (const name of temporaryFiles) {
            try { ffmpeg.FS('unlink', name); } catch { /* a részleges exportnál még nem minden fájl jön létre */ }
        }
    }
};

// --- AUDIO EXPORT (LameJS) ---

export const mergeAndExportAudio = async (
    segments: AudioSegment[],
    format: ExportFormat
): Promise<Blob> => {
    logger.info(`Audio exportálás indítása: ${format}`, 'MediaExport');
    const successfulSegments = segments.filter(s => s.status === 'success' && s.audioUrl);
    const downloadable = successfulSegments.filter(s => s.audioUrl !== 'webspeech:live');

    if (downloadable.length === 0) {
        throw new Error(successfulSegments.length
            ? 'A Web Speech élő beszédét a böngésző nem tárolja hangfájlként. Válassz menthető helyi vagy API hangmodellt.'
            : 'Nincs exportálható hanganyag. Előbb generáld le a hangot.');
    }

    const AudioContextCtor = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextCtor) throw new Error('A böngésző hangdekódolása nem érhető el.');
    const context: AudioContext = new AudioContextCtor();
    try {
        const decoded: AudioBuffer[] = [];
        for (const segment of downloadable) {
            const response = await fetch(segment.audioUrl!);
            if (!response.ok) throw new Error(`A hang letöltése sikertelen (HTTP ${response.status}).`);
            const bytes = await response.arrayBuffer();
            decoded.push(await context.decodeAudioData(bytes.slice(0)));
        }
        const totalSamples = decoded.reduce((sum, buffer) => sum + Math.ceil(buffer.duration * SAMPLE_RATE), 0);
        if (!totalSamples) throw new Error('A kiválasztott részekben nincs dekódolható hang.');
        const pcm = new Uint8Array(totalSamples * 2);
        const view = new DataView(pcm.buffer);
        let writeOffset = 0;
        for (const buffer of decoded) {
            const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
            const outputLength = Math.ceil(buffer.duration * SAMPLE_RATE);
            for (let i = 0; i < outputLength; i++) {
                const sourcePos = i * buffer.sampleRate / SAMPLE_RATE;
                const left = Math.floor(sourcePos);
                const mix = channels.reduce((sum, channel) => {
                    const a = channel[Math.min(left, channel.length - 1)] || 0;
                    const b = channel[Math.min(left + 1, channel.length - 1)] || 0;
                    return sum + a + (b - a) * (sourcePos - left);
                }, 0) / channels.length;
                const sample = Math.max(-1, Math.min(1, mix));
                view.setInt16(writeOffset * 2, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
                writeOffset++;
            }
        }
        return format === 'mp3' ? encodeToMp3(pcm, SAMPLE_RATE) : createWavBlob(pcm, SAMPLE_RATE);
    } finally {
        await context.close();
    }
};

const createWavBlob = (pcmData: Uint8Array, sampleRate: number): Blob => {
    const numChannels = 1;
    const byteRate = sampleRate * numChannels * 2;
    const blockAlign = numChannels * 2;
    const dataSize = pcmData.length;
    const header = new ArrayBuffer(44);
    const view = new DataView(header);

    const writeStr = (v: DataView, o: number, s: string) => {
        for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
    };

    writeStr(view, 0, 'RIFF');
    view.setUint32(4, 36 + dataSize, true);
    writeStr(view, 8, 'WAVE');
    writeStr(view, 12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, numChannels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, byteRate, true);
    view.setUint16(32, blockAlign, true);
    view.setUint16(34, 16, true);
    writeStr(view, 36, 'data');
    view.setUint32(40, dataSize, true);

    return new Blob([header, pcmData] as any[], { type: 'audio/wav' });
};

const encodeToMp3 = (pcmData: Uint8Array, sampleRate: number): Blob => {
    logger.info("MP3 kódolás indítása...", 'LameJS');
    const samples = new Int16Array(pcmData.buffer, pcmData.byteOffset, pcmData.byteLength / 2);

    const Mp3Encoder = (lamejs as any).Mp3Encoder || (lamejs as any).default?.Mp3Encoder || (window as any).lamejs?.Mp3Encoder;
    if (!Mp3Encoder) {
        logger.error("MP3 Encoder hiányzik!", 'LameJS');
        throw new Error("MP3 Encoder library failed to load properly. (LameJS)");
    }

    const mp3encoder = new Mp3Encoder(1, sampleRate, 128);
    const mp3Data: Int8Array[] = [];
    const blockSize = 1152;

    for (let i = 0; i < samples.length; i += blockSize) {
        const chunk = samples.subarray(i, i + blockSize);
        const mp3buf = mp3encoder.encodeBuffer(chunk);
        if (mp3buf.length > 0) mp3Data.push(mp3buf);
    }

    const endBuf = mp3encoder.flush();
    if (endBuf.length > 0) mp3Data.push(endBuf);
    logger.info("MP3 kódolás kész.", 'LameJS');
    return new Blob(mp3Data as any[], { type: 'audio/mp3' });
};

// Re-export a coverExport-ból (kompatibilitás a meglévő importokhoz)
export { generatePrintCoverBMP, generateCoverExport, encodeCanvasToBmp } from './coverExport';
