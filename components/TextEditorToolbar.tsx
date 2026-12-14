import React, { useRef } from 'react';
import {
    Bold, Italic, Underline, AlignLeft, AlignCenter, AlignRight, AlignJustify, Palette,
    Undo, Redo, FileText, Settings, RotateCw, Folder,
    Plus, ImagePlus, Search, Save, Wand2, ArrowRight, Upload, Trash2, Layers, ListTree, Code, Loader2, X, RefreshCw
} from './Icons';
import { TEXT_TYPES, SCREENPLAY_TEXT_TYPES, FONT_FAMILIES, FONT_SIZES, LINE_SPACINGS, COLORS } from './EditorConstants';
import { TOOLTIPS } from './tooltips';
import { Project, BookConfiguration } from '../types';
import { t as translate } from '../services/i18n';
import { logger } from '../services/loggerService';

interface TextEditorToolbarProps {
    activeAttr: string;
    activeFontFamily: string;
    activeFontSize: string;
    activeLineHeight: string;
    activeColor: string;
    config: BookConfiguration;
    project: Project;
    zoom: number;
    showSettingsMenu: boolean;
    showColorPicker: boolean;
    showFileMenu: boolean;
    handleFormatChange: (val: string) => void;
    exec: (cmd: string, val?: string, attr?: string) => void;
    updateProject: (p: Project) => void;
    triggerLayout: () => void;
    togglePalette: (e: React.MouseEvent) => void;
    setShowSettingsMenu: (v: boolean) => void;
    setShowFileMenu: (v: any) => void;
    setZoom: (v: number) => void;
    openImageModalWithPrompt: () => void;
    onColorizeImage: () => void;
    insertArticle: () => void;
    clearHighlights: () => void;
    setShowSearchModal: (v: boolean) => void;
    initiateAIAction: (mode: 'fix' | 'expand' | 'continue' | 'proofread' | 'format') => void;
    handleClearContent: () => void;
    handleImportClick: () => void;
    handleExport: (format: 'docx' | 'txt' | 'html' | 'md' | 'rtf' | 'odt' | 'story' | 'epub') => void;
    paletteBtnRef: React.RefObject<HTMLButtonElement>;
    palettePos: { top: number, left: number };
    // Snapshot props
    takeSnapshot: () => void;
    restoreSnapshot: () => void;
    hasSnapshots: boolean;
    // ── HIBA JAVÍTÁS (2026-10-05, fájlvédelem) ──
    // A 💾 Mentés gomb MOSTANTÓL az `onSaveToFile`-t hívja (explicit mentés
    // a megnyitott fájlba, előtte biztonsági másolattal). Az in-memory
    // snapshot külön gombon érhető el.
    onSaveToFile?: () => void;
    onOpenFileBackups?: () => void;
    hasFileHandle?: boolean;
    currentFileName?: string | null;
    isSavingFile?: boolean;
    // HIBA JAVÍTÁS (2026-10-09, Betűtípusok bővíthetősége):
    // customFonts: a felhasználó által feltöltött egyedi betűtípusok listája.
    // onAddCustomFont: callback, ami megnyitja a fájlfeltöltést.
    customFonts?: string[];
    onAddCustomFont?: () => void;
    // HIBA JAVÍTÁS (2026-10-09, Kijelölés megőrzése): a saveSelection
    // callback, amit a toolbar onMouseDown-ja hív — ELŐBB menti a kijelölést,
    // mielőtt a fókusz átmegy a select-re.
    saveSelection?: () => void;
    // HIBA JAVÍTÁS (2026-10-12, Kényszerített újratördelés): új gomb a
    // toolbar-ba. Ha van kijelölt szövegrész, csak azt tördeli újra; ha nincs,
    // a teljes tartalmat újra rendezi és erőlteti a margókon belül maradást.
    onForceRelayout?: () => void;
    // Stats props
    stats: { chars: number; words: number; pages: number };
    isWorkActive?: boolean;
    activeAiMode?: 'fix' | 'expand' | 'continue' | 'proofread' | 'format' | null;
    aiProgress?: { current: number; total: number; status: string } | null;
    onGenerateTOC?: (placement: 'start' | 'end', style: 'classic' | 'modern' | 'simple', fontFamily?: string, fontSize?: number, titleAlignment?: 'left' | 'center' | 'right', newPage?: boolean, showInfo?: boolean, infoPlacement?: 'top' | 'bottom', smartDetect?: boolean) => void;
    onRemoveTOC?: () => void;
    // HIBA 4 JAVÍTÁS: Undo/Redo most már a TextEditor saját historyRef-ét
    // használja (nem a document.execCommand-ot, ami nem működik megbízhatóan
    // contentEditable-nél). Ezeket a propokat a TextEditor.tsx-ből kapja.
    handleUndo?: () => void;
    handleRedo?: () => void;
}

