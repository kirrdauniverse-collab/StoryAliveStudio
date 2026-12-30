import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import localforage from 'localforage';
import { Minus, Plus, RotateCw, RefreshCw, Trash2, Loader2, AlertTriangle, StopCircle, Bot, Check, X, Eye } from './Icons.tsx';
import { AIEditSettings, generateIllustration, generateImagePrompt } from '../services/geminiService.ts';
import { saveStoryFile, exportToDocx, importFile, exportToTextFile, exportToRtf, exportToOdt } from '../services/fileService.ts';
import { generateEPUB } from '../services/ebookExport';
import { dedupeTocEntries, tocPageOffset, applyFontStylePreservingSelection, elementAtSelectionStart } from '../services/editorFixes';
import { generateFullBookPDF } from '../services/mediaExport.ts';
import { logger } from '../services/loggerService.ts';
import { resetSessionBlacklist, refreshAvailableModels, getAICurrentRequestId, setAIProcessingStatus } from '../services/ai/aiBase.ts';
import { useTextEditorAI } from '../services/ai/useTextEditorAI.ts';
import { resolveEditorTaskModel } from '../services/ai/editorModelRouting.ts';
// M11 (2026-11-13) TEXTEDITOR-BONTÁS 1. LÉPÉS: a kurzor-kontextus gépezet
// (StoryContextPosition, STORY_SENTENCE_START, rangeToInnerTextOffset,
// getCaretTextOffset, extractStoryContext) a ./editor/utils/storyContextUtils.ts
// fájlba költözött — tisztán DOM/szöveg-függvények, viselkedés-változás NINCS.
import { rangeToInnerTextOffset, getCaretTextOffset, extractStoryContext } from './editor/utils/storyContextUtils.ts';
import type { StoryContextPosition } from './editor/utils/storyContextUtils.ts';

import { FONT_FAMILIES, PAPER_SIZES, MM_TO_PX, DEFAULT_BOOK_SETTINGS, IMAGE_STYLES, IMAGE_FRAMES, FRAME_CLOSING_INSTRUCTION, IMAGE_QUALITY_BOOSTERS, TEXT_TYPES, GAP_SIZE, PROOFREAD_FORMATS, formatPageNumber } from './EditorConstants';
import { TextEditorToolbar } from './TextEditorToolbar.tsx';
import { TextEditorSettings } from './TextEditorSettings.tsx';
import { TextEditorSearch } from './TextEditorSearch.tsx';
import { TextEditorAIConfig } from './TextEditorAIConfig.tsx';
import { TextEditorImageModal } from './TextEditorImageModal.tsx';
import { TextEditorImageTools } from './TextEditorImageTools.tsx';
import { TextEditorInstructionModal } from './TextEditorInstructionModal.tsx';
import { TextEditorColorizeModal, ColorizeOptions, SimpleColorizeOptions, PaintModeOptions } from './TextEditorColorizeModal.tsx';
import { MultiImportModal } from './MultiImportModal.tsx';
import { mergeMultipleFiles } from '../services/multiImportService';
import { localFormat, LOCAL_FORMAT_CONFIRMATION } from '../services/localFormatter';
import { loadCustomFonts as loadCustomFontsFromService, addCustomFont } from '../services/customFontService';
import { ModelManager } from './ModelManager.tsx';
import { SmartInfo } from './SmartInfo.tsx';
import { PROJECT_TEMPLATES, getTemplateById } from './ProjectTemplates.ts';
import { EditorRuler } from './EditorRuler.tsx';
import { TextEditorSidebar } from './TextEditorSidebar.tsx';
import { executeLayout, applyBlockMirrorMargin, roundLayoutDimensions, emergencyAlignToGrid, detectMarginViolation, LayoutDimensions } from './editor/EditorLayoutEngine.ts';
import { normalizeEditableRoot, needsBlankFirstPageRepair } from './editor/utils/editorDomIntegrity.ts';
import { sanitizeContent, cleanPasteHtml, wrapRangeWithInstruction } from './editor/ContentSanitizer.ts';
import { sanitizeEditorHtml, stripSuggestionMarkers } from './editor/HtmlSanitizer.ts';
import { executeSearch, executeReplace, clearSearchHighlights, persistSearchHighlightStyles, getSearchMatches, scrollToMatch, smartReplace, markSuggestionsInDom, replaceByMarker, hasSuggestionMarker, attachSuggestionSourceAnchors, mergeFormattingChunkIntoDocument, SearchMatchInfo } from './editor/SearchManager.ts';
import { ProviderSettings, BookConfiguration, Project, AIFixSuggestion } from '../types.ts';
import { preserveAcceptedAiFormatting } from '../services/ai/aiFormatDom';
import { getEditSuggestionValidationReason } from '../services/ai/suggestionValidation';
import { t as translate } from '../services/i18n';

interface TextEditorProps {
    project: Project;
    updateProject: (p: Project) => void;
    showToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
    pendingInsertion?: string | null;
    onInsertionComplete?: () => void;
    onPageCountChange?: (count: number) => void;
    editorPaperColor?: string;
    debugMode?: boolean;
    pendingWork?: any;
    onAiStatusChange?: (isWorking: boolean) => void;
    providerSettings: ProviderSettings;
    setProviderSettings: (s: ProviderSettings) => void;
    isVisible?: boolean;
    // ── HIBA JAVÍTÁS (2026-10-05, „Tartalom törlése" sértené a fájlt) ──
    // A megnyitott fájl mostantól CSAK explicit „Mentés" (💾 / Ctrl+S) által
    // módosítható. Az auto-save már NEM ír a fájlba.
    hasFileHandle?: boolean;
    currentFileName?: string | null;
    saveToCurrentFile?: () => Promise<boolean>;
    listFileBackups?: () => Promise<Array<{ key: string; content: string; fileName: string; projectId: string; timestamp: number }>>;
    restoreFileBackup?: (backupKey: string) => Promise<boolean>;
}

// GAP_HEIGHT is the vertical spacing between pages in pixels
const GAP_HEIGHT = GAP_SIZE; 

