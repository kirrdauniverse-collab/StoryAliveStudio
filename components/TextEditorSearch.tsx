import React, { useState, useEffect, useRef } from 'react';
import { t as translate } from '../services/i18n';
import { Search, X, Type, Palette, ChevronRight, ChevronLeft, ArrowRight } from './Icons';
import { FONT_FAMILIES, FONT_SIZES, COLORS } from './EditorConstants';
import { SearchMatchInfo } from './editor/SearchManager';

interface TextEditorSearchProps {
    show: boolean;
    onClose: () => void;
    searchText: string;
    setSearchText: (v: string) => void;
    replaceText: string;
    setReplaceText: (v: string) => void;
    isCaseSensitive: boolean;
    setIsCaseSensitive: (v: boolean) => void;
    handleSearch: () => void;
    handleReplace: (all: boolean) => void;
    clearHighlights: () => void;
    // HIBA JAVÍTÁS (2026-10-12, Keresés és csere fejlesztése):
    // Új funkciók: találatok kijelölése, formázás módosítása a találatokon.
    onSelectAllMatches?: () => void;
    onFormatMatches?: (styleProp: string, value: string) => void;
    // ── HIBA JAVÍTÁS (2026-10-12, "Oldalpanel a találatok megjelenítéséhez") ──
    // Új prop: a találatok listája a szövegkörnyezettel együtt (AI stílusú
    // ablakokban jelennek meg). A TextEditor.tsx adja át ezt a listát, miután
    // a executeSearch lefutott.
    matches?: SearchMatchInfo[];
    // Új prop: görgetés egy adott találatra
    onScrollToMatch?: (element: HTMLElement) => void;
}

