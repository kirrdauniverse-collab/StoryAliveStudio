import React, { useState, useEffect, useRef, useCallback } from 'react';
import { t as translate } from '../services/i18n';
import { Project, BookConfiguration, formatPageNumber } from '../types';
import { Loader2, BookOpen, RefreshCw, FileText, ArrowRight, AlertTriangle, ZoomIn, X } from './Icons';
import { SIZES, MM_TO_PX, PAPER_COLORS, GAP_SIZE } from './BookBinderConstants';
import { executeLayout, roundLayoutDimensions, LayoutDimensions } from './editor/EditorLayoutEngine';
import { PrintExportDialog } from './PrintExportDialog';
import { buildPageNode, captureNode, collectHyphenationPoints, HyphenPoint } from '../services/captureService';
import { cleanContentForExport } from '../components/editor/ContentSanitizer';
import { sanitizeEditorHtml } from './editor/HtmlSanitizer';
import { hasPageImage, previewCaptureScale, storePageImage } from '../services/pageImageCache';

interface BookBinderPreviewProps {
    project: Project;
    config: BookConfiguration;
    setConfig: React.Dispatch<React.SetStateAction<BookConfiguration>>;
    previewDirty: boolean;
    setPreviewDirty: (v: boolean) => void;
    paginatedImages: string[];
    setPaginatedImages: (imgs: string[]) => void;
    activeTab: string;
    /** M9 (2026-11-13): a „Formázottként megjelölés” pipához — a projekt
     *  isProofread zászlaját állítja (a szülő BookBinder kapja az App-ból). */
    updateProject: any;
}

