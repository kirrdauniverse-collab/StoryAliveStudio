import React, { useEffect, useState } from 'react';
import { t as translate } from '../services/i18n';
import localforage from 'localforage';
import { Sparkles, CheckCircle, Trash2, X, Eye, Check } from './Icons';
import { TOOLTIPS } from './tooltips';
import { AIFixSuggestion, BookConfiguration } from '../types';
import { LayoutDimensions } from './editor/EditorLayoutEngine';
import { sanitizeEditorHtml, sanitizeSnippetHtml } from './editor/HtmlSanitizer';
import { preserveAcceptedAiFormatting } from '../services/ai/aiFormatDom';
import { logger } from '../services/loggerService';
import { downloadFullSuggestionPanelDiagnosticExport, downloadSuggestionDiagnosticExport } from '../services/ai/suggestionDiagnosticExport';

interface TextEditorSidebarProps {
    suggestions: AIFixSuggestion[];
    setSuggestions: (s: AIFixSuggestion[]) => void;
    acceptAllSuggestions: () => void;
    rejectAllSuggestions: () => void;
    scrollToSuggestion: (s: AIFixSuggestion) => void;
    rejectSuggestion: (s: AIFixSuggestion) => void;
    applySuggestion: (s: AIFixSuggestion) => void;
    restoreRejectedSuggestion: (s: AIFixSuggestion) => boolean;
    saveSelection: () => void;
    dims?: LayoutDimensions;
    config?: BookConfiguration;
    projectId: string;
}

const rejectedSuggestionsKey = (projectId: string) => 'sa_rejected_suggestions_' + encodeURIComponent(projectId);

const readRejectedSuggestions = (projectId: string): any[] => {
    if (typeof window === 'undefined') return [];
    try {
        const value = JSON.parse(window.localStorage.getItem(rejectedSuggestionsKey(projectId)) || '[]');
        return Array.isArray(value) ? value : [];
    } catch { return []; }
};

const rejectedDiagnosticArchivePrefix = (projectId: string) =>
    `sa_rejected_diagnostic_${encodeURIComponent(projectId || 'global')}_`;

const readRejectedDiagnosticArchive = async (projectId: string): Promise<any[]> => {
    try {
        const prefix = rejectedDiagnosticArchivePrefix(projectId);
        const keys = (await localforage.keys()).filter(key => key.startsWith(prefix));
        const values = await Promise.all(keys.map(key => localforage.getItem<any>(key)));
        return values.filter(Boolean);
    } catch (error) {
        logger.warn(`Sidebar: a tartós AI-diagnosztikai archívum nem olvasható: ${String(error)}`, 'UI');
        return [];
    }
};

const isFormattingSuggestionType = (type: unknown): boolean =>
    /^(formázás|formatálás|formatting|format)$/i.test(String(type || '').trim());

// The preview and accepted editor content pass through the same safe, block-level
// typography preservation so the two views cannot disagree about inline styles.
const prepareFormattingPreviewHtml = (html: string): string => {
    const safeHtml = sanitizeEditorHtml(html);
    if (typeof document === 'undefined') return safeHtml;
    const wrapper = document.createElement('div');
    wrapper.innerHTML = safeHtml;
    preserveAcceptedAiFormatting(wrapper);
    return wrapper.innerHTML;
};