const TextEditor: React.FC<TextEditorProps> = ({ 
    project, updateProject, showToast, 
    pendingInsertion, onInsertionComplete, onPageCountChange, 
    editorPaperColor, debugMode, pendingWork, 
    onAiStatusChange, providerSettings, setProviderSettings,
    isVisible = true,
    hasFileHandle = false,
    currentFileName = null,
    saveToCurrentFile,
    listFileBackups,
    restoreFileBackup
}) => {

    // 1. Refs and Basic State
    const contentRef = useRef<HTMLDivElement>(null);
    const [showLiveSuggestions, setShowLiveSuggestions] = useState(false);
    const workspaceRef = useRef<HTMLDivElement>(null);
    const layoutTimeout = useRef<any>(null);
    const isProgrammaticUpdate = useRef(false);
    const isScrolling = useRef(false);
    const initialContentSet = useRef(false);
    const lastProjectId = useRef(project.id);
    const resizeObserver = useRef<ResizeObserver | null>(null);
    const mutationObserver = useRef<MutationObserver | null>(null);
    // M3: teljes tartalomcsere után a flow elrejtése a tördelésig — a böngésző
    // így sosem rajzolja ki a tördelés NÉLKÜLI állapotot (lassú gépen ez
    // másodpercekig látszott volna: "a szöveg átlépi a margót a szerkesztőben").
    const pendingLayoutClamp = useRef(false);
    // M4 (BETONFAL): gépelés közbeni szinkron margó-őrség állapotai —
    // lastWallRunAt: utolsó szinkron tördelés időbélyege (throttle),
    // wallUnfixable: a motor által javíthatatlan túlfolyás (pl. lapnál magasabb,
    // oszthatatlan konténer) — ilyenkor nem fut kulcsonként a motor, hanem a
    // normál debounce-olt tördelés; a flag minden teljes tördelés után újra
    // mérésre frissül (triggerLayout végén).
    const lastWallRunAt = useRef(0);
    const wallUnfixable = useRef(false);
    const savedRange = useRef<Range | null>(null);
    // JAVÍTÁS: Külön ref az instruction modal kijelölésének mentésére.
    // Amikor a felhasználó megnyitja az instruction modal-t, a kijelölést
    // itt mentjük el. A saveInstruction ezt használja, mert a savedRange.current
    // felülíródhat a modal megnyitása után (pl. textarea fókusz).
    const pendingInstructionRange = useRef<Range | null>(null);
    const paletteBtnRef = useRef<HTMLButtonElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const fileInputImportRef = useRef<HTMLInputElement>(null);
    const scrollTimeout = useRef<any>(null);
    const historyTimeout = useRef<any>(null);

    // 2. Layout & Configuration
    const config = project.bookSettings || DEFAULT_BOOK_SETTINGS;
    const [pageCount, setPageCount] = useState(1);
    const pageCountRef = useRef(1); // Ref so triggerLayout can read it without being in dep array
    const [zoom, setZoom] = useState(100);
    const [visibleRange, setVisibleRange] = useState<[number, number]>([0, 5]);

    const sizeDef = useMemo(() => (config.size === 'custom')
        ? { w: config.customWidthMm || 210, h: config.customHeightMm || 297, value: 'custom' }
        : (PAPER_SIZES.find(s => s.value === config.size) || PAPER_SIZES[2]), [config.size, config.customWidthMm, config.customHeightMm]);

    // BELÍV-JAVÍTÁS (Task B2): roundLayoutDimensions — a mm→px átváltás itt,
    // EGY helyen kerekítve. Korábban törtes értékek (A5: 793.70 px) mentek
    // át, amiket a motor belül kerekített (794) — a belív/PDF viszont a
    // törtes értékkel vágott → oldalankénti drift, félbevágott betűk.
    // Mostantól a szerkesztő, a belív és a PDF ugyanazt az egész-pixeles
    // dims objektumot használja → pixel-pontos WYSIWYG egyezés.
    const dims: LayoutDimensions = useMemo(() => roundLayoutDimensions({
        pageWidthPx: sizeDef.w * MM_TO_PX,
        pageHeightPx: sizeDef.h * MM_TO_PX,
        mTop: ((config.marginTopMm ?? 20) + (config.bleedMm || 0)) * MM_TO_PX,
        mBottom: ((config.marginBottomMm ?? 20) + (config.bleedMm || 0)) * MM_TO_PX,
        mLeft: ((config.marginLeftMm ?? 20) + (config.bleedMm || 0)) * MM_TO_PX,
        mRight: ((config.marginRightMm ?? 20) + (config.bleedMm || 0)) * MM_TO_PX,
        gutter: (config.gutterMm || 0) * MM_TO_PX,
        mirrorMargins: config.mirrorMargins || false,
        startPageNumber: config.startPageNumber || 1,
        blankFirstPage: config.blankFirstPage || false,
        columns: config.columns,
        columnGapMm: config.columnGapMm,
        hyphenation: config.hyphenation,
        // M12 (2026-11-13): kényszerített szóelválasztás (csúszka) — a magyar
        // szótagoló motor lágy kötőjelei a belívvel/szerkesztővel azonos
        // töréspontkészletet adják (WYSIWYG).
        hyphenationForce: config.hyphenationForce,
        indentFirstLine: config.indentFirstLine,
        smartBreaks: config.smartBreaks,
        pageBreakStrictness: config.pageBreakStrictness,
        lineBreakStrictness: config.lineBreakStrictness,
        chapterNewPage: config.chapterNewPage
    }), [sizeDef, config]);

    // M3 (margó-garancia + villanásmentes tördelés): minden executeLayout
    // hívás EBBEN a burkolóban fut. Ha teljes tartalomcsere történt
    // (pendingLayoutClamp), a flow a tördelés alatt rejtve marad — a
    // elrejtés → tördelés → visszaállítás Egy szinkron JS blokkban történik,
    // így a böngésző CSAK a kész, tördelt állapotot rajzolja ki (köztes,
    // margóba lógó állapot sosem látszik). Kivétel esetén vész-igazítás
    // (emergencyAlignToGrid) fut, hogy a szöveg akkor is a margók közé kerüljön.
    const executeLayoutClamped = useCallback((el: HTMLDivElement, onCount?: (count: number) => void) => {
        const hide = pendingLayoutClamp.current;
        if (hide && el.style.visibility !== 'hidden') el.style.visibility = 'hidden';
        try {
            executeLayout(el, dims, onCount);
        } catch (e) {
            try { emergencyAlignToGrid(el, dims); } catch { /* best effort */ }
            throw e;
        } finally {
            pendingLayoutClamp.current = false;
            if (hide) el.style.visibility = '';
        }
    }, [dims]);

    // M3: teljes tartalomcsere kezdete — AZONNAL elrejtjük a flow-t (még a
    // debounce-olt tördelés ELŐTT), így a böngésző a tördelés nélküli,
    // margóba lógó szöveget sosem rajzolja ki. A executeLayoutClamped
    // visszaállítja. Biztonsági időzítő: ha a tördelés 8 mp-en belül
    // valamiért nem futna le (pl. guard kihagyta), akkor is tárjuk fel.
    const beginContentSwap = useCallback(() => {
        const el = contentRef.current;
        if (!el) return;
        el.style.visibility = 'hidden';
        pendingLayoutClamp.current = true;
        window.setTimeout(() => {
            if (el.isConnected && el.style.visibility === 'hidden') el.style.visibility = '';
        }, 8000);
    }, []);

    // M4: oldalszám-szinkron — a triggerLayout ÉS a betonfal szinkron tördelése
    // is ezt használja, hogy a pageCount state mindig a motor futása után frissüljön.
    const syncPageCount = useCallback((count: number) => {
        if (pageCountRef.current !== count) {
            logger.debug(`Oldalszám változás: ${pageCountRef.current} -> ${count}`, "TextEditor");
            pageCountRef.current = count;
            setPageCount(count);
            onPageCountChange?.(count);
        }
    }, [onPageCountChange]);

    // ═══════════════════════════════════════════════════════════════════
    // M5 (2026-11-11): KURZOR-KÖVETŐ NÉZET — „tartsa a pozíciót gépelés
    // közben, oldalszélnél is”. Háttér (felhasználói jelzés: „elugrik az
    // oldal, nem látom hol gépelek”): (a) a triggerLayout korábban MINDIG
    // kényszerítette a scrollTop-ot (változatlan scrollHeight-nál a régi
    // értéket — ezzel semmissé tette a böngésző saját kurzor-követését;
    // oldalváltásnál scroll-arányos (`ratio * newScrollHeight`) pozícióra
    // ugrott); (b) a betonfal szinkron tördelése egyáltalán nem görgetett —
    // a programmatikus kijelölés-visszaállítást a böngésző NEM követi
    // görgetéssel (az csak valódi felhasználói bemenetnél fut). Most: a
    // tördelés + kurzor-visszaállítás UTÁN azonnali görgetéssel tesszük
    // láthatóvá a kurzor sort. M5.1: a korábbi MINIMÁLIS görgetés (8px
    // biztonsági sáv) helyett KOMFORT-ZÓNA működik — a látómező felső és
    // alsó 15%-a védett sáv, a kurzor legalább ekkora távolságra marad a
    // megjelenítő széleitől (felhasználói kérés: „legalább 10-30% maradjon
    // a megjelenítő alsó és felső szélétől, az üres lapon is”). A workspace
    // scrolltere a méretezett (scale) külső konténerekből áll, tehát a
    // scrollTop és a viewport-px 1:1-ben egyeznek — nincs szükség
    // scale-osztásra.
    // (A definíció a triggerLayout ELŐTT áll: a deps-tömb render időben
    // értékelődik ki, ott a deklaráció még nem létezhetne.)
    // ═══════════════════════════════════════════════════════════════════
    const scrollCaretIntoView = useCallback(() => {
        const sc = workspaceRef.current;
        const root = contentRef.current;
        if (!sc || !root) return;
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0) return;
        const range = sel.getRangeAt(0);
        if (!range.collapsed) return; // csak gépelési kurzor; kijelölésnél nem nyúlunk a nézethez
        if (!root.contains(range.startContainer)) return;

        // Kurzor-rect mérése: a collapsed range gyakran üres rect-et ad,
        // ilyenkor egy karakterrel visszabővítve mérünk (utolsó rect = sor vége).
        const measure = (r: Range): DOMRect | null => {
            try {
                const rects = r.getClientRects();
                if (rects.length > 0) return rects[rects.length - 1];
                const br = r.getBoundingClientRect();
                if (br && (br.height > 0 || br.width > 0)) return br;
            } catch { /* ignore */ }
            return null;
        };
        let rect = measure(range);
        if (!rect) {
            try {
                const r2 = range.cloneRange();
                if (r2.startContainer.nodeType === Node.TEXT_NODE && r2.startOffset > 0) {
                    r2.setStart(r2.startContainer, r2.startOffset - 1);
                } else if (r2.startContainer.nodeType === Node.ELEMENT_NODE) {
                    const kids = r2.startContainer.childNodes;
                    const prev = r2.startOffset > 0 ? kids[r2.startOffset - 1] : (kids.length > 0 ? kids[0] : null);
                    if (prev) r2.selectNodeContents(prev);
                }
                rect = measure(r2);
            } catch { rect = null; }
        }
        // Fallback: a kurzort tartalmazó blokk-elem rectje (pl. üres bekezdés).
        if (!rect) {
            let node: Node | null = range.startContainer;
            while (node && node !== root) {
                if (node.nodeType === Node.ELEMENT_NODE) {
                    rect = (node as HTMLElement).getBoundingClientRect();
                    break;
                }
                node = node.parentNode;
            }
            if (!rect) rect = root.getBoundingClientRect();
        }
        if (!rect) return;

        const scRect = sc.getBoundingClientRect();
        // M5.1 (2026-11-11): KOMFORT-ZÓNA — felhasználói kérés: „a kurzor (és
        // persze az oldal) ne gördüljön ki egészen a megjelenítő szélére,
        // legalább 10-30% maradjon a megjelenítő alsó és felső szélétől, ha
        // lehet az üres lapon is”. A látómező felső és alsó 15%-a (a kért
        // 10-30% sáv közepe; minimum 24px) védett sáv: ha a kurzor beleesik
        // (vagy kiesik a látómezőből), annyit görgetünk, hogy a kurzor pontosan
        // a védett sáv határán legyen — így soha nem tapad a megjelenítő
        // széléhez („ha lehet, az üres lapon is”). Üres lapon / üres
        // bekezdésen is működik, mert ott is a fenti blokk-elem
        // fallback-rect adja a mérést.
        const MARGIN = Math.max(24, Math.round(sc.clientHeight * 0.15));
        const relTop = rect.top - scRect.top;
        const relBottom = rect.bottom - scRect.top;
        let delta = 0;
        if (relTop < MARGIN) {
            delta = relTop - MARGIN;                                // kurzor a felső védett sávban vagy fölötte → felfelé
        } else if (relBottom > sc.clientHeight - MARGIN) {
            delta = relBottom - (sc.clientHeight - MARGIN);         // alsó védett sávban vagy alatta (pl. új oldal) → lefelé
        }
        if (delta !== 0) {
            sc.scrollTop += delta;
        }
    }, []);

    // 3. Callbacks that don't depend on AI hook yet
    const triggerLayout = useCallback((force: boolean = false) => {
        if (!isVisible && !force) return;
        if (!force && (isScrolling.current || isProgrammaticUpdate.current || isEnterPressed.current)) return;
        if (force && isEnterPressed.current) return;
        if (layoutTimeout.current) clearTimeout(layoutTimeout.current);

        const scrollContainer = workspaceRef.current;
        // Mindig mentsük el a scroll pozíciót (nem csak scrollRatio-t, hanem abszolút értéket is)
        const savedScrollTop = scrollContainer ? scrollContainer.scrollTop : 0;
        const savedScrollHeight = scrollContainer ? scrollContainer.scrollHeight : 0;
        const scrollRatio = savedScrollHeight > 0 ? savedScrollTop / savedScrollHeight : 0;

        layoutTimeout.current = setTimeout(() => {
            requestAnimationFrame(() => {
                logger.debug(`triggerLayout indítva... (oldalszám: ${pageCountRef.current})`, "TextEditor");
                if (contentRef.current) {
                    isProgrammaticUpdate.current = true;
                    saveSelection();
                    try {
                        executeLayoutClamped(contentRef.current, syncPageCount);
                    } catch (e) {
                        logger.error(`executeLayout hiba: ${e}`, "TextEditor");
                    }
                    // M5: layout utáni kurzor-visszaállítás karakter-offsetből —
                    // a bekezdés-felosztás (extractContents) a savedRange
                    // végpontjait levágja a vágási pontra („kurzor random ugrik”).
                    restoreSelectionPreferOffsets();
                    if (mutationObserver.current) {
                        mutationObserver.current.takeRecords();
                    }
                    // M5: KURZOR-KÖVETŐ NÉZET. Ha a felhasználó kijelölése/kurzora
                    // a flow-ban van, a nézet a KURZORHOZ idomul (minimális
                    // görgetés — látható kurzornál nincs ugrás). Ez váltja ki a
                    // régi kényszer-scrollt (savedScrollTop / ratio), ami
                    // oldalváltásnál a látómező elrugdalozása volt.
                    if (scrollContainer) {
                        requestAnimationFrame(() => {
                            const sel = window.getSelection();
                            const liveRange = sel && sel.rangeCount > 0 ? sel.getRangeAt(0) : null;
                            const inFlow = !!(liveRange && contentRef.current
                                && contentRef.current.contains(liveRange.startContainer));
                            if (inFlow && liveRange!.collapsed) {
                                scrollCaretIntoView();
                            } else if (inFlow) {
                                // 2026-12-15: nem-összeomlott kijelölésnél (pl.
                                // betűtípus/méret váltás) a nézet NEM mozdulhat:
                                // abszolút scrollTop visszaállítás. Korábban a
                                // caretActive a kijelölésre is igaz volt, a
                                // scrollCaretIntoView viszont kijelölésnél
                                // kilépett — így a layout utáni scrollt semmi
                                // nem állította vissza, a nézet elugorhatott.
                                scrollContainer.scrollTop = savedScrollTop;
                            } else {
                                // Programmatikus folyamat (betöltés, csere stb.):
                                // megtartjuk a korábbi stabil viselkedést.
                                const newScrollHeight = scrollContainer.scrollHeight;
                                if (newScrollHeight === savedScrollHeight) {
                                    scrollContainer.scrollTop = savedScrollTop;
                                } else {
                                    scrollContainer.scrollTop = scrollRatio * newScrollHeight;
                                }
                            }
                        });
                    }
                    isProgrammaticUpdate.current = false;
                    // M4 (BETONFAL): minden teljes tördelés után újramérjük a
                    // javíthatatlan-üzem flaget — ha a motor után is átlép valami
                    // (oszthatatlan, lapnál magasabb elem), a gépelési őrség
                    // throttle-üzemre vált; ha tiszta, vissza a normál üzemmódra.
                    wallUnfixable.current = detectMarginViolation(contentRef.current, dims);
                }
            });
        }, 250); // JAVÍTÁS (LAGG): 100ms -> 250ms debounce — csökkenti a layout futások számát gyors gépelésnél
    }, [dims, onPageCountChange, executeLayoutClamped, syncPageCount, scrollCaretIntoView]);

    // 4. AI Hook (now has triggerLayout available)
    const {
        loading, setLoading, suggestions, setSuggestions, progress, setProgress,
        activeAiMode, setActiveAiMode, handleAIAction: executeAIAction, stopAI, clearPendingWork,
        abortControllerRef: aiAbortRef, pausedFormatWork
    } = useTextEditorAI(contentRef, project, updateProject, showToast, triggerLayout);
     const imageGenerationAbortRef = useRef<AbortController | null>(null);
     const stopEditorAI = () => {
         const imageController = imageGenerationAbortRef.current;
         if (imageController) {
             imageController.abort();
             const selected = String(providerSettings?.imageModel || providerSettings?.textModel || '').toLowerCase();
             showToast(selected.includes('puter') ? 'A StoryAlive megszakította a várakozást; a Puter szolgáltatónál a már átvett feladat még futhat.' : 'A megszakítás elküldve. A távoli képszolgáltató vagy ComfyUI már átvett feladata még futhat.', 'info');
         }
         stopAI();
     };

    // 5. Remaining UI States
    const [loadingMessage, setLoadingMessage] = useState("Dolgozom...");
    const [snapshots, setSnapshots] = useState<{ content: string; config: any; aiSettings: any; timestamp: number }[]>([]);
    const [activeAttr, setActiveAttr] = useState('normal');
    const [activeFontFamily, setActiveFontFamily] = useState(config.fontFamily || 'Times New Roman');
    // HIBA JAVÍTÁS (2026-10-09, Betűtípusok bővíthetősége):
    // customFonts: a felhasználó által feltöltött egyedi betűtípusok listája.
    // A feltöltött .ttf/.otf fájlokat a `document.fonts` (FontFaceSet API)
    // segítségével betöltjük, és hozzáadjuk ehhez a listához — így a legördülő
    // menüben is megjelennek. A lista perzisztens (localforage-ben tároljuk).
    const [customFonts, setCustomFonts] = useState<string[]>([]);
    const customFontInputRef = useRef<HTMLInputElement>(null);
    const [activeFontSize, setActiveFontSize] = useState((config.fontSize || 12).toString());
    const [isMixedFontSize, setIsMixedFontSize] = useState(false);
    const [activeLineHeight, setActiveLineHeight] = useState((config.lineSpacing || 1.5).toString());
    const [activeColor, setActiveColor] = useState('#000000');
    const [showSettingsMenu, setShowSettingsMenu] = useState(false);
    const [showColorPicker, setShowColorPicker] = useState(false);
    const [showFileMenu, setShowFileMenu] = useState(false);
    const [showSearchModal, setShowSearchModal] = useState(false);
    // Több fájl importálásának state-jei
    const [showMultiImportModal, setShowMultiImportModal] = useState(false);
    const [pendingImportFiles, setPendingImportFiles] = useState<File[]>([]);
    const [searchText, setSearchText] = useState('');
    const [replaceText, setReplaceText] = useState('');
    const [isCaseSensitive, setIsCaseSensitive] = useState(false);
    // ── HIBA JAVÍTÁS (2026-10-12, "Oldalpanel a találatok megjelenítéséhez") ──
    // Új state: a keresés találatok listája (a szövegkörnyezettel együtt),
    // hogy a TextEditorSearch komponens meg tudja jeleníteni őket oldalsó panel-szerűen.
    const [searchMatches, setSearchMatches] = useState<SearchMatchInfo[]>([]);
    // HIBA JAVÍTÁS (2026-10-12, Keresés és csere fejlesztése):
    // Új funkciók: találatok kijelölése, formázás módosítása a találatokon.
    // HIBA JAVÍTÁS (2026-10-12, TDZ hiba): a `useCallback` deps tömbben
    // szereplő `handleInput` és `showToast` MÉG nincsenek inicializálva, amikor
    // a `useCallback` lefut → `ReferenceError: Cannot access before initialization`.
    // MEGOLDÁS: sima függvények (nem `useCallback`) — a `showToast` és `handleInput`
    // akkor lesznek elérhetők, amikor a függvényeket meghívják (nem a definiálásukkor).
    const handleSelectAllMatches = () => {
        if (!contentRef.current) return;
        const highlights = contentRef.current.querySelectorAll('.search-highlight');
        if (highlights.length === 0) {
            showToast("Nincsenek találatok! Először keress.", "info");
            return;
        }
        // Az első és utolsó találat közé Range-et hozunk létre
        const first = highlights[0] as HTMLElement;
        const last = highlights[highlights.length - 1] as HTMLElement;
        const range = document.createRange();
        range.setStartBefore(first);
        range.setEndAfter(last);
        const sel = window.getSelection();
        if (sel) {
            sel.removeAllRanges();
            sel.addRange(range);
            showToast(`${highlights.length} találat kijelölve.`, "success");
        }
    };

    const handleFormatMatches = (styleProp: string, value: string) => {
        if (!contentRef.current) return;
        const highlights = contentRef.current.querySelectorAll('.search-highlight');
        if (highlights.length === 0) {
            showToast("Nincsenek találatok! Először keress.", "info");
            return;
        }
        highlights.forEach(hl => {
            const el = hl as HTMLElement;
            if (styleProp === 'clearAll') {
                // Összes formázás eltávolítása
                el.style.color = '';
                el.style.backgroundColor = '';
                el.style.fontFamily = '';
                el.style.fontSize = '';
            } else if (value === '' && styleProp === 'backgroundColor') {
                el.style.backgroundColor = '';
            } else {
                (el.style as any)[styleProp] = value;
            }
        });
        // ── HIBA JAVÍTÁS (2026-10-12, "Formázás eltűnik a kereső ablak bezárásakor") ──
        // Miután alkalmaztuk a formázást, a `.search-highlight` span-okat alakítsuk át
        // "megmaradó" span-okká (data-search-formatted attribútum). Így amikor a
        // felhasználó bezárja a kereső ablakot és a clearSearchHighlights() lefut,
        // ezek a span-ok már nem lesznek `.search-highlight` class-szal ellátva,
        // tehát a clearSearchHighlights() nem fogja kicsomagolni őket — a formázás
        // MEGMARAD a tartalomban.
        const persistedCount = persistSearchHighlightStyles(contentRef.current);
        // Frissítsük a projekt tartalmat
        handleInput();
        if (persistedCount > 0) {
            showToast(`${highlights.length} találat formázva és megőrizve.`, "success");
        } else {
            showToast(`${highlights.length} találat formázva.`, "success");
        }
    };
    const [aiConfigMode, setAiConfigMode] = useState<'fix' | 'proofread' | 'format' | 'expand' | 'continue' | null>(null);
    useEffect(() => { if (pausedFormatWork) setAiConfigMode('format'); }, [pausedFormatWork]);
    // HIBA JAVÍTÁS (2026-11-16, „újraindítás után nem a beállított modell
    // volt kiválasztva"): az aiSettings (így a forcedModel is) eddig CSAK
    // React state volt — oldal/frissítés után visszapest 'auto'-ra, és a
    // rendszer a fallback-láncot indította a te modellválasztásod helyett.
    // MOSTANTÓT: (1) induláskor a 'ai_edit_settings' localStorage kulcsból
    // töltjük vissza (mély-merge az alapértelmezésekkel, hogy új mezők se
    // vesszenek el), (2) minden setAiSettings hívásnál automatikusan mentjük.
    // A forcedModel a MODEL_PREFERENCE_FIELDS-en keresztül a szerverre is
    // szinkronizálódik (config/ai_config.json → modelPreferences.forcedModel),
    // így konténer-újraindítás után is megmarad.
    const AI_EDIT_SETTINGS_KEY = 'ai_edit_settings';
    const loadAiEditSettings = (): AIEditSettings => {
        const defaults: AIEditSettings = {
            creativity: 50, strictness: 50, validationStrictness: 40, depth: 50, formatType: 'book', variationCount: 1,
            autoHyphenate: false, dialogueIndent: false, keepEmptyLines: false, headerText: '',
            autoParagraphs: false, insertEmptyLines: false, removeEmptyLines: false,
            forcedModel: 'auto', mode: 'fix'
        };
        try {
            const raw = localStorage.getItem(AI_EDIT_SETTINGS_KEY);
            if (!raw) return defaults;
            const stored = JSON.parse(raw);
            const merged: AIEditSettings = { ...defaults, ...stored };
            // Migrate the former shared prompt only to the task that was active when saved.
            if (!stored.customInstructionsByMode && typeof stored.customInstruction === 'string' && stored.customInstruction.trim()) {
                const legacyMode = ['fix', 'expand', 'continue', 'proofread', 'format'].includes(stored.mode) ? stored.mode : 'fix';
                merged.customInstructionsByMode = { [legacyMode]: stored.customInstruction };
            }
            return merged;
        } catch {
            return defaults;
        }
    };
    const [aiSettings, setAiSettingsState] = useState<AIEditSettings>(loadAiEditSettings);
    // Wrapper: minden beállításváltozás azonnal perzisztálódik.
    const setAiSettings = useCallback((update: AIEditSettings | ((prev: AIEditSettings) => AIEditSettings)) => {
        setAiSettingsState(prev => {
            const next = typeof update === 'function' ? update(prev) : update;
            try {
                localStorage.setItem(AI_EDIT_SETTINGS_KEY, JSON.stringify(next));
                // A forcedModel a modell-preferenciák része — jelezzük, hogy a
                // következő szerver-szinkron mentse (a syncConfigToBackend magától
                // lefut időnként; a kulcs itt már frissült, ez a forrása).
            } catch { /* localStorage teli — nem kritikus */ }
            return next;
        });
    }, []);
    const [stats, setStats] = useState({ chars: 0, words: 0 });
    // ═══ M12 (2026-11-13): ROBUSZTUS STATS-SZÁMÍTÓ ═══
    // Hiba (felhasználói jelzés: „újraindítás után, a tartalom megtartását
    // választva, nem számolja a karaktereket, szavakat... amíg nincs változás"):
    // az init-effekt a beginContentSwap() ELREJTÉSE (visibility:hidden, M3
    // villanásmentes tördelés) UTÁN olvasta az innerText-et — a Chromium az
    // innerText-et REJTETT elemen ÜRES STRING-ként adja vissza (élő mérés),
    // így a betöltött tartalom statsza 0/0 maradt az első gépelésig.
    // Ez a segéd: (1) mérés előtt a rejtett flow-t szinkron láthatóvá teszi
    // (nincs újrarisztolás — egy JS blokkban fut), (2) a tördelőmotor
    // injektálta vezérlőkaraktereket (U+00AD lágy kötőjel a M12 kényszerített
    // szóelválasztásból, U+2060 az M8 gondolatjel-ragasztásból) KISZŰRI, hogy
    // a K/SZ számlálók a VALÓDI szöveget mérjék.
    const refreshStats = useCallback(() => {
        const el = contentRef.current;
        if (!el) return;
        let txt = '';
        const wasHidden = el.style.visibility === 'hidden';
        if (wasHidden) el.style.visibility = '';
        try {
            txt = el.innerText || '';
        } finally {
            if (wasHidden) el.style.visibility = 'hidden';
        }
        // M8 (U+2060) + M12 (U+00AD) vezérlőkarakterek nem tartoznak a
        // valódi karakterszámhoz.
        const clean = txt.replace(/[\u00AD\u2060]/g, '');
        setStats({ chars: clean.length, words: clean.trim() === '' ? 0 : clean.trim().split(/\s+/).length });
    }, []);
    const [showInstructionModal, setShowInstructionModal] = useState(false);
    const [currentInstruction, setCurrentInstruction] = useState('');
    const [editingInstructionNode, setEditingInstructionNode] = useState<HTMLElement | null>(null);
    // 'audio' = hangoskönyv utasítás (sárga kiemelés)
    // 'video' = videó utasítás (lila kiemelés, belívben nem jelenik meg)
    const [instructionType, setInstructionType] = useState<'audio' | 'video'>('audio');
    const [palettePos, setPalettePos] = useState({ top: 0, left: 0 });
    const [showImageModal, setShowImageModal] = useState(false);
    const [imagePrompt, setImagePrompt] = useState("");
    const [imageGenStyle, setImageGenStyle] = useState(IMAGE_STYLES[0].id);
    const [imageCustomInstruction, setImageCustomInstruction] = useState("");
    const [contextSource, setContextSource] = useState<'before' | 'after' | 'around'>('around');
    // A1: a kontextus hossza mostantól SZÓBAN értendő (Kiro-minta: alap 60 szó,
    // csúszka 10–200) — korábban karakterként használtuk, ami félrevezető volt.
    const [contextLength, setContextLength] = useState(60);
    const [promptModelId, setPromptModelId] = useState(providerSettings.defaultTextModel || providerSettings.textModel || "auto");
    const [imageModelId, setImageModelId] = useState(providerSettings.defaultImageModel || providerSettings.imageModel || "auto");
    const [refreshingModels, setRefreshingModels] = useState(false);
    const [showFailureModal, setShowFailureModal] = useState(false);
    const [showClearConfirmModal, setShowClearConfirmModal] = useState(false);
    const [clearOptions, setClearOptions] = useState({ settings: false, apiKeys: false, templateId: 'BOOK' });
    // ── HIBA JAVÍTÁS (2026-10-05): Fájl biztonsági mentések visszaállítása ──
    const [showFileBackupsModal, setShowFileBackupsModal] = useState(false);
    const [fileBackups, setFileBackups] = useState<Array<{ key: string; content: string; fileName: string; projectId: string; timestamp: number }>>([]);
    const [isSavingFile, setIsSavingFile] = useState(false);
    const [selectedImageNode, setSelectedImageNode] = useState<HTMLImageElement | null>(null);
    // Színezés funkció state-ek
    const [showColorizeModal, setShowColorizeModal] = useState(false);
    const [colorizeSourceImage, setColorizeSourceImage] = useState<string | null>(null);
    // A kijelölt szöveg, amit a ColorizeModal preview-ben megmutat
    const [colorizeSelectedText, setColorizeSelectedText] = useState<string>('');
    // ── HIBA JAVÍTÁS (2026-10-12, "Preview nem azonos a tördelés") ──
    // A kijelölt szöveg HTML-ként (formázással, bekezdésekkel, sortörésekkel),
    // hogy a preview-ban ugyanazt a tördelést lássa a felhasználó, mint a szerkesztőben.
    const [colorizeSelectedHtml, setColorizeSelectedHtml] = useState<string>('');
    // A szerkesztő stílusa (betűtípus, betűméret, szélesség, margók), hogy a preview
    // ugyanazt a formátumot mutassa, mint a szerkesztő.
    const [colorizeEditorStyle, setColorizeEditorStyle] = useState<{
        font: string;
        width: number;
        paddingLeft: number;
        paddingRight: number;
        lineHeight: string;
    } | null>(null);
    // Van-e kijelölt szöveg a színezés megnyitásakor
    const [colorizeHasSelection, setColorizeHasSelection] = useState<boolean>(false);
    // Paint mód (nincs kijelölés) — egér eseménykezelők
    const paintModeRef = useRef<{ options: PaintModeOptions | null }>({ options: null });
    const [showImageTools, setShowImageTools] = useState(false);

    // History for Undo/Redo
    const historyRef = useRef<{ content: string; bookSettings?: any }[]>([]);
    const historyIndexRef = useRef<number>(-1);
    const isHistoryChange = useRef(false);
    // Pending editor-authored HTML must win over stale project props during the debounce window.
    const pendingEditorContentSync = useRef<string | null>(null);
    const isEnterPressed = useRef(false);
    const enterTimeout = useRef<NodeJS.Timeout | null>(null);
    const savedBlockInfo = useRef<{ index: number; offsetInBlock: number } | null>(null);
    const savedBlockElement = useRef<HTMLElement | null>(null);

    const pushToHistory = useCallback((content: string, bookSettings?: any) => {
        const settings = bookSettings || project.bookSettings;
        if (historyIndexRef.current >= 0) {
            const prev = historyRef.current[historyIndexRef.current];
            if (prev.content === content && JSON.stringify(prev.bookSettings) === JSON.stringify(settings)) return;
        }

        // Truncate future history if we were in the middle of the stack
        const newHistory = historyRef.current.slice(0, historyIndexRef.current + 1);
        newHistory.push({ content, bookSettings: settings ? JSON.parse(JSON.stringify(settings)) : undefined });

        // Limit history size to 50
        if (newHistory.length > 50) newHistory.shift();

        historyRef.current = newHistory;
        historyIndexRef.current = newHistory.length - 1;
        logger.debug(`History pushed. Index: ${historyIndexRef.current}`, "History");
    }, [project.bookSettings]);

    const handleUndo = useCallback(() => {
        if (historyIndexRef.current > 0) {
            historyIndexRef.current--;
            const prev = historyRef.current[historyIndexRef.current];
            isHistoryChange.current = true;
            if (contentRef.current) {
                // BIZTONSÁG (2026-12-11): a history-snapshot is tisztítva kerül a DOM-ba.
                contentRef.current.innerHTML = sanitizeEditorHtml(prev.content || '<p><br></p>');
                beginContentSwap();
                const newProject = { ...project, content: prev.content };
                if (prev.bookSettings) newProject.bookSettings = prev.bookSettings;
                updateProject(newProject);
                triggerLayout(true);
                refreshStats();
            }
            showToast(translate('editor.toolbar.undo'), "info");
        }
    }, [project, updateProject, triggerLayout, showToast, refreshStats]);

    const handleRedo = useCallback(() => {
        if (historyIndexRef.current < historyRef.current.length - 1) {
            historyIndexRef.current++;
            const next = historyRef.current[historyIndexRef.current];
            isHistoryChange.current = true;
            if (contentRef.current) {
                // BIZTONSÁG (2026-12-11): a history-snapshot is tisztítva kerül a DOM-ba.
                contentRef.current.innerHTML = sanitizeEditorHtml(next.content || '<p><br></p>');
                beginContentSwap();
                const newProject = { ...project, content: next.content };
                if (next.bookSettings) newProject.bookSettings = next.bookSettings;
                updateProject(newProject);
                triggerLayout(true);
                refreshStats();
            }
            showToast(translate('editor.toolbar.redo'), "info");
        }
    }, [project, updateProject, triggerLayout, showToast, refreshStats]);


    // Derived values for rendering
    const scale = zoom / 100;
    const paperSizeMm = sizeDef;
    const bleedPx = (config.bleedMm || 0) * MM_TO_PX;
    const scaledPageWidth = dims.pageWidthPx * scale;
    const totalVisualHeight = (pageCount * (dims.pageHeightPx + GAP_HEIGHT)) * scale;
    const isWorkActive = loading || !!progress;
    const progressPercent = progress && progress.total > 0
        ? Math.min(100, Math.max(0, Math.round((progress.current / progress.total) * 100)))
        : 0;
    const previewPlainText = (value: unknown): string => String(value ?? '')
        .replace(/<[^>]*>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/\s+/g, ' ')
        .trim();

    // 6. Helper Functions (Snapshot, Selection, etc.)
    // ROBOSZTUS KIJELÖLÉS-MENTÉS:
    // A DOM-referencia egy layout után érvénytelenné válhat (a motor csomópontokat
    // vág/sical, margókat és split elemeket hoz létre), ezért a karakter-offsetet is
    // eltároljuk, és ha a mentett Range már nem él a dokumentumfa-ban, offsetből
    // építjük vissza a kijelölést.
    const savedOffsets = useRef<{ start: number; end: number } | null>(null);

    const restoreSelectionFromOffsets = (start: number, end: number): boolean => {
        const root = contentRef.current;
        if (!root) return false;
        const findNode = (target: number): { node: Node; offset: number } | null => {
            const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
            let pos = 0;
            let node: Node | null;
            let lastNode: Node | null = null;
            let lastLen = 0;
            while ((node = walker.nextNode())) {
                lastNode = node;
                lastLen = node.textContent?.length || 0;
                if (pos + lastLen >= target) {
                    return { node, offset: Math.max(0, Math.min(target - pos, lastLen)) };
                }
                pos += lastLen;
            }
            if (lastNode) {
                return { node: lastNode, offset: lastLen };
            }
            return null;
        };
        const s = findNode(start);
        const e = findNode(end);
        const sel = window.getSelection();
        if (!sel) return false;
        if (s && e) {
            try {
                const range = document.createRange();
                range.setStart(s.node, s.offset);
                range.setEnd(e.node, e.offset);
                sel.removeAllRanges();
                sel.addRange(range);
                return true;
            } catch { /* tovább a fallbackre */ }
        }
        // Ha nincs szövegcsomópont (pl. üres dokumentum vagy csak <p><br></p> bekezdések),
        // vigyük a kurzort az UTOLSÓ bekezdés ELEJÉRE (offset 0 a <br> elé).
        if (root.childNodes.length > 0) {
            try {
                const last = root.lastChild!;
                const range = document.createRange();
                const isEmptyParagraph = last.nodeType === Node.ELEMENT_NODE &&
                    (last as HTMLElement).tagName === 'P' &&
                    last.childNodes.length === 1 &&
                    !!(last as HTMLElement).querySelector('br') &&
                    (last.textContent?.trim() ?? '') === '';
                const offset = isEmptyParagraph ? 0 : (last.childNodes?.length ?? last.textContent?.length ?? 0);
                range.setStart(last, offset);
                range.collapse(true);
                sel.removeAllRanges();
                sel.addRange(range);
                return true;
            } catch { /* ignore */ }
        }
        return false;
    };

    const saveSelection = (opts?: { preserveIfOutside?: boolean }) => {
        const sel = window.getSelection();
        const saveRoot = contentRef.current;
        // M5.1 (2026-11-11): GYÖKÉR-SZINTŰ KURZOR = TÖRDELÉSI ARTÉFAKT. Amikor a
        // tördelőmotor oldalváltáskor blokkokat költöztet (root-gyerek <p>-k
        // eltávolítása/újrahelyezése), a böngésző az élő kijelölést a GYÖKÉRRE
        // szorítja (startContainer === root). Élő nyomozás (selectionchange +
        // MutationObserver): ez az állapot azonnal bekerül a mentésbe, mert a
        // `root.contains(root)` igaz — így elpusztítja az utolsó EGÉSZSÉGES
        // mentést, amiből a restore a gépelt pozícióra visszallitana; a kurzor
        // ettől ragad a vágási pontra / gyökérre („random elugrik a sorban").
        // Mostantól gyökér-szintű kurzornál NEM írjuk felül a mentett,
        // egészséges állapotot — a restore abból gyógyít.
        if (sel && sel.rangeCount > 0 && saveRoot && sel.getRangeAt(0).startContainer === saveRoot) {
            return;
        }
        // M5: CSAK a flow-n BELÜLI érvényes kijelölést mentjük. Ha a kijelölés
        // üres vagy a rooton kívül van, a korábbi (most már elavult) mentett
        // állapotokat NULLÁZZUK — különben egy későbbi `restoreSelection()` egy
        // régóta nem létező pozícióra írná vissza a kurzort („random ugrás").
        // 2026-12-15: toolbar-mousedownnál (legördülő megnyitása) az élő
        // kijelölés már elveszhetett a fókuszváltástól (összeomlott /
        // szerkesztőn kívül) — ilyenkor a legutóbbi egészséges, nem-
        // összeomlott mentést NEM dobjuk el, abból dolgozik az exec().
        if (opts?.preserveIfOutside && savedOffsets.current
            && savedOffsets.current.end > savedOffsets.current.start
            && (!sel || sel.rangeCount === 0 || !saveRoot
                || !saveRoot.contains(sel.getRangeAt(0).startContainer)
                || sel.getRangeAt(0).collapsed)) {
            return;
        }
        if (!sel || sel.rangeCount === 0 || !saveRoot || !saveRoot.contains(sel.getRangeAt(0).startContainer)) {
            savedRange.current = null;
            savedOffsets.current = null;
            savedBlockInfo.current = null;
            savedBlockElement.current = null;
            return;
        }
        if (sel && sel.rangeCount > 0) {
            const range = sel.getRangeAt(0);
            savedRange.current = range.cloneRange();
            savedOffsets.current = computeSelectionOffsets();

            const root = contentRef.current;
            if (root) {
                let curr: Node | null = range.startContainer;
                while (curr && curr.parentNode !== root) {
                    curr = curr.parentNode;
                }
                if (curr && curr.parentNode === root) {
                    savedBlockElement.current = curr as HTMLElement;
                    const blockIdx = Array.prototype.indexOf.call(root.children, curr);
                    if (blockIdx >= 0) {
                        let offsetInBlock = 0;
                        const walker = document.createTreeWalker(curr, NodeFilter.SHOW_TEXT);
                        let hit = false;
                        let tn: Node | null;
                        while ((tn = walker.nextNode())) {
                            if (tn === range.startContainer) {
                                offsetInBlock += range.startOffset;
                                hit = true;
                                break;
                            }
                            offsetInBlock += tn.textContent?.length || 0;
                        }
                        if (!hit) {
                            if (range.startContainer.nodeType === Node.TEXT_NODE) {
                                offsetInBlock = range.startOffset;
                            } else {
                                let count = 0;
                                const limit = Math.min(range.startOffset, range.startContainer.childNodes.length);
                                for (let i = 0; i < limit; i++) {
                                    count += range.startContainer.childNodes[i].textContent?.length || 0;
                                }
                                offsetInBlock = count;
                            }
                        }
                        savedBlockInfo.current = { index: blockIdx, offsetInBlock };
                    } else {
                        savedBlockInfo.current = null;
                    }
                } else {
                    savedBlockInfo.current = null;
                    savedBlockElement.current = null;
                }
            }
        }
    };

    const computeSelectionOffsets = (): { start: number; end: number } | null => {
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0) return null;
        const preRange = sel.getRangeAt(0);
        const root = contentRef.current;
        if (!root) return null;
        const cAc = preRange.commonAncestorContainer;
        if (root !== cAc && !root.contains(cAc)) return null;

        // Elem- és szöveg-csomópont konténert is kezel: elem-határnál a
        // kezdő offset az első `offset` gyermek karaktereit számolja.
        const charPos = (container: Node, offset: number): number => {
            let pos = 0;
            let hit = false;
            const isText = container.nodeType === Node.TEXT_NODE;
            const visit = (node: Node): void => {
                if (hit) return;
                if (node === container) {
                    if (isText) {
                        pos += Math.min(offset, node.textContent?.length || 0);
                    } else {
                        const limit = Math.min(offset, node.childNodes.length);
                        for (let i = 0; i < limit; i++) {
                            pos += node.childNodes[i].textContent?.length || 0;
                        }
                    }
                    hit = true;
                    return;
                }
                if (node.nodeType === Node.TEXT_NODE) {
                    pos += node.textContent?.length || 0;
                    return;
                }
                // HIBA JAVÍTÁS (2026-10-05, szöveg kijelölés bizonytalanság):
                // KORÁBBAN: ha a visitor egy `instruction-highlight` vagy
                // `data-instruction` span-t talált, early-return-ölt (`pos +=
                // node.textContent?.length`) és NEM lépett be rekurzívan a
                // span gyermekeibe. Ha a kijelölés konténere egy TEXT NODE
                // egy instruction span BELSEJÉBEN volt, a visitor SOSEM találta
                // meg → `hit = false` → `pos` a teljes dokumentum hossza lett
                // → `savedOffsets = (totalChars, totalChars)` → invalid.
                // A `restoreSelection` preferálta `savedOffsets`-et a
                // `savedRange` helyett → kurzor a dokumentum VÉGÉRE ugrott.
                //
                // MOSTANTÓL: az instruction span-eket is REKURZÍVAN bejárjuk,
                // hogy a konténer text node megtalálható legyen a span belsejében.
                // (A span gyermekei — text node-ok, `<br>` — hozzájárulnak a `pos`
                //  számlálóhoz, ami helyes.) Az early-return ELTÁVOLÍTVA.
                for (let i = 0; i < node.childNodes.length; i++) visit(node.childNodes[i]);
            };
            visit(root);
            return pos;
        };

        return {
            start: charPos(preRange.startContainer, preRange.startOffset),
            end: charPos(preRange.endContainer, preRange.endOffset),
        };
    };

    const restoreSelection = () => {
        const sel = window.getSelection();
        if (!sel) return;
        const root = contentRef.current;
        if (!root) return;

        // HIBA JAVÍTÁS (2026-10-09, formatBlock — rossz bekezdést módosított):
        // KORÁBBAN: a `restoreSelection` a `savedOffsets`-et preferálta (karakter-
        // offset alapú visszaállítás). De ha a layout motor módosította a DOM-ot
        // (bekezdések felosztása, margók), az offset-ek ELAVULTAK lehettek →
        // rossz kijelölést állított vissza → a formatBlock rossz bekezdést módosított.
        //
        // MOSTANTÓL: a `savedRange.current`-et preferáljuk (a legfrissebb, közvetlen
        // DOM referenciát). Csak ha az érvénytelen, akkor fallback-ként használjuk
        // az offset-eket. A `savedRange.current`-et a `saveSelection` frissíti
        // (a toolbar onMouseDown-ja és az onSelect/onMouseUp hívja), tehát mindig
        // a legfrissebb kijelölést tartalmazza.

        // 1) Először a legfrissebb Range-alapú visszaállítás (a `savedRange.current`).
        //    Ez a legpontosabb, mert közvetlen DOM referenciákat tárol.
        if (savedRange.current) {
            try {
                const sc = savedRange.current.startContainer;
                const ec = savedRange.current.endContainer;
                const valid = (root === sc || root.contains(sc)) && (root === ec || root.contains(ec)) && sc.isConnected && ec.isConnected;
                if (valid) {
                    sel.removeAllRanges();
                    sel.addRange(savedRange.current.cloneRange());
                    return;
                }
            } catch { /* tovább a fallbackre */ }
        }

        // 2) Ha a Range érvénytelen, próbáljuk az üres bekezdés esetedet
        //    (savedBlockElement) — pl. layout után.
        if (savedBlockElement.current && root.contains(savedBlockElement.current) && savedBlockElement.current.isConnected) {
            const el = savedBlockElement.current;
            const text = el.textContent || '';
            if (text.length === 0) {
                try {
                    const range = document.createRange();
                    const br = el.querySelector('br');
                    if (br) {
                        range.setStartBefore(br);
                    } else {
                        range.setStart(el, 0);
                    }
                    range.collapse(true);
                    sel.removeAllRanges();
                    sel.addRange(range);
                    return;
                } catch { /* tovább */ }
            }
        }

        // 3) Fallback: karakter-offset alapú visszaállítás (ha a Range érvénytelen)
        if (savedOffsets.current) {
            if (restoreSelectionFromOffsets(savedOffsets.current.start, savedOffsets.current.end)) {
                return;
            }
        }

        // 4) Végső fallback: blokk- és bekezdés-szintű visszaállítás
        if (savedBlockInfo.current && savedBlockInfo.current.index >= 0) {
            const { index, offsetInBlock } = savedBlockInfo.current;
            const targetChild = root.children[Math.min(index, root.children.length - 1)] as HTMLElement | undefined;
            if (targetChild) {
                try {
                    const walker = document.createTreeWalker(targetChild, NodeFilter.SHOW_TEXT);
                    let pos = 0;
                    let tn: Node | null;
                    let placed = false;
                    while ((tn = walker.nextNode())) {
                        const len = tn.textContent?.length || 0;
                        if (pos + len >= offsetInBlock) {
                            const range = document.createRange();
                            range.setStart(tn, Math.max(0, Math.min(offsetInBlock - pos, len)));
                            range.collapse(true);
                            sel.removeAllRanges();
                            sel.addRange(range);
                            placed = true;
                            return;
                        }
                        pos += len;
                    }
                    if (!placed) {
                        const range = document.createRange();
                        const br = targetChild.querySelector('br');
                        if (br) {
                            range.setStartBefore(br);
                        } else if (targetChild.lastChild) {
                            range.setStartAfter(targetChild.lastChild);
                        } else {
                            range.setStart(targetChild, 0);
                        }
                        range.collapse(true);
                        sel.removeAllRanges();
                        sel.addRange(range);
                        return;
                    }
                } catch { /* tovább */ }
            }
        }
        // (A `savedRange.current`-et már az 1) ágban kezeltük — ez volt a
        //  legpontosabb visszaállítási módszer, mostantól az első.)
    };

    // ═══════════════════════════════════════════════════════════════════
    // M5 (2026-11-11): LAYOUT UTÁNI KURZOR-VISSZAÁLLÍTÁS — KARAKTER-OFFSET
    // ELSŐBBSÉGGEL. Háttér (felhasználói jelzés: „a kurzor random elugrik a
    // sorban” gépelés közben, oldalszél-nál): amikor a tördelőmotor egy
    // bekezdést KETTÉVÁG (splitElementAt → range.extractContents), a
    // szövegcsomópont CSONKOLÓDIK, és a DOM-szabvány szerint a bejáratott
    // Range-végpontok automatikusan a csonkolt hosszra metsződnek le — a
    // restoreSelection (ami a savedRange DOM-referenciát preferálja) ezért a
    // VÁGÁSI PONTra teszi a kurzort, nem a gépelés tényleges helyére.
    // A karakter-offset (savedOffsets) viszont invariáns a felosztás/összevonás
    // alatt (a teljes szöveghossz nem változik; a kötőjel-artefaktokat a motor
    // ugyanabban a futásban takarítja, mint amit létrehoz), ezért a GEPELÉSI
    // ÚTVONALAKON (betonfal szinkron tördelés + triggerLayout) az offset-alapú
    // visszaállítás a megbízható. Element-konténerű kurzornál (pl. üres
    // <p><br></p> — nincs szövegcsomópont) megtartjuk a Range-alapú utat,
    // mert az offset 0-ra képezne le (a dokumentum első szövegcsomópontja),
    // ami a kurzort a dokumentum elejére vagdálná.
    // ═══════════════════════════════════════════════════════════════════
    const restoreSelectionPreferOffsets = () => {
        const sr = savedRange.current;
        // M5.1 (2026-11-11): a Range-alapú út CSAK valódi blokk-konténer kurzor-
        // nálm marad (üres <p><br></p>, ahol az offset-út 0-ra kerekítene le).
        // A GYÖKÉRRE szorított kurzor (tördelési artéfakt, startContainer ===
        // root) NEM ilyen: a restoreSelection a gyökér-range-et írná vissza,
        // a kurzor a vágási ponton ragadna. Ott a karakter-offset út az
        // utolsó egészséges mentésből állítja vissza a gépelt pozíciót.
        if (sr && sr.startContainer.nodeType !== Node.TEXT_NODE
            && sr.startContainer !== contentRef.current) {
            restoreSelection();
            return;
        }
        if (savedOffsets.current && restoreSelectionFromOffsets(savedOffsets.current.start, savedOffsets.current.end)) {
            return;
        }
        restoreSelection();
    };

    const fullContentReset = useCallback((html: string) => {
        if (!contentRef.current) return;
        // BIZTONSÁG: a sanitize az EGYETLEN innerHTML-beállítás előtt fut.
        contentRef.current.innerHTML = sanitizeContent(html);
        beginContentSwap();
        triggerLayout(true);
    }, [triggerLayout, beginContentSwap]);

    // 7. Effects
    // HIBA JAVÍTÁS: promptModelId és imageModelId szinkronizálása a
    // providerSettings változásával. Korábban ez csak a mount pillanatában
    // inicializálódott (useState csak egyszer fut), így ha a felhasználó
    // a ModelManager-ben új modellt választott (ami frissítette a
    // providerSettings.defaultTextModel-t), az itteni helyi state továbbra
    // is a régi modellt mutatta — tehát a kép prompt generálása és más
    // AI hívások a régi modellt használták. Ez a useEffect most azonnal
    // frissíti a helyi state-et, amint a providerSettings megváltozik.
    useEffect(() => {
        const newPrompt = providerSettings.defaultTextModel || providerSettings.textModel || "auto";
        setPromptModelId(prev => prev !== newPrompt ? newPrompt : prev);
        const newImage = providerSettings.defaultImageModel || providerSettings.imageModel || "auto";
        setImageModelId(prev => prev !== newImage ? newImage : prev);
    }, [providerSettings.defaultTextModel, providerSettings.textModel, providerSettings.defaultImageModel, providerSettings.imageModel]);

    useEffect(() => {
        try {
            document.execCommand('defaultParagraphSeparator', false, 'p');
        } catch { /* ignore */ }
        logger.system("=== ALKALMAZÁS INDÍTÁSA / MODUL BETÖLTVE ===", "System");
        const handleUncaught = (e: ErrorEvent) => logger.error(`KRITIKUS RENDSZERHIBA: ${e.message}`, "System");
        // HIBA JAVÍTÁS (2026-11-15, naplóelemzés): a Stop gomb és a timeout
        // ELVÁRT megszakítások — az így megszakított fetch/stream AbortError
        // vagy TimeoutError rejectiont dob, ez NEM hiba, csak a működés
        // velejárója. Ezeket DEBUG szinten naplózzuk (korábban ERROR volt,
        // ami álmamilag "katasztrófának" tűnt a naplóban).
        const handleRejection = (e: PromiseRejectionEvent) => {
            const reason: any = e.reason;
            const reasonName = reason?.name || '';
            const reasonText = typeof reason === 'string' ? reason : (reason?.message || '');
            const isExpectedAbort = reasonName === 'AbortError'
                || reasonName === 'TimeoutError'
                || /abort|timed out/i.test(String(reasonText));
            if (isExpectedAbort) {
                logger.debug(`Várt megszakítás (Stop gomb / timeout): ${reasonName || reasonText}`, "System");
                return;
            }
            logger.error(`KEZELETLEN PROMISE REJECTION: ${e.reason}`, "System");
        };
        window.addEventListener('error', handleUncaught);
        window.addEventListener('unhandledrejection', handleRejection);
        return () => {
            logger.system("=== ALKALMAZÁS LEÁLLÍTÁSA ===", "System");
            window.removeEventListener('error', handleUncaught);
            window.removeEventListener('unhandledrejection', handleRejection);
        };
    }, []);

    useEffect(() => {
        if (!contentRef.current) return;

        // Ha új projekt vagy még nem volt betöltve, inicializáljuk
        if (!initialContentSet.current || project.id !== lastProjectId.current) {
            lastProjectId.current = project.id;
            pendingEditorContentSync.current = null;
            // BIZTONSÁG (2026-12-11): a .story tartalom sanitize-olva kerül a DOM-ba.
            // Korábban a nyers project.content előbb bekerült az innerHTML-be
            // (ott az <img onerror> AZONNAL lefutott), és csak utána tisztult.
            contentRef.current.innerHTML = sanitizeContent(project.content || '<p><br></p>');
            initialContentSet.current = true;
            // M12: a stats-ot a beginContentSwap() ELŐTT olvassuk — az
            // innerText rejtett (visibility:hidden) elemen üres lenne, és
            // a tartalom-megtartás után 0/0 stats maradt az első gépelésig.
            refreshStats();
            beginContentSwap();
            triggerLayout();
            // H3 (2026-11-13): EZ az ág fut le a .story IMPORTNÁL és a „Tartalom
            // megtartása” visszaállításnál is (projekt-azonosító csere). Korábban
            // az importált tartalom soha nem került be az undo-history-ba, így a
            // history[0] a betöltés ELŐTTI üres állapot maradt — az első Ctrl+Z
            // ezért a TELJES könyvet „eltüntette” a szerkesztőből (K:1/O:1 üres
            // lap), és a 2 mp-es autosave a kiürült állapotot mentette volna el.
            // MOST: a csere után a history alapvonala az ÚJ tartalom — az undo
            // az alapvonalnál megáll, a felhasználó első szerkesztésének
            // visszavonása pedig pontosan a betöltött tartalomra ugrik vissza.
            try {
                historyRef.current = [{
                    content: contentRef.current.innerHTML,
                    bookSettings: project.bookSettings ? JSON.parse(JSON.stringify(project.bookSettings)) : undefined
                }];
                historyIndexRef.current = 0;
                logger.info("History alapvonal cserélve projektcsere/import után.", "History");
            } catch (histErr: any) {
                logger.warn(`History alapvonal csere sikertelen: ${histErr?.message || histErr}`, "History");
            }
            return;
        }

        // Ha külső forrásból változott a tartalom (pl. TOC generálás), szinkronizáljuk a DOM-ot.
        // Csak akkor, ha nincs fókusz a szerkesztőn, hogy ne zavarjuk a gépelést.
        const isFocused = document.activeElement === contentRef.current || (contentRef.current?.contains(document.activeElement) ?? false);
        // HIBA JAVÍTÁS (2026-10-05, AI utasítás rutin bizonytalanság):
        // Ha az AI utasítás modal NYITVA van (`showInstructionModal === true`),
        // a `pendingInstructionRange.current` egy élő DOM referenciát tartalmaz.
        // Ha egy debounced `updateProject` (korábbi gépelésből, 300ms timer) AZ ALATT
        // fut, amíg a modal nyitva van, a `contentRef.current.innerHTML = project.content`
        // felülírás DETACHÁLJA az összes DOM node-ot, amire a range hivatkozik.
        // A `wrapRangeWithInstruction(staleRange)` ezután nem módosítja az élő DOM-ot
        // → "SOMETIMES nem mentődik a szövegbe" hiba.
        //
        // MEGOLDÁS: ha a modal nyitva van, NE szinkronizáljuk a DOM-ot kifelé —
        // a felhasználó épp az utasítást szerkeszti, a külső tartalom-változás
        // várhat a modal bezárásáig.
        const hasPendingEditorContent = pendingEditorContentSync.current !== null;
        if (hasPendingEditorContent && project.content === pendingEditorContentSync.current) {
            pendingEditorContentSync.current = null;
        }
        if (!hasPendingEditorContent && !isFocused && !isHistoryChange.current && project.content && project.content !== contentRef.current.innerHTML && !showInstructionModal) {
            logger.info("Tartalom külső szinkronizálása a DOM-ba...", "Editor");
            isProgrammaticUpdate.current = true;
            // BIZTONSÁG (2026-12-11): sanite előbb, innerHTML utána — a nyers
            // tartalom (pl. külső TOC/import) ne futhasson kódot.
            contentRef.current.innerHTML = sanitizeContent(project.content);
            beginContentSwap();
            isProgrammaticUpdate.current = false;
            triggerLayout(true);
            // M12: a külső tartalom-változás (pl. TOC-generálás) után is
            // frissüljön a K/SZ számláló — korábban csak az első betöltéskor
            // és gépelésnél számoltuk újra.
            refreshStats();
            // H3 (2026-11-13): külső tartalomcsere (pl. .story import, „Tartalom
            // megtartása” visszaállítás újraindítás után) esetén az undo-history
            // ALAPVONALA az ÚJ tartalom legyen. Korábban az importált tartalom soha
            // nem került a history-ba, így a history[0] a betöltés ELŐTTI üres
            // állapot maradt — az első Ctrl+Z ezért a teljes könyvet „eltüntette”
            // a szerkesztőből (K:1/O:1 üres lap), és a 2 mp-es autosave ezt az
            // üres állapotot mentette volna el. A csere után az undo az alapvonalon
            // megáll (nincs értelmes visszalépés), a felhasználó első szerkesztésének
            // visszavonása pedig pontosan a betöltött tartalomra ugrik vissza.
            try {
                historyRef.current = [{
                    content: contentRef.current.innerHTML,
                    bookSettings: project.bookSettings ? JSON.parse(JSON.stringify(project.bookSettings)) : undefined
                }];
                historyIndexRef.current = 0;
                logger.info("History alapvonal cserélve külső tartalomcsere után (import/visszaállítás).", "History");
            } catch (histErr: any) {
                logger.warn(`History alapvonal csere sikertelen: ${histErr?.message || histErr}`, "History");
            }
        }
        isHistoryChange.current = false;
    }, [project.content, project.id, triggerLayout, showInstructionModal, refreshStats]);

    // Initial history push
    useEffect(() => {
        if (initialContentSet.current && historyRef.current.length === 0) {
            pushToHistory(contentRef.current?.innerHTML || '');
        }
    }, [initialContentSet.current, pushToHistory]);

    // HIBA JAVÍTÁS (2026-10-09, Betűtípusok bővíthetősége):
    // Induláskor betöltjük a korábban feltöltött egyedi betűtípusokat.
    // (A useEffect a `loadCustomFonts` függvény definiálása UTÁN kerül
    // meghívásra, hogy elkerüljük a TDZ „Cannot access before initialization" hibát.)
    // Helyette: a useEffect a `loadCustomFonts` függvény után lesz, lásd lent.

    useEffect(() => {
        if (isVisible) {
            triggerLayout(true);
        }
    }, [isVisible, triggerLayout]);

    useEffect(() => {
        if (isVisible) {
            logger.debug("dims megváltozott, elrendezés újraszámolása indítva...", "TextEditor");
            triggerLayout(true);
        }
    }, [dims, triggerLayout, isVisible]);

    // K1 (2026-11-08): az initiálé (dropCaps) a bekezdések magasságát is
    // változtatja (a nagy kezdőbetűtől a nyitó első sor magasabb lesz) —
    // kapcsolgatáskor újra kell tördelni, különben a lap aljára lóghat a
    // szöveg. A React a className-et MIELŐTT az effect fut alkalmazza, így
    // a mérés már a díszbetűvel számol.
    useEffect(() => {
        if (isVisible && initialContentSet.current) {
            triggerLayout(true);
        }
    }, [config.dropCaps, isVisible, triggerLayout]);

    // TAKARÍTÁS (2026-11-07, kódelemzés): korábban KÉT külön useEffect hívta
    // az onAiStatusChange-t (isWorkActive, majd loading külön-külön). Ez
    // redundáns volt, és hibás is: ha a loading lejárt, de az isWorkActive
    // még igaz, a szülő HAMIS státuszt kapott. Egyetlen, összevont effekt.
    useEffect(() => {
        onAiStatusChange?.(isWorkActive || loading);
    }, [isWorkActive, loading, onAiStatusChange]);

    useEffect(() => {
        if (!contentRef.current) return;

        resizeObserver.current = new ResizeObserver((entries) => {
            if (isProgrammaticUpdate.current || isScrolling.current) return;
            triggerLayout();
        });

        // Helper: Attach onload to an img so layout re-runs after it fully loads
        const attachImgLoadHandler = (img: HTMLImageElement) => {
            resizeObserver.current?.observe(img);
            if (!img.complete || img.naturalHeight === 0) {
                img.addEventListener('load', () => triggerLayout(), { once: true });
                img.addEventListener('error', () => triggerLayout(), { once: true });
            }
        };

        const imgs = contentRef.current.querySelectorAll('img');
        imgs.forEach(img => attachImgLoadHandler(img as HTMLImageElement));

        mutationObserver.current = new MutationObserver((mutations) => {
            if (isProgrammaticUpdate.current || isEnterPressed.current) return;

            let shouldLayout = false;
            let hasStructuralChange = false;
            mutations.forEach(m => {
                if (m.type === 'childList') {
                    hasStructuralChange = true;
                    shouldLayout = true;
                    m.addedNodes.forEach(node => {
                        if (node.nodeName === 'IMG') {
                            attachImgLoadHandler(node as HTMLImageElement);
                        } else if (node.nodeType === Node.ELEMENT_NODE) {
                            const newImgs = (node as Element).querySelectorAll('img');
                            newImgs.forEach(img => attachImgLoadHandler(img as HTMLImageElement));
                        }
                    });
                }
                if (m.type === 'attributes' && m.attributeName === 'src') {
                    shouldLayout = true;
                }
            });

            if (shouldLayout && hasStructuralChange) triggerLayout();
        });

        mutationObserver.current.observe(contentRef.current, {
            childList: true,
            subtree: true,
            characterData: true,
            attributes: true,
            attributeFilter: ['style', 'class', 'src']
        });

        return () => {
            mutationObserver.current?.disconnect();
            resizeObserver.current?.disconnect();
        };
    }, [triggerLayout]);