export const TextEditorToolbar: React.FC<TextEditorToolbarProps> = ({
    activeAttr, activeFontFamily, activeFontSize, activeLineHeight, activeColor, config, project, zoom,
    showSettingsMenu, showColorPicker, showFileMenu,
    handleFormatChange, exec, updateProject, triggerLayout, togglePalette,
    setShowSettingsMenu, setShowFileMenu, setZoom, openImageModalWithPrompt, onColorizeImage,
    insertArticle, clearHighlights, setShowSearchModal, initiateAIAction,
    handleClearContent, handleImportClick, handleExport, paletteBtnRef, palettePos,
    takeSnapshot, restoreSnapshot, hasSnapshots,
    onSaveToFile,
    onOpenFileBackups,
    hasFileHandle,
    currentFileName,
    isSavingFile,
    customFonts,
    onAddCustomFont,
    saveSelection,
    onForceRelayout,
    stats,
    isWorkActive,
    activeAiMode,
    aiProgress,
    onGenerateTOC,
    onRemoveTOC,
    handleUndo,
    handleRedo
}) => {
    
    const [showTocMenu, setShowTocMenu] = React.useState(false);
    const [tocPlacement, setTocPlacement] = React.useState<'start' | 'end'>('start');
    const [tocStyle, setTocStyle] = React.useState<'classic' | 'modern' | 'simple'>('classic');
    const [tocFontFamily, setTocFontFamily] = React.useState('serif');
    const [tocFontSize, setTocFontSize] = React.useState(14);
    const [tocAlignment, setTocAlignment] = React.useState<'left' | 'center' | 'right'>('center');
    const [tocNewPage, setTocNewPage] = React.useState(true);
    const [tocShowInfo, setTocShowInfo] = React.useState(true);
    const [tocInfoPlacement, setTocInfoPlacement] = React.useState<'top' | 'bottom'>('bottom');
    const [tocSmartDetect, setTocSmartDetect] = React.useState(true);
    // ── M7 (2026-11-12): TOC MENÜ BEZÁRHATÓSÁGA ─────────────────────────
    // Korábban a legördülő panel a TOC GOMBJÁN BELÜL volt (érvénytelen HTML:
    // select/input gombban), és a böngészők a select-kattintások egy részét
    // a gombra is átirányították — ettől a menü nem lehetett bezárni (a gomb
    // újra kinyitotta, amit épp bezárt). Mostantól a panel a gomb TESTVÉRE,
    // van X-bezárás, kattintásra a menön kívül bezárul, és van Frissítés gomb.
    const tocMenuRootRef = useRef<HTMLDivElement>(null);
    React.useEffect(() => {
        if (!showTocMenu) return;
        const onDocMouseDown = (e: MouseEvent) => {
            if (tocMenuRootRef.current && !tocMenuRootRef.current.contains(e.target as Node)) {
                setShowTocMenu(false);
            }
        };
        document.addEventListener('mousedown', onDocMouseDown);
        return () => document.removeEventListener('mousedown', onDocMouseDown);
    }, [showTocMenu]);

    // Frissítés: újragenerálás a PILLANATNYI beállításokkal — a menü nyitva marad,
    // így a frissítés eredménye (oldalszámok, címek) azonnal látszik a szerkesztőben.
    const handleTocRefresh = () => {
        if (!onGenerateTOC) return;
        logger.info("Tartalomjegyzék frissítése a mostani beállításokkal...", "TextEditorToolbar");
        onGenerateTOC(tocPlacement, tocStyle, tocFontFamily, tocFontSize, tocAlignment, tocNewPage, tocShowInfo, tocInfoPlacement, tocSmartDetect);
    };
    const longPressTimer = useRef<any>(null);
    const isLongPress = useRef(false);

    const bindLongPress = (description: string, onClick: (e: React.MouseEvent) => void) => {
        return {
            onTouchStart: () => {
                isLongPress.current = false;
                longPressTimer.current = setTimeout(() => {
                    isLongPress.current = true;
                    if (navigator.vibrate) navigator.vibrate(50);
                }, 800);
            },
            onTouchEnd: (e: React.TouchEvent) => {
                if (longPressTimer.current) clearTimeout(longPressTimer.current);
                if (isLongPress.current) {
                    e.preventDefault();
                }
            },
            onTouchMove: () => {
                if (longPressTimer.current) clearTimeout(longPressTimer.current);
            },
            onClick: (e: React.MouseEvent) => {
                if (isLongPress.current) {
                    isLongPress.current = false;
                    return;
                }
                logger.debug(`Toolbar Klikk: ${description}`, "Toolbar");
                onClick(e);
            }
        };
    };

    const logAndExec = (cmd: string, val?: string, attr?: string) => {
        logger.debug(`Toolbar Parancs: ${cmd} [${val || ''}] (attr: ${attr || 'none'})`, "Toolbar");
        exec(cmd, val, attr);
    };

    return (
        <div 
            className="bg-[var(--ui-bg)] dark:bg-[var(--ui-bg)] border-b border-[var(--ui-border)] p-1 shadow-md z-[100] flex flex-col gap-1.5 overflow-visible text-[9px]"
            onMouseDown={(e) => {
                // HIBA JAVÍTÁS (2026-10-09, Kijelölés megőrzése):
                // MIELŐTT a fókusz átmegy a select-re vagy gombra, mentsük el
                // a jelenlegi kijelölést. Az `exec` `restoreSelection()`-je
                // majd ezt használja vissza. Ez a kulcsa annak, hogy a kijelölés
                // megőrződjön a legördülő menük használata után is.
                if (saveSelection) {
                    try { saveSelection(); } catch {}
                }
                const target = e.target as HTMLElement;
                if (target.tagName !== 'INPUT' && target.tagName !== 'SELECT') {
                    e.preventDefault();
                }
            }}
        >
            {/* 1. SOR: Szövegattribútum, betű típus, betű méret, sorköz, undo/redo gombok */}
            <div className="flex flex-wrap gap-1 items-center">
                {isWorkActive && (
                    <div className="flex items-center gap-1.5 bg-indigo-50 dark:bg-indigo-900/40 px-1.5 py-0.5 rounded border border-indigo-200 dark:border-indigo-700 mr-1 animate-pulse">
                        <div className="flex flex-col">
                            <span className="text-[7px] font-black uppercase text-indigo-600 dark:text-indigo-400 leading-none">AI: {aiProgress?.status || translate('common.processing')}</span>
                            <div className="w-16 h-1 bg-indigo-200 dark:bg-indigo-800 rounded-full mt-0.5 overflow-hidden">
                                <div className="h-full bg-indigo-600" style={{ width: `${aiProgress ? (aiProgress.current / (aiProgress.total || 1)) * 100 : 0}%` }} />
                            </div>
                        </div>
                    </div>
                )}
                <select
                    value={activeAttr}
                    onChange={(e) => { logger.debug(`Stílus váltás: ${e.target.value}`, "Toolbar"); handleFormatChange(e.target.value); }}
                    className="h-6 font-bold border rounded px-0.5 bg-white dark:bg-zinc-200 border-zinc-300 dark:border-zinc-400 text-zinc-900 outline-none w-[64px] cursor-pointer shadow-sm"
                    title="Szövegstílus"
                >
                    {((config.publicationType === 'SCREENPLAY' || config.publicationType === 'STAGE_PLAY') ? SCREENPLAY_TEXT_TYPES : TEXT_TYPES).map(t => (
                        <option key={t.attr} value={t.attr} style={t.attr === 'instruction_trigger' ? { color: '#eab308', fontWeight: 'bold' } : {}}>{t.label}</option>
                    ))}
                </select>
                <select value={activeFontFamily} onChange={(e) => logAndExec('fontName', e.target.value)} className="h-6 border rounded px-0.5 bg-white dark:bg-zinc-200 text-zinc-900 border-zinc-300 dark:border-zinc-400 outline-none w-[110px]" title={translate('editor.toolbar.fontFamily')}>
                    {FONT_FAMILIES.map(f => <option key={f} value={f} style={{ fontFamily: f }}>{f}</option>)}
                    {/* HIBA JAVÍTÁS (2026-10-09): a felhasználó által hozzáadott
                        egyedi betűtípusok (customFonts prop) is megjelennek,
                        a saját betűtípusukkal. */}
                    {customFonts && customFonts.map(f => <option key={f} value={f} style={{ fontFamily: f }}>{f} ★</option>)}
                </select>
                {/* HIBA JAVÍTÁS (2026-10-09): „Saját betűtípus hozzáadása" gomb —
                    a felhasználó .ttf/.otf fájlt tölthet fel, amit a rendszer
                    betölt és hozzáad a listához. */}
                {onAddCustomFont && (
                    <button
                        onClick={() => onAddCustomFont()}
                        className="p-1 hover:bg-zinc-100 dark:hover:bg-zinc-300 rounded text-indigo-600"
                        title="Saját betűtípus hozzáadása (.ttf/.otf)"
                    >
                        <Plus className="w-3 h-3" />
                    </button>
                )}
                <select value={activeFontSize} onChange={(e) => logAndExec('fontSize', e.target.value)} className="h-6 border rounded px-0.5 bg-white dark:bg-zinc-200 text-zinc-900 border-zinc-300 dark:border-zinc-400 outline-none w-[48px]" title={translate('editor.toolbar.fontSize')}>
                    {activeFontSize === "" && <option value="">---</option>}
                    {FONT_SIZES.map(s => <option key={s} value={s.toString()}>{s}px</option>)}
                </select>
                <select value={activeLineHeight} onChange={(e) => logAndExec('lineHeight', e.target.value)} className="h-6 border rounded px-0.5 bg-white dark:bg-zinc-200 text-zinc-900 border-zinc-300 dark:border-zinc-400 outline-none w-[44px]" title="Sorköz beállítása (line-height)">
                    {LINE_SPACINGS.map(s => <option key={s} value={s.toString()}>{s}x</option>)}
                </select>

                <div className="w-px h-10 bg-zinc-200 dark:bg-zinc-400 mx-0.5 hidden md:block" />

                <div className="flex items-center gap-0.5">
                    <button {...bindLongPress(translate('editor.toolbar.undo'), () => {
                        // HIBA 4 JAVÍTÁS: A TextEditor saját handleUndo-ját hívjuk
                        // (historyRef-alapú), NE a document.execCommand('undo')-t,
                        // ami nem működik megbízhatóan contentEditable-nél.
                        if (handleUndo) {
                            logger.debug('Toolbar Klikk: undo (historyRef)', "Toolbar");
                            handleUndo();
                        } else {
                            logAndExec('undo');
                        }
                    })} title={translate('editor.toolbar.undo')} className="p-1 hover:bg-zinc-100 dark:hover:bg-zinc-300 rounded text-zinc-600 dark:text-zinc-800"><Undo className="w-3.5 h-3.5" /></button>
                    <button {...bindLongPress(translate('editor.toolbar.redo'), () => {
                        // HIBA 4 JAVÍTÁS: A TextEditor saját handleRedo-ját hívjuk
                        // (historyRef-alapú), NE a document.execCommand('redo')-t.
                        if (handleRedo) {
                            logger.debug('Toolbar Klikk: redo (historyRef)', "Toolbar");
                            handleRedo();
                        } else {
                            logAndExec('redo');
                        }
                    })} title={translate('editor.toolbar.redo')} className="p-1 hover:bg-zinc-100 dark:hover:bg-zinc-300 rounded text-zinc-600 dark:text-zinc-800"><Redo className="w-3.5 h-3.5" /></button>
                </div>
            </div>

            {/* 2. SOR: Félkövér, dőlt, aláhúzott, igazítások, számlálók, zoom + fájlkezelő→lapbeállítás ikonok */}
            <div className="flex flex-wrap gap-1 items-center">
                <div className="flex items-center gap-0.5">
                    <button onClick={() => logAndExec('bold')} title={translate('editor.toolbar.bold')} className="w-6 h-6 flex items-center justify-center hover:bg-zinc-100 dark:hover:bg-zinc-300 rounded text-zinc-900 font-bold text-xs">B</button>
                    <button onClick={() => logAndExec('italic')} title={translate('editor.toolbar.italic')} className="w-6 h-6 flex items-center justify-center hover:bg-zinc-100 dark:hover:bg-zinc-300 rounded text-zinc-900 italic text-xs">I</button>
                    <button onClick={() => logAndExec('underline')} title={translate('editor.toolbar.underline')} className="w-6 h-6 flex items-center justify-center hover:bg-zinc-100 dark:hover:bg-zinc-300 rounded text-zinc-900 underline text-xs"><Underline className="w-3.5 h-3.5" /></button>
                </div>

                <div className="w-px h-4 bg-zinc-200 dark:bg-zinc-400 mx-0.5" />

                <div className="flex gap-0.5 items-center">
                    <button onClick={() => logAndExec('justifyLeft')} title={translate('editor.toolbar.alignLeft')} className="p-1 hover:bg-zinc-100 dark:hover:bg-zinc-300 rounded text-zinc-600 dark:text-zinc-800"><AlignLeft className="w-3.5 h-3.5" /></button>
                    <button onClick={() => logAndExec('justifyCenter')} title={translate('editor.toolbar.alignCenter')} className="p-1 hover:bg-zinc-100 dark:hover:bg-zinc-300 rounded text-zinc-600 dark:text-zinc-800"><AlignCenter className="w-3.5 h-3.5" /></button>
                    <button onClick={() => logAndExec('justifyFull')} title={translate('editor.toolbar.alignJustify')} className="p-1 hover:bg-zinc-100 dark:hover:bg-zinc-300 rounded text-zinc-600 dark:text-zinc-800"><AlignJustify className="w-3.5 h-3.5" /></button>
                    <button onClick={() => logAndExec('justifyRight')} title={translate('editor.toolbar.alignRight')} className="p-1 hover:bg-zinc-100 dark:hover:bg-zinc-300 rounded text-zinc-600 dark:text-zinc-800"><AlignRight className="w-3.5 h-3.5" /></button>
                </div>

                <div className="w-px h-4 bg-zinc-200 dark:bg-zinc-400 mx-0.5" />

                <div className="flex items-center gap-1.5 text-zinc-600 dark:text-zinc-800 font-mono text-[9px] whitespace-nowrap font-bold">
                    <span title="Karakterek">K: {stats?.chars || 0}</span>
                    <span className="text-zinc-300 dark:text-zinc-400">|</span>
                    <span title="Szavak">SZ: {stats?.words || 0}</span>
                    <span className="text-zinc-300 dark:text-zinc-400">|</span>
                    <span title="Oldalak">O: {stats?.pages || 1}</span>
                </div>

                <div className="w-px h-4 bg-zinc-200 dark:bg-zinc-400 mx-0.5" />

                {/* ELRENDEZÉS v2 (2026-11-09): a korábbi mobil „order-first” kísérlet
                    VISSZAVONVA — a zoom-csúszka visszaállt a klasszikus helyére (a
                    számlálók utánra), és MELLETTE, ugyanitt kapott helyet a teljes
                    fájlkezelő → fogaskerék ikoncsoport (mappa, kép, mentés,
                    visszaállítás, keresés, színezés, tartalomjegyzék, újratördelés,
                    lapbeállítások). Keskeny kijelzőn a flex-wrap természetesen töri
                    a sort. A 3. SOR mostantól csak az AI szövegsegéd-gombokat
                    tartalmazza. */}
                <div className="flex items-center gap-1.5 bg-zinc-100 dark:bg-zinc-200 rounded px-2 py-0.5 border border-zinc-200">
                    <input type="range" min="30" max="200" step="10" value={zoom} onChange={(e) => setZoom(parseInt(e.target.value))} className="w-16 h-1 bg-zinc-300 dark:bg-zinc-400 rounded-lg appearance-none cursor-pointer accent-indigo-600" />
                    <span className="text-[10px] font-mono text-zinc-600 dark:text-zinc-800 w-8 text-right font-bold">{zoom}%</span>
                </div>

                <div className="w-px h-4 bg-zinc-200 dark:bg-zinc-400 mx-0.5" />

                <div className="flex items-center gap-0.5">
                    <button onClick={(e) => { e.stopPropagation(); setShowFileMenu((v: any) => !v); }} className="p-1 hover:bg-zinc-100 dark:hover:bg-zinc-300 text-amber-600 rounded" title={translate('editor.file.menu')}><Folder className="w-3.5 h-3.5" /></button>
                    <button onClick={() => { openImageModalWithPrompt(); }} title={translate('editor.toolbar.image')} className="p-1 hover:bg-zinc-100 dark:hover:bg-zinc-300 text-indigo-600"><ImagePlus className="w-3.5 h-3.5" /></button>
                    
                    {/* ── HIBA JAVÍTÁS (2026-10-05, fájlvédelem) ──────────────────
                        A 💾 Mentés gomb MOSTANTÓL az `onSaveToFile`-t hívja —
                        ez EXPLICIT mentés a megnyitott `.story` fájlba,
                        amely ELŐTTE biztonsági másolatot készít a fájl
                        régi tartalmáról. Az auto-save már NEM ír a fájlba.
                        Billentyűparancs: Ctrl+S. */}
                    <button 
                        onClick={() => { if (onSaveToFile) onSaveToFile(); else takeSnapshot(); }} 
                        disabled={isSavingFile}
                        title={onSaveToFile ? `Mentés a fájlba (Ctrl+S)${currentFileName ? ' — ' + currentFileName : hasFileHandle ? '' : ' (Mentés másként...)'}` : translate('common.save')} 
                        className={`p-1 hover:bg-zinc-100 dark:hover:bg-zinc-300 rounded text-emerald-600 ${isSavingFile ? 'opacity-50 cursor-wait' : ''}`}
                    >
                        {isSavingFile ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                    </button>
                    <button 
                        onClick={() => restoreSnapshot()} 
                        disabled={!hasSnapshots}
                        title={translate('common.reset')} 
                        className={`p-1 rounded transition-colors ${hasSnapshots ? 'hover:bg-zinc-100 dark:hover:bg-zinc-300 text-rose-600' : 'opacity-30 cursor-not-allowed text-zinc-400'}`}
                    >
                        <RotateCw className="w-3.5 h-3.5" />
                    </button>

                    <button onClick={() => { clearHighlights(); setShowSearchModal(true); }} title={translate('editor.edit.find')} className="p-1 hover:bg-zinc-100 dark:hover:bg-zinc-300 text-blue-600"><Search className="w-3.5 h-3.5" /></button>
                    <button ref={paletteBtnRef} onClick={(e) => togglePalette(e)} title={translate('editor.toolbar.textColor')} className="p-1 hover:bg-zinc-100 dark:hover:bg-zinc-300 rounded flex items-center justify-center"><Palette className="w-3.5 h-3.5 text-red-500" /></button>
                    {/* ── M7 (2026-11-12): TOC MENÜ — mostantól BEZÁRHATÓ ──
                        A panel a gomb TESTVÉRE (korábban a <button> BELSEJÉBEN
                        volt: érvénytelen HTML, a select-kattintások a gombot
                        is aktiválták — ettől nem lehetett bezárni). Új: X-gomb,
                        kattintás a menün kívül → bezár, Frissítés gomb. */}
                    <div ref={tocMenuRootRef} className="relative">
                        <button onClick={(e) => { e.stopPropagation(); setShowTocMenu(v => !v); }} title="Tartalomjegyzék generálása" className="p-1 hover:bg-zinc-100 dark:hover:bg-zinc-300 text-teal-600">
                            <ListTree className="w-3.5 h-3.5" />
                        </button>
                        {showTocMenu && (
                            <div className="absolute top-6 left-0 z-[300] bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 shadow-xl rounded-lg p-2 flex flex-col gap-1.5 w-44 text-left" onClick={e => e.stopPropagation()}>
                                <div className="flex items-center justify-between">
                                    <p className="text-[9px] font-black uppercase text-zinc-400">Elhelyezés</p>
                                    <button onClick={() => setShowTocMenu(false)} title="Menü bezárása" className="p-0.5 rounded hover:bg-zinc-100 dark:hover:bg-zinc-700 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"><X className="w-3 h-3" /></button>
                                </div>
                                <select value={tocPlacement} onChange={e => setTocPlacement(e.target.value as any)} className="w-full p-1 text-xs border rounded bg-white dark:bg-zinc-800 dark:text-white">
                                    <option value="start">Könyv elejére</option>
                                    <option value="end">Könyv végére</option>
                                </select>
                                <p className="text-[9px] font-black uppercase text-zinc-400">Stílus</p>
                                <select value={tocStyle} onChange={e => setTocStyle(e.target.value as any)} className="w-full p-1 text-xs border rounded bg-white dark:bg-zinc-800 dark:text-white">
                                    <option value="classic">Klasszikus</option>
                                    <option value="modern">Modern</option>
                                    <option value="simple">Egyszerű</option>
                                </select>
                                <p className="text-[9px] font-black uppercase text-zinc-400 mt-1">Betűtípus</p>
                                <select value={tocFontFamily} onChange={e => setTocFontFamily(e.target.value)} className="w-full p-1 text-xs border rounded bg-white dark:bg-zinc-800 dark:text-white">
                                    {FONT_FAMILIES.map(f => <option key={f} value={f} style={{ fontFamily: f }}>{f}</option>)}
                                </select>
                                <p className="text-[9px] font-black uppercase text-zinc-400 mt-1">Betűméret</p>
                                <input type="number" value={tocFontSize} onChange={e => setTocFontSize(parseInt(e.target.value) || 14)} min={8} max={36} className="w-full p-1 text-xs border rounded bg-white dark:bg-zinc-800 dark:text-white dark:border-zinc-600" />
                                <p className="text-[9px] font-black uppercase text-zinc-400 mt-1">Cím Igazítás</p>
                                <select value={tocAlignment} onChange={e => setTocAlignment(e.target.value as any)} className="w-full p-1 text-xs border rounded bg-white dark:bg-zinc-800 dark:text-white">
                                    <option value="left">Balra</option>
                                    <option value="center">Középre</option>
                                    <option value="right">Jobbra</option>
                                </select>
                                <label className="flex items-center gap-2 cursor-pointer mt-1">
                                    <input type="checkbox" checked={tocNewPage} onChange={e => setTocNewPage(e.target.checked)} className="rounded text-teal-600 focus:ring-teal-500 w-4 h-4" />
                                    <span className="text-[10px] text-zinc-600 dark:text-zinc-400">Új oldalon kezdődjön</span>
                                </label>
                                <label className="flex items-center gap-2 cursor-pointer mt-1" title="Intelligens fejezetkeresés: ha nincsenek H1-H6 címsorok, a bekezdésekből is megkeresi a fejezetszerű elemeket (kövér, középre igazított, számozott, stb.)">
                                    <input type="checkbox" checked={tocSmartDetect} onChange={e => setTocSmartDetect(e.target.checked)} className="rounded text-teal-600 focus:ring-teal-500 w-4 h-4" />
                                    <span className="text-[10px] text-zinc-600 dark:text-zinc-400">Intelligens fejezetkeresés</span>
                                </label>
                                <p className="text-[9px] font-black uppercase text-zinc-400 mt-1">Info sor</p>
                                <label className="flex items-center gap-2 cursor-pointer">
                                    <input type="checkbox" checked={tocShowInfo} onChange={e => setTocShowInfo(e.target.checked)} className="rounded text-teal-600 focus:ring-teal-500 w-4 h-4" />
                                    <span className="text-[10px] text-zinc-600 dark:text-zinc-400">Megjelenítés (oldalak/bekezdések)</span>
                                </label>
                                {tocShowInfo && (
                                    <select value={tocInfoPlacement} onChange={e => setTocInfoPlacement(e.target.value as any)} className="w-full p-1 text-xs border rounded bg-white dark:bg-zinc-800 dark:text-white">
                                        <option value="top">Felül</option>
                                        <option value="bottom">Alul</option>
                                    </select>
                                )}
                                <button onClick={handleTocRefresh} disabled={!onGenerateTOC} className="mt-1 w-full py-1.5 bg-teal-50 dark:bg-teal-900/40 hover:bg-teal-100 dark:hover:bg-teal-900/70 text-teal-700 dark:text-teal-300 border border-teal-500/40 rounded text-xs font-black flex items-center justify-center gap-1.5 disabled:opacity-40" title="Újragenerálás a mostani beállításokkal — az oldalszámok és címek frissülnek (a menü nyitva marad)"><RefreshCw className="w-3 h-3" /> Frissítés</button>
                                <button onClick={() => { onGenerateTOC?.(tocPlacement, tocStyle, tocFontFamily, tocFontSize, tocAlignment, tocNewPage, tocShowInfo, tocInfoPlacement, tocSmartDetect); setShowTocMenu(false); }} className="w-full py-1.5 bg-teal-600 hover:bg-teal-700 text-white rounded text-xs font-black">Generálás</button>
                                {onRemoveTOC && (
                                    <button onClick={() => { onRemoveTOC?.(); setShowTocMenu(false); }} className="mt-1 w-full py-1.5 bg-red-500 hover:bg-red-600 text-white rounded text-xs font-black" title="Törli a szövegből az összes tartalomjegyzéket">Tartalomjegyzék törlése</button>
                                )}
                            </div>
                        )}
                    </div>
                    {/* HIBA JAVÍTÁS (2026-10-12, Kényszerített újratördelés):
                        Új gomb a TOC és a Settings közé. Ha van kijelölt
                        szövegrész, csak azt tördeli újra; ha nincs, a teljes
                        tartalmat újra rendezi és erőlteti a margókon belül
                        maradást. Hasznos, ha újratöltés után egy bekezdés
                        kilóg a margón túlra. */}
                    <button
                        onClick={() => onForceRelayout?.()}
                        title="Kényszerített újratördelés (kijelölt szöveg vagy teljes tartalom)"
                        className="p-1 hover:bg-zinc-100 dark:hover:bg-zinc-300 text-amber-600"
                    >
                        <RotateCw className="w-3.5 h-3.5" />
                    </button>
                    <button onClick={(e) => { e.stopPropagation(); setShowSettingsMenu(!showSettingsMenu) }} title="Lap és Margó beállítások" className="p-1 hover:bg-zinc-100 dark:hover:bg-zinc-300 text-zinc-600 dark:text-zinc-800"><Settings className="w-3.5 h-3.5" /></button>
                </div>

            </div>

            {/* 3. SOR: AI szövegsegédek (javítás, bővítés, folytatás, formázás) */}
            <div className="flex flex-wrap gap-1.5 items-center">
                <div className="flex gap-1 items-center">
                    {/* Task 17: SZÖVEG JAVÍTÁSA — gradient háttér (indigo→violet),
                         hover scale-105, ikon group-hover:rotate-12 + scale-110,
                         aktív állapot: animate-pulse + ring + shadow-md.
                         Padding px-1.5 → px-2, rounded → rounded-md. */}
                    <button
                        onClick={() => initiateAIAction('fix')}
                        title="Szöveg javítása (AI)"
                        className={`group flex items-center gap-0.5 px-2 py-0.5 rounded-md font-black uppercase hover:scale-105 hover:shadow-md transition-all duration-200 text-[8px] text-white bg-gradient-to-r from-indigo-500 to-violet-600 ${activeAiMode === 'fix' ? 'animate-pulse ring-2 ring-indigo-400 shadow-md' : ''}`}
                    >
                        <Wand2 className="w-3 h-3 transition-transform duration-200 group-hover:rotate-12 group-hover:scale-110" /> {translate('editor.ai.improve')}
                    </button>
                    {/* Task 17: SZÖVEG BŐVÍTÉSE — gradient háttér (emerald→teal),
                         hover scale-105, ikon group-hover:scale-110,
                         aktív állapot: animate-pulse + ring + shadow-md */}
                    <button
                        onClick={() => initiateAIAction('expand')}
                        title="Szöveg bővítése (AI)"
                        className={`group flex items-center gap-0.5 px-2 py-0.5 rounded-md font-black uppercase hover:scale-105 hover:shadow-md transition-all duration-200 text-[8px] text-white bg-gradient-to-r from-emerald-500 to-teal-600 ${activeAiMode === 'expand' ? 'animate-pulse ring-2 ring-emerald-400 shadow-md' : ''}`}
                    >
                        <Plus className="w-3 h-3 transition-transform duration-200 group-hover:scale-110" /> {translate('editor.ai.expand')}
                    </button>
                    {/* Task 17: SZÖVEG FOLYTATÁSA — gradient háttér (amber→orange),
                         hover scale-105, ikon group-hover:translate-x-0.5,
                         aktív állapot: animate-pulse + ring + shadow-md */}
                    <button
                        onClick={() => initiateAIAction('continue')}
                        title="Szöveg folytatása (AI)"
                        className={`group flex items-center gap-0.5 px-2 py-0.5 rounded-md font-black uppercase hover:scale-105 hover:shadow-md transition-all duration-200 text-[8px] text-white bg-gradient-to-r from-amber-500 to-orange-600 ${activeAiMode === 'continue' ? 'animate-pulse ring-2 ring-amber-400 shadow-md' : ''}`}
                    >
                        <ArrowRight className="w-3 h-3 transition-transform duration-200 group-hover:translate-x-0.5" /> {translate('editor.ai.continue')}
                    </button>
                    {/* Task 17: FORMÁZÁS — gradient háttér (blue→cyan),
                         hover scale-105, ikon group-hover:rotate-12 + scale-110,
                         aktív állapot: animate-pulse + ring + shadow-md */}
                    <button
                        onClick={() => initiateAIAction('format')}
                        title="Formázás (AI)"
                        className={`group flex items-center gap-0.5 px-2 py-0.5 rounded-md font-black uppercase hover:scale-105 hover:shadow-md transition-all duration-200 text-[8px] text-white bg-gradient-to-r from-blue-500 to-cyan-600 ${activeAiMode === 'format' ? 'animate-pulse ring-2 ring-blue-400 shadow-md' : ''}`}
                    >
                        <FileText className="w-3 h-3 transition-transform duration-200 group-hover:rotate-12 group-hover:scale-110" /> Formázás
                    </button>
                </div>

            </div>

            {/* Color Picker */}
            {showColorPicker && (
                <div
                    className="fixed bg-[var(--ui-bg)] shadow-[0_20px_60px_rgba(0,0,0,0.7)] rounded-xl border border-[var(--ui-border)] p-2 grid grid-cols-6 gap-1 z-[99999] w-48 animate-fade-in"
                    style={{ top: palettePos.top, left: palettePos.left }}
                    onClick={e => e.stopPropagation()}
                >
                    {COLORS.map(c => (
                        <button 
                            key={c} 
                            title={c} 
                            onMouseDown={e => e.preventDefault()}
                            onClick={() => { 
                                logger.debug(`Szín kiválasztva: ${c}`, 'Toolbar');
                                exec('foreColor', c); 
                                togglePalette({ stopPropagation: () => {} } as any); 
                            }} 
                            className="w-6 h-6 rounded border border-zinc-200 hover:scale-110 transition-transform shadow-sm" 
                            style={{ backgroundColor: c }} 
                        />
                    ))}
                    <button
                        onClick={() => { onColorizeImage(); togglePalette({ stopPropagation: () => {} } as any); }}
                        className="col-span-6 mt-1 py-1.5 rounded bg-purple-600 hover:bg-purple-700 text-white text-[10px] font-black flex items-center justify-center gap-1"
                        title="Színezés kép alapján vagy színezés egérrel"
                    >
                        Színezés kép alapján vagy színezés egérrel
                    </button>
                </div>
            )}

            {/* File Menu Dropdown */}
            {showFileMenu && (
                <div className="absolute top-12 right-4 md:right-[18%] z-[200] bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 shadow-xl rounded-lg p-1 flex flex-col gap-1 w-48 animate-fade-in" onClick={e => e.stopPropagation()}>
                    <button onClick={() => { logger.warn('Tartalom törlése indítva', 'Toolbar'); handleClearContent(); setShowFileMenu(false); }} className="text-left px-3 py-2 text-sm hover:bg-zinc-100 dark:hover:bg-zinc-700 rounded flex items-center gap-2 text-red-600 dark:text-red-400 font-bold"><Trash2 className="w-4 h-4" /> {translate('editor.file.clear')}</button>
                    <button onClick={() => { logger.info('Import indítva', 'Toolbar'); handleImportClick(); setShowFileMenu(false); }} className="text-left px-3 py-2 text-sm hover:bg-zinc-100 dark:hover:bg-zinc-700 rounded flex items-center gap-2 dark:text-white"><Upload className="w-4 h-4" /> {translate('editor.file.import')}</button>
                    {/* ── HIBA JAVÍTÁS (2026-10-05, fájlvédelem) ──
                        „Fájl biztonsági mentések" menüpont — visszaállíthatja
                        a fájl egy korábbi verzióját (az explicit mentések
                        előtt automatikusan készülnek másolatok). */}
                    {onOpenFileBackups && (
                        <button onClick={() => { onOpenFileBackups(); }} className="text-left px-3 py-2 text-sm hover:bg-zinc-100 dark:hover:bg-zinc-700 rounded flex items-center gap-2 text-indigo-600 dark:text-indigo-400 font-bold"><RotateCw className="w-4 h-4" /> Fájl biztonsági mentések</button>
                    )}
                    <div className="h-px bg-zinc-200 dark:bg-zinc-700 my-1" />
                    <button onClick={() => handleExport('story')} className="text-left px-3 py-2 text-xs hover:bg-zinc-100 dark:hover:bg-zinc-700 rounded flex items-center gap-2 dark:text-white">Projekt (.story) mentése másként</button>
                    <button onClick={() => handleExport('docx')} className="text-left px-3 py-2 text-xs hover:bg-zinc-100 dark:hover:bg-zinc-700 rounded flex items-center gap-2 dark:text-white">Word (.docx)</button>
                    <button onClick={() => handleExport('epub')} className="text-left px-3 py-2 text-xs hover:bg-zinc-100 dark:hover:bg-zinc-700 rounded flex items-center gap-2 dark:text-white">E-könyv (.epub)</button>
                    {/* HIBA JAVÍTÁS (2026-10-12): PDF mentés ELTÁVOLÍTVA a szerkesztőből
                        (maradjon a könyvkötő része — ott működik megbízhatóan). */}
                    <button onClick={() => handleExport('rtf')} className="text-left px-3 py-2 text-xs hover:bg-zinc-100 dark:hover:bg-zinc-700 rounded flex items-center gap-2 dark:text-white">Rich Text (.rtf)</button>
                    <button onClick={() => handleExport('odt')} className="text-left px-3 py-2 text-xs hover:bg-zinc-100 dark:hover:bg-zinc-700 rounded flex items-center gap-2 dark:text-white">LibreOffice (.odt)</button>
                    <button onClick={() => handleExport('html')} className="text-left px-3 py-2 text-xs hover:bg-zinc-100 dark:hover:bg-zinc-700 rounded flex items-center gap-2 dark:text-white">Weboldal (.html)</button>
                    <button onClick={() => handleExport('txt')} className="text-left px-3 py-2 text-xs hover:bg-zinc-100 dark:hover:bg-zinc-700 rounded flex items-center gap-2 dark:text-white">Szöveg (.txt)</button>
                    <button onClick={() => handleExport('md')} className="text-left px-3 py-2 text-xs hover:bg-zinc-100 dark:hover:bg-zinc-700 rounded flex items-center gap-2 dark:text-white">Markdown (.md)</button>
                </div>
            )}
        </div>
    );
};