export const TextEditorSearch: React.FC<TextEditorSearchProps> = ({
    show, onClose, searchText, setSearchText, replaceText, setReplaceText,
    isCaseSensitive, setIsCaseSensitive, handleSearch, handleReplace, clearHighlights,
    onSelectAllMatches, onFormatMatches, matches = [], onScrollToMatch
}) => {
    const [showFormatPanel, setShowFormatPanel] = useState(false);
    const [selectedFont, setSelectedFont] = useState('');
    const [selectedSize, setSelectedSize] = useState('');
    const [selectedColor, setSelectedColor] = useState('');
    const [selectedBgColor, setSelectedBgColor] = useState('');
    const [activeMatchIndex, setActiveMatchIndex] = useState(0);
    const matchesListRef = useRef<HTMLDivElement>(null);

    // ── HIBA JAVÍTÁS (2026-10-12, "Oldalpanel a találatok megjelenítéséhez") ──
    // Új funkció: találatok oldalsó panel-szerű megjelenítése, AI javaslatok stílusában.
    // Minden találat egy kártya, ami tartalmazza:
    //   - sorszám
    //   - a szövegkörnyezetet (előtte + a találat kiemelve + utána)
    //   - a blokk (bekezdés) szövegét, amiben a találat van
    //   - "Ugrás ide" gombot, ami a találatra görget
    // Aktív találat (amire a felhasználó rákattintott) kiemelve jelenik meg.

    // Ha megváltozik a találatok listája, visszaállítjuk az aktív indexet
    useEffect(() => {
        setActiveMatchIndex(0);
    }, [matches.length]);

    // Aktuális találatra görgetés (előző/következő gombok)
    const goToMatch = (delta: number) => {
        if (matches.length === 0) return;
        const newIdx = (activeMatchIndex + delta + matches.length) % matches.length;
        setActiveMatchIndex(newIdx);
        const match = matches[newIdx];
        if (match && onScrollToMatch) {
            onScrollToMatch(match.element);
        }
        // Scroll a kártyára a panelban is
        if (matchesListRef.current) {
            const card = matchesListRef.current.querySelector(`[data-match-idx="${newIdx}"]`);
            if (card) {
                (card as HTMLElement).scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            }
        }
    };

    // Kártyára kattintás: görget a találatra és aktívvá teszi
    const handleMatchClick = (idx: number) => {
        setActiveMatchIndex(idx);
        const match = matches[idx];
        if (match && onScrollToMatch) {
            onScrollToMatch(match.element);
        }
    };

    if (!show) return null;

    return (
        <div className="fixed top-20 right-4 z-[200] bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-600 rounded-xl shadow-2xl p-4 w-96 animate-fade-in text-sm max-h-[85vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-3">
                <h3 className="font-bold dark:text-white flex items-center gap-2"><Search className="w-4 h-4" /> {translate('editor.edit.find')} / {translate('editor.edit.replace')}</h3>
                <button onClick={() => { clearHighlights(); onClose(); }} className="text-zinc-400 hover:text-red-500"><X className="w-4 h-4" /></button>
            </div>
            <div className="space-y-3">
                <div>
                    <input
                        type="text"
                        placeholder={translate('editor.edit.findPlaceholder')}
                        value={searchText}
                        onChange={(e) => setSearchText(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter') { handleSearch(); } }}
                        className="w-full p-2 border rounded dark:bg-zinc-900 dark:border-zinc-700 dark:text-white"
                        autoFocus
                    />
                </div>
                <div>
                    <input
                        type="text"
                        placeholder={translate('editor.edit.replacePlaceholder')}
                        value={replaceText}
                        onChange={(e) => setReplaceText(e.target.value)}
                        className="w-full p-2 border rounded dark:bg-zinc-900 dark:border-zinc-700 dark:text-white"
                    />
                </div>
                <div className="flex items-center gap-2">
                    <input type="checkbox" id="caseSens" checked={isCaseSensitive} onChange={e => setIsCaseSensitive(e.target.checked)} className="rounded text-indigo-600" />
                    <label htmlFor="caseSens" className="text-xs text-zinc-600 dark:text-zinc-400 cursor-pointer">{translate('editor.edit.matchCase')}</label>
                </div>
                <div className="flex flex-wrap gap-2 pt-2">
                    <button onClick={handleSearch} className="flex-1 bg-indigo-600 text-white py-1.5 rounded font-bold hover:bg-indigo-500 transition-colors">{translate('editor.edit.find')}</button>
                    <button onClick={clearHighlights} className="px-3 py-1.5 bg-zinc-200 dark:bg-zinc-700 hover:bg-zinc-300 dark:hover:bg-zinc-600 rounded text-zinc-600 dark:text-zinc-300">{translate('common.delete')}</button>
                </div>
                <div className="flex gap-2">
                    <button onClick={() => handleReplace(false)} className="flex-1 bg-emerald-600 text-white py-1.5 rounded font-bold hover:bg-emerald-500 transition-colors">{translate('editor.edit.replace')}</button>
                    <button onClick={() => handleReplace(true)} className="flex-1 bg-emerald-800 text-white py-1.5 rounded font-bold hover:bg-emerald-700 transition-colors">{translate('editor.edit.replaceAll')}</button>
                </div>

                {/* ── TALÁLATOK OLDALPANEL (AI stílusú kártyák) ── */}
                {matches.length > 0 && (
                    <div className="border-t border-zinc-200 dark:border-zinc-700 pt-3">
                        <div className="flex items-center justify-between mb-2">
                            <h4 className="text-xs font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">
                                {matches.length} találat
                            </h4>
                            {/* Előző / Következő gombok */}
                            <div className="flex gap-1">
                                <button
                                    onClick={() => goToMatch(-1)}
                                    title="Előző találat"
                                    className="p-1 rounded bg-zinc-200 dark:bg-zinc-700 hover:bg-zinc-300 dark:hover:bg-zinc-600 text-zinc-600 dark:text-zinc-300"
                                >
                                    <ChevronLeft className="w-3.5 h-3.5" />
                                </button>
                                <span className="text-xs font-mono px-2 py-1 text-zinc-500 dark:text-zinc-400">
                                    {activeMatchIndex + 1}/{matches.length}
                                </span>
                                <button
                                    onClick={() => goToMatch(1)}
                                    title="Következő találat"
                                    className="p-1 rounded bg-zinc-200 dark:bg-zinc-700 hover:bg-zinc-300 dark:hover:bg-zinc-600 text-zinc-600 dark:text-zinc-300"
                                >
                                    <ChevronRight className="w-3.5 h-3.5" />
                                </button>
                            </div>
                        </div>
                        <div ref={matchesListRef} className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
                            {matches.map((m, idx) => (
                                <div
                                    key={idx}
                                    data-match-idx={idx}
                                    onClick={() => handleMatchClick(idx)}
                                    className={`p-2 rounded-lg border cursor-pointer transition-all ${
                                        idx === activeMatchIndex
                                            ? 'bg-indigo-50 dark:bg-indigo-900/30 border-indigo-400 dark:border-indigo-600 shadow-sm'
                                            : 'bg-zinc-50 dark:bg-zinc-900/30 border-zinc-200 dark:border-zinc-700 hover:border-indigo-300 dark:hover:border-indigo-500'
                                    }`}
                                >
                                    {/* Sorszám + ugrás gomb */}
                                    <div className="flex items-center justify-between mb-1">
                                        <span className={`text-[10px] font-mono font-bold ${idx === activeMatchIndex ? 'text-indigo-600 dark:text-indigo-400' : 'text-zinc-400'}`}>
                                            #{idx + 1}
                                        </span>
                                        <button
                                            onClick={(e) => { e.stopPropagation(); handleMatchClick(idx); }}
                                            className="text-[10px] text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-300 flex items-center gap-1 font-bold"
                                            title="Ugrás ehhez a találathoz"
                                        >
                                            Ugrás <ArrowRight className="w-3 h-3" />
                                        </button>
                                    </div>
                                    {/* Szövegkörnyezet: előtte + találat (kiemelve) + utána */}
                                    <div className="text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed">
                                        {m.beforeContext && (
                                            <span className="text-zinc-500 dark:text-zinc-500">{m.beforeContext}</span>
                                        )}
                                        <mark className={`px-1 rounded font-bold ${idx === activeMatchIndex ? 'bg-indigo-200 dark:bg-indigo-700 text-indigo-900 dark:text-indigo-100' : 'bg-yellow-200 dark:bg-yellow-700 text-yellow-900 dark:text-yellow-100'}`}>
                                            {m.matchedText}
                                        </mark>
                                        {m.afterContext && (
                                            <span className="text-zinc-500 dark:text-zinc-500">{m.afterContext}</span>
                                        )}
                                    </div>
                                    {/* Blokk kontextus (a bekezdés szövege) */}
                                    {m.blockContext && (
                                        <div className="mt-1 text-[10px] text-zinc-400 dark:text-zinc-600 italic truncate" title={m.blockContext}>
                                            {m.blockContext}
                                        </div>
                                    )}
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {/* ── HIBA JAVÍTÁS (2026-10-12, Keresés és csere fejlesztése) ── */}
                {/* Új funkciók: találatok kijelölése + formázás módosítása */}
                {onSelectAllMatches && (
                    <div className="border-t border-zinc-200 dark:border-zinc-700 pt-3">
                        <button
                            onClick={onSelectAllMatches}
                            className="w-full bg-amber-600 text-white py-1.5 rounded font-bold hover:bg-amber-500 transition-colors text-xs"
                        >
                            Találatok kijelölése
                        </button>
                    </div>
                )}

                {onFormatMatches && (
                    <div className="border-t border-zinc-200 dark:border-zinc-700 pt-3">
                        <button
                            onClick={() => setShowFormatPanel(!showFormatPanel)}
                            className="w-full bg-purple-600 text-white py-1.5 rounded font-bold hover:bg-purple-500 transition-colors text-xs flex items-center justify-center gap-1"
                        >
                            <Type className="w-3.5 h-3.5" />
                            Formázás a találatokon
                        </button>

                        {showFormatPanel && (
                            <div className="mt-3 space-y-2">
                                {/* Betűtípus */}
                                <div>
                                    <label className="text-[10px] font-bold text-zinc-500 dark:text-zinc-400 uppercase">Betűtípus</label>
                                    <select
                                        value={selectedFont}
                                        onChange={(e) => { setSelectedFont(e.target.value); if (e.target.value) onFormatMatches('fontFamily', e.target.value); }}
                                        className="w-full p-1 text-xs border rounded dark:bg-zinc-900 dark:border-zinc-700 dark:text-white"
                                    >
                                        <option value="">— Válassz —</option>
                                        {FONT_FAMILIES.map(f => <option key={f} value={f} style={{ fontFamily: f }}>{f}</option>)}
                                    </select>
                                </div>

                                {/* Betűméret */}
                                <div>
                                    <label className="text-[10px] font-bold text-zinc-500 dark:text-zinc-400 uppercase">Betűméret</label>
                                    <select
                                        value={selectedSize}
                                        onChange={(e) => { setSelectedSize(e.target.value); if (e.target.value) onFormatMatches('fontSize', e.target.value + 'px'); }}
                                        className="w-full p-1 text-xs border rounded dark:bg-zinc-900 dark:border-zinc-700 dark:text-white"
                                    >
                                        <option value="">— Válassz —</option>
                                        {FONT_SIZES.map(s => <option key={s} value={s.toString()}>{s}px</option>)}
                                    </select>
                                </div>

                                {/* Karakter szín */}
                                <div>
                                    <label className="text-[10px] font-bold text-zinc-500 dark:text-zinc-400 uppercase">Karakter szín</label>
                                    <div className="flex flex-wrap gap-1 mt-1">
                                        {COLORS.map(c => (
                                            <button
                                                key={c}
                                                onClick={() => { setSelectedColor(c); onFormatMatches('color', c); }}
                                                className={`w-5 h-5 rounded border ${selectedColor === c ? 'border-purple-600 scale-110' : 'border-zinc-300 dark:border-zinc-600'} hover:scale-110 transition-transform`}
                                                style={{ backgroundColor: c }}
                                                title={c}
                                            />
                                        ))}
                                        <input
                                            type="color"
                                            value={selectedColor || '#000000'}
                                            onChange={(e) => { setSelectedColor(e.target.value); onFormatMatches('color', e.target.value); }}
                                            className="w-5 h-5 rounded border border-zinc-300 dark:border-zinc-600 cursor-pointer"
                                            title="Egyedi szín"
                                        />
                                    </div>
                                </div>

                                {/* Háttérszín */}
                                <div>
                                    <label className="text-[10px] font-bold text-zinc-500 dark:text-zinc-400 uppercase">Háttérszín</label>
                                    <div className="flex flex-wrap gap-1 mt-1">
                                        <button
                                            onClick={() => { setSelectedBgColor(''); onFormatMatches('backgroundColor', ''); }}
                                            className={`w-5 h-5 rounded border ${selectedBgColor === '' ? 'border-purple-600 scale-110' : 'border-zinc-300 dark:border-zinc-600'} hover:scale-110 transition-transform flex items-center justify-center text-[8px]`}
                                            style={{ backgroundColor: 'transparent' }}
                                            title="Átlátszó"
                                        >∅</button>
                                        {COLORS.map(c => (
                                            <button
                                                key={c}
                                                onClick={() => { setSelectedBgColor(c); onFormatMatches('backgroundColor', c); }}
                                                className={`w-5 h-5 rounded border ${selectedBgColor === c ? 'border-purple-600 scale-110' : 'border-zinc-300 dark:border-zinc-600'} hover:scale-110 transition-transform`}
                                                style={{ backgroundColor: c }}
                                                title={c}
                                            />
                                        ))}
                                        <input
                                            type="color"
                                            value={selectedBgColor || '#ffffff'}
                                            onChange={(e) => { setSelectedBgColor(e.target.value); onFormatMatches('backgroundColor', e.target.value); }}
                                            className="w-5 h-5 rounded border border-zinc-300 dark:border-zinc-600 cursor-pointer"
                                            title="Egyedi szín"
                                        />
                                    </div>
                                </div>

                                {/* Visszaállítás */}
                                <button
                                    onClick={() => {
                                        onFormatMatches('clearAll', '');
                                        setSelectedFont(''); setSelectedSize(''); setSelectedColor(''); setSelectedBgColor('');
                                    }}
                                    className="w-full py-1.5 bg-zinc-200 dark:bg-zinc-700 hover:bg-zinc-300 dark:hover:bg-zinc-600 rounded text-xs font-bold text-zinc-600 dark:text-zinc-300"
                                >
                                    Formázás visszaállítása
                                </button>
                            </div>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
};