// ═════════════════════════════════════════════════════════════════════════
// KÉPPROMPT-KONTEXTUS (A1, 2026-11-08 — Kiro ImageGeneratorDialog mintája)
// Korábban a kontextus MINDIG a dokumentum ELEJÉRŐL lett levágva N karakterrel
// (innerText.substring(0, contextLength)) — a kurzor helye és a modálban
// lévő „előtte/körül/utána” választó nem csinált semmit. Mostantól:
//   • a kurzor POZÍCIÓJÁTÓL vágunk SZÓBAN mérve (contextLength = szószám),
//   • a kivágást MONDATHATÁRRA igazítjuk (magyar nagybetűk felismerése),
//   • a mondatvég-maximum +50 szó (Kiro-minta),
//   • aktív kijelölés esetén továbbra is a kijelölés maga a kontextus.
// ═════════════════════════════════════════════════════════════════════════

/** Felbontás + tájolás → tényleges képszélesség/magasság (A2). */
const computeImageDims = (resolution: string, orientation: string): { width: number; height: number } => {
    const base = parseInt((resolution || '1024x1024').split('x')[0], 10) || 1024;
    const parts = (orientation || '1:1').split(':').map(n => parseFloat(n));
    const rw = parts[0], rh = parts[1];
    if (!rw || !rh) return { width: base, height: base };
    if (rw >= rh) return { width: base, height: Math.round(base * rh / rw) };
    return { width: Math.round(base * rw / rh), height: base };
};

/** Végleges képprompt-összeállítás (A2 — Kiro buildFinalPrompt mintája):
 * stílus + alap prompt + minőségi jelzők + keret + bezáró instrukció. */
const buildFinalImagePrompt = (basePrompt: string, style: string, frameId: string): string => {
    const parts: string[] = [];
    const styleDef = IMAGE_STYLES.find(s => s.id === style);
    // Az IMAGE_STYLES id mezője maga az angol prompt-kifejezés (EditorConstants).
    if (styleDef && styleDef.id !== 'none') parts.push(styleDef.id);
    parts.push(basePrompt.trim());
    parts.push(IMAGE_QUALITY_BOOSTERS);
    const frameDef = IMAGE_FRAMES.find(f => f.id === frameId);
    if (frameDef && frameDef.prompt) {
        parts.push(frameDef.prompt + ', ' + FRAME_CLOSING_INSTRUCTION);
    }
    return parts.filter(Boolean).join(', ');
};