export const BookBinderPreview: React.FC<BookBinderPreviewProps> = ({ project, config, setConfig, previewDirty, setPreviewDirty, paginatedImages, setPaginatedImages, activeTab, updateProject }) => {
    const [loading, setLoading] = useState(false);
    const [progress, setProgress] = useState(0);
    const [currentSpread, setCurrentSpread] = useState(0);
    const [pageCount, setPageCount] = useState(0);
    const [sanitizedHtml, setSanitizedHtml] = useState('');
    const [layoutDims, setLayoutDims] = useState<LayoutDimensions | null>(null);
    const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
    const [showExportDialog, setShowExportDialog] = useState(false);
    const [zoomLevel, setZoomLevel] = useState(1);
    const [zoomedPage, setZoomedPage] = useState<number | null>(null);
    const paginationMeasureRef = useRef<HTMLDivElement>(null);
    const isMounted = useRef(false);

    // ─── 2. kör: LUSTA fotó-előnézet állapota ─────────────────────────────
    // A tördelőmotor kimenetét (wrapper + dims + kötőjelpontok) itt őrizzük,
    // hogy oldalanként, igény szerint tudjunk rögzíteni — a teljes könyv
    // előre lefotózása helyett.
    const captureCtxRef = useRef<{
        wrapper: HTMLElement;
        dims: LayoutDimensions;
        cycleHeight: number;
        hyphenPoints: HyphenPoint[];
        textColor: string;
    } | null>(null);
    /** Minden újratördelésnél nő — az elavult (későn érkező) képeket eldobjuk. */
    const pageGenRef = useRef(0);
    /** Éppen futó rögzítések (ne indítsuk el ugyanazt az oldalt kétszer). */
    const pendingCapturesRef = useRef<Set<number>>(new Set());
    /** A React state tükre a rögzítő effekt számára. */
    const imagesRef = useRef<string[]>([]);
    /** Beágyazott képek data-URL gyorsítára (oldalak között újrahasznosítva). */
    const imageCacheRef = useRef<Map<string, string>>(new Map());

    const isFormatted = project.isProofread;

    // M9 (2026-11-13): „Formázottként megjelölés” — a felhasználó kérése:
    // ha a tartalom formázás nélkül is végleges, egy pipával felülírható a
    // „Formázás szükséges” elzárás (ugyanaz a jelzés, mint a szerkesztő
    // Kihagyás-lehetősége: markProofreadManual → isProofread = true).
    // A flag a KÖVETKEZŐ szerkesztési lépésnél (handleInput) visszaáll
    // false-ra, tehát a jelölés csak a mostani előnézetet engedi át —
    // nem veszik el a védelem.
    const markAsFormatted = useCallback(() => {
        updateProject((p: any) => ({ ...p, isProofread: true }));
    }, [updateProject]);

    const generateBookImages = useCallback(async () => {
        if (!project.content || !paginationMeasureRef.current || !isMounted.current) return;
        setLoading(true);
        setProgress(0);
        setCurrentSpread(0);
        setPageCount(0);
        // A korábbi (esetleg nagy) oldalképek azonnal felszabadulnak.
        setPaginatedImages([]);
        imagesRef.current = [];
        captureCtxRef.current = null;

        try {
            const m = paginationMeasureRef.current;
            m.innerHTML = '';
            
            // 1. CALCULATE CORE DIMENSIONS — PONTOSAN a TextEditor.tsx dims useMemo képlete,
            //    a roundLayoutDimensions KÖZÖS kerekítőn keresztül (Task B2).
            //    KORÁBBAN: kerekítés nélküli törtes értékek (A5: 793.70 px) mentek át,
            //    amivel a kivágási ablakok törtes rácsra (873.70) ültek, miközben a
            //    motor 874-es rácson helyezte el a sorokat → oldalankénti drift,
            //    félbevágott betűk az alsó margónál. Most a szerkesztővel BIZTOSAN
            //    ugyanaz az egész-pixeles geometria él.
            const sde = config.size === 'custom'
                ? { w: config.customWidthMm || 210, h: config.customHeightMm || 297 }
                : SIZES[config.size as keyof typeof SIZES] || SIZES['a5'];
            const pw = sde.w * MM_TO_PX;
            const ph = sde.h * MM_TO_PX;

            const dims: LayoutDimensions = roundLayoutDimensions({
                pageWidthPx: pw,
                pageHeightPx: ph,
                mTop: ((config.marginTopMm ?? 20) + (config.bleedMm || 0)) * MM_TO_PX,
                mBottom: ((config.marginBottomMm ?? 20) + (config.bleedMm || 0)) * MM_TO_PX,
                mLeft: ((config.marginLeftMm ?? 20) + (config.bleedMm || 0)) * MM_TO_PX,
                mRight: ((config.marginRightMm ?? 20) + (config.bleedMm || 0)) * MM_TO_PX,
                gutter: (config.gutterMm ?? 0) * MM_TO_PX,
                mirrorMargins: config.mirrorMargins || false,
                startPageNumber: config.startPageNumber || 1,
                blankFirstPage: config.blankFirstPage || false,
                columns: config.columns,
                columnGapMm: config.columnGapMm,
                hyphenation: config.hyphenation,
                // M12: kényszerített szóelválasztás — a belív-előnézet ugyanazt
                // a töréspontkészletet használja, mint a szerkesztő (WYSIWYG)
                hyphenationForce: config.hyphenationForce,
                indentFirstLine: config.indentFirstLine,
                pageBreakStrictness: config.pageBreakStrictness,
                lineBreakStrictness: config.lineBreakStrictness
            });

            setLayoutDims(dims);

            const commonFontFamily = config.fontFamily || 'Times New Roman';
            const commonFontSize = config.fontSize || 12;
            const commonLineHeight = config.lineSpacing || 1.5;

const paperColor = config.paperColor || '#ffffff';
            const isDarkPaper = paperColor === '#1a1a1a' || paperColor === '#000000';
            const baseTextColor = isDarkPaper ? '#dddddd' : '#000000';

            const container = document.createElement('div');
            container.style.cssText = `width:${dims.pageWidthPx}px; position:absolute; top:0; left:0;`;
            
            // JAVÍTÁS: Belív előnézetben ne jelenjenek meg az AI-utasítás jelölések (színezés)
            // - Hangoskönyv (audio) utasítás: szöveg marad, jelölés nélkül
            // - Videó (háttér) utasítás: teljesen kikerül
            const rawContent = (project.content || '').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F]/g, "").trim();
            const sanitized = sanitizeEditorHtml(cleanContentForExport(rawContent));
            setSanitizedHtml(sanitized);

            // UGYANAZOK az osztályok és inline stílusok, mint a szerkesztő contentEl-je:
            // a globális index.css .editor-content szabályai mindenhol érvényesülnek
            // (szerkesztő + mérődoboz + Natív előnézet + fotó-capture), így a tördelés
            // sorra pontosan megegyezik. Nincs több párhuzamos, eltérő CSS-másolat.
            const pubType = (config.publicationType || 'book').toLowerCase();
            const wrapper = document.createElement('div');
            wrapper.className = `content-wrapper editor-content ${pubType}${config.hyphenation ? ' hyphenate' : ''}`;
            wrapper.style.cssText = `width:${dims.pageWidthPx}px; box-sizing:border-box; font-family:${commonFontFamily}; font-size:${commonFontSize}pt; line-height:${commonLineHeight};`;
            wrapper.style.setProperty('--editor-text-color', baseTextColor);
            wrapper.innerHTML = sanitized;
            container.appendChild(wrapper);


            
            // Fix images
            wrapper.querySelectorAll('img').forEach(img => {
                img.style.maxWidth = '100%';
                img.style.height = 'auto';
            });

            m.style.display = 'block';
            m.style.position = 'fixed';
            m.style.top = '0';
            m.style.left = '-10000px';
            m.style.width = `${dims.pageWidthPx}px`;
            m.style.height = `${dims.pageHeightPx}px`;
            m.style.overflow = 'hidden';
            
            m.appendChild(container);


            // ─── B7 (2026-11-07): BETŰTÍPUS-ELŐRETÖLTÉS a tördelés ELŐTT ──────
            // Ha egy egyedi betűtípus (a szöveg span-jaiban vagy a beállított
            // fontFamily) ebben a pillanatban még nincs betöltve, a tördelőmotor
            // a VISSZATARTÓ metrikáival mér — a fotó-rögzítésnél viszont már a
            // valódi font rajzol → más sortörések → tartalom túllóg az oldal
            // alján → LEVÁGOTT BETŰK AZ ALSÓ MARGÓNÁL (fotó mód). Az összes
            // érintett fontot kényszerítetten betöltjük MIELŐTT mér a motor.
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
                wrapper.querySelectorAll('[style*="font-family"]').forEach(el => {
                    const mm2 = /font-family:\s*([^;"]+)/i.exec(el.getAttribute('style') || '');
                    if (mm2) addFamily(mm2[1]);
                });
                await Promise.all([...fontsToLoad].flatMap(f => [
                    document.fonts.load(`12pt "${f}"`).catch(() => {}),
                    document.fonts.load(`bold 12pt "${f}"`).catch(() => {})
                ]));
                if ((document as any).fonts?.ready) await (document as any).fonts.ready;
            } catch { /* nem végzetes */ }


            // Execute the highly optimized layout engine
            let calculatedPageCount = 1;
            await executeLayout(wrapper, dims, (count) => { calculatedPageCount = count; });

            // M7 (2026-11-12): fotó módnál az auto-elválasztás kötőjelei a klónokba
            // bevitt valódi '-' karakterekkel jelennek meg (a html2canvas a CSS-festésű
            // kötőjelet nem tudja rajzolni) — a fotó így a natív belívvel glífusra azonos.
            const hyphenPoints = config.hyphenation ? collectHyphenationPoints(wrapper) : [];

            // ─── 2. kör: LUSTA fotó-előnézet ──────────────────────────────────
            // KORÁBBAN itt a TELJES könyv előre lefotózódott (minden oldal
            // html2canvas, 2× felbontás) → hosszú könyvnél több száz MB
            // memória + főszál-blokkolás (a böngésző látszólag lefagyott).
            // MOST: csak a látható oldalpár + egy kis előrehozott ablak készül
            // el, igény szerint (lásd a lenti capture effektet). Itt csupán a
            // tördelőmotor kimenetét őrizzük meg a későbbi rögzítéshez.
            const isPhoto = config.interiorPreviewMode === 'photo';
            pageGenRef.current += 1;
            pendingCapturesRef.current.clear();
            if (imageCacheRef.current) imageCacheRef.current.clear();
            captureCtxRef.current = isPhoto
                ? { wrapper, dims, cycleHeight: dims.pageHeightPx + GAP_SIZE, hyphenPoints, textColor: baseTextColor }
                : null;
            setProgress(100);

            // BIZTONSÁG (2026-12-11): a tördelőmotor által dúsított DOM is
            // tisztítva kerül a dangerouslySetInnerHTML-be (a style/osztály/
            // data-* megmarad, csak a kódvektorok esnek ki).
            setSanitizedHtml(sanitizeEditorHtml(wrapper.outerHTML));
            setPageCount(calculatedPageCount);
            setPreviewDirty(false);
            
        } catch (e) {
            console.error("Preview Generation Failed:", e);
        } finally {
            setLoading(false);
            // Fotó módban a mérődobozt (és a benne lévő, már eltördelt wrappert)
            // ÉLETBEN tartjuk: ebből készülnek oldalanként a későbbi rögzítések.
            // Renderelt módban nincs rá szükség — azonnal ürítjük.
            if (!captureCtxRef.current && paginationMeasureRef.current) {
                paginationMeasureRef.current.innerHTML = '';
                paginationMeasureRef.current.style.display = 'none';
            }
        }
    }, [project, config, setPaginatedImages]);

    // ─── 2. kör: LUSTA oldalkép-rögzítés (csak a látható oldalpár + előrehozás) ──
    useEffect(() => {
        if (loading) return;
        if (config.interiorPreviewMode !== 'photo') return;
        const ctx = captureCtxRef.current;
        if (!ctx || pageCount === 0) return;

        let cancelled = false;
        const gen = pageGenRef.current;
        // Az aktuális oldalpár AZONNAL készül (a felhasználó ezt látja), a
        // következő pár előrehozása pedig tétlen időben (requestIdleCallback) —
        // így a háttérmunka nem veszi el a kattintásokat a lapozás közben.
        const inRange = (i: number) => i >= 0 && i < pageCount;
        const visible = [currentSpread, currentSpread + 1].filter(inRange);
        const ahead = [currentSpread + 2, currentSpread + 3].filter(inRange);

        const captureOne = async (i: number) => {
            if (cancelled || !isMounted.current || gen !== pageGenRef.current) return;
            if (hasPageImage(imagesRef.current, i) || pendingCapturesRef.current.has(i)) return;
            pendingCapturesRef.current.add(i);
            // 3. kör: az izolált rögzítő keret miatt NEM kell elrejteni a
            // háttér-DOM-ot (a html2canvas már nem az élő dokumentumot
            // klónozza) — így a natív tartalék nézet sem villan el.
            try {
                const node = buildPageNode({
                    dims: ctx.dims, pageIndex: i, cycleHeight: ctx.cycleHeight, wrapper: ctx.wrapper,
                    config, project,
                    paperColor: config.paperColor || '#ffffff',
                    textColor: ctx.textColor,
                    hyphenPoints: ctx.hyphenPoints
                });
                const url = await captureNode(
                    node, ctx.dims.pageWidthPx, ctx.dims.pageHeightPx,
                    previewCaptureScale(), imageCacheRef.current,
                    { timeoutMs: 15000, noSvgFallback: true }
                );
                if (url && isMounted.current && gen === pageGenRef.current) {
                    imagesRef.current = storePageImage(imagesRef.current, i, url);
                    setPaginatedImages(imagesRef.current);
                }
            } catch {
                // Hiba/timeout esetén a NativePage natív (helyes) renderelése
                // marad — nem üres oldal, és nem is áll le a lapozás.
            } finally {
                pendingCapturesRef.current.delete(i);
            }
        };

        // Egy rövid földobott kör, hogy a "Fotó készül…" jelzés kirajzolódjon
        // a nehéz (főszálas) rögzítés ELŐTT.
        const breathe = (ms = 30) => new Promise<void>(res => setTimeout(res, ms));

        (async () => {
            for (const i of visible) {
                if (cancelled || gen !== pageGenRef.current) return;
                await breathe(0);
                await captureOne(i);
            }
            for (const i of ahead) {
                if (cancelled || gen !== pageGenRef.current) return;
                if (hasPageImage(imagesRef.current, i) || pendingCapturesRef.current.has(i)) continue;
                await new Promise<void>(res => {
                    const idle = (window as any).requestIdleCallback;
                    if (typeof idle === 'function') idle(() => res(), { timeout: 2500 });
                    else setTimeout(res, 250);
                });
                if (cancelled || gen !== pageGenRef.current) return;
                await breathe(0);
                await captureOne(i);
            }
        })();

        return () => { cancelled = true; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [loading, currentSpread, pageCount, config.interiorPreviewMode]);

    // Renderelt módra váltáskor / unmountkor a fotó-erőforrások felszabadítása.
    useEffect(() => {
        if (config.interiorPreviewMode !== 'photo') {
            captureCtxRef.current = null;
            imagesRef.current = [];
            setPaginatedImages([]);
            if (paginationMeasureRef.current) {
                paginationMeasureRef.current.innerHTML = '';
                paginationMeasureRef.current.style.display = 'none';
            }
        }
    }, [config.interiorPreviewMode, setPaginatedImages]);

    useEffect(() => () => {
        // Unmount: a mért wrapper ne maradjon a DOM-ban.
        if (paginationMeasureRef.current) paginationMeasureRef.current.innerHTML = '';
    }, []);

    useEffect(() => {
        isMounted.current = true;
        return () => { isMounted.current = false; };
    }, []);

    // JAVÍTÁS: Automatikus generálás ha a preview tabra lépünk és dirty
    useEffect(() => {
        if (activeTab === 'preview' && previewDirty && !loading && isMounted.current) {
            generateBookImages();
        }
    }, [activeTab, previewDirty, loading, generateBookImages]);

    const hNext = () => { if (currentSpread + 2 < pageCount) setCurrentSpread(currentSpread + 2); };
    const hPrev = () => { if (currentSpread - 2 >= 0) setCurrentSpread(currentSpread - 2); };

    function padEmpty() { return "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII="; }

    // DYNAMIC STYLES FOR BOOK LOOK
    const leftPageStyle = {
        backgroundColor: config.paperColor,
        boxShadow: 'inset -15px 0 20px -10px rgba(0,0,0,0.15), -5px 5px 15px rgba(0,0,0,0.15)', // Spine shadow on right, drop shadow left
        transform: 'rotateY(2deg)', // Subtle 3D
        transformOrigin: 'right center'
    };
    const rightPageStyle = {
        backgroundColor: config.paperColor,
        boxShadow: 'inset 15px 0 20px -10px rgba(0,0,0,0.15), 5px 5px 15px rgba(0,0,0,0.15)', // Spine shadow on left, drop shadow right
        transform: 'rotateY(-2deg)', // Subtle 3D
        transformOrigin: 'left center'
    };

    return (
        <div className="h-full flex flex-col">
            {loading ? (
                <div className="flex-1 flex flex-col items-center justify-center space-y-4">
                    <Loader2 className="w-12 h-12 text-indigo-600 animate-spin" />
                    <p className="font-bold text-slate-600 dark:text-slate-400">{translate('bookbinder.preview.paginating')}</p>
                </div>
            ) : pageCount === 0 || previewDirty ? (
                <div className="flex-1 flex flex-col items-center justify-center space-y-6 bg-white dark:bg-slate-800 rounded-2xl border-2 border-dashed dark:border-slate-700">
                    {!isFormatted ? (
                        <div className="text-center max-w-md p-6 bg-red-50 dark:bg-red-900/20 rounded-xl border border-red-200 dark:border-red-900">
                            <AlertTriangle className="w-16 h-16 text-red-500 mx-auto mb-4" />
                            <h3 className="text-xl font-bold text-red-600 dark:text-red-400 mb-2">{translate('bookbinder.preview.formattingRequired')}</h3>
                            <p className="text-red-500/80 dark:text-red-300/80">
                                {translate('bookbinder.preview.formattingRequired.desc')}
                            </p>
                            {/* M9 (2026-11-13): felülírási lehetőség — a felhasználó
                                kérése: „jó lenne ha felajánlaná a formázottként
                                megjelölést egy pipával” */}
                            <label className="mt-5 inline-flex items-center gap-2 cursor-pointer bg-white dark:bg-slate-800 border border-red-200 dark:border-red-900 rounded-lg px-4 py-2.5 hover:border-indigo-400 dark:hover:border-indigo-600 transition-colors">
                                <input type="checkbox" checked={false} onChange={markAsFormatted} className="w-4 h-4 text-indigo-600 rounded focus:ring-indigo-500" />
                                <span className="text-sm font-bold text-slate-700 dark:text-slate-200">{translate('bookbinder.preview.markFormatted')}</span>
                            </label>
                            <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-2">{translate('bookbinder.preview.markFormatted.hint')}</p>
                        </div>
                    ) : (
                        <>
                            <BookOpen className="w-16 h-16 text-slate-300" />
                            <p className="text-xl font-bold dark:text-white">{translate('bookbinder.preview.contentChanged')}</p>
                            <button onClick={generateBookImages} className="bg-indigo-600 text-white px-8 py-3 rounded-xl font-bold flex items-center gap-2 hover:bg-indigo-700 transition-colors shadow-lg">
                                <RefreshCw className="w-5 h-5" /> {translate('bookbinder.preview.regenerate')}
                            </button>
                        </>
                    )}
                </div>
            ) : (
                <div className="flex-1 flex flex-col items-center justify-between py-6">
                    <div className="flex gap-4 mb-6">
                        {PAPER_COLORS.map(c => (
                            <button key={c.id} onClick={() => setConfig(p => ({ ...p, paperColor: c.id }))} className={`w-8 h-8 rounded-full border-2 transition-all ${config.paperColor === c.id ? 'border-indigo-600 scale-110 shadow-lg' : 'border-zinc-200 hover:border-zinc-400'}`} style={{ backgroundColor: c.id }} title={c.label} />
                        ))}
                        <div className="w-px h-10 bg-slate-300 dark:bg-slate-700 mx-2" />
                        <button 
                            onClick={() => setShowExportDialog(true)}
                            className="bg-indigo-600 text-white px-6 py-2 rounded-lg font-bold flex items-center gap-2 hover:bg-indigo-700 transition-colors"
                            title={translate('bookbinder.preview.printSave.tooltip')}
                        >
                            <FileText className="w-5 h-5" /> {translate('bookbinder.preview.printSave')}
                        </button>
                        {!isFormatted && (
                            <p className="text-[11px] text-amber-600 dark:text-amber-400 max-w-[200px] leading-tight self-center">
                                {translate('bookbinder.preview.notFormatted')}
                            </p>
                        )}
                    </div>
                    
                    {/* VISUAL PREVIEW AREA - NATIVE DOM RENDERING */}
                    <div className="relative flex items-center justify-center gap-4 md:gap-10 w-full overflow-hidden flex-1 perspective-[1500px]">
                        <button onClick={hPrev} disabled={currentSpread === 0} className="p-3 bg-white dark:bg-slate-800 rounded-full shadow hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-30 shrink-0 z-10 absolute left-4">
                            <ArrowRight className="w-6 h-6 rotate-180 dark:text-white" />
                        </button>
                        
                        {/* Book Spread Container */}
                        <div className="flex justify-center items-center h-full max-w-[95vw]">
                            {/* Left Page */}
                            <NativePage 
                                pageIndex={currentSpread} 
                                maxPages={pageCount} 
                                layoutDims={layoutDims} 
                                sanitizedHtml={sanitizedHtml} 
                                paginatedImages={paginatedImages}
                                config={config} 
                                project={project} 
                                style={leftPageStyle} 
                                onZoom={config.interiorPreviewMode === 'photo' ? (i) => { setZoomedPage(i); setZoomLevel(1); } : undefined}
                            />
                            
                            {/* Spine Gap - Visual Only */}
                            <div className="w-0 h-full relative z-20">
                                <div className="absolute top-[5%] bottom-[5%] left-1/2 -translate-x-1/2 w-4 bg-gradient-to-r from-black/20 via-black/5 to-black/20 blur-sm pointer-events-none mix-blend-multiply"></div>
                            </div>

                            {/* Right Page */}
                            <NativePage 
                                pageIndex={currentSpread + 1} 
                                maxPages={pageCount} 
                                layoutDims={layoutDims} 
                                sanitizedHtml={sanitizedHtml} 
                                paginatedImages={paginatedImages}
                                config={config} 
                                project={project} 
                                style={rightPageStyle} 
                                onZoom={config.interiorPreviewMode === 'photo' ? (i) => { setZoomedPage(i); setZoomLevel(1); } : undefined}
                            />
                        </div>

                        <button onClick={hNext} disabled={currentSpread + 2 >= pageCount} className="p-3 bg-white dark:bg-slate-800 rounded-full shadow hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-30 shrink-0 z-10 absolute right-4">
                            <ArrowRight className="w-6 h-6 dark:text-white" />
                        </button>
                    </div>
                    
                    <p className="font-bold dark:text-white mt-6 bg-slate-100 dark:bg-slate-800 px-4 py-1 rounded-full shadow-inner text-sm">
                        {currentSpread + 1} - {Math.min(currentSpread + 2, pageCount)} {translate('bookbinder.preview.of')} {pageCount} {translate('bookbinder.preview.page')}
                    </p>
                </div>
            )}
            <div ref={paginationMeasureRef} style={{ display: 'none' }} />

            {/* ZOOM MODAL - csak Fotó módban */}
            {zoomedPage !== null && paginatedImages[zoomedPage] && (
                <div className="fixed inset-0 z-50 bg-black/90 flex flex-col items-center justify-center p-4" onClick={() => setZoomedPage(null)}>
                    <div className="absolute top-4 right-4 flex items-center gap-3">
                        <div className="flex items-center gap-1 bg-white/10 rounded-full p-1">
                            <button onClick={(e) => { e.stopPropagation(); setZoomLevel(z => Math.max(1, z - 1)); }} className="px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white font-bold text-lg">−</button>
                            <span className="text-white text-sm font-bold w-10 text-center">{Math.round(zoomLevel * 100)}%</span>
                            <button onClick={(e) => { e.stopPropagation(); setZoomLevel(z => Math.min(4, z + 1)); }} className="px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white font-bold text-lg">+</button>
                        </div>
                        <button onClick={() => setZoomedPage(null)} className="p-2 bg-white/10 hover:bg-white/20 rounded-full text-white" title={translate('common.close')}>
                            <X className="w-5 h-5" />
                        </button>
                    </div>
                    <div className="overflow-auto max-w-full max-h-[90vh] flex items-center justify-center" onClick={(e) => e.stopPropagation()}>
                        <img
                            src={paginatedImages[zoomedPage]}
                            style={{ transform: `scale(${zoomLevel})`, transformOrigin: 'center', transition: 'transform 0.2s ease' }}
                            className="max-w-none shadow-2xl rounded-sm"
                            draggable={false}
                        />
                    </div>
                </div>
            )}

            {showExportDialog && (
                <PrintExportDialog
                    project={project}
                    config={config}
                    onClose={() => setShowExportDialog(false)}
                />
            )}
        </div>
    );
};

// ─────────────────────────────────────────────────────────────────────────────
// Task B5 (2026-11-06): ZOOM-RUTIN BELÍV — a felhasználó javaslata alapján.
// A natív (renderelt) belív-oldal MOSTANTÓL a szerkesztő zoom-rutinjával
// készül: a tartalom ÉLŐ DOM-ban, a szerkesztővel AZONOS osztályokkal
// (.editor-content …) renderelődik a TELJES (1:1) oldalméretben, majd a kész
// oldalt CSS transform: scale() zsugorítja a képernyő méretére — pont úgy,
// ahogy a szerkesztő zoom-ja (scale = zoom/100) működik.
//
// Miért ez a jó megoldás (WYSIWYG garancia):
//   • Nincs SVG <foreignObject> → nincs MÁSODIK tördelési kontextus, amely a
//     rejtett mérődobozban mért sormagasságoktól néhány tized px-et eltérhetett
//     volna — ez vágta félbe a betűket az alsó margónál.
//   • Nincs párhuzamos CSS (.np-wrap) → a globális index.css .editor-content
//     szabályai érvényesülnek, pontosan mint a szerkesztőben.
//   • A transform NEM számolja újra a layout-ot: arányosan zsugorítja a már
//     kirajzolt oldalt — a zoom sosem vág bele a szövegbe.
//   • A kivágás az OLDAL határánál van (mint a szerkesztő oldalnézete), nem a
//     margóvonalnál → a tördelőmotor ±2px-es tűrése (TOL) itt is pontosan
//     úgy látszik, mint a szerkesztőben.
// Az AI-utasítás színezése továbbra is TILOS a belívben: a tartalom a
// cleanContentForExport() után kerül ide (jelölő span-ek nélkül).
// ─────────────────────────────────────────────────────────────────────────────
const NativePage: React.FC<{
    pageIndex: number, 
    maxPages: number, 
    layoutDims: LayoutDimensions | null, 
    sanitizedHtml: string,
    paginatedImages: string[],
    config: BookConfiguration, 
    project: Project,
    style: any,
    onZoom?: (pageIndex: number) => void
}> = ({ pageIndex, maxPages, layoutDims, sanitizedHtml, paginatedImages, config, project, style, onZoom }) => {
    // ── ZOOM-RUTIN skála: a megjelenítési doboz szélességéből számoljuk,
    //    pontosan mint a szerkesztőben a zoom (scale → transform). ──
    const boxRef = useRef<HTMLDivElement>(null);
    const [zoomScale, setZoomScale] = useState(0);
    const W = layoutDims?.pageWidthPx || 0;
    useEffect(() => {
        const el = boxRef.current;
        if (!el || W <= 0) return;
        const update = () => { const w = el.clientWidth; if (w > 0) setZoomScale(w / W); };
        update();
        const ro = new ResizeObserver(update);
        ro.observe(el);
        return () => ro.disconnect();
    }, [W]);

    if (pageIndex >= maxPages || !layoutDims) {
        return (
            <div ref={boxRef} className="relative h-full max-h-[85vh] transition-transform duration-500 ease-out" style={{ ...style, aspectRatio: `${SIZES[config.size as keyof typeof SIZES]?.w || 1}/${SIZES[config.size as keyof typeof SIZES]?.h || 1.4}` }} />
        );
    }

    const { pageWidthPx, pageHeightPx, mTop, mBottom, mLeft, mRight, gutter, mirrorMargins } = layoutDims;
    const cycleHeight = pageHeightPx + GAP_SIZE;
    const absNum = (config.startPageNumber || 1) + pageIndex;
    const isEven = absNum % 2 === 0;

    // Tartalomhoz igazított margó-célok (Task B5) — a tördelőmotor
    // applyBlockMirrorMargin() logikája szerint: nem-mirror módban a gutter a
    // bal oldalon ül (paddingLeft = mLeft + gutter), mirror módban páros oldalon
    // mRight, páratlan oldalon mLeft + gutter. KORÁBBAN a nem-mirror ág
    // elhagyta a gutter-t → a header/footer a tartalomhoz képest balra csúszott.
    const targetL = mirrorMargins ? (isEven ? mRight : (mLeft + gutter)) : (mLeft + gutter);
    const targetR = mirrorMargins ? (isEven ? (mLeft + gutter) : mRight) : mRight;

    const paperCol = config.paperColor || '#ffffff';
    const isDark = paperCol === '#1a1a1a' || paperCol === '#000000';
    const baseTextColor = isDark ? '#dddddd' : '#000000';

    const footerContent = (config.footerText || '').trim();
    let pageNumDisplay = '';
    if (config.showPageNumbers) {
        const formattedNum = formatPageNumber(absNum, config.pageNumberStyle);
        if (!footerContent) pageNumDisplay = `- ${formattedNum} -`;
        else if (!footerContent.includes('[OLDALSZÁM]')) pageNumDisplay = `${footerContent} - ${formattedNum}`;
        else pageNumDisplay = footerContent;
    } else {
        pageNumDisplay = footerContent;
    }
    pageNumDisplay = pageNumDisplay.replace('[CÍM]', project.title || '').replace('[OLDALSZÁM]', formatPageNumber(absNum, config.pageNumberStyle));
    const headerDisplay = (config.headerText || '').replace('[CÍM]', project.title || '').replace('[OLDALSZÁM]', formatPageNumber(absNum, config.pageNumberStyle));

    // Offset a teljes, eltördelt tartalomhoz: a kért oldal CÍME kerül a vágómező
    // tetejére (a wrapper saját padding-top-ja adja a felső margót) — pontosan
    // úgy, ahogy a szerkesztőben az oldalak a folyamatos tartalomra simulnak.
    const contentTopOffset = pageIndex * cycleHeight;

    const pageImg = paginatedImages?.[pageIndex];

    return (
        <div ref={boxRef} className="relative h-full max-h-[85vh] transition-transform duration-500 ease-out flex items-center justify-center overflow-hidden"
             style={{ ...style, aspectRatio: `${pageWidthPx}/${pageHeightPx}` }}>

            {onZoom && pageImg ? (
                <button
                    onClick={() => onZoom(pageIndex)}
                    className="absolute top-2 right-2 z-20 p-2 bg-black/50 hover:bg-black/70 text-white rounded-full shadow-lg transition-colors"
                    title={translate('bookbinder.preview.zoomIn')}
                >
                    <ZoomIn className="w-5 h-5" />
                </button>
            ) : null}

            {/* 2. kör: a fotó-rögzítés lustán, lapozáskor készül — amíg tart,
                a natív tartalom látszik, ezzel a jelzéssel. */}
            {config.interiorPreviewMode === 'photo' && !pageImg ? (
                <div className="absolute inset-0 z-10 flex items-center justify-center gap-2 bg-white/30 dark:bg-black/20 pointer-events-none">
                    <Loader2 className="w-5 h-5 text-indigo-500 animate-spin" />
                    <span className="text-xs font-bold text-slate-500 dark:text-slate-300">
                        {translate('bookbinder.preview.photoPending')}
                    </span>
                </div>
            ) : null}

            {pageImg ? (
                /* Fotó mód: rögzített PNG — SVG viewBox arányos skálázás (változatlan) */
                <svg viewBox={`0 0 ${pageWidthPx} ${pageHeightPx}`} style={{ width: '100%', height: '100%' }}>
                    <image href={pageImg} width={pageWidthPx} height={pageHeightPx} />
                </svg>
            ) : zoomScale > 0 ? (
                /* ── NATÍV MÓD — ZOOM-RUTIN (Task B5) ─────────────────────────────
                   A teljes (1:1) oldalméretű ÉLŐ DOM-oldal, a szerkesztővel azonos
                   osztályokkal (a sanitizedHtml-ben lévő wrapper .editor-content),
                   majd transform: scale() zsugorítja a megjelenítési méretre —
                   pont, ahogy a szerkesztő zoom-ja. A transform NEM tördeli újra
                   a szöveget, ezért betűt sosem vághat le. A kivágás az OLDAL
                   határánál van (mint a szerkesztő oldalnézete), nem a margóvonalnál. */
                <div style={{
                    position: 'absolute', top: 0, left: 0,
                    width: `${pageWidthPx}px`, height: `${pageHeightPx}px`,
                    backgroundColor: paperCol, color: baseTextColor,
                    overflow: 'hidden',
                    transform: `scale(${zoomScale})`, transformOrigin: 'top left',
                }}>
                    {/* A TELJES, eltördelt tartalom: a kért oldal címét illesztjük a
                        vágómező tetejére; a wrapper saját padding-top-ja adja a felső
                        margót — pontosan mint a szerkesztő folyamatos tartalma */}
                    <div
                        className="sa-native-page-content"
                        style={{ position: 'absolute', top: `-${contentTopOffset}px`, left: 0, width: `${pageWidthPx}px` }}
                        dangerouslySetInnerHTML={{ __html: sanitizedHtml }}
                    />

                    {/* Header overlay (margin sáv, a tartalom margó-céljaihoz igazítva) */}
                    <div style={{ 
                        position: 'absolute', top: 0, 
                        left: `${targetL}px`, 
                        width: `${pageWidthPx - targetL - targetR}px`, 
                        height: `${mTop}px`, 
                        display: 'flex', alignItems: 'center', 
                        justifyContent: (() => {
                            const align = config.headerAlignment || 'outer';
                            if (align === 'center') return 'center';
                            if (align === 'left') return 'flex-start';
                            if (align === 'right') return 'flex-end';
                            if (align === 'inner') return config.mirrorMargins ? (isEven ? 'flex-end' : 'flex-start') : 'flex-end';
                            return config.mirrorMargins ? (isEven ? 'flex-start' : 'flex-end') : 'flex-start';
                        })(), 
                        fontSize: `${config.headerStyle?.fontSize || 8}pt`, 
                        color: config.headerStyle?.color || '#999', 
                        fontFamily: config.headerStyle?.fontFamily || 'serif', 
                        // M20-1 (2026-11-14): a fejléc dölt/kövér/aláhúzott
                        // beállításai itt hiányoztak — a szerkesztőben dölt,
                        // a könyvkötő-előnézetben álló betűk jelentek meg.
                        fontStyle: config.headerStyle?.isItalic ? 'italic' : 'normal',
                        fontWeight: config.headerStyle?.isBold ? 'bold' : 'normal',
                        textDecoration: config.headerStyle?.isUnderline ? 'underline' : 'none',
                        backgroundColor: paperCol, zIndex: 10, boxSizing: 'border-box' 
                    }}>
                        {headerDisplay}
                    </div>

                    {/* Footer overlay (margin sáv) */}
                    <div style={{ 
                        position: 'absolute', bottom: 0, 
                        left: `${targetL}px`, 
                        width: `${pageWidthPx - targetL - targetR}px`, 
                        height: `${mBottom}px`, 
                        display: 'flex', alignItems: 'center', justifyContent: 'center', 
                        fontSize: `${config.footerStyle?.fontSize || 8}pt`, 
                        color: config.footerStyle?.color || '#999', 
                        fontFamily: config.footerStyle?.fontFamily || 'serif', 
                        // M20-1: lábléc-stílus átvitel (ugyanaz, mint fent)
                        fontStyle: config.footerStyle?.isItalic ? 'italic' : 'normal',
                        fontWeight: config.footerStyle?.isBold ? 'bold' : 'normal',
                        textDecoration: config.footerStyle?.isUnderline ? 'underline' : 'none',
                        backgroundColor: paperCol, zIndex: 10 
                    }}>
                        {pageNumDisplay}
                    </div>
                </div>
            ) : null}
        </div>
    );
};