export const TextEditorSidebar: React.FC<TextEditorSidebarProps> = ({
    suggestions, setSuggestions, acceptAllSuggestions, rejectAllSuggestions,
    scrollToSuggestion, rejectSuggestion, applySuggestion, restoreRejectedSuggestion, saveSelection,
    dims, config, projectId
}) => {
    const [rejected, setRejected] = useState<any[]>(() => readRejectedSuggestions(projectId));
    // Rejected candidates must be visible immediately; never hide the only place
    // where a user can inspect why an AI edit was held back.
    const [showRejected, setShowRejected] = useState(() => readRejectedSuggestions(projectId).length > 0);

    useEffect(() => {
        let active = true;
        const refreshRejected = () => {
            const localItems = readRejectedSuggestions(projectId);
            setRejected(localItems);
            void readRejectedDiagnosticArchive(projectId).then(archivedItems => {
                if (!active) return;
                const merged = new Map<string, any>();
                [...localItems, ...archivedItems].forEach(item => {
                    if (item?.id) merged.set(String(item.id), item);
                });
                const next = [...merged.values()];
                setRejected(next);
                if (next.length > 0) setShowRejected(true);
            });
        };
        refreshRejected();
        window.addEventListener('sa-rejected-suggestions-updated', refreshRejected);
        window.addEventListener('storage', refreshRejected);
        return () => {
            active = false;
            window.removeEventListener('sa-rejected-suggestions-updated', refreshRejected);
            window.removeEventListener('storage', refreshRejected);
        };
    }, [projectId]);

    const updateRejected = (next: any[]) => {
        const keepIds = new Set(next.map(item => String(item?.id || '')));
        const removed = rejected.filter(item => item?.id && !keepIds.has(String(item.id)));
        removed.forEach(item => {
            const archiveKey = rejectedDiagnosticArchivePrefix(projectId) + String(item.id);
            void localforage.removeItem(archiveKey).catch(error =>
                logger.warn(`Sidebar: diagnosztikai archívum törlése sikertelen: ${String(error)}`, 'UI')
            );
        });
        setRejected(next);
        try {
            window.localStorage.setItem(rejectedSuggestionsKey(projectId), JSON.stringify(next));
        } catch { /* IndexedDB is the durable source; the visible list remains in memory. */ }
    };

    if (suggestions.length === 0 && rejected.length === 0) return null;

    // Helper to clean explanation text - keep some basic tags if present
    const cleanText = (text: string) => text.trim();
    const reasonText = (code?: string) => ({
        'unchanged-snippet': 'változatlan szövegrész (a modell nem javított rajta)',
        'source-quote-not-exact': 'a modell pontatlanul idézte a forrásszöveget',
        'invented-quote': 'a modell nem létező szövegrészt idézett',
        'empty-suggestion': 'üres javaslat',
        'technical-artifact': 'technikai töredéket adott vissza (például HTML vagy JSON részlet)',
        'foreign-language-replacement': 'a javaslat másik nyelvre cserélte a szöveget',
        'unchanged-after-cleanup': 'tisztítás után sem változott a szöveg',
        'missing-required-field': 'hi\u00e1nyos javaslatmez\u0151',
        'fix-unrelated-word-replacement': 'a jav\u00edt\u00e1s egym\u00e1shoz nem hasonl\u00edt\u00f3 szavakat cser\u00e9lt fel',
        'fix-changed-number-or-date': 'a javaslat megváltoztatott egy számot, évszámot vagy dátumot',
        'fix-ambiguous-word-boundary': 'a javaslat egy szó egybe- vagy különírását változtatná meg; a nyelvtani környezet emberi ellenőrzést igényel',
        'fix-hyphenated-word-rewrite': 'a kötőjeles szó átírása elválasztás vagy szándékos kötőjelezés is lehet',
        'fix-possible-proper-name-change': 'a javaslat egy lehetséges személy- vagy helynevet változtatna meg',
        'format-changed-punctuation': 'a form\u00e1z\u00e1s megv\u00e1ltoztatta az \u00edr\u00e1sjeleket',
        'suggestion-changed-image-placeholder': 'a javaslat megv\u00e1ltoztatta a k\u00e9p hely\u0151rz\u0151j\u00e9t',
        'suggestion-changed-image': 'a javaslat megv\u00e1ltoztatta a k\u00e9pet',
        'suggestion-changed-instruction-marker': 'a javaslat megv\u00e1ltoztatta a be\u00e1gyazott utas\u00edt\u00e1s jel\u00f6l\u0151j\u00e9t',
        'html-parser-unavailable': 'a HTML form\u00e1tum biztons\u00e1gos ellen\u0151rz\u00e9se nem siker\u00fclt',
        'invalid-suggestion': 'a javaslat szerkezete hibás vagy hiányos',
        'proofread-change-too-large': 'a módosítás túl nagy az egyszerű korrektúrához',
        'fix-added-content': 'a javítás több új tartalmi szót adott hozzá',
        'fix-change-too-large': 'a javítás túl nagy, valószínűleg új tartalmat adott hozzá',
        'explanation-language-mismatch': 'a modell indoklása nem a felület nyelvén érkezett',
        'format-changed-manuscript-words': 'a formázás közben a kézirat szövege is megváltozott',
        'format-dropped-image': 'a javaslat kihagyott egy képet',
        'format-dropped-instruction-marker': 'a javaslat kihagyott egy utasításjelölőt',
        'invalid-item': 'a modell eredménye nem értelmezhető javaslatként',
        'invalid-model-response': 'a modell teljes nyers válasza nem felelt meg a várt JSON-javaslatsémának',
    } as Record<string, string>)[code || ''] || code || 'ismeretlen ok';
    const chunkLabel = (s: AIFixSuggestion) => (s.chunkIndex !== undefined && s.chunkCount)
        ? `${s.chunkIndex + 1}/${s.chunkCount}. csomag` : null;

    // Helper to translate/format type
    const formatType = (type: string) => {
        const map: Record<string, string> = {
            'Spelling': 'Helyesírás',
            'Grammar': 'Nyelvtan',
            'Style': 'Stílus',
            'Formatting': 'Formázás',
            'Repetition': 'Ismétlés',
            'Formatálás': 'Formázás',
            'fix': 'Javítás',
            'proofread': 'Korrektúra',
            'format': 'Formázás',
            'expand': 'Bővítés',
            'continue': 'Folytatás'
        };
        return map[type] || type;
    };

    return (
        <div className="w-80 h-full max-h-full min-h-0 bg-[var(--ui-bg)] border-l border-[var(--ui-border)] flex flex-col shadow-2xl animate-fade-in-right z-50">
            <div className="p-4 border-b dark:border-zinc-800 flex justify-between items-center bg-zinc-50 dark:bg-zinc-800/50">
                <h3 className="font-black text-[10px] uppercase tracking-widest text-indigo-600 dark:text-indigo-400 flex items-center gap-2"><Sparkles className="w-4 h-4" /> AI Javaslatok ({suggestions.length})</h3>
                <div className="flex gap-2">
                    <button 
                        title={TOOLTIPS.ai.acceptAll}
                        onClick={(e) => { 
                            e.stopPropagation(); 
                            e.preventDefault();
                            logger.info("SIDEBAR: 'Mindent Elfogad' gomb megnyomva.", "UI");
                            acceptAllSuggestions(); 
                        }} 
                        className="text-emerald-600 hover:text-emerald-700 p-1 hover:bg-emerald-50 rounded transition-colors" 
                    >
                        <CheckCircle className="w-5 h-5" />
                    </button>
                    <button 
                        title={TOOLTIPS.ai.rejectAll}
                        onClick={(e) => { 
                            e.stopPropagation(); 
                            e.preventDefault();
                            logger.info("SIDEBAR: 'Mindent Elutasít' gomb megnyomva.", "UI");
                            rejectAllSuggestions(); 
                        }} 
                        className="text-red-500 hover:text-red-600 p-1 hover:bg-red-50 rounded transition-colors" 
                    >
                        <Trash2 className="w-5 h-5" />
                    </button>
                    <button 
                        title={translate('common.close')}
                        onClick={(e) => { 
                            e.stopPropagation(); 
                            e.preventDefault();
                            setSuggestions([]); 
                        }} 
                        className="text-zinc-400 hover:text-zinc-600 p-1 hover:bg-zinc-100 rounded transition-colors"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>
            </div>
            {(suggestions.length > 0 || rejected.length > 0) && (
                <button
                    type="button"
                    data-testid="suggestion-diagnostic-download-header"
                    aria-label="Teljes AI diagnosztika letöltése"
                    className="mx-3 mt-2 rounded bg-amber-100 px-3 py-2 text-[10px] font-black text-amber-950 hover:bg-amber-200 dark:bg-amber-900/50 dark:text-amber-100 dark:hover:bg-amber-900"
                    title="A teljes AI-futás diagnosztikája: minden javaslat, félretett elem, modellválasz és megőrzött alkalmazásnapló"
                    onClick={(e) => {
                        e.stopPropagation();
                        e.preventDefault();
                        const filename = downloadFullSuggestionPanelDiagnosticExport(
                            suggestions,
                            rejected,
                            projectId,
                            logger.getLogs(),
                        );
                        logger.info(`SIDEBAR: Teljes AI-diagnosztika letöltve (${filename}).`, 'UI');
                    }}
                >
                    TELJES AI-DIAGNOSZTIKA LETÖLTÉSE
                </button>
            )}
            <div
                data-testid="suggestion-panel-scroll"
                role="region"
                aria-label="Görgethető AI javaslatok"
                tabIndex={0}
                className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4 custom-scrollbar"
                style={{ minHeight: 0, overflowY: 'auto', overflowX: 'hidden', overscrollBehavior: 'contain', WebkitOverflowScrolling: 'touch', scrollbarGutter: 'stable' }}
            >
                {suggestions.map(s => (
                    <div key={s.id} className="p-3 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 shadow-sm hover:border-indigo-300 transition-colors">
                        <div className="flex justify-between items-start mb-2">
                            <span className={`text-[8px] font-black uppercase px-1.5 py-0.5 rounded ${s.type === 'Formázás' || s.type === 'Formatálás' ? 'bg-orange-100 text-orange-700' : 'bg-indigo-100 dark:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300'}`}>
                                {formatType(s.type)}
                            </span>
                            <div className="flex gap-1">
                                <button onClick={() => scrollToSuggestion(s)} className="p-1 text-blue-500 hover:bg-blue-50 rounded" title="Mutasd a helyét"><Eye className="w-4 h-4" /></button>
                                <button onClick={() => rejectSuggestion(s)} className="p-1 text-red-500 hover:bg-red-50 rounded" title="Elutasítás"><X className="w-4 h-4" /></button>
                                <button 
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        e.preventDefault();
                                        saveSelection();
                                        logger.info(`SIDEBAR: Egyedi elfogadás kattintva (ID: ${s.id}, Típus: ${s.type})`, "UI");
                                        applySuggestion(s);
                                    }} 
                                    className="p-1 text-emerald-600 hover:bg-emerald-50 rounded" 
                                    title="Elfogadás"
                                >
                                    <Check className="w-4 h-4" />
                                </button>
                            </div>
                        </div>
                        {/* A diagnosztika gomb szándékosan a kártya tetején, az
                            előnézet előtt van: a hosszú formázási előnézet alatt
                            görgetés nélkül elérhetetlen volt. */}
                        <button
                            type="button"
                            data-testid="suggestion-diagnostic-download"
                            aria-label="Diagnosztika letöltése"
                            className="mb-2 w-full rounded bg-amber-100 px-2 py-2 text-[10px] font-black text-amber-900 hover:bg-amber-200 dark:bg-amber-900/40 dark:text-amber-100 dark:hover:bg-amber-900/60"
                            title="Ideiglenes diagnosztika: teljes modellválasz és HTML-elemek JSON-fájlban"
                            onClick={(e) => {
                                e.stopPropagation();
                                e.preventDefault();
                                const filename = downloadSuggestionDiagnosticExport(s);
                                logger.info(`SIDEBAR: Ideiglenes javaslat-diagnosztika letöltve (${filename}).`, 'UI');
                            }}
                        >
                            Diagnosztika letöltése{s.diagnosticExport?.chunks?.length ? ' (teljes modellválasszal)' : ''}
                        </button>
                        {isFormattingSuggestionType(s.type) ? (
                            <div
                                className="relative group rounded-lg bg-indigo-50/10 mb-2 transition-colors duration-300"
                            >
                                <div className="text-[7px] uppercase font-black text-indigo-400 mb-2 flex items-center justify-center gap-1 tracking-[0.2em] py-1 border-b border-indigo-100/20">
                                    <Sparkles className="w-3 h-3" /> Új Formátum Előnézet
                                </div>
                                <div
                                    className="bg-white rounded shadow-inner relative mx-auto my-2 border border-zinc-200"
                                    role="region"
                                    aria-label="Görgethető formázási előnézet"
                                    tabIndex={0}
                                    style={{
                                        width: '100%',
                                        height: '320px',
                                        maxHeight: '40vh',
                                        minHeight: '220px',
                                        overflowY: 'auto',
                                        overflowX: 'auto',
                                        overscrollBehavior: 'auto',
                                        WebkitOverflowScrolling: 'touch',
                                        scrollbarGutter: 'stable'
                                    }}
                                >
                                    <div
                                        className="editor-content book ai-formatted select-none"
                                        style={{
                                            width: '100%',
                                            minHeight: '100%',
                                            height: '100%',
                                            columnWidth: 'auto',
                                            columnGap: '16px',
                                            columnFill: 'auto',
                                            columnRule: '1px solid #e4e4e7',
                                            padding: '14px 16px',
                                            fontFamily: config?.fontFamily || 'Times New Roman',
                                            fontSize: `${config?.fontSize || 12}pt`,
                                            lineHeight: config?.lineSpacing || 1.5,
                                            overflowWrap: 'anywhere',
                                            backgroundColor: config?.paperColor || '#ffffff',
                                            color: '#111827',
                                            boxSizing: 'border-box'
                                        }}
                                        dangerouslySetInnerHTML={{ __html: prepareFormattingPreviewHtml(s.suggestedSnippet) }}
                                    />
                                </div>
                                <div className="mt-1 flex justify-center pb-2">
                                    <button
                                        type="button"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            e.preventDefault();
                                            saveSelection();
                                            applySuggestion(s);
                                        }}
                                        className="text-[9px] font-bold text-indigo-600 bg-indigo-50 hover:bg-indigo-100 px-4 py-2 rounded-full shadow-sm border border-indigo-100 transition-colors uppercase tracking-widest"
                                    >
                                        Kattints az alkalmazáshoz
                                    </button>
                                </div>                                <div className="p-2 bg-zinc-50 dark:bg-zinc-900/30 rounded-b-lg border-t dark:border-zinc-700">
                                    <div className="text-[7px] uppercase font-bold text-zinc-400 mb-1">Eredeti (Formázatlan):</div>
                                    <div
                                        data-testid="suggestion-original-scroll"
                                        role="region"
                                        aria-label="Görgethető eredeti szöveg"
                                        tabIndex={0}
                                        className="text-[9px] text-zinc-400 line-through italic opacity-60 overflow-y-auto custom-scrollbar editor-content"
                                        style={{ height: '220px', maxHeight: '40vh', minHeight: '120px', overflowY: 'auto', overflowX: 'auto', overscrollBehavior: 'auto', WebkitOverflowScrolling: 'touch', scrollbarGutter: 'stable', pointerEvents: 'auto', columnWidth: '220px', columnGap: '12px', columnFill: 'auto', columnRule: '1px solid #e4e4e7', boxSizing: 'border-box', padding: '8px' }}
                                        dangerouslySetInnerHTML={{ __html: sanitizeSnippetHtml(s.originalSnippet) }}
                                    ></div>
                                </div>
                            </div>
                        ) : s.type === 'Kép' ? (
                            <>
                                <div className="text-[10px] text-zinc-500 line-through mb-1 italic opacity-60 editor-content pointer-events-none" dangerouslySetInnerHTML={{ __html: sanitizeSnippetHtml(s.originalSnippet) }}></div>
                                <img src={s.imageUrl} alt="AI Javaslat" className="w-full h-auto rounded-md mb-2" />
                            </>
                        ) : (
                            <>
                                <div className="text-[10px] text-zinc-500 line-through mb-1 italic opacity-60 editor-content pointer-events-none" dangerouslySetInnerHTML={{ __html: sanitizeSnippetHtml(s.originalSnippet) }}></div>
                                <div className="text-xs font-bold text-zinc-900 dark:text-white mb-2 leading-snug editor-content pointer-events-none" dangerouslySetInnerHTML={{ __html: sanitizeSnippetHtml(s.suggestedSnippet) }}></div>
                            </>
                        )}
                        {chunkLabel(s) && <p className="text-[9px] font-bold text-zinc-400 mb-1">{chunkLabel(s)}</p>}
                        {s.validationWarning && <p className="text-[9px] font-bold text-amber-600 bg-amber-50 dark:bg-amber-900/30 rounded px-2 py-1 mb-2">⚠ Ellenőrzési figyelmeztetés: {reasonText(s.validationWarning)} — te döntesz róla.</p>}
                        {s.independentReviewWarning && <p className="text-[9px] font-bold text-amber-600 bg-amber-50 dark:bg-amber-900/30 rounded px-2 py-1 mb-2">⚠ Független ellenőrző: bizonytalan vagy nem adott érvényes döntést. A javaslat megmaradt, te döntesz róla. ({s.independentReviewWarning})</p>}
                        <p className="text-[9px] text-zinc-400 border-t dark:border-zinc-700 pt-2">{cleanText(s.explanation)}</p>
                        {s.modelExplanationOriginal && (
                            <details className="mt-2 text-[9px] text-zinc-500">
                                <summary className="cursor-pointer underline">Eredeti modell-indoklás megtekintése</summary>
                                <p className="mt-1 whitespace-pre-wrap">{s.modelExplanationOriginal}</p>
                            </details>
                        )}
                    </div>
                ))}
                {rejected.length > 0 && (
                    <div className="border-t dark:border-zinc-700 pt-3">
                        <div className="flex items-center gap-2">
                            <button
                                onClick={() => setShowRejected(v => !v)}
                                aria-expanded={showRejected}
                                className="min-w-0 flex-1 flex items-center justify-between text-left text-[10px] font-black uppercase tracking-widest text-amber-600 dark:text-amber-400"
                            >
                                <span>Automatikusan kiszűrt · ellenőrzésre félretéve ({rejected.length})</span>
                                <span>{showRejected ? '▾' : '▸'}</span>
                            </button>
                            <button
                                type="button"
                                title="Az összes félretett javaslat törlése"
                                aria-label="Az összes félretett javaslat törlése"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    e.preventDefault();
                                    if (window.confirm('Biztosan törlöd az összes félretett javaslatot? Ez a művelet nem vonható vissza.')) {
                                        updateRejected([]);
                                        logger.info('SIDEBAR: Az összes félretett AI-javaslat törölve.', 'UI');
                                    }
                                }}
                                className="shrink-0 inline-flex items-center gap-1 rounded px-2 py-1 text-[9px] font-bold text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                            >
                                <Trash2 className="w-3.5 h-3.5" />
                                Összes törlése
                            </button>
                        </div>
                        {showRejected && rejected.map((r: any) => (
                            <div key={r.id} className="mt-3 p-3 rounded border border-amber-200 dark:border-amber-900 bg-amber-50/50 dark:bg-amber-900/10 space-y-2">
                                <p className="text-[9px] font-bold text-amber-700 dark:text-amber-300">
                                    Ellenőrzési ok: {reasonText(r.validationWarning)}{chunkLabel(r) ? ` · ${chunkLabel(r)}` : ''}
                                </p>
                                {r.originalSnippet ? (
                                    <div>
                                        <p className="text-[8px] uppercase font-black tracking-wide text-zinc-500 mb-1">Eredeti szöveg</p>
                                        <div className="text-[10px] line-through opacity-70 max-h-36 overflow-y-auto custom-scrollbar editor-content bg-white/70 dark:bg-zinc-900/40 rounded p-2" dangerouslySetInnerHTML={{ __html: sanitizeSnippetHtml(String(r.originalSnippet)) }} />
                                    </div>
                                ) : null}
                                {r.suggestedSnippet ? (
                                    <div>
                                        <p className="text-[8px] uppercase font-black tracking-wide text-zinc-500 mb-1">A modell javaslata</p>
                                        <div className="text-[10px] font-semibold max-h-48 overflow-y-auto custom-scrollbar editor-content bg-white/70 dark:bg-zinc-900/40 rounded p-2" dangerouslySetInnerHTML={{ __html: sanitizeSnippetHtml(String(r.suggestedSnippet)) }} />
                                    </div>
                                ) : null}
                                {!r.originalSnippet && !r.suggestedSnippet && r.rawOutput ? (
                                    <div>
                                        <p className="text-[8px] uppercase font-black tracking-wide text-zinc-500 mb-1">A modell teljes nyers válasza</p>
                                        <pre className="text-[9px] whitespace-pre-wrap break-words max-h-72 overflow-y-auto custom-scrollbar bg-white/70 dark:bg-zinc-900/40 rounded p-2">{String(r.rawOutput)}</pre>
                                    </div>
                                ) : null}
                                {r.explanation ? <p className="text-[9px] text-zinc-500 border-t border-amber-200/70 pt-2">{String(r.explanation)}</p> : null}
                                {r.modelExplanationOriginal ? (
                                    <details className="text-[9px] text-zinc-500">
                                        <summary className="cursor-pointer underline">Eredeti modell-indoklás megtekintése</summary>
                                        <p className="mt-1 whitespace-pre-wrap">{String(r.modelExplanationOriginal)}</p>
                                    </details>
                                ) : null}
                                <div className="flex flex-wrap gap-3 pt-1">
                                    {!(r.type === 'format' || r.type === 'Formatting' || r.type === 'Formázás' || r.type === 'Formatálás') && <button className="text-[9px] font-black text-blue-600 underline" onClick={() => scrollToSuggestion(r)}>Mutasd a helyét</button>}
                                    {r.validationWarning !== 'invalid-model-response' && <button className="text-[9px] font-black text-indigo-600 underline" onClick={() => {
                                        const restored = restoreRejectedSuggestion({ ...r, validationWarning: r.validationWarning } as AIFixSuggestion);
                                        if (restored) updateRejected(rejected.filter((x: any) => x.id !== r.id));
                                    }}>{isFormattingSuggestionType(r.type) ? 'Összefűzés a teljes formázással' : 'Visszaállítás a javaslatok közé'}</button>}
                                    <button
                                        type="button"
                                        className="text-[9px] font-black text-red-600 underline"
                                        onClick={() => updateRejected(rejected.filter((x: any) => x.id !== r.id))}
                                        title="Félretett javaslat törlése"
                                    >Törlés</button>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
};