const handleAutoPromptImage = async (adultThemes: string[], customInstruction?: string, frame?: string, resolution?: string, orientation?: string) => {
        if (!contentRef.current) return;
        setLoading(true);
        const controller = new AbortController();
        imageGenerationAbortRef.current = controller;
        try {
            const selection = window.getSelection();
            let contextText = '';
            if (selection && !selection.isCollapsed && contentRef.current.contains(selection.anchorNode)) {
                // Aktív kijelölés → a kijelölt szöveg a kontextus
                contextText = selection.toString();
            } else {
                // A1: kurzor-alapú, mondathatár-igazított kontextus-kivágás.
                // A kurzor-offsetet az élő Selection, ennek hiányában a
                // mentett savedRange adja.
                const fullText = contentRef.current.innerText || '';
                let caret = getCaretTextOffset(contentRef.current);
                if (caret < 0 && savedRange.current && contentRef.current.contains(savedRange.current.startContainer)) {
                    caret = rangeToInnerTextOffset(contentRef.current, savedRange.current);
                }
                if (caret >= 0) {
                    contextText = extractStoryContext(fullText, caret, Math.max(10, Math.min(400, contextLength)), (contextSource || 'around') as StoryContextPosition);
                }
                if (!contextText.trim()) {
                    // Ha még mindig üres (pl. üres dokumentum): az elejétől vegyünk
                    // contextLength szót, hogy a prompt-generátor ne üres szöveggel induljon.
                    contextText = fullText.trim().split(/\s+/).slice(0, Math.max(10, contextLength)).join(' ');
                }
                if (!contextText.trim()) {
                    contextText = 'Hagyományos könyv illusztráció';
                }
            }

            const prompt = await generateImagePrompt(contextText, imageGenStyle, '', '', '', promptModelId === 'auto' ? undefined : promptModelId, controller.signal, adultThemes, customInstruction || imageCustomInstruction);
            setImagePrompt(prompt);
            showToast("Kép prompt sikeresen elkészítve az AI által.", "success");
        } catch (e: any) {
            if (e?.name === 'AbortError' || controller.signal.aborted) showToast('A képprompt-generálás megszakadt. A szolgáltató oldali kérés még befejeződhet.', 'info');
            else { logger.error(`Prompt hiba: ${e.message}`, "Editor"); showToast("Hiba a prompt generálásakor: " + e.message, "error"); }
        } finally {
            if (imageGenerationAbortRef.current === controller) imageGenerationAbortRef.current = null;
            setLoading(false);
        }
    };

    const handleGenerateImageFromPrompt = async (adultThemes: string[] = [], frame: string = 'none', resolution: string = '1024x1024', orientation: string = '1:1') => {
        if (!imagePrompt) return;
        setLoading(true);
        const controller = new AbortController();
        imageGenerationAbortRef.current = controller;
        // JAVÍTÁS: Mentsük el a kurzor pozícióját a kép generálás előtt
        const savedRangeForImage = savedRange.current?.cloneRange() || null;
        try {
            // A2 (Kiro buildFinalPrompt): a végleges prompt = stílus + alap prompt
            // + minőségi jelzők + keret + bezáró instrukció. Korábban a modálban
            // kiválasztott KERET és FELBONTÁS teljesen halott volt (soha nem
            // alkalmazta őket) — mostantól valóban belekerülnek a hívásba.
            const finalPrompt = buildFinalImagePrompt(imagePrompt, imageGenStyle, frame);
            const dims = computeImageDims(resolution, orientation);
            const imageUrl = await generateIllustration(finalPrompt, orientation as any, controller.signal, imageModelId === 'auto' ? undefined : imageModelId, dims);
            logger.info(`Képgenerálás kész (${dims.width}x${dims.height}). URL: ${imageUrl.substring(0, 100)}...`, "Editor");

            if (imageUrl && (imageUrl.startsWith('http') || imageUrl.startsWith('data:image'))) {
                const imgId = 'img_' + Date.now();
                const safeAlt = (imagePrompt || "AI Illustration").replace(/"/g, '&quot;').substring(0, 100);

                const img = document.createElement('img');
                img.src = imageUrl;
                img.alt = safeAlt;
                img.id = imgId;
                img.setAttribute('data-image-id', imgId);
                img.style.maxWidth = '100%';
                img.style.display = 'block';
                img.style.margin = '1.5em auto';
                img.style.borderRadius = '12px';
                img.style.boxShadow = '0 10px 30px rgba(0,0,0,0.15)';
                img.setAttribute('crossorigin', 'anonymous');

                // JAVÍTÁS: Próbáljuk meg a mentett range-et visszaállítani
                if (savedRangeForImage && contentRef.current?.contains(savedRangeForImage.startContainer)) {
                    const selRestore = window.getSelection();
                    if (selRestore) {
                        selRestore.removeAllRanges();
                        selRestore.addRange(savedRangeForImage.cloneRange());
                    }
                }

                // Try to insert at cursor with robust block-level logic
                const selection = window.getSelection();
                if (selection && selection.rangeCount > 0 && contentRef.current?.contains(selection.anchorNode)) {
                    const range = selection.getRangeAt(0);
                    range.deleteContents();

                    // Find the nearest block parent (usually a P)
                    let blockParent = range.commonAncestorContainer as HTMLElement;
                    while (blockParent && blockParent !== contentRef.current && 
                           !['P', 'DIV', 'H1', 'H2', 'H3', 'BLOCKQUOTE'].includes(blockParent.tagName)) {
                        blockParent = blockParent.parentElement as HTMLElement;
                    }

                    const nextP = document.createElement('p');
                    nextP.innerHTML = '<br>';

                    if (blockParent && blockParent !== contentRef.current) {
                        // We are inside a block element, insert after it
                        blockParent.insertAdjacentElement('afterend', img);
                        img.insertAdjacentElement('afterend', nextP);
                    } else {
                        // Fallback: just insert at current range
                        range.insertNode(nextP);
                        range.insertNode(img);
                    }

                    // Move cursor to the new paragraph for continued typing
                    const newRange = document.createRange();
                    newRange.setStart(nextP, 0);
                    newRange.collapse(true);
                    selection.removeAllRanges();
                    selection.addRange(newRange);
                } else {
                    // Fallback to bottom
                    contentRef.current?.appendChild(img);
                    const p = document.createElement('p');
                    p.innerHTML = '<br>';
                    contentRef.current?.appendChild(p);
                }


                // ── HIBA JAVÍTÁS (Task 13, MODOSITASI_NAPLO.md, HIBA #1 + #2) ──
                // KORÁBBAN: `handleInput()` + `setTimeout(() => triggerLayout(true), 200)`.
                // A `handleInput` (1084. sor) early-return-öl, ha
                // `isProgrammaticUpdate.current === true` (a kép generálása közben
                // egy másik layout/AI művelet felvehette a flag-et) — emiatt a kép
                // beillesztése után a `project.content` state SOHA nem frissült.
                // A `triggerLayout(true)` 250ms múlva futtatja az `executeLayout`-ot,
                // ami a végén false-ra állította a flag-et — és az `isTrulyEmpty`
                // (HIBA #3) miatt el is távolította a közvetlenül a `contentEl`-be
                // illesztett <img>-et.
                //
                // MEGOLDÁS:
                //  (a) NE a `handleInput()`-ot hívjuk (az early-return-ölne a
                //      flag miatt) — helyette közvetlenül `updateProject({...})` a
                //      frissített content-tel és `pushToHistory(html, ...)` az undo
                //      snapshot-hoz (ld. a `saveInstruction`-nél alkalmazott mintát,
                //      2218-2253. sor).
                //  (b) NE a `triggerLayout(true)`-t hívjuk (az false-ra állítaná a
                //      flag-et a timeout végén, és 250ms+ késleltetést is okozna) —
                //      helyette közvetlenül `executeLayout(...)` a flag true-ra
                //      állítása után. Így a flag végig true marad a DOM módosítás
                //      alatt, és a MutationObserver `handleInput`-ja se zavar be.
                if (contentRef.current) {
                    isProgrammaticUpdate.current = true;
                    try {
                        saveSelection();
                        const html = contentRef.current.innerHTML;
                        // M12: közös robusztus stats-számító (rejtett flow és
                        // vezérlőkarakterek kezelésével)
                        refreshStats();
                        // Közvetlen project frissítés — a debounced handleInput helyett,
                        // mert az isProgrammaticUpdate miatt early-return-ölne.
                        updateProject({ ...project, content: html, lastModified: Date.now(), isProofread: false });
                        // History push (debounced) — hogy az undo működjön a kép
                        // beillesztése után is.
                        if (historyTimeout.current) clearTimeout(historyTimeout.current);
                        historyTimeout.current = setTimeout(() => {
                            pushToHistory(html, project.bookSettings);
                        }, 1000);
                        // Közvetlen executeLayout — NEM triggerLayout(), mert az a
                        // timeout végén false-ra állítaná a flag-et, és a korábbi
                        // `isTrulyEmpty` is eltávolíthatta volna a képet (HIBA #3).
                        try {
                            executeLayoutClamped(contentRef.current, (count) => {
                                if (pageCountRef.current !== count) {
                                    logger.debug(`Oldalszám változás (kép beillesztés): ${pageCountRef.current} -> ${count}`, "TextEditor");
                                    pageCountRef.current = count;
                                    setPageCount(count);
                                    onPageCountChange?.(count);
                                }
                            });
                        } catch (e: any) {
                            logger.error(`executeLayout hiba (kép beillesztés): ${e?.message || e}`, "TextEditor");
                        }
                        // A takeRecords() lecsapolja a MutationObserver várakozó
                        // rekordjait, nehogy a mostani ( már lefuttatott ) DOM
                        // módosítások miatt feleslegesen újra layout-ot triggereljen.
                        if (mutationObserver.current) {
                            mutationObserver.current.takeRecords();
                        }
                        restoreSelection();
                    } finally {
                        isProgrammaticUpdate.current = false;
                    }
                }
                setShowImageModal(false);
                showToast("Kép sikeresen beillesztve!", "success");
            }

        } catch (e: any) {
            logger.error(`Képgenerálási hiba: ${e.message}`, "Editor");
            showToast("Hiba a képgenerálásakor: " + e.message, "error");
        } finally {
            setLoading(false);
        }
    };

    // Toolbar state update logic
    const updateToolbarState = () => {
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0) {
            const range = sel.getRangeAt(0);
            // 2026-12-15: nem-összeomlott kijelölésnél a kijelölt szöveg
            // első csomópontjának eleméről olvassuk a betűtípust/méretet.
            // Határon álló kijelölésnél a startContainer szülője a környező
            // bekezdés (Times New Roman) lehetett, miközben a kijelölt szó
            // már Courier-spanban volt — a legördülő ettől állt vissza.
            let node = (!range.collapsed && contentRef.current
                ? elementAtSelectionStart(contentRef.current, range)
                : null)
                || (range.startContainer.nodeType === Node.TEXT_NODE ? range.startContainer.parentElement : range.startContainer as HTMLElement);
            if (!node || !contentRef.current?.contains(node)) return;

            const computed = window.getComputedStyle(node);
            // HIBA JAVÍTÁS (2026-10-09, Betűtípusok):
            // KORÁBBAN: `computed.fontFamily.replace(/['"]/g, '')` — ez visszaadta
            // pl. „Roboto, sans-serif"-et (vesszővel). Ez NEM egyezett egy `<option
            // value="Roboto">` értékkel sem → a legördülő nem mutatta a helyes
            // betűtípust, és a felhasználó azt hitte, nem működik.
            // MOSTANTÓL: a fontFamily első tagját vesszük (a tényleges font neve),
            // és eltávolítjuk az idézőjeleket is.
            const firstFont = computed.fontFamily.split(',')[0].trim().replace(/['"]/g, '');
            setActiveFontFamily(firstFont);
            setActiveColor(computed.color);

            // Check if multiple font sizes in selection
            let mixed = false;
            if (!range.collapsed) {
                const walker = document.createTreeWalker(range.commonAncestorContainer, NodeFilter.SHOW_ELEMENT);
                let firstSize: string | null = null;
                while (walker.nextNode()) {
                    const n = walker.currentNode as HTMLElement;
                    if (range.intersectsNode(n)) {
                        const s = window.getComputedStyle(n).fontSize;
                        if (!firstSize) firstSize = s;
                        else if (firstSize !== s) { mixed = true; break; }
                    }
                }
            }
            setIsMixedFontSize(mixed);
            if (mixed) {
                setActiveFontSize("");
            } else {
                const size = computed.fontSize.replace('px', '');
                if (size) setActiveFontSize(Math.round(parseFloat(size)).toString());
            }

            const lh = computed.lineHeight;
            if (lh && lh !== 'normal') {
                if (lh.includes('px')) {
                    const lhPx = parseFloat(lh);
                    const fsPx = parseFloat(computed.fontSize);
                    const ratio = Math.round((lhPx / fsPx) * 100) / 100;
                    setActiveLineHeight(ratio.toString());
                } else {
                    setActiveLineHeight(lh);
                }
            } else {
                setActiveLineHeight('1.2');
            }

            let currentEl: HTMLElement | null = node;
            let foundAttr = 'normal';
            while (currentEl && currentEl !== contentRef.current) {
                const tagName = currentEl.tagName.toLowerCase();
                if (tagName === 'span' && (currentEl.hasAttribute('data-instruction') || currentEl.classList.contains('instruction-trigger'))) {
                    foundAttr = 'instruction_trigger';
                    break;
                }
                if (tagName === 'p') {
                    if (currentEl.classList.contains('author')) foundAttr = 'author';
                    else if (currentEl.classList.contains('note')) foundAttr = 'note';
                    else foundAttr = 'normal';
                    break;
                } else {
                    const matchedType = TEXT_TYPES.find(t => t.tag === tagName);
                    if (matchedType && matchedType.tag !== 'span') {
                        foundAttr = matchedType.attr;
                        break;
                    }
                }
                currentEl = currentEl.parentElement;
            }
            setActiveAttr(foundAttr);
        }
    };

    useEffect(() => {
        if (suggestions.length > 0 || aiConfigMode) setZoom(80);
        else setZoom(100);
    }, [suggestions.length, aiConfigMode]);

    // 8. Event Handlers
    // JAVÍTÁS (LAGG): Debounce-olt selectionChange — a saveSelection azonnal lefut
    // (ez olcsó), de az updateToolbarState (ami getComputedStyle + TreeWalker)
    // csak 150ms után, hogy gyors kattintások/kijelölések ne fagyasszák a UI-t.
    const selectionChangeTimeout = useRef<NodeJS.Timeout | null>(null);
    const handleSelectionChange = () => {
        saveSelection();
        if (selectionChangeTimeout.current) clearTimeout(selectionChangeTimeout.current);
        selectionChangeTimeout.current = setTimeout(() => {
            updateToolbarState();
        }, 150);
    };

    // JAVÍTÁS (LAGG): projectContentTimeout ref — a project content frissítés
    // debounce-olásához. Korábban minden karakter leütésnél updateProject volt hívva,
    // ami React re-render-t váltott ki az egész App-on — ez okozta a laggolást.
    // Most a stats azonnal frissül, de a project content csak 300ms után.
    const projectContentTimeout = useRef<NodeJS.Timeout | null>(null);

    const handleInput = useCallback(() => {
        if (!contentRef.current || isProgrammaticUpdate.current) return;

        // Native Delete/Backspace can leave contentEditable with a bare text node
        // or no block at all. The paginator only lays out root element children.
        // Normalize that DOM shape and restore blank-first-page pagination before
        // the next keystroke can place text on the deliberately empty page.
        const editorRoot = contentRef.current;
        normalizeEditableRoot(editorRoot);
        if (!isEnterPressed.current && needsBlankFirstPageRepair(editorRoot, dims)) {
            isProgrammaticUpdate.current = true;
            saveSelection();
            try {
                executeLayoutClamped(editorRoot, syncPageCount);
                restoreSelectionPreferOffsets();
                mutationObserver.current?.takeRecords();
            } catch (layoutError) {
                logger.error("Delete/Backspace layout repair failed: " + layoutError, "TextEditor");
            } finally {
                isProgrammaticUpdate.current = false;
            }
        }

        // Ha Enter leütése történt, a böngésző klónozza az előző elem inline stílusait (pl. marginTop).
        // Azonnal megtisztítjuk az új sort az örökölt margótól és tördelési flag-ektől,
        // de azonnal alkalmazzuk rá a helyes tükörmargót, így a kurzor nem ugrik a margón kívülre.
        if (isEnterPressed.current) {
            const sel = window.getSelection();
            if (sel && sel.rangeCount > 0 && contentRef.current) {
                let currentBlock: Node | null = sel.getRangeAt(0).startContainer;
                while (currentBlock && currentBlock.parentNode !== contentRef.current) {
                    currentBlock = currentBlock.parentNode;
                }
                if (currentBlock && currentBlock instanceof HTMLElement) {
                    currentBlock.style.marginTop = '';
                    currentBlock.style.transform = '';
                    currentBlock.removeAttribute('data-layout-split');
                    currentBlock.removeAttribute('data-layout-fits');
                    applyBlockMirrorMargin(currentBlock, dims);
                }
            }
        }

        const html = contentRef.current.innerHTML;
        pendingEditorContentSync.current = html;
        // Stats azonnal frissül — ez olcsó (M12: közös robusztus számító)
        refreshStats();

        // ═══ M4 (2026-11-10) BETONFAL: szinkron margó-őrség gépelés közben ═══
        // A gépelés characterData-mutáció — a régi kód csak Enter/pasztá/formázás
        // után rendezett újra, így ha egy sor betelt és a böngésző automatikusan
        // tördelt, a túlóló betűk a margó alá festettek, mire a következő teljes
        // tördelés kijavította volna őket ("a begépelt betűk a margó alá mennek").
        // Most: minden input után — még a böngésző FESTÉSE ELŐTT — olcsó mérés
        // fut; ha bármely elem az alsó/felső margóba vagy a lapok közti résbe lóg,
        // a teljes tördelőmotor AZONNAL lefut, tehát a böngésző csak a kész,
        // tördelt állapotot rajzolja ki. A margó betonfal: rajta kívül csak a
        // fejléc és a lábléc élhet (azok nem a folyamelem részei). A tördelés
        // ugyanaz az executeLayout, mint betöltéskor → a belív/mentés geometria
        // betűre azonos marad. (Enter-nél kihagyjuk — az új bekezdés kurzor-
        // pozicionálása érzékeny, azt a 300ms-es triggerLayout kezeli.)
        if (!isEnterPressed.current) {
            const violated = detectMarginViolation(contentRef.current, dims);
            if (violated) {
                const now = Date.now();
                if (wallUnfixable.current) {
                    // A motor nem tudja javítani (pl. lapnál magasabb, oszthatatlan
                    // konténer) — ne fusson kulcsonként; a normál tördelés kezeli.
                    triggerLayout();
                } else if (now - lastWallRunAt.current >= 300) {
                    lastWallRunAt.current = now;
                    isProgrammaticUpdate.current = true;
                    saveSelection();
                    try {
                        executeLayoutClamped(contentRef.current, syncPageCount);
                    } catch (e) {
                        logger.error(`Betonfal szinkron tördelési hiba: ${e}`, "TextEditor");
                    }
                    // M5: karakter-offsetből visszaállítás (a split csonkolta
                    // szövegcsomóponton a Range-végpont levágódna) + a kurzor
                    // láthatóvá tétele — mind FESTÉS ELŐTT, így a felhasználó
                    // a kész állapotot látja: a szöveg a következő oldalon
                    // folytatódik, a nézet követi, nincs elugrás.
                    restoreSelectionPreferOffsets();
                    scrollCaretIntoView();
                    if (mutationObserver.current) mutationObserver.current.takeRecords();
                    isProgrammaticUpdate.current = false;
                    // Ha a motor után is átlép: javíthatatlan — throttle-üzem.
                    if (detectMarginViolation(contentRef.current, dims)) {
                        wallUnfixable.current = true;
                        triggerLayout();
                    }
                } else {
                    // Throttle-ablakban ne szinkron fussunk újra, de a normál
                    // debounce-olt tördelés így is garantált — egyetlen átlépés
                    // sem maradhat bent.
                    triggerLayout();
                }
            }
        }

        // M5.1 (2026-11-11): KOMFORT-ZÓNA GÖRGETÉS MINDEN GÉPELÉSI INPUTRA.
        // Felhasználói kérés: „a kurzor (és persze az oldal) ne gördüljön ki
        // egészen a megjelenítő szélére, legalább 10-30% maradjon a megjelenítő
        // alsó és felső szélétől, ha lehet az üres lapon is". A M5 görgetés
        // csak layout-utakon futott (betonfal / debounce-olt triggerLayout) —
        // az oldal KÖZEPÉN gépelve nincs layout, így egyedül a böngésző natív
        // kurzor-követése élt, ami a kurzort PONTOSAN a látómező széléig
        // görgeti. Itt, minden gépelési input után a komfort-zónás görgetés
        // húzza vissza a kurzort a védett sáv határára (mid-flow kurzornál
        // delta=0, tehát olcsó; betonfal-úton már futott, ott idempotens).
        scrollCaretIntoView();

        // JAVÍTÁS (LAGG): A project content frissítés debounce-olva 300ms-re.
        // Korábban minden leütésnél updateProject volt hívva, ami React re-render-t
        // váltott ki az egész App-on (beleértve a TextEditor-t is), ami újra
        // lefuttatta a layout engine-t. Ez a laggolás fő oka volt.
        // Most csak 300ms gépelési szünet után frissítjük a project-et.
        if (projectContentTimeout.current) clearTimeout(projectContentTimeout.current);
        projectContentTimeout.current = setTimeout(() => {
            updateProject({ ...project, content: html, lastModified: Date.now(), isProofread: false });
        }, 300);

        // Debounced history push
        if (historyTimeout.current) clearTimeout(historyTimeout.current);
        historyTimeout.current = setTimeout(() => {
            pushToHistory(html, project.bookSettings);
        }, 1000);

        handleSelectionChange();
        // JAVÍTÁS (M5): Kijelölés-megtartás — de CSAK HA a kijelölés tényleg
        // elveszett. KORÁBBAN: feltétel nélküli `restoreSelection()` futott itt,
        // ami gépelés közben — ha a mentett állapot közben elavult (pl. a
        // böngésző selectionchange-e közben újrafogta a kijelölést, vagy a
        // mentett Range/blockInfo egy korábbi pozíciót írt le) — VISSZAÍRTA a
        // kurzort egy régi helyre („a kurzor random elugrik a sorban"), miközben
        // a felhasználó tovább gépelt. Most: ha az élő kijelölés érvényes és a
        // flow-ban van, NEM nyúlunk hozzá; csak az elveszett kijelölést
        // állítjuk vissza (pl. execCommand-alapú műveletek után).
        requestAnimationFrame(() => {
            const sel = window.getSelection();
            const root = contentRef.current;
            // M5.1 (2026-11-11): a GYÖKÉRRE szorított kurzor (tördelési
            // artéfakt) nem élő, érvényes gépelési kurzor — korábban a
            // `root.contains(root)` igaz volt, ezért NEM elveszettnek nézte,
            // és bent hagyta a gyökéren. Most: elveszettnek minősül, és az
            // utolsó egészséges mentésből (karakter-offset) áll vissza.
            const liveRange = sel && sel.rangeCount > 0 ? sel.getRangeAt(0) : null;
            const caretAlive = !!(sel && liveRange && root
                && root.contains(liveRange.startContainer)
                && liveRange.startContainer !== root);
            if (!caretAlive) restoreSelectionPreferOffsets();
        });
    }, [project, updateProject, pushToHistory, dims, triggerLayout, executeLayoutClamped, syncPageCount, scrollCaretIntoView]);

    const handleKeyDown = (e: React.KeyboardEvent) => {
        // ENTER gomb kezelése: tiltjuk a layout-ot rövidebb ideig, hogy a böngésző
        // contentEditable rendesen létrehozza az új <p><br></p> bekezdést,
        // és a kurzor helyesen pozícionálódjon benne.
        // 300ms > layout debounce (50ms) + project content effect késleltetés
        if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
            isEnterPressed.current = true;
            if (enterTimeout.current) clearTimeout(enterTimeout.current);

            // Tisztítás és azonnali tükörmargózás mikrotaszkban is közvetlenül az Enter leütése után:
            // eltávolítjuk a böngésző által klónozott marginTop-ot és split jelzőket,
            // de azonnal beállítjuk az aktuális oldal tükörmargóját
            queueMicrotask(() => {
                const sel = window.getSelection();
                if (sel && sel.rangeCount > 0 && contentRef.current) {
                    let currentBlock: Node | null = sel.getRangeAt(0).startContainer;
                    while (currentBlock && currentBlock.parentNode !== contentRef.current) {
                        currentBlock = currentBlock.parentNode;
                    }
                    if (currentBlock && currentBlock instanceof HTMLElement) {
                        currentBlock.style.marginTop = '';
                        currentBlock.style.transform = '';
                        currentBlock.removeAttribute('data-layout-split');
                        currentBlock.removeAttribute('data-layout-fits');
                        applyBlockMirrorMargin(currentBlock, dims);
                    }
                }
            });

            enterTimeout.current = setTimeout(() => {
                isEnterPressed.current = false;
                triggerLayout();
            }, 300);
        }

        // Manual Undo/Redo Shortcuts
        if (e.ctrlKey || e.metaKey) {
            if (e.key.toLowerCase() === 'z') {
                e.preventDefault();
                if (e.shiftKey) handleRedo();
                else handleUndo();
                return;
            }
            if (e.key.toLowerCase() === 'y') {
                e.preventDefault();
                handleRedo();
                return;
            }
        }
    };

    const handleKeyUp = (e: React.KeyboardEvent) => {
        handleSelectionChange();
    };

    const handlePaste = (e: React.ClipboardEvent) => {
        e.preventDefault();
        const html = e.clipboardData.getData('text/html');
        const text = e.clipboardData.getData('text/plain');
        logger.info(`Beillesztés: ${text.length} karakter.`, "TextEditor");

        let contentToInsert = html ? cleanPasteHtml(html) : text.length > 800
            ? (() => {
                const sentences = text.match(/[^.!?]+(?:[.!?]+["'”»]?|$)/g) || [text];
                let buffer = '', res = '';
                sentences.forEach(part => { buffer += part; if (buffer.length > 400) { res += `<p>${buffer.trim()}</p>`; buffer = ''; } });
                if (buffer.trim()) res += `<p>${buffer.trim()}</p>`;
                return res;
            })()
            : text.split(/\n\s*\n|\r\n\s*\r\n/).map(p => `<p>${p.replace(/\n/g, ' ')}</p>`).join('');

        document.execCommand('insertHTML', false, contentToInsert);
        handleInput();
        setTimeout(() => triggerLayout(), 50);
    };

    const handleEditorClick = (e: React.MouseEvent) => {
        let target = e.target as HTMLElement;
        // Ha a felhasználó egy FIGCAPTION-ra kattint, hagyjuk, hogy a böngésző
        // szerkeszthesse (contenteditable=true) — ne nyissuk meg az ImageTools-t.
        if (target.tagName === 'FIGCAPTION') {
            return;
        }
        // Ha a felhasználó egy FIGURE-ben lévő képre kattint, nyissuk meg az
        // ImageTools-t (a figure képének szerkesztéséhez).
        if (target.tagName === 'IMG') {
            e.preventDefault();
            e.stopPropagation();
            setSelectedImageNode(target as HTMLImageElement);
            setShowImageTools(true);
            return;
        }
        const instructionSpan = target.closest('span.instruction-highlight, span.instruction-video, span[data-instruction]') as HTMLElement | null;
        if (instructionSpan && instructionSpan instanceof HTMLElement) {
            e.stopPropagation();
            saveSelection();
            setEditingInstructionNode(instructionSpan);
            setCurrentInstruction(instructionSpan.getAttribute('data-instruction') || '');
            // Típus beállítása a data-instruction-type attribútumból
            const type = instructionSpan.getAttribute('data-instruction-type') as 'audio' | 'video' | null;
            setInstructionType(type === 'video' ? 'video' : 'audio');
            setShowInstructionModal(true);
            return;
        }
    };

    const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
        isScrolling.current = true;
        if (scrollTimeout.current) clearTimeout(scrollTimeout.current);
        scrollTimeout.current = setTimeout(() => { isScrolling.current = false; }, 200);

        const { scrollTop, clientHeight } = e.currentTarget;
        window.requestAnimationFrame(() => {
            const pageHeightWithGap = dims.pageHeightPx + GAP_HEIGHT;
            const start = Math.max(0, Math.floor(scrollTop / scale / pageHeightWithGap) - 5);
            const end = Math.min(pageCount - 1, Math.ceil((scrollTop + clientHeight) / scale / pageHeightWithGap) + 5);
            if (start !== visibleRange[0] || end !== visibleRange[1]) setVisibleRange([start, end]);
        });
    };

    // 9. Suggestions & Formatting Handlers
    const replaceSuggestionAtSourceMirror = (suggestion: AIFixSuggestion): boolean => {
        if (!contentRef.current) return false;
        if (hasSuggestionMarker(contentRef.current, suggestion.id) &&
            replaceByMarker(contentRef.current, suggestion.id, suggestion.suggestedSnippet)) return true;
        const anchored = suggestion.sourceAnchors?.length
            ? suggestion
            : attachSuggestionSourceAnchors(contentRef.current.innerHTML, [suggestion])[0];
        return smartReplace(contentRef.current, anchored.originalSnippet, anchored.suggestedSnippet, {
            allowCrossBlock: true,
            sourceAnchors: anchored.sourceAnchors
        });
    };
    const applySuggestion = (s: AIFixSuggestion) => {

        const formattingType = /^(formázás|formatálás|formatting|format)$/i.test(String(s.type).trim());
        const integrityWarning = formattingType && /format-changed-manuscript-words|format-changed-punctuation|format-dropped-image|format-dropped-instruction-marker|protected-placeholder-mismatch/i.test(String(s.validationWarning || ''));
        if (integrityWarning) {
            showToast("A formázási javaslat megváltoztatná a kézirat szövegét vagy védett tartalmát; ezt nem lehet elfogadni.", "error");
            return;
        }
        if (formattingType &&
            String(s.validationWarning || '').startsWith('Nem teljes dokumentum:')) {
            showToast("Ez csak r?szleges form?z?si el?n?zet; a teljes dokumentum nem fogadhat? el.", "error");
            return;
        }
        if (!contentRef.current) return;
        if (s.type === 'LAYOUT_UPDATE' && s.layoutProps) {
            const newSettings = { ...config };
            if (s.layoutProps.margin) {
                const marginVal = parseInt(s.layoutProps.margin);
                if (!isNaN(marginVal)) {
                    newSettings.marginTopMm = marginVal; newSettings.marginBottomMm = marginVal;
                    newSettings.marginLeftMm = marginVal; newSettings.marginRightMm = marginVal;
                }
            }
            if (s.layoutProps.pageSize) {
                const lower = s.layoutProps.pageSize.toLowerCase();
                if (['a4', 'a5', 'a3', '6x9', '5x8'].includes(lower)) newSettings.size = lower as any;
            }
            updateProject({ ...project, bookSettings: newSettings });
            setSuggestions(prev => prev.filter(x => x.id !== s.id));
            showToast("Oldalbeállítások frissítve.", "success");
            setTimeout(() => triggerLayout(), 100);
            return;
        }
        if (s.type === 'Kép') {
            const imgId = 'img_sug_' + Date.now();
            const img = document.createElement('img');
            img.src = s.imageUrl!;
            img.alt = "AI Suggestion Illustration";
            img.id = imgId;
            img.setAttribute('data-image-id', imgId);
            img.style.maxWidth = '100%';
            img.style.height = 'auto';
            img.style.display = 'block';
            img.style.margin = '1.5em auto';
            img.style.borderRadius = '8px';
            img.setAttribute('crossorigin', 'anonymous');

            restoreSelection();
            const selection = window.getSelection();
            if (selection && selection.rangeCount > 0 && contentRef.current?.contains(selection.anchorNode)) {
                const range = selection.getRangeAt(0);
                range.deleteContents();
                range.insertNode(img);

                // Move cursor after
                range.setStartAfter(img);
                range.setEndAfter(img);
                selection.removeAllRanges();
                selection.addRange(range);
            } else {
                contentRef.current?.appendChild(img);
            }

            // Keep parent-project updates and async cleanup outside the React state updater.
            // React may evaluate updater functions during render; side effects here can
            // trigger "Cannot update App while rendering TextEditor".
            const newS = suggestions.filter(x => x.id !== s.id);
            setSuggestions(newS);
            if (newS.length === 0) clearPendingWork();
            updateProject({ ...project, suggestions: newS });
            handleInput();
            setTimeout(() => triggerLayout(), 50);
            return;
        }

        // Capture the exact pre-AI-edit state synchronously. The normal handleInput
        // history push is debounced, so a fast Undo otherwise may lack a pre-edit entry.
        const isFormattingSuggestion = /^(formázás|formatálás|formatting|format)$/i.test(String(s.type).trim());
        pushToHistory(stripSuggestionMarkers(contentRef.current.innerHTML), project.bookSettings);
        const success = replaceSuggestionAtSourceMirror(s);
        if (success) {
            if (isFormattingSuggestion) preserveAcceptedAiFormatting(contentRef.current);
            // Keep parent-project updates and async cleanup outside the React state updater.
            // React may evaluate updater functions during render; side effects here can
            // trigger "Cannot update App while rendering TextEditor".
            const newS = suggestions.filter(x => x.id !== s.id);
            setSuggestions(newS);
            if (newS.length === 0) clearPendingWork();
            updateProject({ ...project, suggestions: newS });
            handleInput();
            setTimeout(() => triggerLayout(), 50);
        } else {
            showToast("A javasolt szöveg nem található.", "error");
        }
    };

    const restoreRejectedSuggestion = (rejectedSuggestion: AIFixSuggestion): boolean => {
        const isFormatting = /^(formázás|formatálás|formatting|format)$/i.test(String(rejectedSuggestion.type).trim());
        if (!isFormatting) {
            const next = [...suggestions, rejectedSuggestion];
            setSuggestions(next);
            updateProject({ ...project, suggestions: next });
            return true;
        }

        // A held chunk is merged only into an existing complete-document format
        // proposal. It is never exposed as a standalone partial-document replace.
        const formatIndex = suggestions.findIndex(item =>
            /^(formázás|formatálás|formatting|format)$/i.test(String(item.type).trim()) &&
            String(item.originalSnippet || '').length > String(rejectedSuggestion.originalSnippet || '').length
        );
        if (formatIndex < 0) {
            showToast("Ehhez a félretett részhez nincs teljes formázási javaslat a panelben. Külön részletként nem illesztem be.", "error");
            return false;
        }
        const heldReason = getEditSuggestionValidationReason(
            rejectedSuggestion,
            rejectedSuggestion.originalSnippet,
            'format',
            { allowFormattingPunctuationChanges: false, allowFormattingWordChanges: false }
        );
        if (heldReason) {
            showToast("A félretett formázás tartalmi eltérést tartalmaz (" + heldReason + "); a kézirat védelmében nem fűzhető hozzá.", "error");
            return false;
        }
        const currentFormat = suggestions[formatIndex];
        const mergedHtml = mergeFormattingChunkIntoDocument(
            currentFormat.suggestedSnippet,
            currentFormat.originalSnippet,
            rejectedSuggestion.originalSnippet,
            rejectedSuggestion.suggestedSnippet
        );
        if (!mergedHtml) {
            showToast("A félretett formázási rész helyét nem sikerült egyértelműen megtalálni a teljes javaslatban. Semmi nem változott.", "error");
            return false;
        }
        const next = suggestions.map((item, index) => index === formatIndex
            ? {
                ...item,
                suggestedSnippet: mergedHtml,
                diagnosticExport: item.diagnosticExport && rejectedSuggestion.diagnosticExport
                    ? {
                        ...item.diagnosticExport,
                        chunks: Array.from(
                            [...item.diagnosticExport.chunks, ...rejectedSuggestion.diagnosticExport.chunks]
                                .reduce((byIndex, chunk) => byIndex.set(chunk.chunkIndex, chunk), new Map<number, any>())
                                .values()
                        ).sort((a, b) => a.chunkIndex - b.chunkIndex)
                    }
                    : item.diagnosticExport || rejectedSuggestion.diagnosticExport
            }
            : item
        );
        setSuggestions(next);
        updateProject({ ...project, suggestions: next });
        showToast("A félretett formázási rész hozzáfűzve a teljes javaslathoz. Most már egyben ellenőrizheted és illesztheted be.", "success");
        return true;
    };

    const acceptAllSuggestions = async () => {
        if (!contentRef.current || suggestions.length === 0) return;
        const hasIncompleteFormat = suggestions.some(x =>
            /^(formázás|formatálás|formatting|format)$/i.test(String(x.type).trim()) &&
            (/^Nem teljes dokumentum:/.test(String(x.validationWarning || '')) ||
             /format-changed-manuscript-words|format-changed-punctuation|format-dropped-image|format-dropped-instruction-marker|protected-placeholder-mismatch/i.test(String(x.validationWarning || '')))
        );
        if (hasIncompleteFormat) {
            showToast("A form?z?s nem teljes: legal?bb egy csomag hi?nyzik. A dokumentumot ?gy nem lehet elfogadni.", "error");
            return;
        }
        const warned = suggestions.filter(x => x.validationWarning || x.independentReviewWarning);
        const includeWarned = warned.length === 0 || window.confirm(`${warned.length} javaslat ellenőrzési figyelmeztetéssel vagy bizonytalan független ellenőrzéssel érkezett. Ezeket is elfogadod? (Mégse = csak a figyelmeztetés nélkülieket fogadom el.)`);
        // One history checkpoint before the batch makes the whole AI acceptance
        // reversible with a single Undo, before the debounced input timer fires.
        pushToHistory(stripSuggestionMarkers(contentRef.current.innerHTML), project.bookSettings);
        takeSnapshot(true);
        setLoading(true);
        setLoadingMessage("Minden javaslat elfogadása...");
        let appliedCount = 0;
        const queue = suggestions.filter(x => includeWarned || (!x.validationWarning && !x.independentReviewWarning)).reverse();
        let formattingApplied = false;
        const remaining = [...suggestions];

        for (const s of queue) {
            const success = replaceSuggestionAtSourceMirror(s);
            if (success) {
                appliedCount++;
                if (/^(formázás|formatálás|formatting|format)$/i.test(String(s.type).trim())) formattingApplied = true;
                const idx = remaining.findIndex(x => x.id === s.id);
                if (idx !== -1) remaining.splice(idx, 1);
                // A k?teg visszafel? dolgozik; k?ztes layout/input/?jramark?roz?s
                // m?dos?tan? a h?tral?v? markerek pillanatk?peit.

            }
        }
        setLoading(false);
        if (appliedCount > 0) {
            if (formattingApplied) preserveAcceptedAiFormatting(contentRef.current);
            setSuggestions(remaining);
            updateProject({ ...project, suggestions: remaining });
            if (remaining.length === 0) clearPendingWork();
            handleInput();
            setTimeout(() => triggerLayout(), 100);
            showToast(`${appliedCount} javaslat elfogadva.`, "success");
        }
    };

    const scrollToSuggestion = (s: AIFixSuggestion) => {
        if (!contentRef.current) return;
        // HIBA JAVÍTÁS (2026-10-03): A felhasználó panasza szerint "egy
        // pillanatra odagördül és fel is villan a kijelölése a részletnek,
        // de egy pillanat múlva eltűnik, a szöveg pedig vissza gördül az
        // előtte lévő pozícióba".
        //
        // A HIBA oka: az executeSearch módosítja a DOM-ot (highlight span-eket
        // hoz létre), ami aktiválja a MutationObserver-t. A MutationObserver
        // meghívja a triggerLayout()-ot, ami a scrollTop-ot aMENTETT
        // pozícióra visszaállítja — tehát a scroll visszagördül az eredeti
        // helyre, és a highlight is eltűnik (mert a triggerLayout DOM-ot
        // módosíthat).
        //
        // MEGOLDÁS: a scrollToSuggestion előtt letiltjuk az
        // isProgrammaticUpdate flag-et (ha létezik), hogy a MutationObserver
        // ne triggereljen layout-ot. A flag-et egy lokális ref-fel oldjuk
        // meg, ami csak a scrollToSuggestion idejére aktív.
        isProgrammaticUpdate.current = true;
        // 4. kör (3. rész): az AI-javaslat nyers HTML-jét biztonságosan
        // (script/resource-végrehajtás nélkül) parse-oljuk a DOMParserrel.
        const parsedDoc = new DOMParser().parseFromString(String(s.originalSnippet || ''), 'text/html');
        const plainText = parsedDoc.body.textContent || "";
        if (!plainText) {
            isProgrammaticUpdate.current = false;
            return;
        }
        // Hosszabb horgony csökkenti, hogy ismétlődő rövid kifejezésnél
        // a „Mutasd a helyét” rossz előfordulásra ugorjon.
        const searchTarget = plainText.substring(0, 120);
        const shortSearchTarget = plainText.substring(0, 50);
        const marker = contentRef.current.querySelector(`[data-suggestion-id="${s.id}"]`) as HTMLElement | null;
        const flashTarget = (element: HTMLElement) => {
            element.classList.remove('suggestion-location-flash');
            void element.offsetWidth;
            element.classList.add('suggestion-location-flash');
            window.setTimeout(() => element.classList.remove('suggestion-location-flash'), 3600);
        };
        if (marker) {
            marker.scrollIntoView({ behavior: 'smooth', block: 'center' });
            flashTarget(marker);
            setTimeout(() => { isProgrammaticUpdate.current = false; }, 5000);
            return;
        }
        const ratio = (s.chunkIndex !== undefined && s.chunkCount)
            ? (s.chunkIndex + 0.5) / s.chunkCount : undefined;
        if (executeSearch(contentRef.current, searchTarget, false, ratio) > 0 ||
            (shortSearchTarget.length < searchTarget.length && executeSearch(contentRef.current, shortSearchTarget, false, ratio) > 0)) {
            const highlighted = contentRef.current.querySelector('.search-highlight:not(.search-highlight-seg)') as HTMLElement | null;
            if (highlighted) flashTarget(highlighted);
            // HIBA JAVÍTÁS (2026-10-03): A highlight 5 másodpercig maradjon,
            // ne csak 2-ig — a felhasználó több időt akar az olvasásra.
            // ÉS: ne állítsuk vissza az isProgrammaticUpdate flag-et azonnal,
            // csak a highlight törlése után — így a MutationObserver nem
            // gördíti vissza a szöveget.
            setTimeout(() => {
                clearSearchHighlights(contentRef.current!);
                isProgrammaticUpdate.current = false;
            }, 5000);
        } else {
            isProgrammaticUpdate.current = false;
            showToast("A javaslat helyét nem találtam a szövegben (a modell pontatlanul idézett).", "error");
        }
    };

    const takeSnapshot = useCallback((silent = false) => {
        if (!contentRef.current) return;
        const newSnapshot = {
            content: contentRef.current.innerHTML,
            config: JSON.parse(JSON.stringify(config)),
            aiSettings: JSON.parse(JSON.stringify(aiSettings)),
            timestamp: Date.now()
        };
        setSnapshots(prev => [newSnapshot, ...prev].slice(0, 10));
        if (!silent) showToast("Állapot rögzítve.", "success");
    }, [config, aiSettings, showToast]);

    const restoreSnapshot = useCallback(() => {
        if (snapshots.length === 0) return;
        const last = snapshots[0];
        setSnapshots(prev => prev.slice(1));
        isProgrammaticUpdate.current = true;
        fullContentReset(last.content);
        updateProject({ ...project, content: last.content, bookSettings: last.config });
        setAiSettings(last.aiSettings);
        setTimeout(() => { isProgrammaticUpdate.current = false; triggerLayout(); }, 100);
    }, [snapshots, fullContentReset, project, updateProject, triggerLayout]);

    // ─────────────────────────────────────────────────────────────────────────
    // HIBA JAVÍTÁS (2026-10-05, „Tartalom törlése" sértené a fájlt):
    // EXPLICIT „Mentés a fájlba" (💾 gomb / Ctrl+S). A megnyitott `.story`
    // fájlt MOSTANTÓL CSAK ez módosíthatja — az auto-save már nem ír bele.
    // A `saveToCurrentFile` (App.tsx) ELŐTTE biztonsági másolatot készít a
    // fájl régi tartalmáról, így a mentés visszavonható.
    // ─────────────────────────────────────────────────────────────────────────
    const handleSaveFile = useCallback(async () => {
        if (!saveToCurrentFile) {
            showToast("A mentés nem érhető el ebben a környezetben.", "error");
            return;
        }
        setIsSavingFile(true);
        try {
            await saveToCurrentFile();
        } finally {
            setIsSavingFile(false);
        }
    }, [saveToCurrentFile, showToast]);

    // Ctrl+S (vagy Cmd+S Mac-en) → explicit mentés a fájlba
    useEffect(() => {
        const handler = (e: KeyboardEvent) => {
            // Ctrl+S vagy Cmd+S
            if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) {
                e.preventDefault();
                e.stopPropagation();
                if (saveToCurrentFile) {
                    handleSaveFile();
                }
            }
        };
        window.addEventListener('keydown', handler);
        return () => window.removeEventListener('keydown', handler);
    }, [saveToCurrentFile, handleSaveFile]);

    // HIBA JAVÍTÁS (2026-10-12, Kényszerített újratördelés):
    // Új funkció: kényszerített újratördelés. Ha van kijelölt szövegrész,
    // csak azt tördeli újra; ha nincs, a teljes tartalmat újra rendezi és
    // erőlteti a margókon belül maradást. Hasznos, ha újratöltés után
    // egy bekezdés kilóg a margón túlra.
    const handleForceRelayout = useCallback(() => {
        if (!contentRef.current) return;
        const sel = window.getSelection();
        const hasSelection = !!(sel && sel.rangeCount > 0 && !sel.isCollapsed);
        if (hasSelection) {
            // Van kijelölt szövegrész — csak a kijelölt tartományt tartalmazó
            // blokk elemeket tisztítjuk (eltávolítjuk a layout-attribútumokat:
            // data-layout-shift, marginTop, stb.), majd újratördeljük.
            showToast("Kijelölt szöveg újratördelése...", "info");
        } else {
            // Nincs kijelölés — a teljes tartalmat tisztítjuk és újratördeljük.
            showToast("Teljes tartalom újratördelése...", "info");
        }

        // ── HIBA JAVÍTÁS (2026-10-12, "Kényszerített újratördelés nem javítja a kilógó bekezdést") ──
        // Korábbi verzió: csak a data-layout-* attribútumokat és a marginTop/marginLeft/marginRight/transform
        // stílusokat távolította el. EZ NEM ELÉG! Ha a bekezdésnek van:
        //   - padding-left / padding-right (a tartalom széleit tolja el)
        //   - text-indent (első sor behúzása)
        //   - position: absolute/relative (kilépteti a normál folyamból)
        //   - width / max-width (kenyér-szélességnél szűkebb vagy szélesebb)
        //   - left / right / float (oldalra tolja)
        //   - hibás class-ok (margót okozó osztályok)
        // akkor a bekezdés továbbra is kilóg a margón, hiába töröljük a fentieket.
        //
        // MEGOLDÁS:
        // 1) Először az összes blokk elemről eltávolítjuk a layout-attribútumokat
        //    ÉS az összes pozicionáló stílust (margin, padding, text-indent, position,
        //    left, right, top, bottom, float, width, max-width, transform, white-space).
        //    A text-align-t MEGTARTJUK, mert az szándékos (középre rendezés, stb.).
        // 2) Ezután meghívjuk a sanitizeContent()-et, ami a HTML struktúrát tisztítja
        //    (érvénytelen span-blokk struktúrákat javít, üres bekezdéseket töröl, stb.).
        // 3) Végül kényszerített újratördelés (force=true).
        const blocks = contentRef.current.querySelectorAll('p, h1, h2, h3, h4, h5, h6, blockquote, div, li');
        blocks.forEach(block => {
            const el = block as HTMLElement;
            // Layout-attribútumok eltávolítása (a layout engine sajátjai)
            el.removeAttribute('data-layout-split');
            el.removeAttribute('data-layout-fits');
            el.removeAttribute('data-layout-shift-l');
            el.removeAttribute('data-layout-shift-r');
            // Pozicionáló stílusok eltávolítása — minden, ami kitolhatja a margón
            // (a text-align-t megtartjuk, mert az szándékos formázás)
            const align = el.style.textAlign;
            el.style.marginTop = '';
            el.style.marginLeft = '';
            el.style.marginRight = '';
            el.style.marginBottom = '';
            el.style.paddingLeft = '';
            el.style.paddingRight = '';
            el.style.paddingTop = '';
            el.style.paddingBottom = '';
            el.style.textIndent = '';
            el.style.position = '';
            el.style.left = '';
            el.style.right = '';
            el.style.top = '';
            el.style.bottom = '';
            el.style.float = '';
            el.style.width = '';
            el.style.maxWidth = '';
            el.style.minWidth = '';
            el.style.transform = '';
            el.style.whiteSpace = '';
            el.style.overflowWrap = '';
            el.style.wordBreak = '';
            // text-align visszaállítása, ha volt
            if (align) el.style.textAlign = align;
        });

        // HIBA JAVÍTÁS: a belső span-ekről is távolítsuk el a pozicionáló stílusokat,
        // mert egy inline span is okozhat kilógást (pl. position: absolute, margin, padding).
        const inlineSpans = contentRef.current.querySelectorAll('span');
        inlineSpans.forEach(span => {
            const el = span as HTMLElement;
            // Csak a pozicionáló stílusokat távolítjuk el, a formázókat (color,
            // backgroundColor, fontFamily, fontSize, fontWeight, fontStyle,
            // textDecoration) MEGTARTJUK, mert azok szándékosak.
            el.style.marginLeft = '';
            el.style.marginRight = '';
            el.style.marginTop = '';
            el.style.marginBottom = '';
            el.style.paddingLeft = '';
            el.style.paddingRight = '';
            el.style.paddingTop = '';
            el.style.paddingBottom = '';
            el.style.position = '';
            el.style.left = '';
            el.style.right = '';
            el.style.top = '';
            el.style.bottom = '';
            el.style.float = '';
            el.style.width = '';
            el.style.maxWidth = '';
            el.style.minWidth = '';
            el.style.transform = '';
            el.style.display = '';
        });

        // 2. HTML struktúra tisztítása (sanitizeContent meghívása)
        // Ez kijavítja az érvénytelen span-blokk struktúrákat (fixInvalidInstructionSpans),
        // a div→p konverziót, üres span-ok eltávolítását, stb.
        try {
            const sanitized = sanitizeContent(contentRef.current.innerHTML);
            contentRef.current.innerHTML = sanitized;
        } catch (e) {
            logger.error(`sanitizeContent hiba a kényszerített újratördelés során: ${e}`, "TextEditor");
        }

        // 3. Kényszerített újratördelés (force=true)
        triggerLayout(true);
        // 4. Frissítsük a projekt tartalmat a sanitized HTML-lel
        handleInput();
        showToast("Újratördelés befejeződött.", "success");
    }, [triggerLayout, showToast, handleInput]);

    /** Fájl biztonsági mentések modal megnyitása (listázás). */
    const openFileBackups = useCallback(async () => {
        if (!listFileBackups) {
            showToast("A biztonsági mentések listázása nem érhető el.", "error");
            return;
        }
        const backups = await listFileBackups();
        setFileBackups(backups);
        setShowFileBackupsModal(true);
        setShowFileMenu(false);
    }, [listFileBackups, showToast]);

    /** Egy adott biztonsági mentés visszaállítása a fájlba. */
    const handleRestoreBackup = useCallback(async (backupKey: string) => {
        if (!restoreFileBackup) {
            showToast("A visszaállítás nem érhető el.", "error");
            return;
        }
        const ok = await restoreFileBackup(backupKey);
        if (ok) {
            setShowFileBackupsModal(false);
        }
    }, [restoreFileBackup, showToast]);

    /** Egy biztonsági mentés törlése a listából. */
    const handleDeleteBackup = useCallback(async (backupKey: string) => {
        try {
            const localforage = (await import('localforage')).default;
            await localforage.removeItem(backupKey);
            setFileBackups(prev => prev.filter(b => b.key !== backupKey));
            showToast("Biztonsági mentés törölve.", "info");
        } catch (e: any) {
            showToast("Törlési hiba: " + (e?.message || 'ismeretlen'), "error");
        }
    }, [showToast]);

    // ─────────────────────────────────────────────────────────────────────────
    // HIBA JAVÍTÁS (2026-10-09, Betűtípusok bővíthetősége):
    // Egyedi betűtípusok feltöltése és betöltése. A felhasználó .ttf/.otf
    // fájlokat tölthet fel, amiket a `document.fonts` (FontFaceSet API)
    // segítségével betöltünk és hozzáadunk a listához. A lista perzisztens
    // (localforage-ben tároljuk az ArrayBuffer-ot és a nevet).
    // ─────────────────────────────────────────────────────────────────────────

    /** Betölti a korábban feltöltött egyedi betűtípusokat a localforage-ből. */
    const loadCustomFonts = useCallback(async () => {
        // A logika kiemelve a services/customFontService.ts fájlba.
        const fonts = await loadCustomFontsFromService();
        if (fonts.length > 0) {
            setCustomFonts(fonts);
        }
    }, []);

    /** Megnyitja a fájlfeltöltést egyedi betűtípus (.ttf/.otf) hozzáadásához. */
    const handleAddCustomFont = useCallback(() => {
        customFontInputRef.current?.click();
    }, []);

    /** Feldolgozza a feltöltött betűtípus fájlt. */
    const handleCustomFontFile = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
            // A logika kiemelve a services/customFontService.ts fájlba.
            const fontName = await addCustomFont(file);
            setCustomFonts(prev => prev.includes(fontName) ? prev : [...prev, fontName]);
            showToast(`Betűtípus hozzáadva: ${fontName}`, "success");
        } catch (e: any) {
            showToast(`Betűtípus betöltési hiba: ${e?.message || 'ismeretlen'}`, "error");
        }
        e.target.value = '';
    }, [showToast]);

    // HIBA JAVÍTÁS (2026-10-09, Betűtípusok bővíthetősége):
    // Induláskor betöltjük a korábban feltöltött egyedi betűtípusokat.
    // (A useEffect itt van, a `loadCustomFonts` függvény után, hogy
    // elkerüljük a TDZ „Cannot access before initialization" hibát.)
    useEffect(() => {
        loadCustomFonts();
    }, [loadCustomFonts]);

    // 2026-12-15: az applyInlineStyleToRange a services/editorFixes.ts-be
    // költözött (applyInlineStyleToRangeInRoot + applyFontStylePreserving-
    // Selection), hogy jsdom regressziós tesztekkel bizonyítható legyen a
    // kijelölés-, betűtípus- és scroll-megőrzés. Lásd
    // tests/editorFontSelection.test.ts.

    const exec = (command: string, value?: string, attr?: string) => {
        if (!contentRef.current) return;
        // JAVÍTÁS: workspaceRef.current a valódi scroll container (nem contentRef.current.closest)
        const scrollContainer = workspaceRef.current;
        const savedScrollTop = scrollContainer?.scrollTop || 0;
        const savedScrollLeft = scrollContainer?.scrollLeft || 0;
        // 2026-12-15 GYÖKÉROK-JAVÍTÁS (sorrend!): korábban restoreSelection()
        // futott ELŐBB, és csak utána focus(). Amikor a fókusz a toolbar
        // legördülőjén volt, a focus() a kurzort a dokumentum elejére
        // omlasztotta, megsemmisítve a frissen visszaállított kijelölést —
        // nem volt mire betűtípust alkalmazni, a nézet a dokumentum
        // elejére ugrott, a legördülő pedig Times New Romanra állt vissza.
        // Helyes sorrend: élő kijelölés rögzítése (ha van) → focus
        // preventScroll-lal → kijelölés visszaállítása → parancs.
        const liveBefore = window.getSelection();
        if (liveBefore && liveBefore.rangeCount > 0 && !liveBefore.getRangeAt(0).collapsed
            && contentRef.current.contains(liveBefore.getRangeAt(0).startContainer)) {
            saveSelection();
        }
        contentRef.current.focus({ preventScroll: true });
        restoreSelection();

        // JAVÍTÁS: Kijelölés határainak mentése, hogy pontosan csak a kijelölt szövegre hasson
        const sel = window.getSelection();
        let execSavedRange: Range | null = null;
        if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
            execSavedRange = sel.getRangeAt(0).cloneRange();
        }
        // HIBA JAVÍTÁS (2026-10-10, Kijelölés megőrzése AI utasítás/betűtípusnál):
        // Az `applyInlineStyleToRange` és `wrapRangeWithInstruction` `extractContents()`
        // -t használ, ami DETACHÁLJA a range-t. A `execSavedRange` hivatkozások
        // érvénytelenné válnak. Mentsük el a KARAKTER-OFFSET-jeit is, hogy a
        // művelet után vissza tudjuk állítani a kijelölést (az offset-ek DOM-függetlenek).
        const execSavedOffsets = execSavedRange ? computeSelectionOffsets() : null;

        if ((command === 'fontSize' || command === 'fontName') && value) {
            // 2026-12-15: közös, tesztelt útvonal (services/editorFixes):
            // focus(preventScroll) → kijelölés visszaállítása offsetekből →
            // stílus alkalmazása → kijelölés szinkron visszaállítása →
            // scroll visszaállítása. A korábbi ágankénti elő-tisztítás
            // (clearSpansInSelection / clearFontFamilyInSelection) törölve:
            // a részben érintett span nem kijelölt maradékáról is levette
            // a formázást, és a range végpontjait érvényteleníthette; a
            // kijelölésen belüli régi stílust a segédfüggvény tisztítja.
            const isSize = command === 'fontSize';
            const res = applyFontStylePreservingSelection({
                root: contentRef.current,
                savedRange: savedRange.current,
                savedOffsets: savedOffsets.current,
                styleProp: isSize ? 'fontSize' : 'fontFamily',
                value: isSize ? value + 'px' : value,
                scrollContainer,
            });
            const hadSavedSelection = !!(savedOffsets.current
                && savedOffsets.current.end > savedOffsets.current.start);
            if (res.applied) {
                if (res.range) savedRange.current = res.range;
                if (res.offsets) savedOffsets.current = res.offsets;
            } else if (hadSavedSelection) {
                // Volt mentett kijelölés, de nem állítható vissza: NE fusson
                // a kurzoros fallback (az a dokumentum elején állítana
                // gépelési stílust), és a legördülő se mutasson hamis értéket.
                return;
            } else if (isSize) {
                // Nincs kijelölés (csak kurzor): gépelési stílus a régi úton.
                document.execCommand('fontSize', false, '7');
                contentRef.current.querySelectorAll('font[size="7"]').forEach(f => {
                    const sp = document.createElement('span');
                    sp.style.fontSize = value + 'px'; sp.style.fontFamily = activeFontFamily;
                    while (f.firstChild) sp.appendChild(f.firstChild);
                    f.parentNode?.replaceChild(sp, f);
                });
            } else {
                document.execCommand('fontName', false, value);
            }
            if (isSize) setActiveFontSize(value); else setActiveFontFamily(value);
        } else if (command === 'formatBlock' && value) {
            // HIBA JAVÍTÁS (2026-10-09, formatBlock — rossz bekezdést módosított):
            // KORÁBBAN: a kód a `window.getSelection().anchorNode`-ból indult —
            // az `anchorNode` a kijelölés KEZDŐPONTJA. Ha a kijelölés több
            // bekezdésre terjed ki, vagy ha a `restoreSelection()` után a
            // kurzor máshova esik, akkor az `anchorNode` NEM a felhasználó
            // által kijelölt szövegben van → a FELETTE lévő bekezdést módosította!
            //
            // MOSTANTÓL: az `execSavedRange`-et használjuk (amit az `exec` elején
            // mentettünk a kijelölésből). A kijelölés által ÉRINTETT ÖSSZES
            // blokk elemet (P, H1, H2, stb.) cseréljük le — így pontosan a
            // kijelölt szövegre vonatkozik a művelet.
            const rangeToUse = execSavedRange || (() => {
                const s = window.getSelection();
                return (s && s.rangeCount > 0 && !s.isCollapsed) ? s.getRangeAt(0).cloneRange() : null;
            })();
            if (rangeToUse && contentRef.current) {
                // A kijelölés által érintett ÖSSZES blokk elem összegyűjtése
                const blockTags = ['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE'];
                const blocksToChange: HTMLElement[] = [];
                const walker = document.createTreeWalker(contentRef.current, NodeFilter.SHOW_ELEMENT, {
                    acceptNode: (node) => {
                        const el = node as HTMLElement;
                        if (blockTags.includes(el.tagName) && rangeToUse.intersectsNode(el)) {
                            return NodeFilter.FILTER_ACCEPT;
                        }
                        return NodeFilter.FILTER_SKIP;
                    }
                });
                let n: Node | null;
                while ((n = walker.nextNode())) {
                    blocksToChange.push(n as HTMLElement);
                }
                // Ha nincs érintett blokk (pl. a kijelölés egy üres bekezdésben van),
                // próbáljuk meg az anchor node blokk szülőjét.
                if (blocksToChange.length === 0 && rangeToUse.startContainer) {
                    let node: HTMLElement | null = rangeToUse.startContainer.nodeType === Node.TEXT_NODE
                        ? rangeToUse.startContainer.parentElement
                        : (rangeToUse.startContainer as HTMLElement);
                    while (node && node !== contentRef.current && !blockTags.includes(node.tagName)) {
                        node = node.parentElement;
                    }
                    if (node && node !== contentRef.current) {
                        blocksToChange.push(node);
                    }
                }
                // Minden érintett blokk elem cseréje az új tag-re
                for (const node of blocksToChange) {
                    if (!node.parentNode) continue;
                    const newTag = value === 'blockquote' ? 'blockquote' : value;
                    // HIBA JAVÍTÁS (2026-10-10, Megjegyzés/Szerző attribútum):
                    // KORÁBBAN: ha a blokk már `<p>` volt (a default), a `continue`
                    // átugrotta a cserét → a `className` (note/author) SOHA nem
                    // állt be → a Megjegyzés/Szerző attribútum nem működött.
                    // MOSTANTÓL: CSAK akkor ugorjuk át, ha a tag ÉS a class is egyezik.
                    const t = attr ? TEXT_TYPES.find(x => x.attr === attr) : TEXT_TYPES.find(x => x.tag === value);
                    const desiredClass = t ? t.attr : '';
                    const currentClass = (node as HTMLElement).className || '';
                    if (node.tagName === newTag.toUpperCase() && currentClass === desiredClass) continue;
                    const newBlock = document.createElement(newTag);
                    // Gyerekek másolása (instruction span-ek is megmaradnak!)
                    while (node.firstChild) {
                        newBlock.appendChild(node.firstChild);
                    }
                    // Class beállítása a formátum típusának megfelelően
                    if (t) {
                        newBlock.className = t.attr;
                        setActiveAttr(t.attr);
                    }
                    // Align megtartása (ha volt)
                    if ((node as HTMLElement).style.textAlign) {
                        newBlock.style.textAlign = (node as HTMLElement).style.textAlign;
                    }
                    // Cseréljük le a régi blokk-elemet az újra
                    node.parentNode.replaceChild(newBlock, node);
                }
                // Kurzor visszaállítása a kijelölt tartományra (megőrzés)
                if (execSavedRange) {
                    try {
                        const selAfter = window.getSelection();
                        if (selAfter) {
                            selAfter.removeAllRanges();
                            selAfter.addRange(execSavedRange);
                            savedRange.current = execSavedRange.cloneRange();
                        }
                    } catch { /* ignore */ }
                }
            }
        } else if (command === 'lineHeight' && value) {
            const sel = window.getSelection();
            if (sel && sel.rangeCount > 0) {
                const range = sel.getRangeAt(0);
                const walker = document.createTreeWalker(contentRef.current!, NodeFilter.SHOW_ELEMENT, {
                    acceptNode: (node) => (['P', 'DIV', 'H1', 'H2', 'H3', 'BLOCKQUOTE'].includes((node as HTMLElement).tagName) && range.intersectsNode(node)) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP
                });
                let n; while (n = walker.nextNode()) (n as HTMLElement).style.lineHeight = value;
            }
        } else {
            document.execCommand(command, false, value);
        }
        // HIBA JAVÍTÁS (2026-10-09, Kijelölés megőrzése műveletek után):
        // KORÁBBAN: `saveSelection()` a MŰVELET UTÁNI (esetleg collapsed)
        // kijelölést mentette → a következő művelet nem talált kijelölést.
        // MOSTANTÓL: ha volt `execSavedRange` (nem-collapsed kijelölés a művelet
        // előtt), azt állítjuk vissza — így a felhasználó további műveleteket
        // is végezhet UGYANAZON a kijelölésen (pl. először betűtípus, aztán szín).
        // HIBA JAVÍTÁS (2026-10-10, Kijelölés elvesztése AI utasítás/betűtípusnál):
        // KORÁBBAN: `execSavedRange` hivatkozások ÉRVÉNYTELENNÉ váltak, mert az
        // `applyInlineStyleToRange` és `wrapRangeWithInstruction` `extractContents()`
        // -t használ, ami DETACHÁLJA a range-t a DOM-tól → az `addRange` nem működött.
        // MOSTANTÓL: a művelet ELŐTT elmentjük a kijelölés KARAKTER-OFFSET-jeit
        // (`computeSelectionOffsets()`), és a művelet UTÁN visszaállítjuk
        // offset-ekből (`restoreSelectionFromOffsets()`). Az offset-ek DOM-
        // függetlenek, tehát a `extractContents` után is érvényesek.
        // 2026-12-15: a kijelölést SZINKRON állítjuk vissza offsetekből,
        // MÉG a handleInput() előtt. Korábban ez csak requestAnimationFrame-
        // ben történt, így a handleInput saveSelection()-je az alkalmazás
        // utáni összeomlott kijelölést mentette felül, a késleltetett
        // updateToolbarState pedig rossz helyről (pl. dokumentum eleje,
        // Times New Roman) olvasta vissza a legördülő értékét.
        const restoreExecSelection = () => {
            if (!execSavedOffsets) return;
            if (restoreSelectionFromOffsets(execSavedOffsets.start, execSavedOffsets.end)) {
                const selAfter = window.getSelection();
                if (selAfter && selAfter.rangeCount > 0) {
                    savedRange.current = selAfter.getRangeAt(0).cloneRange();
                    savedOffsets.current = { ...execSavedOffsets };
                }
            }
        };
        restoreExecSelection();
        // Elavult, még függő toolbar-leolvasás ne írja felül a friss értéket;
        // a handleInput handleSelectionChange-e újat ütemez a már
        // visszaállított kijelölésről.
        if (selectionChangeTimeout.current) clearTimeout(selectionChangeTimeout.current);
        handleInput(); triggerLayout();
        // Layout (debounce-olt újratördelés) után is ugyanaz a kijelölés és
        // ugyanaz a scroll pozíció maradjon; a triggerLayout a nem-
        // összeomlott kijelölésnél szintén abszolút scrollt állít vissza.
        requestAnimationFrame(() => {
            if (execSavedOffsets) restoreExecSelection();
            else restoreSelection();
            if (scrollContainer) {
                scrollContainer.scrollTop = savedScrollTop;
                scrollContainer.scrollLeft = savedScrollLeft;
            }
        });
    };

    const handleFormatChange = (v: string) => {
        if (v === 'instruction_trigger') {
            restoreSelection();
            const sel = window.getSelection();
            if (sel && sel.anchorNode && !sel.isCollapsed && sel.rangeCount > 0) {
                // JAVÍTÁS: Azonnal mentsük el a kijelölést egy külön ref-be,
                // amit a saveInstruction használni fog. A savedRange.current
                // felülíródhat a modal megnyitása után (pl. textarea fókusz).
                pendingInstructionRange.current = sel.getRangeAt(0).cloneRange();
                setEditingInstructionNode(null); setCurrentInstruction(''); setShowInstructionModal(true);
            } else {
                showToast("Jelölj ki szöveget!", "info");
            }
        } else {
            const t = TEXT_TYPES.find(x => x.attr === v);
            if (t) { restoreSelection(); exec('formatBlock', t.tag, t.attr); setActiveAttr(v); handleInput(); }
        }
    };

    const saveInstruction = () => {
        const rangeToUse = pendingInstructionRange.current;
        if (editingInstructionNode) {
            // Meglévő utasítás szerkesztése
            editingInstructionNode.setAttribute('data-instruction', currentInstruction);
            editingInstructionNode.setAttribute('data-instruction-type', instructionType);
            editingInstructionNode.classList.remove('instruction-highlight', 'instruction-video');
            if (instructionType === 'video') {
                editingInstructionNode.classList.add('instruction-highlight', 'instruction-video');
            } else {
                editingInstructionNode.classList.add('instruction-highlight');
            }
            editingInstructionNode.style.display = 'inline';
        } else if (rangeToUse && !rangeToUse.collapsed) {
            // Új utasítás: a kijelölést span-nel burkoljuk.
            // HIBA JAVÍTÁS (2026-10-05, AI utasítás → oldaltörés törik):
            // KORÁBBAN a `Range.surroundContents(span)` `InvalidStateError`-t
            // dobott, ha a kijelölés blokk határokon átível (több bekezdés),
            // és a catch fallback BLOKK elemeket (`<p>`) tett egy inline `<span>`
            // belsejébe — érvénytelen HTML, ami tönkretette az oldaltörést.
            //
            // MOSTANTÓL az új `wrapRangeWithInstruction` segédfüggvényt használjuk,
            // ami HELYESEN kezeli a több-blokkos kijelölést: SOSEM tesz blokk
            // elemeket egy span belsejébe. Helyette minden blokk elem INLINE
            // gyermeleit külön span-be csomagolja, a blokk struktúrát érintetlenül
            // hagyja — így a layout engine helyesen látja az oldaltörési pontokat.
            const sel = window.getSelection();
            if (sel) {
                sel.removeAllRanges();
                sel.addRange(rangeToUse.cloneRange());
            }
            wrapRangeWithInstruction(rangeToUse, currentInstruction, instructionType);
        } else {
            // Ha nincs pendingInstructionRange, próbáljuk a restoreSelection-t
            restoreSelection();
            const sel = window.getSelection();
            if (sel && sel.rangeCount > 0) {
                const range = sel.getRangeAt(0);
                if (!range.collapsed) {
                    // HIBA JAVÍTÁS (2026-10-05): itt is az új segédfüggvényt használjuk
                    wrapRangeWithInstruction(range, currentInstruction, instructionType);
                }
            }
        }
        // Töröljük a pendingInstructionRange-t
        pendingInstructionRange.current = null;
        // HIBA JAVÍTÁS (2026-10-10): mentsük el a kijelölés offset-jeit a művelet ELŐTT
        const preInstructionOffsets = computeSelectionOffsets();
        if (preInstructionOffsets) savedOffsets.current = preInstructionOffsets;
        isProgrammaticUpdate.current = true;
        setShowInstructionModal(false); setEditingInstructionNode(null);
        // HIBA JAVÍTÁS (2026-10-05): sanitizeContent hívás — ez (a) megtisztítja
        // a DOM-ot a felesleges üres node-októl, és (b) a `fixInvalidInstructionSpans`
        // lépés kijavítja a már megsérült (span-blokk) struktúrákat, ha régi
        // tartalmat szerkeszt a felhasználó. Ez biztosítja, hogy a layout engine
        // helyes struktúrán dolgozzon.
        if (contentRef.current) {
            contentRef.current.innerHTML = sanitizeContent(contentRef.current.innerHTML);
        }
        // HIBA JAVÍTÁS (2026-10-05, AI utasítás rutin bizonytalanság):
        // KORÁBBAN: `isProgrammaticUpdate.current = true` után `handleInput()`
        // hívás történt. DE a `handleInput` (947. sor) early-return-öl, ha
        // `isProgrammaticUpdate.current === true`! Tehát az új instruction span
        // a DOM-ban volt, de NEM került a `project.content`-be. A következő
        // `project.content` sync useEffect felülírta a DOM-ot → span eltűnt.
        // Ez a "SOMETIMES nem mentődik a szövegbe" hiba oka.
        //
        // MOSTANTÓL: közvetlenül frissítjük a `project.content`-et a sanitized
        // HTML-lel (a `handleInput`-ot nem hívjuk, mert az early-return-ölne).
        // A `isProgrammaticUpdate.current = true` megakadályozza, hogy a
        // MutationObserver/`handleInput` közbeavatkozzon a DOM írás közben.
        if (contentRef.current) {
            const html = contentRef.current.innerHTML;
            // M12: közös robusztus stats-számító
            refreshStats();
            // Közvetlen project frissítés — a debounced handleInput helyett,
            // mert az isProgrammaticUpdate miatt nem futna le.
            updateProject({ ...project, content: html, lastModified: Date.now(), isProofread: false });
            // History push is (debounced) — hogy az undo működjön az utasítás után is
            if (historyTimeout.current) clearTimeout(historyTimeout.current);
            historyTimeout.current = setTimeout(() => {
                pushToHistory(html, project.bookSettings);
            }, 1000);
        }
        isProgrammaticUpdate.current = false;
        // HIBA JAVÍTÁS (2026-10-10, Kijelölés megőrzése AI utasítás után):
        // A `wrapRangeWithInstruction` `extractContents()`-t használ, ami
        // DETACHÁLJA a range-t → a kijelölés elvész. MOSTANTÓL a művelet
        // ELŐTT elmentjük a karakter-offset-eket, és UTÁN visszaállítjuk.
        try { restoreSelection(); } catch {}
        triggerLayout();
    };

    const removeInstruction = () => {
        if (editingInstructionNode) {
            const parent = editingInstructionNode.parentNode;
            while (editingInstructionNode.firstChild) parent?.insertBefore(editingInstructionNode.firstChild, editingInstructionNode);
            parent?.removeChild(editingInstructionNode);
            parent?.normalize();
            setShowInstructionModal(false); setEditingInstructionNode(null); handleInput();
        }
    };

    // ─── Színezés funkció ────────────────────────────────────────────────────
    // A kijelölt szöveget a kép színeivel színezi. A funkció kliens-oldalon
    // működik (canvas API-val), nem igényel AI hívást — így gyors és pontos.
    //
    // Működés:
    // 1. A kijelölt szöveget span-ekbe csomagoljuk karakterenként
    // 2. A képből kinyerjük a színeket a megadott felbontással
    // 3. Minden karakterhez hozzárendeljük a megfelelő színt a kép pozíciója alapján
    // 4. A színeket a beállítások szerint módosítjuk (intenzitás, kontraszt, stb.)

    const handleColorizeImage = () => {
        if (!contentRef.current) return;
        const sel = window.getSelection();
        const hasSelection = !!(sel && sel.rangeCount > 0 && !sel.isCollapsed);

        // Beállítjuk, van-e kijelölés
        setColorizeHasSelection(hasSelection);

        if (hasSelection) {
            const range = sel!.getRangeAt(0);
            // Mentsük el a kijelölt szöveget a preview-hez (sima szöveg)
            setColorizeSelectedText(range.toString());

            // ── HIBA JAVÍTÁS (2026-10-12, "Preview nem azonos a tördelés") ──
            // Mentsük el a kijelölt szöveget HTML-ként is, hogy a preview-ban
            // ugyanazt a tördelést és formázást lássa a felhasználó, mint a
            // szerkesztőben. A cloneContents() egy DocumentFragment-et ad vissza,
            // amit egy div-be csomagolva HTML-string-gé alakítunk.
            try {
                const fragment = range.cloneContents();
                const wrapper = document.createElement('div');
                wrapper.appendChild(fragment);
                setColorizeSelectedHtml(wrapper.innerHTML);
            } catch (e) {
                // Ha nem sikerül,Fallback a sima szövegre
                setColorizeSelectedHtml(range.toString());
            }

            // ── Szerkesztő stílusának kinyerése ──
            // A preview-ban ugyanazt a betűtípust, betűméretet, szélességet és
            // margókat használjuk, mint a szerkesztőben — így a szöveg tördelése
            // megegyezik a szerkesztővel.
            try {
                const edStyle = window.getComputedStyle(contentRef.current);
                const edWidth = contentRef.current.clientWidth;
                const pLeft = parseFloat(edStyle.paddingLeft || '0');
                const pRight = parseFloat(edStyle.paddingRight || '0');
                setColorizeEditorStyle({
                    font: edStyle.font,
                    width: edWidth - pLeft - pRight,
                    paddingLeft: pLeft,
                    paddingRight: pRight,
                    lineHeight: edStyle.lineHeight,
                });
            } catch (e) {
                setColorizeEditorStyle(null);
            }

            // Keresünk egy képet a szerkesztőben (a kép alapján módhoz)
            let imgElement: HTMLImageElement | null = null;
            const fragment = range.cloneContents();
            const imgsInSelection = fragment.querySelectorAll('img');
            if (imgsInSelection.length > 0) {
                imgElement = imgsInSelection[0] as HTMLImageElement;
            } else {
                let parent: Node | null = range.commonAncestorContainer;
                if (parent.nodeType === Node.TEXT_NODE) parent = parent.parentElement;
                if (parent && parent instanceof HTMLElement) {
                    const img = parent.querySelector('img');
                    if (img) imgElement = img as HTMLImageElement;
                }
            }
            if (!imgElement) {
                const firstImg = contentRef.current.querySelector('img');
                if (firstImg) imgElement = firstImg as HTMLImageElement;
            }
            if (imgElement) {
                setColorizeSourceImage(imgElement.getAttribute('src') || '');
            } else {
                setColorizeSourceImage(null);
            }
        } else {
            // Nincs kijelölés — paint mód
            setColorizeSelectedText('');
            setColorizeSelectedHtml('');
            setColorizeEditorStyle(null);
            setColorizeSourceImage(null);
        }

        setShowColorizeModal(true);
    };

    // ════════════════════════════════════════════════════════════════════════════
    // applyColorize — Kép alapú színezés a kijelölt szövegre
    // ════════════════════════════════════════════════════════════════════════════
    //
    // ── HIBA JAVÍTÁS (2026-10-12, "Preview és szerkesztő eltér + mérési hiba") ──
    //
    // KORÁBBAN két probléma volt:
    //   1. A preview (ColorizedTextPreview) pozíció-alapú mintavételezést használt
    //      (cloneContents + rejtett div + pozíció mérés), de az applyColorize a
    //      szerkesztőben közvetlenül a range-en próbált mérni, ami hibás volt
    //      (compareBoundaryPoints logika nem működött több bekezdésnél).
    //   2. A mérési hiba miatt a charPositions tömb üres maradt, és a felhasználó
    //      "nem sikerült mérni a karakterek pozícióját" hibaüzenetet kapott.
    //
    // MEGOLDÁS (a felhasználó javaslata alapján):
    //   Az applyColorize MOSTANTÓL pontosan ugyanazt a megközelítést használja,
    //   mint a preview: cloneContents + rejtett div + pozíció mérés.
    //   Ez biztosítja, hogy:
    //     - A preview és a szerkesztő azonos színezést eredményezzen
    //     - A mérés megbízható legyen (a rejtett div a szerkesztő stílusával)
    //     - A színezés a pozícióknak megfelelően történjen (bal eltolás, jobb
    //       levágás, új sor = új pozíció)
    //
    // A folyamat:
    //   1. Klónozzuk a kijelölt szöveget (range.cloneContents())
    //   2. Egy rejtett div-be tesszük a szerkesztő stílusával (betűtípus, szélesség)
    //   3. Megmérjük a karakterek pozícióját ebben a div-ben
    //   4. Sorokra osztjuk a karaktereket a yPercent alapján
    //   5. Minden karakterhez színt rendelünk a pozíciója alapján
    //   6. A karaktereket span-ekbe csomagoljuk (fordított sorrendben)
    //   7. A színezett HTML-t visszahelyezzük a szerkesztőbe (range.deleteContents +
    //      range.insertNode)

    const applyColorize = (options: ColorizeOptions) => {
        if (!contentRef.current) return;
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0 || sel.isCollapsed) {
            showToast("Nincs kijelölt szöveg!", "error");
            return;
        }

        const range = sel.getRangeAt(0);
        const text = range.toString();
        if (!text) {
            showToast("A kijelölt szöveg üres!", "error");
            return;
        }

        // Kijelölés offset-jeinek mentése (visszaállításhoz)
        const savedStartOffset = (() => {
            const off = computeSelectionOffsets();
            return off ? off.start : 0;
        })();
        const savedEndOffset = (() => {
            const off = computeSelectionOffsets();
            return off ? off.end : 0;
        })();

        // History stack frissítése a színezés ELŐTT (visszavonáshoz)
        try {
            pushToHistory(contentRef.current.innerHTML, project.bookSettings);
        } catch (e) { /* ignore */ }

        // Kép betöltése és színek kinyerése
        const img = new Image();
        img.crossOrigin = 'Anonymous';
        img.onload = () => {
            try {
                // Canvas a kép számára
                const canvas = document.createElement('canvas');
                canvas.width = img.naturalWidth || img.width;
                canvas.height = img.naturalHeight || img.height;
                const ctx = canvas.getContext('2d');
                if (!ctx) {
                    showToast("Nem sikerült a canvas context.", "error");
                    return;
                }
                ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

                const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
                const data = imageData.data;
                const imgW = canvas.width;
                const imgH = canvas.height;

                // ── Karakter szín módosító függvény ──
                const applyCharColorMods = (rIn: number, gIn: number, bIn: number): [number, number, number] => {
                    let r = rIn, g = gIn, b = bIn;
                    if (options.invertColors) { r = 255 - r; g = 255 - g; b = 255 - b; }
                    if (options.contrast !== 100) {
                        const factor = (259 * (options.contrast + 255)) / (255 * (259 - options.contrast));
                        r = factor * (r - 128) + 128;
                        g = factor * (g - 128) + 128;
                        b = factor * (b - 128) + 128;
                    }
                    if (options.saturation !== 100) {
                        const gray = 0.2989 * r + 0.5870 * g + 0.1140 * b;
                        r = gray + (r - gray) * (options.saturation / 100);
                        g = gray + (g - gray) * (options.saturation / 100);
                        b = gray + (b - gray) * (options.saturation / 100);
                    }
                    r = r * (options.colorIntensity / 100);
                    g = g * (options.colorIntensity / 100);
                    b = b * (options.colorIntensity / 100);
                    r = Math.max(0, Math.min(255, Math.round(r)));
                    g = Math.max(0, Math.min(255, Math.round(g)));
                    b = Math.max(0, Math.min(255, Math.round(b)));
                    return [r, g, b];
                };

                // ── Háttérszín módosító függvény ──
                const applyBgColorMods = (rIn: number, gIn: number, bIn: number): [number, number, number] => {
                    let r = rIn * (options.backgroundIntensity / 100);
                    let g = gIn * (options.backgroundIntensity / 100);
                    let b = bIn * (options.backgroundIntensity / 100);
                    r = Math.max(0, Math.min(255, Math.round(r)));
                    g = Math.max(0, Math.min(255, Math.round(g)));
                    b = Math.max(0, Math.min(255, Math.round(b)));
                    return [r, g, b];
                };


                // ═════ 1. LÉPÉS: A kijelölt szöveg klónozása és rejtett div-be helyezése ═════
                // A cloneContents() egy DocumentFragment-et ad vissza az összes
                // kijelölt tartalommal. Ez független a szerkesztő DOM-jától, így
                // a mérés nem befolyásolja a szerkesztőt.
                const fragment = range.cloneContents();
                const wrapper = document.createElement('div');
                wrapper.appendChild(fragment);
                const clonedHtml = wrapper.innerHTML;

                // Szerkesztő stílusának kinyerése
                const edStyle = window.getComputedStyle(contentRef.current);
                const edWidth = contentRef.current.clientWidth - parseFloat(edStyle.paddingLeft || '0') - parseFloat(edStyle.paddingRight || '0');

                // Rejtett div a méréshez — a document.body-ba tesszük, hogy a
                // mérés pontos legyen. A szerkesztő stílusát használjuk, így a
                // szöveg tördelése megegyezik a szerkesztővel.
                // ── HIBA JAVÍTÁS (2026-10-12, "Preview és szerkesztő tördelése eltér") ──
                // edWidth már a BELSŐ szélesség (clientWidth - paddingLeft - paddingRight).
                // NEM szabad padding-ot hozzáadni, mert a boxSizing: border-box miatt
                // a padding levonódik a width-ből, és a tényleges szélesség sokkal
                // kisebb lesz, mint a szerkesztőben. Ez volt a fő oka, hogy a preview
                // és a szerkesztő tördelése nem egyezett!
                const measureDiv = document.createElement('div');
                measureDiv.style.position = 'absolute';
                measureDiv.style.left = '-9999px';
                measureDiv.style.top = '0';
                measureDiv.style.visibility = 'hidden';
                measureDiv.style.font = edStyle.font;
                measureDiv.style.width = edWidth + 'px';
                measureDiv.style.paddingLeft = '0px';
                measureDiv.style.paddingRight = '0px';
                measureDiv.style.lineHeight = edStyle.lineHeight;
                measureDiv.style.boxSizing = 'content-box';
                measureDiv.style.whiteSpace = 'normal';
                measureDiv.style.wordWrap = 'break-word';
                measureDiv.style.overflowWrap = 'break-word';
                measureDiv.innerHTML = clonedHtml;
                document.body.appendChild(measureDiv);

                // ═════ 2. LÉPÉS: Karakterek span-be csomagolása (szín nélkül) ═════
                // HIBA JAVÍTÁS (2026-10-12, "Hézagok megváltoznak színezéskor"):
                // KORÁBBAN: a karakterek pozícióját a text node-okon mértük, utána
                // csomagoltuk span-ekbe. De a span-be csomagolás megváltoztatja a
                // hézagokat. MOSTANTÓL: először span-ekbe csomagoljuk (szín nélkül),
                // UTÁNA mérjük a pozíciójukat.
                // A szóközöket NEM cseréljük &nbsp;-re — sima szóközként hagyjuk.
                const containerRect0 = measureDiv.getBoundingClientRect();
                if (containerRect0.height === 0) {
                    measureDiv.remove();
                    showToast("Nem sikerült mérni a szöveg magasságát.", "error");
                    return;
                }

                // 2a. Text node-ok kigyűjtése
                const textNodeData: { node: Text; text: string }[] = [];
                const walker0 = document.createTreeWalker(measureDiv, NodeFilter.SHOW_TEXT);
                let tn: Node | null;
                while (tn = walker0.nextNode()) {
                    const t = tn.textContent || '';
                    if (t) textNodeData.push({ node: tn as Text, text: t });
                }

                // 2b. Karakterek span-ekbe csomagolása (fordított sorrendben)
                interface CharInfo {
                    span: HTMLSpanElement;
                    char: string;
                    isSpace: boolean;
                }
                const charInfos: CharInfo[] = [];

                for (let ni = textNodeData.length - 1; ni >= 0; ni--) {
                    const { node: textNode, text } = textNodeData[ni];
                    for (let i = text.length - 1; i >= 0; i--) {
                        const ch = text[i];
                        const isSpace = /\s/.test(ch);
                        const span = document.createElement('span');
                        span.style.display = 'inline';
                        span.textContent = ch;
                        try {
                            const range = document.createRange();
                            range.setStart(textNode, i);
                            range.setEnd(textNode, i + 1);
                            range.deleteContents();
                            range.insertNode(span);
                        } catch (e) { /* ignore */ }
                        charInfos.unshift({ span, char: ch, isSpace });
                    }
                }

                if (charInfos.length === 0) {
                    measureDiv.remove();
                    showToast("Nem sikerült mérni a karakterek pozícióját.", "error");
                    return;
                }

                // ═════ 3. LÉPÉS: Span-ek pozíciójának mérése ═════
                interface CharPos {
                    char: string;
                    xPercent: number;
                    yPercent: number;
                    lineTop: number;
                    lineBottom: number;
                    isSpace: boolean;
                    spanIdx: number;
                }
                const charPositions: CharPos[] = [];
                const containerRect = measureDiv.getBoundingClientRect();
                const containerTop = containerRect.top;
                const containerLeft = containerRect.left;
                const containerWidth = containerRect.width;
                const containerHeight = containerRect.height;

                charInfos.forEach((ci, idx) => {
                    const rect = ci.span.getBoundingClientRect();
                    if (rect.width === 0 && rect.height === 0) return;
                    const xPercent = (rect.left - containerLeft) / containerWidth;
                    const yPercent = (rect.top - containerTop) / containerHeight;
                    const lineTop = yPercent;
                    const lineBottom = (rect.bottom - containerTop) / containerHeight;
                    charPositions.push({
                        char: ci.char,
                        xPercent: Math.max(0, Math.min(1, xPercent)),
                        yPercent: Math.max(0, Math.min(1, yPercent)),
                        lineTop: Math.max(0, Math.min(1, lineTop)),
                        lineBottom: Math.max(0, Math.min(1, lineBottom)),
                        isSpace: ci.isSpace,
                        spanIdx: idx,
                    });
                });

                if (charPositions.length === 0) {
                    measureDiv.remove();
                    showToast("Nem sikerült mérni a karakterek pozícióját.", "error");
                    return;
                }

                // ═════ 4. LÉPÉS: Sorok azonosítása ═════
                interface LineInfo {
                    lineTop: number;
                    lineBottom: number;
                    minX: number;
                    maxX: number;
                    chars: CharPos[];
                }
                const lines: LineInfo[] = [];
                let currentLine: LineInfo | null = null;
                const lineThreshold = 0.02;
                charPositions.forEach(cp => {
                    if (!currentLine || Math.abs(cp.lineTop - currentLine.lineTop) > lineThreshold) {
                        currentLine = {
                            lineTop: cp.lineTop,
                            lineBottom: cp.lineBottom,
                            minX: cp.xPercent,
                            maxX: cp.xPercent,
                            chars: [cp],
                        };
                        lines.push(currentLine);
                    } else {
                        currentLine.chars.push(cp);
                        currentLine.minX = Math.min(currentLine.minX, cp.xPercent);
                        currentLine.maxX = Math.max(currentLine.maxX, cp.xPercent);
                        currentLine.lineBottom = Math.max(currentLine.lineBottom, cp.lineBottom);
                    }
                });

                if (lines.length === 0) {
                    measureDiv.remove();
                    showToast("Nem sikerült azonosítani a sorokat.", "error");
                    return;
                }
                const firstLineTop = lines[0].lineTop;
                const lastLineBottom = lines[lines.length - 1].lineBottom;
                const totalTextHeight = lastLineBottom - firstLineTop;
                if (totalTextHeight <= 0) {
                    measureDiv.remove();
                    showToast("Nem sikerült mérni a szöveg magasságát.", "error");
                    return;
                }

                // ═════ 5. LÉPÉS: Színek kinyerése és alkalmazása a span-ekre ═════
                const sampleAt = (xPercent: number, yPercent: number, isBackground: boolean): string | null => {
                    if (isBackground && !options.colorizeBackground) return null;
                    const x = Math.min(imgW - 1, Math.max(0, Math.floor(xPercent * imgW)));
                    const y = Math.min(imgH - 1, Math.max(0, Math.floor(yPercent * imgH)));
                    let r: number, g: number, b: number;
                    if (isBackground) {
                        let rs = 0, gs = 0, bs = 0, count = 0;
                        const radius = 2;
                        for (let dy = -radius; dy <= radius; dy++) {
                            for (let dx = -radius; dx <= radius; dx++) {
                                const px = Math.min(imgW - 1, Math.max(0, x + dx));
                                const py = Math.min(imgH - 1, Math.max(0, y + dy));
                                const idx = (py * imgW + px) * 4;
                                rs += data[idx]; gs += data[idx + 1]; bs += data[idx + 2];
                                count++;
                            }
                        }
                        r = rs / count;
                        g = gs / count;
                        b = bs / count;
                        const [mr, mg, mb] = applyBgColorMods(r, g, b);
                        return `rgb(${mr},${mg},${mb})`;
                    } else {
                        const idx = (y * imgW + x) * 4;
                        r = data[idx];
                        g = data[idx + 1];
                        b = data[idx + 2];
                        const [mr, mg, mb] = applyCharColorMods(r, g, b);
                        return `rgb(${mr},${mg},${mb})`;
                    }
                };

                const sampleColorByPosition = (xPercent: number, yPercent: number, isBackground: boolean): string | null => {
                    if (isBackground && !options.colorizeBackground) return null;
                    let xP = xPercent;
                    let yP = yPercent;
                    if (options.samplingMethod === 'grid') {
                        const charCount = text.length;
                        const gridCols = Math.max(1, Math.ceil(Math.sqrt(charCount * (imgW / imgH))));
                        const gridRows = Math.max(1, Math.ceil(charCount / gridCols));
                        const cellW = 1 / gridCols;
                        const cellH = 1 / gridRows;
                        const col = Math.min(gridCols - 1, Math.floor(xP / cellW));
                        const row = Math.min(gridRows - 1, Math.floor(yP / cellH));
                        xP = (col + 0.5) * cellW;
                        yP = (row + 0.5) * cellH;
                    } else if (options.samplingMethod === 'flow') {
                        yP = yP + 0.4 * Math.sin(xP * Math.PI * 4);
                        yP = Math.max(0, Math.min(1, yP));
                    }
                    return sampleAt(xP, yP, isBackground);
                };

                // Színek alkalmazása a span-ekre
                lines.forEach(line => {
                    const lineYPct = (line.lineTop - firstLineTop) / totalTextHeight;
                    const lineHeightPct = (line.lineBottom - line.lineTop) / totalTextHeight;
                    const lineMinX = line.minX;
                    const lineMaxX = line.maxX;
                    const lineWidth = lineMaxX - lineMinX;
                    line.chars.forEach(cp => {
                        const charXInLine = lineWidth > 0 ? (cp.xPercent - lineMinX) / lineWidth : 0.5;
                        const charYPct = lineYPct + lineHeightPct / 2;
                        const span = charInfos[cp.spanIdx].span;
                        // Ha backgroundOnly be van kapcsolva, CSAK a háttérszínt
                        // állítjuk be — a karakter eredeti színe megmarad.
                        if (!options.backgroundOnly) {
                            const color = sampleColorByPosition(charXInLine, charYPct, false) || 'rgb(0,0,0)';
                            span.style.color = color;
                        }
                        const bgColor = sampleColorByPosition(charXInLine, charYPct, true);
                        if (bgColor) {
                            span.style.backgroundColor = bgColor;
                        }
                    });
                });

                // ═════ 6. LÉPÉS: A színezett HTML kinyerése és visszahelyezése a szerkesztőbe ═════
                // ═════ 6. LÉPÉS: A színezett HTML kinyerése és visszahelyezése a szerkesztőbe ═════
                const colorizedHtml = measureDiv.innerHTML;
                measureDiv.remove();

                // A szerkesztőben a kijelölt tartalmat kicseréljük a színezett HTML-re
                range.deleteContents();
                const colorizedFragment = document.createRange().createContextualFragment(colorizedHtml);
                range.insertNode(colorizedFragment);

                // ═════ 7. LÉPÉS: Frissítés és history push ═════
                handleInput();
                triggerLayout();

                // Kijelölés visszaállítása
                setTimeout(() => {
                    if (contentRef.current) {
                        try { contentRef.current.focus(); } catch (e) { /* ignore */ }
                    }
                    restoreSelectionFromOffsets(savedStartOffset, savedEndOffset);
                }, 50);

                showToast(`Sikeresen színezve ${charPositions.length} karakter.`, "success");
            } catch (e) {
                console.error('Színezés hiba:', e);
                showToast("Hiba történt a színezés során: " + (e as Error).message, "error");
            }
        };
        img.onerror = () => {
            showToast("Nem sikerült betölteni a képet a színezéshez.", "error");
        };
        img.src = options.sourceImage;
    };

    // ════════════════════════════════════════════════════════════════════════════
    // Több fájl importálásának megerősítése — összefűzi a fájlokat a
    // kiválasztott sorrendben, és alkalmazza a kiválasztott fájl formázását.
    // A logika kiemelve a services/multiImportService.ts fájlba.
    // ════════════════════════════════════════════════════════════════════════════
    const handleMultiImportConfirm = async (sortedFiles: File[], formatIndex: number, keepFormats: boolean) => {
        setShowMultiImportModal(false);
        if (sortedFiles.length === 0) return;
        showToast(`${sortedFiles.length} fájl importálása...`, 'info');

        try {
            const result = await mergeMultipleFiles(sortedFiles, formatIndex, keepFormats);
            updateProject({
                ...project,
                content: result.content,
                title: result.title,
                author: result.author,
                bookSettings: result.bookSettings || project.bookSettings,
                lastModified: Date.now(),
                isProofread: false,
            });
            fullContentReset(result.content);
            showToast(`${sortedFiles.length} fájl sikeresen importálva és összefűzve.`, 'success');
        } catch (err: any) {
            showToast('Importálási hiba: ' + (err?.message || 'ismeretlen'), 'error');
        }
    };

    // Egyszerű színező mód: a kijelölt szöveget a kiválasztott színnel festi.
    // Ha paintAll = true, az egész kijelölést egy színnel festi.
    // Ha paintAll = false, a brushSize-nek megfelelően karakterenként fest.
    // ═════ Egyszerű színezés: két szín (karakter + háttér) a kijelölt szövegre ═════
    const applySimpleColorize = (options: SimpleColorizeOptions) => {
        if (!contentRef.current) return;
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0 || sel.isCollapsed) {
            showToast("Nincs kijelölt szöveg!", "error");
            return;
        }

        const range = sel.getRangeAt(0);
        const text = range.toString();
        if (!text) {
            showToast("A kijelölt szöveg üres!", "error");
            return;
        }

        // JAVÍTÁS (HIBA 2): Mentsük el a kijelölés offset-jeit a színezés ELŐTT.
        const savedStartOffset = (() => {
            const off = computeSelectionOffsets();
            return off ? off.start : 0;
        })();
        const savedEndOffset = (() => {
            const off = computeSelectionOffsets();
            return off ? off.end : 0;
        })();

        try {
            // Egy span-be csomagoljuk az egész kijelölést
            const span = document.createElement('span');
            span.style.color = options.characterColor;
            span.style.display = 'inline';
            // JAVÍTÁS (HIBA 5): line-height és vertical-align öröklés,
            // hogy a span ne okozzon sormagasság változást.
            span.style.lineHeight = 'inherit';
            span.style.verticalAlign = 'baseline';
            if (options.applyBackground) {
                span.style.backgroundColor = options.backgroundColor;
            }
            try {
                range.surroundContents(span);
            } catch (e) {
                // Ha surroundContents hibát dob, fallback
                const fragment = range.extractContents();
                span.appendChild(fragment);
                range.insertNode(span);
            }
            span.parentNode?.normalize();

            isProgrammaticUpdate.current = true;
            handleInput();
            isProgrammaticUpdate.current = false;
            triggerLayout();

            // JAVÍTÁS (HIBA 2): A színezés után állítsuk vissza a kijelölést.
            setTimeout(() => {
                if (contentRef.current) {
                    try { contentRef.current.focus(); } catch (e) { /* ignore */ }
                }
                restoreSelectionFromOffsets(savedStartOffset, savedEndOffset);
            }, 50);

            showToast("Sikeresen színezve a kijelölt szöveg.", "success");
        } catch (e) {
            console.error('Egyszerű színezés hiba:', e);
            showToast("Hiba történt a színezés során: " + (e as Error).message, "error");
        }
    };

    // ═════ Paint mód (nincs kijelölés): egérrel színezés ═════
    // Engedélyezi a paint módot — a felhasználó egér kattintásokkal színezheti a szöveget
    // Bal egérgomb = karakter szín, Jobb egérgomb = háttér szín
    const enablePaintMode = (options: PaintModeOptions) => {
        if (!contentRef.current) return;
        paintModeRef.current.options = options;

        // HIBA JAVÍTÁS (2026-10-09, Festőmód — dupla handler regisztráció):
        // KORÁBBAN: az `enablePaintMode` MINDEN hívásnál ÚJRA regisztrálta a
        // mousedown/mousemove/mouseup/contextmenu handlereket. A ColorizeModal
        // useEffect-e (leftClickColor/rightClickColor változásakor) újra hívta
        // → N×dupla handler halmozódott fel → memóriaszivárgás + N×művelet/kattintás.
        //
        // MOSTANTÓL: ha a handlereket MÁR regisztráltuk (paintModeRef.current
        // .handlersRegistered === true), CSAK az opciókat frissítjük, nem
        // regisztrálunk új handlereket. A `updatePaintModeOptions` elkülönült
        // a handler-regisztrációtól.
        if ((paintModeRef.current as any).handlersRegistered) {
            // Már regisztrálva — csak az opciókat frissítjük.
            return;
        }

        // JAVÍTÁS: Tiltsuk le a kijelölést a szerkesztőn, hogy a bal gombbal
        // színezés lehessen a kijelölés helyett.
        contentRef.current.style.userSelect = 'none';
        contentRef.current.style.webkitUserSelect = 'none';
        contentRef.current.style.cursor = 'crosshair';

        // A contextmenu eseményt a document szinten blokkoljuk (böngésző menü ellen)
        const handleContextMenu = (e: MouseEvent) => {
            if (paintModeRef.current.options) {
                e.preventDefault();
                e.stopPropagation();
                return false;
            }
        };

        // Segédfüggvény: egy karakter színezése a kattintás pozíciójánál
        const colorizeCharAtPoint = (clientX: number, clientY: number, isLeftButton: boolean, isRightButton: boolean) => {
            const opts = paintModeRef.current.options;
            if (!opts || !contentRef.current) return;

            // KRITIKUS: Minden hívásnál állítsuk be — nem csak a mousedown-nál!
            // A mousemove is ezt hívja, és nélküle a MutationObserver triggerLayout()-ot hív.
            isProgrammaticUpdate.current = true;

            const range = document.caretRangeFromPoint(clientX, clientY);
            if (!range) return;

            const textNode = range.startContainer;
            if (textNode.nodeType !== Node.TEXT_NODE) return;
            if (!contentRef.current.contains(textNode)) return;

            const text = textNode.textContent;
            if (!text) return;

            const offset = range.startOffset;
            if (offset < 0 || offset >= text.length) return;

            const char = text[offset];
            if (!char || char === '\n') return;
            // Space karakter is színezhető!

            // HIBA JAVÍTÁS (2026-10-09, Festőmód — újraszínezés tiltva):
            // KORÁBBAN: ha a karakter már egy span-ben volt, és annak volt
            // `style.color`-a, a függvény `return`-ölt → a felhasználó NEM
            // tudta újraszínezni a már színezett szöveget.
            //
            // MOSTANTÓL: ha a karakter már színezett span-ben van:
            //  - Ha UGYANAZT a színt kapja → skip (nincs változás, felesleges DOM írás)
            //  - Ha MÁS színt kap → FELÜLÍRJUK a meglévő színt (újraszínezés)
            const parent = textNode.parentNode;
            if (!parent) return;
            if (parent.nodeType === Node.ELEMENT_NODE) {
                const parentEl = parent as HTMLElement;
                if (parentEl.tagName === 'SPAN') {
                    // Ugyanaz a szín → skip (optimization)
                    if (isLeftButton && parentEl.style.color === opts.leftClickColor) return;
                    if (isRightButton && opts.applyBackground && parentEl.style.backgroundColor === opts.rightClickColor) return;
                    // KÜLÖNBÖZŐ szín → felülírjuk (újraszínezés engedélyezve)
                }
            }

            // Ha a karakter már egy egykarakteres span-ben van, egyszerűen
            // frissítjük a színét — nem hozunk létre új span-t!
            if (parent.nodeType === Node.ELEMENT_NODE) {
                const parentEl = parent as HTMLElement;
                if (parentEl.tagName === 'SPAN' && parentEl.textContent === (char === ' ' ? '\u00a0' : char)) {
                    // HIBA JAVÍTÁS (2026-10-09): a `!parentEl.style.color`
                    // feltétel ELTÁVOLÍTVA — mostantól MINDIG felülírjuk a színt,
                    // így az újraszínezés működik.
                    if (isLeftButton) {
                        parentEl.style.color = opts.leftClickColor;
                    } else if (isRightButton && opts.applyBackground) {
                        parentEl.style.backgroundColor = opts.rightClickColor;
                    }
                    return;
                }
            }

            // Létrehozunk egy új span-t a karakter köré
            const charSpan = document.createElement('span');
            charSpan.style.display = 'inline';
            charSpan.style.lineHeight = 'inherit';
            charSpan.style.verticalAlign = 'baseline';
            charSpan.style.pointerEvents = 'none';

            if (isLeftButton) {
                charSpan.style.color = opts.leftClickColor;
            } else if (isRightButton && opts.applyBackground) {
                charSpan.style.backgroundColor = opts.rightClickColor;
            } else {
                return;
            }
            // Space karakterhez &nbsp;-et használunk, hogy a span ne collapsoljon
            charSpan.textContent = char === ' ' ? '\u00a0' : char;

            // Szétdaraboljuk a szövegcsomópontot: [előtte][karakter][utána]
            const beforeText = text.substring(0, offset);
            const afterText = text.substring(offset + 1);

            const fragment = document.createDocumentFragment();
            if (beforeText) fragment.appendChild(document.createTextNode(beforeText));
            fragment.appendChild(charSpan);
            if (afterText) fragment.appendChild(document.createTextNode(afterText));

            parent.replaceChild(fragment, textNode);
        };

        // mousedown — egy karakter színezése + preventDefault a kijelölés ellen
        const handleMouseDown = (e: MouseEvent) => {
            const opts = paintModeRef.current.options;
            if (!opts) return;
            if (!contentRef.current) return;

            const target = e.target as HTMLElement;
            if (!contentRef.current.contains(target)) return;

            e.preventDefault();
            e.stopPropagation();

            const isLeftButton = e.button === 0;
            const isRightButton = e.button === 2;
            if (!isLeftButton && !isRightButton) return;

            if (isRightButton) {
                const blockContextMenu = (ev: Event) => {
                    ev.preventDefault();
                    ev.stopPropagation();
                    document.removeEventListener('contextmenu', blockContextMenu, true);
                };
                document.addEventListener('contextmenu', blockContextMenu, true);
            }

            // KRITIKUS: isProgrammaticUpdate = true, hogy a MutationObserver
            // NE hívja a triggerLayout()-ot minden karakter színezése után!
            // Ez a vibrálás fő oka volt.
            isProgrammaticUpdate.current = true;
            colorizeCharAtPoint(e.clientX, e.clientY, isLeftButton, isRightButton);
        };

        // mousemove — requestAnimationFrame throttlinggal
        // hogy minden karaktert elkapjon (nem marad ki egyet sem)
        let rafId: number | null = null;
        let lastEvent: MouseEvent | null = null;

        const paintFromEvent = () => {
            rafId = null;
            if (!lastEvent) return;

            const opts = paintModeRef.current.options;
            if (!opts) return;

            // buttons bitmask: 1 = bal, 2 = jobb
            const isLeftDown = (lastEvent.buttons & 1) !== 0;
            const isRightDown = (lastEvent.buttons & 2) !== 0;
            if (!isLeftDown && !isRightDown) return;

            // JAVÍTÁS: NINCS lastPaintedChar ellenőrzés — az okozza a kihagyásokat.
            colorizeCharAtPoint(lastEvent.clientX, lastEvent.clientY, isLeftDown, isRightDown);
        };

        const handleMouseMove = (e: MouseEvent) => {
            const opts = paintModeRef.current.options;
            if (!opts) return;
            if (e.buttons === 0) return;
            if (!contentRef.current) return;

            const target = e.target as HTMLElement;
            if (!contentRef.current.contains(target)) return;

            // preventDefault a kijelölés ellen
            e.preventDefault();

            lastEvent = e;
            // requestAnimationFrame — max 60fps, de minden karaktert elkap
            if (rafId === null) {
                rafId = requestAnimationFrame(paintFromEvent);
            }
        };

        // mouseup — csak itt állítjuk vissza az isProgrammaticUpdate-et
        const handleMouseUp = (e: MouseEvent) => {
            if (rafId !== null) {
                cancelAnimationFrame(rafId);
                rafId = null;
            }
            // handleInput a projekt state frissítéséhez
            handleInput();
            // HIBA JAVÍTÁS (2026-10-09, Festőmód — szöveg vibrálás festéskor):
            // KORÁBBAN: `triggerLayout()` hívás történt (300ms, majd 600ms múlva),
            // ami `executeLayout`-ot futtat — a teljes DOM újraoldalazása, margók,
            // oldaltörések újraszámítása. Ez okozta a "szöveg vibrálás" festéskor.
            //
            // MOSTANTÓL: a `triggerLayout` hívást ELTÁVOLÍTOTTUK a handleMouseUp-ból.
            // A `isProgrammaticUpdate` visszaállítása KÉSLELTETVE (800ms), hogy
            // a MutationObserver ne triggereljen feleslegesen. A layout frissítés
            // majd a következő normál eseménynél (pl. gépelés, kilépés) megtörténik.
            setTimeout(() => {
                if (!paintModeRef.current.options) return;
                isProgrammaticUpdate.current = false;
                // NINCS triggerLayout() — ez okozta a vibrálást!
            }, 800);
        };

        // Eltároljuk az eseménykezelőket
        (paintModeRef.current as any).handleMouseDown = handleMouseDown;
        (paintModeRef.current as any).handleMouseMove = handleMouseMove;
        (paintModeRef.current as any).handleMouseUp = handleMouseUp;
        (paintModeRef.current as any).handleContextMenu = handleContextMenu;

        // Eseménykezelők regisztrálása
        document.addEventListener('contextmenu', handleContextMenu, true);
        contentRef.current.addEventListener('mousedown', handleMouseDown);
        contentRef.current.addEventListener('mousemove', handleMouseMove);
        document.addEventListener('mouseup', handleMouseUp);
        // HIBA JAVÍTÁS (2026-10-09): jelöljük, hogy a handlereket regisztráltuk,
        // így a következő `enablePaintMode` hívás (opció-frissítés) NEM regisztrál
        // újra dupla handlereket.
        (paintModeRef.current as any).handlersRegistered = true;

        showToast("Színező mód bekapcsolva! Kattints vagy húzd az egeret a színezéshez.", "info");
    };

    // Kikapcsolja a paint módot
    const disablePaintMode = () => {
        const ref = paintModeRef.current as any;

        // Visszaállítjuk a szerkesztő stílusát
        if (contentRef.current) {
            contentRef.current.style.userSelect = '';
            contentRef.current.style.webkitUserSelect = '';
            contentRef.current.style.cursor = '';
        }

        if (ref.handleContextMenu) {
            document.removeEventListener('contextmenu', ref.handleContextMenu, true);
            delete ref.handleContextMenu;
        }
        if (contentRef.current) {
            if (ref.handleMouseDown) {
                contentRef.current.removeEventListener('mousedown', ref.handleMouseDown);
                delete ref.handleMouseDown;
            }
            if (ref.handleMouseMove) {
                contentRef.current.removeEventListener('mousemove', ref.handleMouseMove);
                delete ref.handleMouseMove;
            }
        }
        if (ref.handleMouseUp) {
            document.removeEventListener('mouseup', ref.handleMouseUp);
            delete ref.handleMouseUp;
        }
        // HIBA JAVÍTÁS (2026-10-09): töröljük a handlersRegistered flag-et,
        // így a következő `enablePaintMode` újra regisztrálhat handlereket.
        delete (paintModeRef.current as any).handlersRegistered;
        paintModeRef.current.options = null;
        // HIBA JAVÍTÁS (2026-10-09, Festőmód — szöveg vibrálás):
        // A `triggerLayout` ELTÁVOLÍTVA a handleMouseUp-ból (az okozta a
        // vibrálást). MOST, hogy a paint mód KIKAPCSOL, lefuttatjuk a layout
        // frissítést — ez már nem zavaró, mert a felhasználó befejezte a festést.
        isProgrammaticUpdate.current = false;
        try { triggerLayout(); } catch {}
    };

    const handleRefreshModels = async () => {
        setRefreshingModels(true);
        try { await refreshAvailableModels(); showToast("Modell lista frissítve.", "success"); }
        catch (e) { showToast("Hiba a frissítéskor.", "error"); }
        finally { setRefreshingModels(false); }
    };

    const handleAIAction = (mode: any, requestedSettings: AIEditSettings, resumeState?: any) => {
        // A toolbarról megnyitott AI-beállító ablak elveszi a fókuszt a
        // szerkesztőtől. A toolbar megnyitásakor mentett kijelölést most
        // visszaállítjuk, hogy a hook még az AI indítása előtt kiolvashassa.
        restoreSelection();
        setAiConfigMode(null);
        // HIBA JAVÍTÁS (2026-10-04): Korábban az activeModelId-t használtuk,
        // amikor a forcedModel='auto' volt. De a felhasználó a textModel-t
        // látja a főmodell panelen — ha az activeModelId elavult vagy másik
        // modellre mutat, "nem azzal dolgozott, amit a panel mutat".
        // MOSTANTÓL: a forcedModel='auto' esetén a textModel-t (vagy
        // defaultTextModel-t) használjuk, ami a főmodell panelen látható.
        const mainTextModel = providerSettings?.textModel
            || providerSettings?.defaultTextModel
            || 'auto';
        // A feladatmodell forrása ugyanaz legyen, mint amit a modellválasztó mutat.
        // A korábban localStorage-be mentett aiSettings.forcedModel elavulhatott,
        // ezért nem írhatja felül csendben a Beállítások aktuális feladatmodelljét.
        // A projektben külön kiválasztott modell továbbra is elsőbbséget élvez.
        const modelRoute = resolveEditorTaskModel({
            mode,
            projectModel: project.aiModels?.[mode],
            providerSettings
        });
        const effectiveModel = modelRoute.modelId === 'auto' ? (mainTextModel || 'auto') : modelRoute.modelId;
        const effectiveSettings: AIEditSettings = {
            ...requestedSettings,
            // AI formatting takes ownership of paragraph/dialogue typography. Keep the
            // user's saved preferences intact, but do not pass conflicting legacy rules.
            ...(mode === 'format' ? {
                autoHyphenate: false,
                dialogueIndent: false,
                keepEmptyLines: false,
                autoParagraphs: false,
                insertEmptyLines: false,
                removeEmptyLines: false
            } : {}),
            // Each AI assistant receives only its own additional instruction.
            customInstruction: requestedSettings.customInstructionsByMode?.[mode as 'fix' | 'expand' | 'continue' | 'proofread' | 'format'] || '',
            // Page geometry remains application-owned, including the intentional blank first page.
            blankFirstPage: !!(config.blankFirstPage || project.bookSettings?.blankFirstPage),
            forcedModel: effectiveModel
        };
        logger.info(`[MODEL ROUTE] Feladat: ${mode} | Modell: ${effectiveModel} | Forrás: ${modelRoute.source}.`, 'TextEditor');
        executeAIAction(mode, effectiveSettings, resumeState);
    };

    // ─── C1 (2026-11-08): HELYI (AI-NÉLKÜLI) GYORSFORMÁZÁS ─────────────
    // A Kiro lib/ai-actions.ts mintája: determinisztikus formázás AI-hívás
    // nélkül — azonnal, ingyen, offline. A publikáció típusa szerint választ
    // formázót (forgatókönyv → Hollywoodi szabvány, önéletrajz → szekciók,
    // egyéb → markdown/címsor/lista szabályok).
    const handleLocalFormat = useCallback(() => {
        if (!contentRef.current || !updateProject) return;
        const text = contentRef.current.innerText || '';
        if (!text.trim()) {
            showToast("Nincs formázandó szöveg a szerkesztőben!", "error");
            return;
        }
        if (!window.confirm(LOCAL_FORMAT_CONFIRMATION)) {
            return;
        }
        try {
            const html = localFormat(text, config);
            updateProject({ ...project, content: html });
            const pubType = config.publicationType === 'SCREENPLAY' ? 'forgatókönyv' : config.publicationType === 'CV_RESUME' ? 'önéletrajz' : 'általános';
            showToast(`Gyors formázás kész (${pubType} szabályok, 0 API-hívás).`, "success");
            setTimeout(() => triggerLayout(true), 150);
        } catch (e: any) {
            logger.error(`Gyors formázás hiba: ${e?.message || e}`, "Editor");
            showToast("Hiba a gyors formázás során: " + (e?.message || 'ismeretlen hiba'), "error");
        }
    }, [project, updateProject, config, showToast, triggerLayout]);

    const insertImageAtCursor = (url: string) => {
        const marker = contentRef.current?.querySelector('#selection-marker');
        if (marker) {
            const img = document.createElement('img');
            img.src = url; img.style.maxWidth = '100%'; img.style.display = 'block'; img.style.margin = '1em auto';
            marker.replaceWith(img);
        } else {
            // JAVÍTÁS (HIBA 3): A kép beillesztése a kurzor helyére.
            // A probléma az volt, hogy amikor a fájl input gombra kattintott a
            // felhasználó, a szerkesztő elvesztette a fókuszt és a kijelölést.
            // A restoreSelection() sem mindig tudta visszaállítani, mert a
            // contentEditable nem volt fókuszálva.
            // Megoldás: (1) fókuszáljuk a contentEditable-t, (2) visszaállítjuk
            // a kijelölést a mentett range-ből, (3) ha a savedRange.current még
            // valid, kényszerítjük a selection-t a savedRange.current-re.

            // (1) Fókuszáljuk a szerkesztőt
            if (contentRef.current) {
                try { contentRef.current.focus(); } catch (e) { /* ignore */ }
            }

            // (2) Próbáljuk visszaállítani a kijelölést
            restoreSelection();

            // (3) Ha a selection nincs a contentEditable-ben, de a savedRange.current valid,
            // kényszerítjük a savedRange.current használatát
            const sel = window.getSelection();
            let inserted = false;

            if (sel && contentRef.current) {
                if (!sel.rangeCount || !contentRef.current.contains(sel.anchorNode)) {
                    if (savedRange.current) {
                        try {
                            const sc = savedRange.current.startContainer;
                            const ec = savedRange.current.endContainer;
                            const valid = (contentRef.current === sc || contentRef.current.contains(sc))
                                       && (contentRef.current === ec || contentRef.current.contains(ec))
                                       && sc.isConnected && ec.isConnected;
                            if (valid) {
                                sel.removeAllRanges();
                                sel.addRange(savedRange.current.cloneRange());
                            }
                        } catch (e) { /* ignore */ }
                    }
                }

                // Most próbáljunk meg beszúrni az img-t a kurzor helyére
                if (sel.rangeCount > 0 && contentRef.current.contains(sel.anchorNode)) {
                    const range = sel.getRangeAt(0);
                    range.deleteContents();
                    const img = document.createElement('img');
                    img.src = url;
                    img.referrerPolicy = 'no-referrer';
                    img.style.maxWidth = '100%';
                    img.style.display = 'block';
                    img.style.margin = '1em auto';
                    range.insertNode(img);
                    range.setStartAfter(img);
                    range.collapse(true);
                    sel.removeAllRanges();
                    sel.addRange(range);
                    inserted = true;
                }
            }

            // Fallback: execCommand insertHTML
            if (!inserted) {
                const imgHtml = `<img src="${url}" referrerpolicy="no-referrer" style="max-width: 100%; display: block; margin: 1em auto;">`;
                try {
                    inserted = document.execCommand('insertHTML', false, imgHtml);
                } catch (e) {
                    inserted = false;
                }
            }

            // Végső fallback: a szerkesztő végére
            if (!inserted && contentRef.current) {
                const img = document.createElement('img');
                img.src = url;
                img.style.maxWidth = '100%';
                img.style.display = 'block';
                img.style.margin = '1em auto';
                contentRef.current.appendChild(img);
            }
        }
        handleInput(); setTimeout(() => triggerLayout(), 50); setShowImageModal(false);
    };

    // 10b. Generate Table of Contents
    const handleGenerateTOC = useCallback((placement: 'start' | 'end', tocStyle: 'classic' | 'modern' | 'simple', tocFontFamily?: string, tocFontSize?: number, tocAlignment?: 'left' | 'center' | 'right', tocNewPage?: boolean, tocShowInfo?: boolean, tocInfoPlacement?: 'top' | 'bottom', tocSmartDetect?: boolean) => {
        if (!contentRef.current || !updateProject) return;

        logger.info("Intelligens tartalomjegyzék generálása...", "TextEditor");

        // INTELLIGENS FEJEZET ÉS ALCÍM KERESÉS a valódi DOM-ban
        let headings = Array.from(contentRef.current.querySelectorAll('h1, h2, h3, h4, h5, h6')) as HTMLElement[];

        // T4 (2026-11-08): a sablon-konténerekben (naptár/újság/forgatókönyv
        // sablonrácsok) lévő „címsorok" a sablon DEKORÁCIÓI (pl. a naptár
        // hónaponkénti évszám-H1-je), nem fejezetek — a tartalomjegyzékbe
        // nem kerülhetnek be.
        headings = headings.filter(h => !h.closest('.story-template-container'));

        // M7 (2026-11-12): a TARTALOMJEGYZÉK SAJÁT címe (a generált
        // .story-toc-container belső h1-je) NEM fejezet — különben minden
        // újragenerálás (pl. a menü új Frissítés gombja) betette a jegyzékbe
        // önmagát („Tartalomjegyzék … Tartalomjegyzék" sor).
        headings = headings.filter(h => !h.closest('.story-toc-container') && !h.closest('.story-toc'));

        // JAVÍTÁS (HIBA 1): Az intelligens detektálás most opcionális — a felhasználó
        // választhatja, hogy csak a valódi címsorokat (h1-h6) használja, vagy ha nincsenek
        // ilyen címsorok, illetve ha bekapcsolja a "Smart detect" opciót, akkor a
        // fejezet-szerű bekezdéseket is keresse meg.
        const useSmartDetect = tocSmartDetect !== false; // alapértelmezetten BE
        if (headings.length === 0 || useSmartDetect) {
            const paragraphs = Array.from(contentRef.current.querySelectorAll('p')) as HTMLElement[];
            const detectedHeadings = paragraphs.filter(p => {
                // Ne vegyük be azokat a bekezdéseket, amik már a TOC-ben vannak
                // T4: a sablon-konténerekben (naptár/újság rácsok) lévő cellák
                // sem címsorok — pl. a naptár "JANUÁR" fejléce vagy a „HÉT".
                if (p.closest('.story-toc-container') || p.closest('.story-toc')) return false;
                if (p.closest('.story-template-container')) return false;

                const text = p.textContent?.trim() || '';
                if (text.length < 2 || text.length > 100) return false;
                const isBold = p.querySelector('b, strong') || p.style.fontWeight === 'bold' || p.classList.contains('bold');
                const isCentered = p.style.textAlign === 'center' || p.classList.contains('center');
                const isHeadingClass = p.classList.contains('heading') || p.classList.contains('title') || p.classList.contains('chapter') || p.classList.contains('subtitle');
                const startsWithChapter = /^(Fejezet|Chapter|Rész|Part|Szakasz|Section|Book|Könyv|Epizód|Episode|Scene|Jelenet|Felvonás|Act|Canto|Ének|Stanza|Versszak)\s*(\d+|[IVXLCDM]+|[A-Z])?/i.test(text);
                const numberedPattern = /^(\d+\.?|[IVXLCDM]+\.?|[A-Z]\.)\s+.+/i.test(text);
                const allCaps = text === text.toUpperCase() && text.length > 3 && text.length < 60;
                const isItalic = p.querySelector('i, em') || p.style.fontStyle === 'italic';
                return (isBold && text.length < 60) || (isCentered && text.length < 50) || isHeadingClass || startsWithChapter || numberedPattern || allCaps || (isItalic && text.length < 40);
            });

            // Ha voltak valódi címsorok ÉS smart detect is be van kapcsolva,
            // egyesítjük a két listát (a valódi címsorok kapnak prioritást).
            if (headings.length > 0 && detectedHeadings.length > 0) {
                // Egyesítjük, de csak azokat a detected bekezdéseket tesszük be,
                // amik NEM egybeesnek egy már meglévő címsorral
                const existingTexts = new Set(headings.map(h => h.textContent?.trim() || ''));
                const merged = [...headings, ...detectedHeadings.filter(p => !existingTexts.has(p.textContent?.trim() || ''))];
                // DOM sorrend szerint rendezzük
                headings = merged.sort((a, b) => {
                    if (a === b) return 0;
                    const pos = a.compareDocumentPosition(b);
                    return (pos & Node.DOCUMENT_POSITION_FOLLOWING) ? -1 : 1;
                });
            } else if (headings.length === 0) {
                headings = detectedHeadings;
            }
        }

        if (headings.length === 0) {
            showToast("Nem találtam sem címsorokat, sem fejezetszerű bekezdéseket! Jelölj meg címsorokat (H1-H6) vagy kapcsold be az intelligens keresést.", "error");
            return;
        }

        // Calculate page numbers for each heading using REAL DOM positions
        // (contentRef.current is laid out and has correct offsetTop values)
        const cycleHeight = dims.pageHeightPx + GAP_HEIGHT;
        const startPageNumber = config.startPageNumber || 1;
        const blankFirstPage = config.blankFirstPage || false;

        interface TocEntry {
            text: string;
            level: number;
            pageNumber: number;
            nextPageNumber: number;
        }

        // Ha már van tartalomjegyzék a dokumentum elején, annak oldala
        // benne van a mért offsetTop értékekben — még egyszer hozzáadni
        // egyoldalas elcsúszást okozna újrageneráláskor.
        const hasExistingTocAtStart = !!contentRef.current?.querySelector(':scope > .story-toc-container, :scope > .story-toc');
        const tocOffset = hasExistingTocAtStart ? 0 : tocPageOffset(placement, headings.length, tocFontSize || 14, dims.pageHeightPx - dims.mTop - dims.mBottom);
        const tocEntries: TocEntry[] = dedupeTocEntries(headings.map((h, idx) => {
            const offsetTop = h.offsetTop || 0;
            const pageIndex = Math.floor(offsetTop / cycleHeight);
            const pageNumber = pageIndex + startPageNumber + (blankFirstPage ? 1 : 0) + tocOffset;
            const level = h.tagName.startsWith('H') ? parseInt(h.tagName.substring(1)) : 1;

            let nextPageNumber = pageNumber;
            if (idx < headings.length - 1) {
                const nextH = headings[idx + 1];
                const nextOffsetTop = nextH.offsetTop || 0;
                const nextPageIdx = Math.floor(nextOffsetTop / cycleHeight);
                nextPageNumber = nextPageIdx + startPageNumber + (blankFirstPage ? 1 : 0) + tocOffset;
            }

            return { text: h.textContent || '', level, pageNumber, nextPageNumber };
        }));

        const ff = tocFontFamily || 'serif';
        const fs = tocFontSize || 14;
        const align = tocAlignment || 'center';
        const startNewPage = tocNewPage !== false;
        const showInfo = tocShowInfo !== false;
        const infoPlacement = tocInfoPlacement || 'bottom';
        const titleFontSize = Math.round(fs * 1.8);
        const entryFontSize = Math.round(fs * 0.85);

        // JAVÍTÁS (HIBA 1): A page-break-before STÍLUS most már TÉNYLEG bekerül,
        // ha a felhasználó bekapcsolta a "Új oldalon kezdődjön" opciót.
        // Korábban a pageBreakStyle mindig '' volt — a tocNewPage flag nem csinált semmit.
        // Most: ha startNewPage=true, akkor a TOC ELŐTT is legyen page-break-before:always,
        // és UTÁNA is page-break-after:always (ez már megvolt).
        const pageBreakStyle = startNewPage ? 'page-break-before: always; ' : '';
        let tocHtml = `<div class="story-toc-container" style="${pageBreakStyle}page-break-after: always; margin-bottom: 2em; padding: 1.2em 2.5em 2.5em; line-height: 1.25; overflow: visible; font-family: ${ff} !important; font-size: ${fs}px !important; background: white; border: 1px solid #eee; box-shadow: 0 4px 12px rgba(0,0,0,0.05);">\n`;

        const title = "Tartalomjegyzék";
        const totalEntries = tocEntries.length;
        const firstPage = tocEntries.length > 0 ? tocEntries[0].pageNumber : 1;
        const lastEntry = tocEntries.length > 0 ? tocEntries[tocEntries.length - 1] : null;
        const lastPage = lastEntry ? lastEntry.nextPageNumber : 1;
        const summaryLine = showInfo ? `<div style="text-align: right !important; font-size: ${Math.round(entryFontSize * 0.7)}px !important; color: #999 !important; margin: ${infoPlacement === 'top' ? '0 0 1em' : '1em 0 0'} !important; font-style: italic !important;">${totalEntries} fejezet/alcím · fejezetek: ${firstPage}.–${lastPage}. oldal</div>\n` : '';

        const entryStylesNormal = `display: flex !important; justify-content: space-between !important; align-items: baseline !important; font-size: ${entryFontSize}px !important; margin-bottom: 0.6em !important; padding: 0 !important; text-indent: 0 !important; min-height: 0 !important;`;
        const firstEntry = tocEntries.length > 0 ? tocEntries[0] : null;
        const firstIsLevel1 = firstEntry && firstEntry.level === 1;
        const firstEntryStyles = `display: flex !important; justify-content: space-between !important; align-items: baseline !important; font-size: ${firstIsLevel1 ? Math.round(entryFontSize * 1.1) : entryFontSize}px !important; margin-bottom: 1.2em !important; padding: 0 !important; text-indent: 0 !important; min-height: 0 !important;${firstIsLevel1 ? ' font-weight: bold !important;' : ''}`;

        const renderTocEntry = (e: typeof tocEntries[0], idx: number, indentBase: number, style: string, span1: string, span2: string, span3?: string) => {
            const isFirst = idx === 0;
            const indent = (e.level - (isFirst && firstIsLevel1 ? 0 : 1)) * indentBase;
            const pageRange = e.nextPageNumber > e.pageNumber ? `${e.pageNumber}–${e.nextPageNumber}` : `${e.pageNumber}`;
            const entryStyle = isFirst ? firstEntryStyles : entryStylesNormal;
            if (span3) {
                return `<div style="${entryStyle} margin-left: ${indent}em !important;">
                    <span style="${span1}">${e.text}</span>
                    <span style="${span2}"></span>
                    <span style="${span3}">${pageRange}</span>
                </div>\n`;
            }
            return `<div style="${entryStyle} margin-left: ${indent}em !important;">
                <span style="${span1}">${e.text}</span>
                <span style="${span2}">${pageRange}</span>
            </div>\n`;
        };

        if (tocStyle === 'simple') {
            tocHtml += `<h1 style="text-align: ${align} !important; margin: 0.2em 0 1.5em 0 !important; line-height: 1.25 !important; padding-top: 0.15em !important; font-size: ${titleFontSize}px !important; border-bottom: 2px solid #333 !important; padding-bottom: 0.5em !important; color: #111 !important; font-family: ${ff} !important; font-weight: bold !important;">${title}</h1>\n`;
            if (infoPlacement === 'top') tocHtml += summaryLine;
            tocHtml += `<div style="display: flex !important; flex-direction: column !important; gap: 0.2em !important; padding: 0 !important; margin: 0 !important;">\n`;
            tocEntries.forEach((e, idx) => {
                tocHtml += renderTocEntry(e, idx, 1.5, 'simple',
                    `color: #333 !important;${idx === 0 && firstIsLevel1 ? ' font-weight: bold !important;' : ''}`,
                    `color: #666 !important;`);
            });
            tocHtml += `</div>\n`;
            if (infoPlacement === 'bottom') tocHtml += summaryLine;
        } else if (tocStyle === 'modern') {
            tocHtml += `<h1 style="text-align: ${align} !important; margin: 0.2em 0 2em 0 !important; line-height: 1.25 !important; padding-top: 0.15em !important; font-size: ${titleFontSize}px !important; color: #222 !important; text-transform: uppercase !important; letter-spacing: 3px !important; font-weight: 300 !important; font-family: ${ff} !important;">${title}</h1>\n`;
            if (infoPlacement === 'top') tocHtml += summaryLine;
            tocHtml += `<div style="display: flex !important; flex-direction: column !important; gap: 0.2em !important; border-left: 1px solid #ddd !important; padding: 0 0 0 1.5em !important; margin: 0 !important;">\n`;
            tocEntries.forEach((e, idx) => {
                tocHtml += renderTocEntry(e, idx, 1, 'modern',
                    `font-size: ${entryFontSize}px !important; color: #444 !important; flex-grow: 1 !important;${idx === 0 && firstIsLevel1 ? ' font-weight: bold !important;' : ''}`,
                    `color: #666 !important; margin-left: 1em !important;`);
            });
            tocHtml += `</div>\n`;
            if (infoPlacement === 'bottom') tocHtml += summaryLine;
        } else {
            // classic (pontozott)
            tocHtml += `<h1 style="text-align: ${align} !important; margin: 0.2em 0 2.5em 0 !important; line-height: 1.25 !important; padding-top: 0.15em !important; font-size: ${titleFontSize}px !important; font-weight: bold !important; font-variant: small-caps !important; color: #000 !important; font-family: ${ff} !important;">${title}</h1>\n`;
            if (infoPlacement === 'top') tocHtml += summaryLine;
            tocHtml += `<div style="display: flex !important; flex-direction: column !important; gap: 0.2em !important; padding: 0 !important; margin: 0 !important;">\n`;
            tocEntries.forEach((e, idx) => {
                tocHtml += renderTocEntry(e, idx, 2, 'classic',
                    `background: white !important; padding-right: 8px !important; color: #111 !important;${idx === 0 && firstIsLevel1 ? ' font-weight: bold !important;' : ''}`,
                    `flex-grow: 1 !important; border-bottom: 1px dotted #aaa !important; margin: 0 8px !important; position: relative !important; top: -4px !important;`,
                    `background: white !important; padding-left: 8px !important; color: #666 !important;`);
            });
            tocHtml += `</div>\n`;
            if (infoPlacement === 'bottom') tocHtml += summaryLine;
        }

        tocHtml += `</div>\n`;

        // Régi TOC eltávolítása
        const parser = new DOMParser();
        const doc = parser.parseFromString(contentRef.current.innerHTML, 'text/html');
        doc.querySelectorAll('.story-toc-container, .story-toc').forEach(t => t.remove());
        let cleanedContent = doc.body.innerHTML;

        let newContent = "";
        if (placement === 'start') {
            newContent = tocHtml + cleanedContent;
        } else {
            newContent = cleanedContent + tocHtml;
        }

        updateProject({ ...project, content: newContent });
        showToast("Tartalomjegyzék elkészült! (" + totalEntries + " tétel, " + firstPage + "–" + lastPage + " oldal)", "success");
        setTimeout(() => triggerLayout(true), 150);
    }, [project, updateProject, triggerLayout, showToast, dims, config]);

    // JAVÍTÁS (HIBA 2): Tartalomjegyzék törlése/visszavonása a szövegből.
    // Eltávolítja az összes .story-toc-container és .story-toc elemet a tartalomból.
    const handleRemoveTOC = useCallback(() => {
        if (!contentRef.current || !updateProject) return;

        const parser = new DOMParser();
        const doc = parser.parseFromString(contentRef.current.innerHTML, 'text/html');
        const tocElements = doc.querySelectorAll('.story-toc-container, .story-toc');
        const removedCount = tocElements.length;

        if (removedCount === 0) {
            showToast("Nincs törlendő tartalomjegyzék a szövegben!", "info");
            return;
        }

        tocElements.forEach(t => t.remove());
        let cleanedContent = doc.body.innerHTML;

        // Eltávolítjuk az esetlegesen üresen maradt extra sortöréseket a törlés helyén
        cleanedContent = cleanedContent.replace(/<p>\s*<br>\s*<\/p>\s*(?=<p>\s*<br>\s*<\/p>)/g, '<p><br></p>');

        updateProject({ ...project, content: cleanedContent });
        showToast("Tartalomjegyzék törölve a szövegből! (" + removedCount + " elem)", "success");
        setTimeout(() => triggerLayout(true), 150);
    }, [project, updateProject, triggerLayout, showToast]);

    const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        // JAVÍTÁS: Mentsük el a kijelölést a fájl feltöltés előtt
        saveSelection();
        const reader = new FileReader();
        reader.onload = (event) => {
            insertImageAtCursor(event.target?.result as string);
            if (fileInputRef.current) fileInputRef.current.value = '';
        };
        reader.readAsDataURL(file);
    };

    // 10. Memoized Renderers
    const renderedPages = useMemo(() => {
        return Array.from({ length: pageCount }).map((_, i) => {
            if (i < visibleRange[0] || i > visibleRange[1]) return null;

            const pageIndex = i;
            const absolutePageNum = (config.startPageNumber || 1) + pageIndex;
            const isEvenPage = absolutePageNum % 2 === 0;

            return (
                <div key={i} className="absolute shadow-xl" style={{ 
                    width: `${dims.pageWidthPx}px`, 
                    height: `${dims.pageHeightPx}px`, 
                    top: `${i * (dims.pageHeightPx + GAP_HEIGHT)}px`,
                    backgroundColor: 'var(--page-bg)',
                }}>
                    {config.showGuides && (() => {
                        let mLeft = dims.mLeft; let mRight = dims.mRight;
                        if (config.mirrorMargins) { if (isEvenPage) { mLeft = dims.mRight; mRight = dims.mLeft; } else { mLeft = dims.mLeft; mRight = dims.mRight; } }
                        // When mirrorMargins=false, gutter is always on the LEFT side.
                        // When mirrorMargins=true, odd pages have gutter on LEFT, even on RIGHT.
                        const gShift = config.mirrorMargins ? (isEvenPage ? 0 : dims.gutter) : dims.gutter;
                        return (
                            <>
                                <div style={{ position: 'absolute', top: bleedPx, left: bleedPx, right: bleedPx, bottom: bleedPx, border: '1px dashed rgba(255,0,0,0.4)', pointerEvents: 'none' }}></div>
                                <div style={{ position: 'absolute', top: dims.mTop, left: mLeft + gShift, right: mRight + (config.mirrorMargins && isEvenPage ? dims.gutter : 0), bottom: dims.mBottom, border: '1px dashed rgba(0,0,255,0.4)', pointerEvents: 'none' }}></div>
                            </>
                        );
                    })()}
                    {/* Header overlay — use full headerStyle config */}
                    <div style={{ 
                        position: 'absolute', top: 0, 
                        left: `${config.mirrorMargins ? (isEvenPage ? dims.mLeft : (dims.mRight + dims.gutter)) : (dims.mLeft + dims.gutter)}px`, 
                        width: `${dims.pageWidthPx - dims.mLeft - dims.mRight - dims.gutter}px`, 
                        height: `${dims.mTop}px`, 
                        display: 'flex', alignItems: 'center', 
                        justifyContent: (() => {
                            const align = config.headerAlignment || 'outer';
                            if (align === 'center') return 'center';
                            if (align === 'left') return 'flex-start';
                            if (align === 'right') return 'flex-end';
                            if (align === 'inner') return config.mirrorMargins ? (isEvenPage ? 'flex-end' : 'flex-start') : 'flex-end';
                            // default: outer
                            return config.mirrorMargins ? (isEvenPage ? 'flex-start' : 'flex-end') : 'flex-start';
                        })(), 
                        fontSize: config.headerStyle?.fontSize ? `${config.headerStyle.fontSize}pt` : '9pt', 
                        color: config.headerStyle?.color || '#888', 
                        opacity: 0.6, pointerEvents: 'none',
                        fontFamily: config.headerStyle?.fontFamily || 'serif',
                        fontStyle: config.headerStyle?.isItalic ? 'italic' : 'normal',
                        fontWeight: config.headerStyle?.isBold ? 'bold' : 'normal',
                        textDecoration: config.headerStyle?.isUnderline ? 'underline' : 'none'
                    }}>
                        {((pageIndex === 0 && (project.content || '').trimStart().includes('story-toc-container')) || (pageIndex === pageCount - 1 && (project.content || '').trimEnd().endsWith('</div>') && (project.content || '').includes('story-toc-container') && !(project.content || '').trimStart().includes('story-toc-container'))) ? '' : (config.headerText || '').replace('[CÍM]', project.title || '').replace('[OLDALSZÁM]', formatPageNumber(absolutePageNum, config.pageNumberStyle))}
                    </div>
                    {/* Footer overlay — use full footerStyle config */}
                    <div style={{ 
                        position: 'absolute', bottom: 0, 
                        left: `${config.mirrorMargins ? (isEvenPage ? dims.mLeft : (dims.mRight + dims.gutter)) : (dims.mLeft + dims.gutter)}px`, 
                        width: `${dims.pageWidthPx - dims.mLeft - dims.mRight - dims.gutter}px`, 
                        height: `${dims.mBottom}px`, 
                        display: 'flex', alignItems: 'center', justifyContent: 'center', 
                        fontSize: config.footerStyle?.fontSize ? `${config.footerStyle.fontSize}pt` : '9pt',
                        color: config.footerStyle?.color || '#888',
                        opacity: 0.6, pointerEvents: 'none',
                        fontFamily: config.footerStyle?.fontFamily || 'serif',
                        fontStyle: config.footerStyle?.isItalic ? 'italic' : 'normal',
                        fontWeight: config.footerStyle?.isBold ? 'bold' : 'normal',
                        textDecoration: config.footerStyle?.isUnderline ? 'underline' : 'none'
                    }}>
                        {(() => {
                            const footer = (config.footerText || '').trim();
                            const pNum = formatPageNumber(absolutePageNum, config.pageNumberStyle);
                            let d = footer || (config.showPageNumbers ? `- ${pNum} -` : '');
                            if (config.showPageNumbers && footer && !footer.includes('[OLDALSZÁM]')) d = `${footer} - ${pNum}`;
                            return d.replace('[CÍM]', project.title || '').replace('[OLDALSZÁM]', String(pNum));
                        })()}
                    </div>
                </div>
            );
        });
    }, [pageCount, visibleRange, dims, config, project.title, project.content, bleedPx]);

    // 11. Render
    return (
        <div className="flex flex-col h-full bg-[var(--workspace-bg)] relative overflow-hidden transition-colors duration-300" 
             onClick={() => { setShowColorPicker(false); setShowFileMenu(false); setShowImageTools(false); setSelectedImageNode(null); }}
             style={editorPaperColor ? { '--page-bg': editorPaperColor } as any : {}}>
            {/* Modals */}
            {showClearConfirmModal && (
                <div className="absolute inset-0 z-[1001] bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm animate-fade-in">
                    <div className="bg-zinc-900 border border-zinc-800 p-8 rounded-3xl max-w-2xl w-full shadow-2xl text-center flex flex-col gap-6">
                        <div className="flex flex-col items-center gap-2">
                             <Trash2 className="w-12 h-12 text-red-500 mb-2" />
                             <h3 className="text-2xl font-black text-white uppercase tracking-tight">Mit szeretnél törölni?</h3>
                             <p className="text-zinc-400 text-sm">Válassz a lehetőségek közül a tartalom ürítéséhez.</p>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-left">
                            {/* Bal oldal: Csak szöveg */}
                            <button 
                                onClick={async () => {
                                    // HIBA JAVÍTÁS (2026-10-05, „Tartalom törlése" sértené a fájlt):
                                    // A törlés ELŐTT készítünk egy in-memory snapshot-ot,
                                    // hogy a felhasználó egy kattintással visszaállíthassa
                                    // a törölt tartalmat (restoreSnapshot / ⏪ gomb).
                                    // MEGJEGYZÉS: az auto-save MOSTANTÓL NEM írja az üres
                                    // tartalmat a megnyitott `.story` fájlba — csak a
                                    // munkapéldányba (localforage + szerver). Tehát a
                                    // megnyitott fájl NEM sérül.
                                    takeSnapshot(true);
                                    if (contentRef.current) contentRef.current.innerHTML = '<p><br></p>';
                                    await clearPendingWork(); setSuggestions([]);
                                    handleInput(); 
                                    setTimeout(() => triggerLayout(), 50); 
                                    showToast("Szöveg törölve. (⏪ Visszavonás a korábbi állapothoz)");
                                    setShowClearConfirmModal(false);
                                }}
                                className="p-6 rounded-2xl border border-zinc-700 bg-zinc-800/50 hover:bg-zinc-800 hover:border-red-500 transition-all group flex flex-col items-center justify-center text-center"
                            >
                                <div className="text-red-500 font-black text-lg mb-1 group-hover:scale-105 transition-transform uppercase">{translate('editor.file.clearTextOnly')}</div>
                                <div className="text-zinc-500 text-xs leading-relaxed">A beállítások, margók és betűtípusok megmaradnak, csak a tartalom ürül ki.</div>
                            </button>

                            {/* Jobb oldal: Teljes törlés */}
                            <button
                                onClick={async () => {
                                    // HIBA JAVÍTÁS (2026-10-05): Először stopAI() —
                                    // megszakítja a folyamatban lévő AI munkát ÉS az
                                    // esetleg már beütemezett auto-resume timeout-ot.
                                    // Ez biztosítja, hogy a "teljes törlés" után a
                                    // rendszer NE próbálja folytatni a megszakított
                                    // munkát.
                                    stopAI();
                                    // HIBA JAVÍTÁS (2026-10-05, fájlvédelem):
                                    // A teljes törlés ELŐTT is készítünk egy in-memory
                                    // snapshot-ot, hogy a felhasználó visszaállíthassa.
                                    // Az auto-save NEM írja az üres tartalmat a
                                    // megnyitott fájlba — a fájl érintetlen marad.
                                    takeSnapshot(true);
                                    if (contentRef.current) contentRef.current.innerHTML = '';
                                    await clearPendingWork(); setSuggestions([]);

                                    if (clearOptions.apiKeys) {
                                        localforage.removeItem('ai_provider_settings');
                                        setProviderSettings({ 
                                            ...providerSettings,
                                            activeModelId: 'auto',
                                            openaiApiKey: '',
                                            googleApiKey: '',
                                            deepseekApiKey: '',
                                            grokApiKey: '',
                                            mistralApiKey: '',
                                            qwenApiKey: '',
                                            glmApiKey: '',
                                            kimiApiKey: '',
                                            ernieApiKey: '',
                                            puterApiKey: '',
                                            openRouterApiKey: '',
                                            huggingFaceToken: ''
                                        });
                                    }

                                    const cleared = { 
                                        ...project, 
                                        id: `project-${Date.now()}`, 
                                        title: 'Új Dokumentum', 
                                        content: '<p><br></p>', 
                                        bookSettings: clearOptions.settings ? DEFAULT_BOOK_SETTINGS : project.bookSettings, 
                                        suggestions: [] 
                                    };
                                    updateProject(cleared);
                                    setPageCount(1); setStats({ chars: 0, words: 0 });
                                    setTimeout(() => { handleInput(); triggerLayout(); showToast("Minden törölve."); }, 50);
                                    setShowClearConfirmModal(false);
                                }}
                                className="p-6 rounded-2xl border border-zinc-700 bg-zinc-800/50 hover:bg-zinc-800 hover:border-red-500 transition-all group flex flex-col items-center justify-center text-center"
                            >
                                <div className="text-red-500 font-black text-lg mb-1 group-hover:scale-105 transition-transform uppercase">Teljes törlés</div>
                                <div className="text-zinc-500 text-xs leading-relaxed">Minden tartalom és (opcionálisan) beállítás törlődik.</div>
                            </button>
                        </div>

                        <div className="flex flex-col gap-4 border-t border-zinc-800 pt-6">
                            <div className="flex flex-wrap justify-center gap-6">
                                <label className="flex items-center gap-3 text-zinc-400 cursor-pointer hover:text-white transition-colors text-[10px] font-bold">
                                    <input type="checkbox" checked={clearOptions.settings} onChange={e => setClearOptions(p => ({ ...p, settings: e.target.checked }))} className="w-4 h-4 rounded border-zinc-700 bg-zinc-800 text-indigo-600 focus:ring-indigo-500" />
                                    BEÁLLÍTÁSOK ALAPHELYZETBE
                                </label>
                                <label className="flex items-center gap-3 text-zinc-400 cursor-pointer hover:text-white transition-colors text-[10px] font-bold">
                                    <input type="checkbox" checked={clearOptions.apiKeys} onChange={e => setClearOptions(p => ({ ...p, apiKeys: e.target.checked }))} className="w-4 h-4 rounded border-zinc-700 bg-zinc-800 text-indigo-600 focus:ring-indigo-500" />
                                    API KULCSOK TÖRLÉSE
                                </label>
                            </div>

                            <div className="flex gap-3 mt-2">
                                <button onClick={() => setShowClearConfirmModal(false)} className="flex-1 py-3 bg-zinc-800 text-zinc-400 rounded-xl font-bold hover:bg-zinc-700 transition-colors uppercase text-xs">{translate('common.cancel')}</button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* ── HIBA JAVÍTÁS (2026-10-05, fájlvédelem): Fájl biztonsági mentések visszaállítása ── */}
            {showFileBackupsModal && (
                <div className="absolute inset-0 z-[1001] bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm animate-fade-in">
                    <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-6 rounded-3xl max-w-2xl w-full shadow-2xl flex flex-col gap-4 max-h-[85vh]">
                        <div className="flex items-center justify-between border-b border-zinc-200 dark:border-zinc-800 pb-3">
                            <h3 className="text-lg font-black text-zinc-900 dark:text-white uppercase tracking-tight flex items-center gap-2">
                                <RotateCw className="w-5 h-5 text-indigo-600" />
                                Fájl biztonsági mentések
                            </h3>
                            <button onClick={() => setShowFileBackupsModal(false)} className="p-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-lg text-zinc-500" title="Bezárás">
                                <X className="w-4 h-4" />
                            </button>
                        </div>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                            Minden explicit „Mentés" (💾 / Ctrl+S) előtt a rendszer biztonsági másolatot készít a fájl korábbi tartalmáról.
                            Itt visszaállíthatod a fájl egy korábbi verzióját. <strong className="text-amber-600 dark:text-amber-400">A visszaállítás felülírja a megnyitott fájlt</strong> — de előtte újabb biztonsági mentés készül a jelenlegi tartalomról is.
                        </p>
                        {fileBackups.length === 0 ? (
                            <div className="text-center py-8 text-zinc-400 text-sm">
                                Még nincsenek biztonsági mentések ehhez a fájlhoz.
                                <br />A 💾 Mentés gomb (vagy Ctrl+S) használata után itt fognak megjelenni a korábbi verziók.
                            </div>
                        ) : (
                            <div className="flex flex-col gap-2 overflow-y-auto max-h-96 pr-1" style={{ scrollbarWidth: 'thin' }}>
                                {fileBackups.map((b) => {
                                    const date = new Date(b.timestamp);
                                    const sizeKB = (b.content.length / 1024).toFixed(1);
                                    let title = '';
                                    try {
                                        const parsed = JSON.parse(b.content);
                                        title = parsed.project?.title || '';
                                    } catch {}
                                    return (
                                        <div key={b.key} className="flex items-center gap-3 p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800/50 transition-colors">
                                            <div className="flex-1 min-w-0">
                                                <div className="text-sm font-bold text-zinc-900 dark:text-white truncate">
                                                    {date.toLocaleDateString()} {date.toLocaleTimeString()}
                                                </div>
                                                <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                                                    {sizeKB} KB{title ? ` • ${title}` : ''}{b.fileName ? ` • ${b.fileName}` : ''}
                                                </div>
                                            </div>
                                            <button
                                                onClick={() => handleRestoreBackup(b.key)}
                                                className="px-3 py-1.5 text-xs font-bold bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors"
                                                title="Visszaállítja ezt a verziót a fájlba"
                                            >
                                                ↩ Visszaállít
                                            </button>
                                            <button
                                                onClick={() => handleDeleteBackup(b.key)}
                                                className="p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition-colors"
                                                title="Biztonsági mentés törlése"
                                            >
                                                <Trash2 className="w-4 h-4" />
                                            </button>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                        <div className="flex gap-2 border-t border-zinc-200 dark:border-zinc-800 pt-3">
                            <button onClick={() => setShowFileBackupsModal(false)} className="flex-1 py-2.5 bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 rounded-xl font-bold hover:bg-zinc-200 dark:hover:bg-zinc-700 transition-colors uppercase text-xs">
                                {translate('common.cancel')}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {loading && (
                <div className="absolute inset-0 z-[10000] bg-white/75 dark:bg-black/75 backdrop-blur-sm flex flex-col items-center justify-center overflow-y-auto p-4 animate-fade-in">
                    <Loader2 className="w-10 h-10 text-indigo-600 animate-spin mb-3 shrink-0" />
                    <h3 className="text-lg font-bold text-zinc-800 dark:text-white">
                        {activeAiMode === 'fix' ? 'Javítás...' : activeAiMode === 'format' ? 'Formázás...' : loadingMessage}
                    </h3>
                    {progress && (
                        <div className="mt-3 text-center max-w-2xl w-full">
                            <div className="bg-white/90 dark:bg-zinc-900/80 px-4 py-3 rounded-xl border border-zinc-200 dark:border-zinc-700 shadow-sm">
                                <div className="flex items-center justify-between gap-3 text-[10px] text-zinc-500 mb-1 font-bold">
                                    <span>AI FELDOLGOZÁS</span>
                                    <span>{progress.total > 0 ? `${progressPercent}%` : 'Előkészítés'}</span>
                                </div>
                                <div className="h-2 w-full bg-zinc-200 dark:bg-zinc-700 rounded-full overflow-hidden">
                                    <div className="h-full bg-indigo-600 rounded-full transition-all duration-300" style={{ width: `${progressPercent}%` }} />
                                </div>
                                <div className="mt-2 text-lg font-black text-indigo-600 tabular-nums">
                                    {progress.current} / {progress.total} csomag
                                </div>
                                <div className="mt-1 text-left text-zinc-800 dark:text-zinc-200 text-xs font-medium max-h-20 overflow-y-auto custom-scrollbar">
                                    {progress.status}
                                </div>
                            </div>
                        </div>
                    )}
                    {suggestions.length > 0 && (
                        <div className="mt-3 max-w-2xl w-full">
                            <button
                                type="button"
                                onClick={() => setShowLiveSuggestions(value => !value)}
                                aria-expanded={showLiveSuggestions}
                                className="w-full flex items-center justify-between gap-3 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-white/95 dark:bg-zinc-900/90 px-4 py-3 text-left text-sm font-bold text-indigo-700 dark:text-indigo-300 shadow-sm"
                            >
                                <span>Elkészült javaslatok megtekintése ({suggestions.length})</span>
                                <span>{showLiveSuggestions ? '▾' : '▸'}</span>
                            </button>
                            {showLiveSuggestions && (
                                <div className="mt-2 max-h-64 overflow-y-auto custom-scrollbar rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white/95 dark:bg-zinc-900/95 p-3 space-y-3 text-left">
                                    {suggestions.map((suggestion, index) => (
                                        <div key={suggestion.id || index} className="border-b border-zinc-200 dark:border-zinc-700 pb-2 last:border-b-0">
                                            <div className="flex items-center justify-between gap-2 text-[10px] font-bold text-indigo-600 dark:text-indigo-300">
                                                <span>{suggestion.type || 'Javaslat'}</span>
                                                <span>{suggestion.chunkIndex !== undefined && suggestion.chunkCount ? `${suggestion.chunkIndex + 1}/${suggestion.chunkCount}. csomag` : ''}</span>
                                                <button type="button" onClick={() => scrollToSuggestion(suggestion)} title="Mutasd a helyét" aria-label="Mutasd a javaslat helyét" className="p-1 text-blue-500 hover:bg-blue-50 rounded">
                                                    <Eye className="w-3 h-3" />
                                                </button>
                                            </div>
                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-1">
                                                <div>
                                                    <div className="text-[9px] uppercase font-bold text-zinc-400">Eredeti</div>
                                                    <p className="text-[10px] text-zinc-500 line-through break-words">{previewPlainText(suggestion.originalSnippet).slice(0, 320)}</p>
                                                </div>
                                                <div>
                                                    <div className="text-[9px] uppercase font-bold text-zinc-400">Javaslat</div>
                                                    <p className="text-[10px] text-zinc-800 dark:text-zinc-100 break-words">{previewPlainText(suggestion.suggestedSnippet).slice(0, 320)}</p>
                                                </div>
                                            </div>
                                            {suggestion.explanation && <p className="mt-1 text-[9px] text-zinc-500">{suggestion.explanation}</p>}
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}
                    <button onClick={stopAI} className="mt-4 shrink-0 px-6 py-2 bg-red-600 text-white rounded-full font-bold">Stop</button>
                </div>
            )}

            <TextEditorAIConfig 
                project={project} 
                updateProject={updateProject}
                aiConfigMode={aiConfigMode} 
                setAiConfigMode={setAiConfigMode} 
                aiSettings={aiSettings} 
                setAiSettings={setAiSettings} 
                handleAIAction={handleAIAction} 
                handleLocalFormat={handleLocalFormat}
                providerSettings={providerSettings} 
                setProviderSettings={setProviderSettings} 
                markProofreadManual={() => updateProject({ ...project, isProofread: true })}
                pausedFormatWork={pausedFormatWork}
                onDiscardPausedFormat={clearPendingWork}
            />
            <TextEditorToolbar 
                stats={{ ...stats, pages: pageCount }} 
                activeAttr={activeAttr} 
                activeFontFamily={activeFontFamily} 
                activeFontSize={activeFontSize} 
                activeLineHeight={activeLineHeight} 
                activeColor={activeColor} 
                config={config} 
                project={project} 
                zoom={zoom} 
                showSettingsMenu={showSettingsMenu} 
                showColorPicker={showColorPicker} 
                showFileMenu={showFileMenu} 
                handleFormatChange={handleFormatChange} 
                exec={exec} 
                updateProject={updateProject} 
                triggerLayout={triggerLayout} 
                togglePalette={(e) => { e.stopPropagation(); setShowColorPicker(!showColorPicker); }} 
                setShowSettingsMenu={setShowSettingsMenu} 
                setShowFileMenu={setShowFileMenu} 
                setZoom={setZoom} 
                openImageModalWithPrompt={() => { setShowImageModal(true); }} 
                setShowSearchModal={setShowSearchModal} 
                initiateAIAction={(m) => setAiConfigMode(m as any)} 
                handleClearContent={() => setShowClearConfirmModal(true)} 
                handleImportClick={() => fileInputImportRef.current?.click()} 
                handleExport={(f) => {
                    // HIBA JAVÍTÁS (2026-10-12, Szerkesztő mentések):
                    // KORÁBBAN: csak 'story' és 'pdf' volt kezelve — a docx, txt,
                    // html, md formátumok NEM reagáltak. A PDF lefagyott a
                    // szerkesztőből (a generateFullBookPDF túl nehéz).
                    // MOSTANTÓL:
                    //  - PDF mentés ELTÁVOLÍTVA a szerkesztőből (maradjon a könyvkötőben)
                    //  - DOCX, TXT, HTML, MD formátumok hozzáadva
                    //  - RTF és ODT (LibreOffice) formátumok hozzáadva
                    //  - A .story mentés érintetlen (ne nyúlj hozzá)
                    if (f === 'story') {
                        saveStoryFile(project, undefined, suggestions);
                    } else if (f === 'docx') {
                        exportToDocx(project);
                    } else if (f === 'txt' || f === 'html' || f === 'md') {
                        exportToTextFile(project, f);
                    } else if (f === 'rtf') {
                        exportToRtf(project);
                    } else if (f === 'odt') {
                        exportToOdt(project);
                    } else if (f === 'epub') {
                        generateEPUB(project, { title: project.bookSettings?.coverTitle || project.title, author: project.bookSettings?.coverAuthor || project.author, includeCover: true, includeToc: true })
                            .then(() => showToast('EPUB e-könyv elkészült!', 'success'))
                            .catch((e: any) => showToast('EPUB export hiba: ' + (e?.message || e), 'error'));
                    }
                    setShowFileMenu(false);
                }}
                onColorizeImage={handleColorizeImage}
                takeSnapshot={takeSnapshot} 
                restoreSnapshot={restoreSnapshot} 
                hasSnapshots={snapshots.length > 0} 
                // ── HIBA JAVÍTÁS (2026-10-05, fájlvédelem) ──
                // A 💾 Mentés gomb MOSTANTÓL a `saveToCurrentFile`-t hívja
                // (explicit mentés a megnyitott fájlba, előtte biztonsági
                // másolattal). Az in-memory snapshot külön gombon érhető el.
                onSaveToFile={handleSaveFile}
                onOpenFileBackups={openFileBackups}
                hasFileHandle={hasFileHandle}
                currentFileName={currentFileName}
                isSavingFile={isSavingFile}
                // HIBA JAVÍTÁS (2026-10-09, Betűtípusok bővíthetősége):
                customFonts={customFonts}
                onAddCustomFont={handleAddCustomFont}
                // HIBA JAVÍTÁS (2026-10-09, Kijelölés megőrzése):
                saveSelection={() => saveSelection({ preserveIfOutside: true })}
                // HIBA JAVÍTÁS (2026-10-12, Kényszerített újratördelés):
                onForceRelayout={handleForceRelayout}
                paletteBtnRef={paletteBtnRef} 
                palettePos={palettePos} 
                isWorkActive={isWorkActive} 
                activeAiMode={activeAiMode}
                aiProgress={progress}
                insertArticle={() => {}}
                clearHighlights={() => clearSearchHighlights(contentRef.current!)}
                onGenerateTOC={handleGenerateTOC}
                onRemoveTOC={handleRemoveTOC}
                // HIBA 4 JAVÍTÁS: A TextEditor saját handleUndo/handleRedo
                // függvényeit átadjuk a Toolbar-nak, hogy a historyRef-alapú
                // undo/redo működjön (document.execCommand helyett).
                handleUndo={handleUndo}
                handleRedo={handleRedo}
            />

            <div className="flex flex-1 overflow-hidden relative">
                {/* Rulers & Editor */}
                <div className="sticky left-0 top-0 z-[50] bg-[var(--workspace-bg)] border-r" style={{ width: '16px' }}>
                    <div className="relative" style={{ height: `${totalVisualHeight}px`, marginTop: '16px' }}>
                        <EditorRuler lengthMm={paperSizeMm.h * pageCount} orientation="vertical" zoom={zoom} />
                    </div>
                </div>

                <div ref={workspaceRef} onScroll={handleScroll} className="flex-1 overflow-auto bg-[var(--workspace-bg)] custom-scrollbar pb-20" onClick={(e) => { if (e.target === e.currentTarget) contentRef.current?.focus(); }}>
                    <div className="relative mx-auto mt-2 shadow-sm" style={{ width: `${scaledPageWidth}px`, minHeight: `${totalVisualHeight}px` }}>
                        <div className="sticky top-0 z-[50] bg-[var(--workspace-bg)] border-b" style={{ height: '16px' }}>
                            <EditorRuler lengthMm={paperSizeMm.w} orientation="horizontal" zoom={zoom} />
                        </div>
                        <div style={{ width: `${dims.pageWidthPx * scale}px`, height: `${totalVisualHeight}px`, overflow: 'hidden', position: 'relative' }}>
                            <div className="absolute left-0 transition-transform duration-200" style={{ top: '24px', width: `${dims.pageWidthPx}px`, transform: `scale(${scale})`, transformOrigin: 'top left' }}>
                                <div className="absolute inset-0 pointer-events-none">{renderedPages}</div>
                                <div
                                    ref={contentRef} contentEditable suppressContentEditableWarning onInput={handleInput} onMouseUp={handleSelectionChange} onKeyDown={handleKeyDown} onKeyUp={handleKeyUp} onPaste={handlePaste} onSelect={() => saveSelection()} onClick={handleEditorClick}
                                    className={`relative z-10 outline-none editor-content cursor-${config.cursorStyle || 'neon'} ${config.publicationType?.toLowerCase() || 'book'} ${config.hyphenation ? 'hyphenate' : ''} ${project.content?.includes('data-ai-format-block="true"') ? 'ai-formatted' : ''} ${config.dropCaps ? 'drop-caps' : ''}`}
                                    style={{ 
                                        padding: `${dims.mTop}px ${config.mirrorMargins ? (dims.mLeft + dims.gutter + dims.mRight) / 2 : dims.mRight}px ${dims.mBottom}px ${config.mirrorMargins ? (dims.mLeft + dims.gutter + dims.mRight) / 2 : (dims.mLeft + dims.gutter)}px`, 
                                        width: `${dims.pageWidthPx}px`, 
                                        ['--editor-caret-color' as any]: config.caretColor || (config.cursorStyle === 'classic' ? '#000000' : '#4f46e5'),
                                        minHeight: `${Math.max(dims.pageHeightPx, pageCount * (dims.pageHeightPx + GAP_HEIGHT))}px`, 
                                        boxSizing: 'border-box', 
                                        lineHeight: config.lineSpacing || 1.5, 
                                        fontFamily: config.fontFamily || 'Times New Roman', 
                                        fontSize: (config.fontSize || 12) + 'pt' 
                                    }}
                                />
                            </div>
                        </div>
                    </div>
                </div>

                <TextEditorSidebar projectId={project.id} suggestions={suggestions} setSuggestions={setSuggestions} acceptAllSuggestions={acceptAllSuggestions} rejectAllSuggestions={() => { setSuggestions([]); clearPendingWork(); }} scrollToSuggestion={scrollToSuggestion} rejectSuggestion={(s) => setSuggestions(p => p.filter(x => x.id !== s.id))} applySuggestion={applySuggestion} restoreRejectedSuggestion={restoreRejectedSuggestion} saveSelection={saveSelection} dims={dims} config={config} />
            </div>

            <TextEditorSettings config={config} project={project} updateConfig={(s) => { updateProject({ ...project, bookSettings: { ...config, ...s } }); }} updateProject={updateProject} onClose={() => setShowSettingsMenu(false)} show={showSettingsMenu} providerSettings={providerSettings} setProviderSettings={setProviderSettings} />
            {/* Több fájl importálása — multiple attribútum, kiterjesztett fájltípusok.
                Ha több fájlt választ ki a felhasználó, megnyílik a MultiImportModal,
                ahol kiválaszthatja a sorrendet és a formázást. */}
            <input type="file" ref={fileInputImportRef} className="hidden" multiple accept=".json,.story,.docx,.doc,.odt,.rtf,.txt,.md,.html,.htm,.pdf,.epub,.wps" onChange={async (e) => {
                const files = e.target.files;
                if (!files || files.length === 0) return;
                if (files.length === 1) {
                    // Egyetlen fájl — importálás a hagyományos módon
                    const f = files[0];
                    try {
                        const imp = await importFile(f);
                        updateProject({ ...project, ...imp.project });
                        setSuggestions(imp.suggestions);
                        fullContentReset(imp.project.content || '');
                        // M14: import-megjegyzések megjelenítése (pl. heurisztikus .doc)
                        if (imp.warnings && imp.warnings.length > 0) {
                            showToast(imp.warnings[0], 'info');
                            if (imp.warnings.length > 1) {
                                console.warn('[Import] további megjegyzések:', imp.warnings);
                            }
                        }
                    } catch (err: any) {
                        showToast('Importálási hiba: ' + (err?.message || 'ismeretlen'), 'error');
                    }
                } else {
                    // Több fájl — megnyitjuk a MultiImportModal-t
                    setPendingImportFiles(Array.from(files));
                    setShowMultiImportModal(true);
                }
                // Reseteljük az input értékét, hogy ugyanazt a fájlt újra lehessen választani
                if (fileInputImportRef.current) fileInputImportRef.current.value = '';
            }} />
            <input type="file" ref={fileInputRef} className="hidden" accept="image/*" onChange={handleImageUpload} />
            {/* HIBA JAVÍTÁS (2026-10-09, Betűtípusok bővíthetősége):
                Rejtett input egyedi betűtípus (.ttf/.otf/.woff/.woff2) feltöltéséhez. */}
            <input type="file" ref={customFontInputRef} className="hidden" accept=".ttf,.otf,.woff,.woff2" onChange={handleCustomFontFile} />
            <TextEditorImageModal show={showImageModal} onClose={() => setShowImageModal(false)} imageGenStyle={imageGenStyle} setImageGenStyle={setImageGenStyle} contextSource={contextSource} setContextSource={setContextSource} contextLength={contextLength} setContextLength={setContextLength} promptModelId={promptModelId} setPromptModelId={setPromptModelId} imageModelId={imageModelId} setImageModelId={setImageModelId} refreshingModels={refreshingModels} handleRefreshModels={handleRefreshModels} providerSettings={providerSettings} setProviderSettings={setProviderSettings} handleAutoPrompt={handleAutoPromptImage} handleAbort={stopEditorAI} loading={loading} imagePrompt={imagePrompt} setImagePrompt={setImagePrompt} customInstruction={imageCustomInstruction} setCustomInstruction={setImageCustomInstruction} fileInputRef={fileInputRef} onUploadClick={() => fileInputRef.current?.click()} handleGenerateImage={handleGenerateImageFromPrompt} />
            <TextEditorImageTools imageNode={selectedImageNode} onClose={() => setSelectedImageNode(null)} onUpdate={() => { handleInput(); triggerLayout(); }} />
            <TextEditorInstructionModal show={showInstructionModal} onClose={() => setShowInstructionModal(false)} currentInstruction={currentInstruction} setCurrentInstruction={setCurrentInstruction} editingInstructionNode={editingInstructionNode} saveInstruction={saveInstruction} removeInstruction={removeInstruction} instructionType={instructionType} setInstructionType={setInstructionType} />
            <TextEditorColorizeModal
                show={showColorizeModal}
                onClose={() => { disablePaintMode(); setShowColorizeModal(false); }}
                onSimpleApply={applySimpleColorize}
                onImageApply={applyColorize}
                onPaintModeEnable={enablePaintMode}
                onPaintModeDisable={disablePaintMode}
                selectedText={colorizeSelectedText}
                selectedHtml={colorizeSelectedHtml}
                editorStyle={colorizeEditorStyle}
                hasSelection={colorizeHasSelection}
            />
            <MultiImportModal
                show={showMultiImportModal}
                files={pendingImportFiles}
                onClose={() => { setShowMultiImportModal(false); setPendingImportFiles([]); }}
                onConfirm={handleMultiImportConfirm}
            />
            <TextEditorSearch show={showSearchModal} onClose={() => setShowSearchModal(false)} searchText={searchText} setSearchText={setSearchText} replaceText={replaceText} setReplaceText={setReplaceText} isCaseSensitive={isCaseSensitive} setIsCaseSensitive={setIsCaseSensitive} handleSearch={() => { const count = executeSearch(contentRef.current!, searchText, isCaseSensitive); setSearchMatches(getSearchMatches(contentRef.current!)); if (count === 0) { showToast("Nincs találat.", "info"); } else { showToast(`${count} találat.`, "success"); } }} handleReplace={(all) => { executeReplace(contentRef.current!, replaceText, all); handleInput(); setSearchMatches(getSearchMatches(contentRef.current!)); }} clearHighlights={() => { clearSearchHighlights(contentRef.current!); setSearchMatches([]); }} onSelectAllMatches={handleSelectAllMatches} onFormatMatches={handleFormatMatches} matches={searchMatches} onScrollToMatch={(el) => scrollToMatch(el)} />
        </div>
    );
};

export default TextEditor;
