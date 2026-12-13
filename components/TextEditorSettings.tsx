import React, { useState, useEffect, useRef } from 'react';
import { X, Plus, Minus } from './Icons';
import { PAPER_SIZES, FONT_FAMILIES, FONT_SIZES } from './EditorConstants';
import { TextStyleEditor } from './TextStyleEditor';
import { Project, BookConfiguration, ProviderSettings } from '../types';
import { PROJECT_TEMPLATES } from './ProjectTemplates';
import { CalendarBinderSettings } from './CalendarBinderSettings';
import { generateTemplateContent } from '../services/calendarGenerator';
import { t as translate } from '../services/i18n';

interface TextEditorSettingsProps {
    config: BookConfiguration;
    project: Project;
    updateConfig: (newSettings: Partial<BookConfiguration>) => void;
    updateProject: (p: Project) => void;
    onClose: () => void;
    show: boolean;
    providerSettings?: ProviderSettings;
    setProviderSettings?: (s: ProviderSettings) => void;
}

// Internal NumberControl Component
const NumberControl = ({ label, value, onChange, min = 0, max = 500 }: { label: string, value: number, onChange: (v: number) => void, min?: number, max?: number }) => {
    const [localVal, setLocalVal] = useState(value.toString());
    const inputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (document.activeElement !== inputRef.current) {
            setLocalVal(value.toString());
        }
    }, [value]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const v = e.target.value;
        setLocalVal(v);
        const num = parseInt(v);
        if (!isNaN(num)) {
            onChange(num);
        }
    };

    const handleBlur = () => {
        let num = parseInt(localVal);
        if (isNaN(num)) num = min;
        if (num < min) num = min;
        if (num > max) num = max;
        setLocalVal(num.toString());
        onChange(num);
    };

    const increment = () => {
        const num = Math.min(max, (parseInt(localVal) || 0) + 1);
        setLocalVal(num.toString());
        onChange(num);
    };

    const decrement = () => {
        const num = Math.max(min, (parseInt(localVal) || 0) - 1);
        setLocalVal(num.toString());
        onChange(num);
    };

    return (
        <div>
            <label className="block text-[10px] font-black text-zinc-500 mb-1 uppercase">{label}</label>
            <div className="flex items-center">
                <button onClick={decrement} className="p-1.5 bg-[var(--ui-bg)] hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-l text-[var(--text-color)] border border-[var(--ui-border)] font-bold transition-colors"><Minus className="w-3 h-3" /></button>
                <input
                    ref={inputRef}
                    type="text"
                    value={localVal}
                    onChange={handleChange}
                    onBlur={handleBlur}
                    className="w-full p-1 text-sm border-y border-[var(--ui-border)] bg-[var(--ui-bg)] text-[var(--text-color)] font-bold text-center outline-none"
                />
                <button onClick={increment} className="p-1.5 bg-[var(--ui-bg)] hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-r text-[var(--text-color)] border border-[var(--ui-border)] font-bold transition-colors"><Plus className="w-3 h-3" /></button>
            </div>
        </div>
    );
};

export const TextEditorSettings: React.FC<TextEditorSettingsProps> = ({ config, project, updateConfig, updateProject, onClose, show, providerSettings, setProviderSettings }) => {
    if (!show) return null;

    return (
        <div className="absolute top-14 right-8 bg-[var(--ui-bg)] border border-[var(--ui-border)] p-4 rounded-xl shadow-2xl z-[110] w-80 animate-fade-in overflow-y-auto max-h-[80vh]" onClick={e => e.stopPropagation()}>
            <div className="flex justify-between items-center mb-3">
                <h4 className="font-bold text-sm text-[var(--text-color)] uppercase tracking-widest">{translate('editor.settings.title')}</h4>
                <button onClick={onClose} className="text-zinc-400 hover:text-indigo-500 transition-colors"><X className="w-4 h-4" /></button>
            </div>
            <div className="space-y-4">
                {/* Projekt Metaadatok */}
                <div className="space-y-2 border-b border-[var(--ui-border)] pb-3">
                    <h4 className="font-bold text-[10px] text-zinc-500 uppercase tracking-widest">{translate('common.info')}</h4>
                    <input type="text" value={project.title} onChange={(e) => updateProject({...project, title: e.target.value})} className="w-full p-1.5 text-sm border border-[var(--ui-border)] rounded bg-[var(--ui-bg)] text-[var(--text-color)] font-bold outline-none focus:border-indigo-500" placeholder="Projekt címe" />
                    <input type="text" value={project.author} onChange={(e) => updateProject({...project, author: e.target.value})} className="w-full p-1.5 text-sm border border-[var(--ui-border)] rounded bg-[var(--ui-bg)] text-[var(--text-color)] outline-none focus:border-indigo-500" placeholder="Szerző neve" />
                    <textarea value={project.note} onChange={(e) => updateProject({...project, note: e.target.value})} className="w-full p-1.5 text-sm border border-[var(--ui-border)] rounded bg-[var(--ui-bg)] text-[var(--text-color)] outline-none focus:border-indigo-500" placeholder="Megjegyzés a projekthez" rows={3} />
                </div>

                <div className="space-y-2 border-b border-[var(--ui-border)] pb-3">
                    <h4 className="font-bold text-[10px] text-zinc-500 uppercase tracking-widest">{translate('editor.settings.page')}</h4>

                    <div className="grid grid-cols-1 gap-1.5 max-h-[160px] overflow-y-auto pr-1 custom-scrollbar">
                        {PROJECT_TEMPLATES.map(t => (
                            <button
                                key={t.id}
                                onClick={() => {
                                    // T4b (2026-11-08): SABLONALKALMAZÁS SEMLEGES BÁZISSAL.
                                    // Korábban a sablon-config ráolvasztásos (spread) merge-jel
                                    // ment a JELENLEGI configra — a könyv-sablon tükörmargója,
                                    // kötési margója, kifutója, éjjeli módja és columns-beállítása
                                    // „átöröklődött” a naptár/újság/forgatókönyv sablonokra,
                                    // tönkretéve az elrendezésüket. Mostantól:
                                    //   1) a marginsMm kibontható a négy egyedi margóra,
                                    //   2) a sablon által nem definiált könyv-specifikus mezők
                                    //      semleges alapot kapnak (tükörmargó KI, gutter 0,
                                    //      kifutó 0, éjjeli mód KI).
                                    // A sablon így PONTOSAN azt adja, amit a leírása ígér.
                                    const tc: any = { ...t.config };
                                    if (tc.marginsMm != null) {
                                        const m = tc.marginsMm;
                                        if (tc.marginTopMm == null) tc.marginTopMm = m;
                                        if (tc.marginBottomMm == null) tc.marginBottomMm = m;
                                        if (tc.marginLeftMm == null) tc.marginLeftMm = m;
                                        if (tc.marginRightMm == null) tc.marginRightMm = m;
                                    }
                                    const neutral: any = {
                                        mirrorMargins: false,
                                        gutterMm: 0,
                                        bleedMm: 0,
                                        coverBleedMm: 0,
                                        nightShift: false,
                                        columns: 1,
                                        columnGapMm: 5,
                                        blankFirstPage: false,
                                        hyphenation: false,
                                        indentFirstLine: false,
                                        // K1: a könyv-csomag mezői sem öröklődhetnek át
                                        // a nem-könyv sablonokra (fejezetújrakezdés az
                                        // újság-főcímeket, initiálé pedig semmit nem
                                        // jelentene naptárnál — semleges alap: KI).
                                        chapterNewPage: false,
                                        dropCaps: false,
                                        headerText: '',
                                        footerText: '',
                                    };
                                    updateConfig({ ...neutral, ...tc });
                                }}
                                title={`${t.description}\n\nCél: ${t.purpose}\nKitöltési példa: ${t.exampleFill}`}
                                className={`p-2 rounded-lg border text-left transition-all ${config.publicationType === t.id ? 'bg-indigo-600 border-indigo-500 shadow-lg shadow-indigo-500/20' : 'bg-[var(--ui-bg)] border-[var(--ui-border)] hover:border-indigo-400'}`}
                            >
                                <div className={`font-bold text-[11px] ${config.publicationType === t.id ? 'text-white' : 'text-[var(--text-color)]'}`}>{t.name}</div>
                                <div className={`text-[9px] leading-tight ${config.publicationType === t.id ? 'text-indigo-100' : 'text-zinc-500'}`}>{t.description}</div>
                            </button>
                        ))}
                    </div>
                    {/* 4. kör (4. rész): a kiválasztott sablon célja és kitöltési példája. */}
                    {(() => {
                        const sel = PROJECT_TEMPLATES.find(t => t.id === config.publicationType);
                        if (!sel) return null;
                        return (
                            <div className="rounded-lg border border-[var(--ui-border)] bg-[var(--ui-bg)] p-2 text-[9px] leading-snug text-zinc-600 dark:text-zinc-400">
                                <div className="font-bold uppercase tracking-wider text-indigo-500 mb-0.5">Cél</div>
                                <div className="mb-1.5">{sel.purpose}</div>
                                <div className="font-bold uppercase tracking-wider text-indigo-500 mb-0.5">Kitöltési példa</div>
                                <div className="italic whitespace-pre-line rounded bg-zinc-50 dark:bg-zinc-900/40 p-1 border border-[var(--ui-border)]">{sel.exampleFill}</div>
                            </div>
                        );
                    })()}
                </div>

                {(config.publicationType || '').startsWith('CALENDAR') && (
                    <div className="p-3 bg-indigo-50 dark:bg-indigo-900/10 rounded-xl border border-indigo-100 dark:border-indigo-900/30">
                        <CalendarBinderSettings config={config} setConfig={(val: any) => {
                            let next: any;
                            if (typeof val === 'function') {
                                next = val(config);
                            } else {
                                next = val;
                            }
                            updateConfig(next);
                            // T5 (2026-11-08): ha az AI eseménykeresés új eseményeket
                            // talált (a discoveredEvents elemszáma megváltozott), a
                            // naptár tartalma AUTOMATIKUSAN újrarendeződik — nem kell
                            // kézzel a ✨ ELRENDEZÉS gombra kattintani.
                            const prevCount = (config.discoveredEvents || []).length;
                            const nextCount = (next?.discoveredEvents || []).length;
                            if (nextCount > 0 && nextCount !== prevCount && (next.publicationType || '').startsWith('CALENDAR')) {
                                const content = generateTemplateContent(next);
                                updateProject({ ...project, content });
                            }
                        }} providerSettings={providerSettings} setProviderSettings={setProviderSettings} />
                    </div>
                )}

                <div className="pt-2">
                    <button 
                        onClick={() => {
                            // T4: érthető megerősítés — a művelet FELÜLÍRJA a tartalmat.
                            const isCalendar = (config.publicationType || '').startsWith('CALENDAR');
                            const isTemplate = ['NEWSPAPER', 'NEWSPAPER_CLASSIC', 'NEWSPAPER_MAGAZINE', 'NEWSPAPER_TABLOID', 'NEWSPAPER_NEWSLETTER', 'SCREENPLAY', 'STAGE_PLAY', 'FAMILY_CHRONICLE', 'EMAIL_NEWSLETTER', 'MEETING_MINUTES', 'TRAVEL_JOURNAL'].includes(config.publicationType || '');
                            const msg = (isCalendar || isTemplate)
                                ? `Ez a sablon ÚJRAGENERÁLJA a teljes tartalmat (${isCalendar ? 'naptárlapok a beállításaid szerint' : 'sablon-elrendezés'}) és FELÜLÍRJA a jelenlegi szöveget!\n\nFolytatod?`
                                : `Ez a művelet lecseréli a jelenlegi tartalmat a sablon alapján generált elrendezésre.\n\nFolytatod?`;
                            if (window.confirm(msg)) {
                                const content = generateTemplateContent(config);
                                updateProject({ ...project, content });
                                // We need to trigger layout too, but updateProject will trigger it via useEffect in TextEditor
                            }
                        }}
                        className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-black shadow-lg shadow-emerald-600/20 transition-all uppercase text-xs flex items-center justify-center gap-2"
                    >
                        <span>✨ {translate('editor.settings.layout')}</span>
                    </button>
                    <p className="text-[9px] text-zinc-500 mt-1 text-center italic">{translate('editor.settings.guides.desc')}</p>
                </div>

                <h4 className="font-bold text-[10px] text-zinc-500 uppercase tracking-widest">{translate('editor.settings.page')}</h4>
                <div>
                    <label className="block text-[10px] font-black text-zinc-500 mb-1 uppercase">{translate('editor.settings.page.size')}</label>
                    <select value={config.size} onChange={(e) => updateConfig({ size: e.target.value as any })} className="w-full p-1.5 text-sm border border-[var(--ui-border)] rounded bg-[var(--ui-bg)] text-[var(--text-color)] font-bold shadow-sm outline-none" title={translate('editor.settings.page.size')}>
                        {PAPER_SIZES.map(s => (
                            <option key={s.value} value={s.value}>{s.label}</option>
                        ))}
                    </select>
                </div>

                {config.size === 'custom' && (
                    <div className="grid grid-cols-2 gap-2 bg-zinc-50 dark:bg-zinc-900/40 p-2 rounded-lg border border-[var(--ui-border)]">
                        <NumberControl label={translate('editor.settings.page.width')} value={config.customWidthMm || 210} onChange={(v) => updateConfig({ customWidthMm: v })} max={500} />
                        <NumberControl label={translate('editor.settings.page.height')} value={config.customHeightMm || 297} onChange={(v) => updateConfig({ customHeightMm: v })} max={500} />
                    </div>
                )}

                <div className="pt-2 border-t border-zinc-200 dark:border-zinc-700">
                    <label className="block text-[10px] font-black text-zinc-500 mb-2 uppercase">{translate('editor.settings.margins')}</label>
                    <div className="grid grid-cols-2 gap-2">
                        <NumberControl label={translate('editor.settings.margins.left')} value={config.marginLeftMm !== undefined ? config.marginLeftMm : 20} onChange={(v) => updateConfig({ marginLeftMm: v })} />
                        <NumberControl label={translate('editor.settings.margins.right')} value={config.marginRightMm !== undefined ? config.marginRightMm : 20} onChange={(v) => updateConfig({ marginRightMm: v })} />
                        <NumberControl label={translate('editor.settings.margins.top')} value={config.marginTopMm !== undefined ? config.marginTopMm : 20} onChange={(v) => updateConfig({ marginTopMm: v })} />
                        <NumberControl label={translate('editor.settings.margins.bottom')} value={config.marginBottomMm !== undefined ? config.marginBottomMm : 20} onChange={(v) => updateConfig({ marginBottomMm: v })} />
                    </div>
                </div>
                
                <div className="grid grid-cols-2 gap-2 pt-2">
                        <NumberControl label={translate('editor.settings.margins.gutter')} value={config.gutterMm || 0} onChange={(v) => updateConfig({ gutterMm: v })} />
                        <NumberControl label={translate('editor.settings.margins.bleed')} value={config.bleedMm ?? 0} onChange={(v) => updateConfig({ bleedMm: v })} />
                        <NumberControl label={translate('editor.settings.margins.coverBleed')} value={config.coverBleedMm ?? config.bleedMm ?? 0} onChange={(v) => updateConfig({ coverBleedMm: v })} />
                </div>

                {/* M20-3a (2026-11-14): KIFUTÓ — szakmai jelentés tisztázása.
                    A felhasználó kérdezte: „nem emlékszem, hogy a kifutó a valós
                    papír méreten túl van-e kalkulálva, vagy a valós papír
                    méretéből kell le legyen vágva". A válasz (Wikipedia
                    „Bleed (printing)"): a kifutó a vágási méreten TÚL nyúlik —
                    trim + kifutó = nyomtatott lapméret; a levágásnál a kifutó
                    kerül le (így nem keletkezik fehér él). Az app így dolgozik:
                    belív/szerkesztő: a vágási vonalon BELÜLI biztonsági sávot
                    mutatja (a szöveg nem lóg bele); nyomdai PDF: a lap
                    trim + 2×kifutó méretű, vágási jelekkel; borító-export:
                    a kiterített lap szélein kifutósáv. Szokásos érték: 3 mm. */}
                <p className="text-[9px] leading-snug text-zinc-400 dark:text-zinc-500 pt-1">
                    ℹ️ Kifutó (bleed): a vágási méreten <b>túl</b> nyúló sáv, amit a nyomda levág (szokásos 3&nbsp;mm). A <b>belív</b> és a <b>borító</b> kifutója külön állítható — a nyomdai PDF a belív-oldalakat a belív, a borítókat a borító kifutójával, vágásméret + 2×kifutó lapon készíti; az e-könyv/PDF nem használja.
                </p>

                <div className="pt-2 space-y-1 border-t border-zinc-200 dark:border-zinc-700 mt-2">
                         <label className="block text-[10px] font-black text-zinc-500 mb-2 uppercase">{translate('editor.settings.typography')}</label>
                         <div className="grid grid-cols-2 gap-2">
                             <div>
                                 <label className="block text-[9px] text-zinc-500 mb-0.5">{translate('editor.settings.typography.fontFamily')}</label>
                                 <select value={config.defaultFontFamily} onChange={(e) => updateConfig({ defaultFontFamily: e.target.value })} className="w-full p-1 text-xs border rounded bg-white dark:bg-zinc-800 dark:border-zinc-600 dark:text-white">
                                     {FONT_FAMILIES.map(f => <option key={f} value={f} style={{ fontFamily: f }}>{f}</option>)}
                                 </select>
                             </div>
                             <div>
                                 <label className="block text-[9px] text-zinc-500 mb-0.5">{translate('editor.settings.typography.fontSize')}</label>
                                 <select value={config.defaultFontSize} onChange={(e) => updateConfig({ defaultFontSize: parseInt(e.target.value) })} className="w-full p-1 text-xs border rounded bg-white dark:bg-zinc-800 dark:border-zinc-600 dark:text-white">
                                     {FONT_SIZES.map(s => <option key={s} value={s}>{s} pt</option>)}
                                 </select>
                             </div>
                         </div>
                         <div className="pt-2">
                             <NumberControl label={translate('editor.settings.typography.lineSpacing')} value={Math.round((config.lineSpacing || 1.15) * 100)} onChange={(v) => updateConfig({ lineSpacing: v / 100 })} min={80} max={300} />
                             <span className="text-[9px] text-zinc-400">{translate('editor.settings.typography.lineSpacing')}</span>
                         </div>
                </div>

                <div className="pt-2 space-y-1 border-t border-zinc-200 dark:border-zinc-700 mt-2">
                        <label className="flex items-center gap-2 cursor-pointer p-1 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded transition-colors" title={translate('editor.settings.margins.mirror.desc')}>
                        <input type="checkbox" checked={config.mirrorMargins || false} onChange={(e) => updateConfig({ mirrorMargins: e.target.checked })} className="rounded text-indigo-600 focus:ring-indigo-500 w-4 h-4" />
                        <span className="text-xs font-bold text-zinc-700 dark:text-zinc-300">{translate('editor.settings.margins.mirror')}</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer p-1 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded transition-colors" title={translate('editor.settings.pageNumbers.show')}>
                        <input type="checkbox" checked={config.showPageNumbers || false} onChange={(e) => updateConfig({ showPageNumbers: e.target.checked })} className="rounded text-indigo-600 focus:ring-indigo-500 w-4 h-4" />
                        <span className="text-xs font-bold text-zinc-700 dark:text-zinc-300">{translate('editor.settings.pageNumbers.show')}</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer p-1 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded transition-colors" title={translate('editor.settings.layout.smartBreaks.desc')}>
                        <input type="checkbox" checked={config.smartBreaks || false} onChange={(e) => updateConfig({ smartBreaks: e.target.checked })} className="rounded text-indigo-600 focus:ring-indigo-500 w-4 h-4" />
                        <span className="text-xs font-bold text-zinc-700 dark:text-zinc-300">{translate('editor.settings.layout.smartBreaks')}</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer p-1 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded transition-colors" title={translate('editor.settings.layout.blankFirstPage.desc')}>
                        <input type="checkbox" checked={config.blankFirstPage || false} onChange={(e) => updateConfig({ blankFirstPage: e.target.checked })} className="rounded text-indigo-600 focus:ring-indigo-500 w-4 h-4" />
                        <span className="text-xs font-bold text-zinc-700 dark:text-zinc-300">{translate('editor.settings.layout.blankFirstPage')}</span>
                        </label>
                         <label className="flex items-center gap-2 cursor-pointer p-1 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded transition-colors" title={translate('editor.settings.guides.desc')}>
                        <input type="checkbox" checked={config.showGuides || false} onChange={(e) => updateConfig({ showGuides: e.target.checked })} className="rounded text-indigo-600 focus:ring-indigo-500 w-4 h-4" />
                        <span className="text-xs font-bold text-zinc-700 dark:text-zinc-300">{translate('editor.settings.guides.show')}</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer p-1 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded transition-colors" title={translate('editor.settings.layout.hyphenation.desc')}>
                        <input type="checkbox" checked={config.hyphenation || false} onChange={(e) => updateConfig({ hyphenation: e.target.checked })} className="rounded text-indigo-600 focus:ring-indigo-500 w-4 h-4" />
                        <span className="text-xs font-bold text-zinc-700 dark:text-zinc-300">{translate('editor.settings.layout.hyphenation')}</span>
                        </label>
                        {/* M12 (2026-11-13): KÉNYSZERÍTETT SZÓELVÁLASZTÁS CSÚSZKA — csak
                            bekapcsolt szóelválasztásnál jelenik meg. A böngésző
                            szótára mellé a magyar szótagolási szabályok szerint
                            lágy kötőjelek (U+00AD) jelölik a töréspontokat; a
                            csúszka a minimum-betűszabályt vezérli (0% = kikapcsolva). */}
                        {!!config.hyphenation && (
                            <div className="pl-7 pr-1 py-1">
                                <div className="flex justify-between items-center mb-1">
                                    <label className="text-[10px] font-black text-zinc-500 uppercase">{translate('editor.settings.layout.hyphenationForce')}</label>
                                    <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400">{config.hyphenationForce ?? 0}%</span>
                                </div>
                                <input type="range" min="0" max="100" step="1" value={config.hyphenationForce ?? 0} onChange={(e) => updateConfig({ hyphenationForce: parseInt(e.target.value) })} className="w-full accent-indigo-600" />
                                <p className="text-[9px] text-zinc-400 leading-snug">{translate('editor.settings.layout.hyphenationForce.desc')}</p>
                            </div>
                        )}
<label className="flex items-center gap-2 cursor-pointer p-1 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded transition-colors" title={translate('editor.settings.layout.indentFirstLine.desc')}>
                         <input type="checkbox" checked={config.indentFirstLine || false} onChange={(e) => updateConfig({ indentFirstLine: e.target.checked })} className="rounded text-indigo-600 focus:ring-indigo-500 w-4 h-4" />
                         <span className="text-xs font-bold text-zinc-700 dark:text-zinc-300">{translate('editor.settings.layout.indentFirstLine')}</span>
                         </label>
                         {/* K1 (2026-11-08): könyv-csomag — fejezetújrakezdés + initiálé.
                             Csak könyvszerű kiadványtípusoknál jelenik meg (a naptárakban/
                             újságokban nincs értelme). */}
                         {['BOOK', 'POETRY', 'RECIPE'].includes(config.publicationType || '') && (
                            <>
                                <label className="flex items-center gap-2 cursor-pointer p-1 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded transition-colors" title={translate('editor.settings.layout.chapterNewPage.desc')}>
                                    <input type="checkbox" checked={config.chapterNewPage || false} onChange={(e) => updateConfig({ chapterNewPage: e.target.checked })} className="rounded text-indigo-600 focus:ring-indigo-500 w-4 h-4" />
                                    <span className="text-xs font-bold text-zinc-700 dark:text-zinc-300">{translate('editor.settings.layout.chapterNewPage')}</span>
                                </label>
                                <label className="flex items-center gap-2 cursor-pointer p-1 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded transition-colors" title={translate('editor.settings.layout.dropCaps.desc')}>
                                    <input type="checkbox" checked={config.dropCaps || false} onChange={(e) => updateConfig({ dropCaps: e.target.checked })} className="rounded text-indigo-600 focus:ring-indigo-500 w-4 h-4" />
                                    <span className="text-xs font-bold text-zinc-700 dark:text-zinc-300">{translate('editor.settings.layout.dropCaps')}</span>
                                </label>
                            </>
                         )}
                     </div>

                     <div className="pt-2 border-t border-zinc-200 dark:border-zinc-700 mt-2 space-y-3">
                         <h4 className="font-bold text-[10px] text-zinc-500 uppercase tracking-widest">{translate('editor.settings.layout')}</h4>
                    
                    <div>
                        <div className="flex justify-between items-center mb-1">
                            <label className="text-[10px] font-black text-zinc-500 uppercase">{translate('editor.settings.layout.smartBreaks')}</label>
                            <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400">{config.pageBreakStrictness ?? 50}%</span>
                        </div>
                        <input type="range" min="0" max="100" value={config.pageBreakStrictness ?? 50} onChange={(e) => updateConfig({ pageBreakStrictness: parseInt(e.target.value) })} className="w-full accent-indigo-600" />
                        <p className="text-[9px] text-zinc-400">{translate('editor.settings.layout.smartBreaks.desc')}</p>
                    </div>

                    <div>
                        <div className="flex justify-between items-center mb-1">
                            <label className="text-[10px] font-black text-zinc-500 uppercase">{translate('editor.settings.layout.lineBreaks')}</label>
                            <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400">{config.lineBreakStrictness ?? 50}%</span>
                        </div>
                        <input type="range" min="0" max="100" value={config.lineBreakStrictness ?? 50} onChange={(e) => updateConfig({ lineBreakStrictness: parseInt(e.target.value) })} className="w-full accent-indigo-600" />
                        <p className="text-[9px] text-zinc-400">{translate('editor.settings.layout.lineBreaks.desc')}</p>
                    </div>
                 </div>

                 <div className="pt-2 border-t border-zinc-200 dark:border-zinc-700 mt-2 space-y-3">
                     <div className="pt-2 border-t border-zinc-200 dark:border-zinc-700 mt-2 space-y-3">
                     <h4 className="font-bold text-[10px] text-zinc-500 uppercase tracking-widest">{translate('editor.settings.cursor')}</h4>

                     <div>
                         <label className="block text-[10px] font-black text-zinc-500 uppercase">{translate('editor.settings.cursor.style')}</label>
                         <select value={config.cursorStyle || 'neon'} onChange={(e) => updateConfig({ cursorStyle: e.target.value as any })} className="w-full p-1 text-xs border border-[var(--ui-border)] rounded bg-[var(--ui-bg)] text-[var(--text-color)]">
                             <option value="neon">{translate('editor.settings.cursor.style.neon')}</option>
                             <option value="neonblue">{translate('editor.settings.cursor.style.neonblue')}</option>
                             <option value="classic">{translate('editor.settings.cursor.style.classic')}</option>
                             <option value="text">{translate('editor.settings.cursor.style.text')}</option>
                         </select>
                         <p className="text-[9px] text-zinc-400 mt-0.5">{translate('editor.settings.cursor.style.neon')}</p>
                     </div>

                     <div>
                         <label className="block text-[10px] font-black text-zinc-500 uppercase">{translate('editor.settings.cursor.color')}</label>
                         <div className="flex items-center gap-2">
                             <input type="color" value={config.caretColor || '#4f46e5'} onChange={(e) => updateConfig({ caretColor: e.target.value })} className="w-8 h-8 border border-[var(--ui-border)] rounded cursor-pointer" />
                             <label className="flex items-center gap-2 cursor-pointer p-1 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors">
                                 <input type="checkbox" checked={!config.caretColor} onChange={(e) => updateConfig({ caretColor: e.target.checked ? undefined : '#4f46e5' })} className="rounded text-indigo-600 focus:ring-indigo-500 w-4 h-4" />
                                 <span className="text-xs font-bold text-zinc-700 dark:text-zinc-300">{translate('common.reset')}</span>
                             </label>
                         </div>
                     </div>
                 </div>

                 {/* ─── KÉNYELEM / ÉJJELI MŰSZAK ───────────────────────────────────
                      Az éjjeli műszak (night shift) opció külön szekcióba került,
                      mert ez nem a margókra, hanem az olvasási kényelemre vonatkozik.
                      Meleg színeket használ az olvasás megkönnyítésére. */}
                 <div className="pt-2 border-t border-zinc-200 dark:border-zinc-700 mt-2 space-y-3">
                     <h4 className="font-bold text-[10px] text-zinc-500 uppercase tracking-widest">{translate('editor.settings.nightShift')}</h4>
                     <label className="flex items-center gap-2 cursor-pointer p-1 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded transition-colors" title={translate('editor.settings.nightShift.desc')}>
                         <input type="checkbox" checked={config.nightShift || false} onChange={(e) => updateConfig({ nightShift: e.target.checked })} className="rounded text-indigo-600 focus:ring-indigo-500 w-4 h-4" />
                         <span className="text-xs font-bold text-zinc-700 dark:text-zinc-300">{translate('editor.settings.nightShift')}</span>
                     </label>
                     <p className="text-[9px] text-zinc-400">{translate('editor.settings.nightShift.desc')}</p>
                 </div>

                 <h4 className="font-bold text-[10px] text-zinc-500 uppercase tracking-widest">{translate('editor.settings.header')}</h4>
                     
                     <div className="space-y-1">
                         <label className="block text-[10px] font-black text-zinc-500 uppercase">{translate('editor.settings.header.text')}</label>
                         <input type="text" value={config.headerText ?? ''} onChange={(e) => updateConfig({ headerText: e.target.value })} className="w-full p-1 text-sm border border-[var(--ui-border)] rounded bg-[var(--ui-bg)] text-[var(--text-color)]" placeholder={translate('editor.settings.header.placeholder')} />
                         
                         <div className="pt-1">
                             <label className="block text-[9px] text-zinc-500 mb-0.5">{translate('editor.settings.header.alignment')}</label>
                             <select value={config.headerAlignment || 'outer'} onChange={(e) => updateConfig({ headerAlignment: e.target.value as any })} className="w-full p-1 text-xs border border-[var(--ui-border)] rounded bg-[var(--ui-bg)] text-[var(--text-color)]">
                                 <option value="left">{translate('editor.settings.typography.align.left')}</option>
                                 <option value="center">{translate('editor.settings.typography.align.center')}</option>
                                 <option value="right">{translate('editor.settings.typography.align.right')}</option>
                                 <option value="inner">{translate('editor.settings.typography.align.inner')}</option>
                                 <option value="outer">{translate('editor.settings.typography.align.outer')}</option>
                             </select>
                         </div>

                         <div className="mt-2">
                             <TextStyleEditor label={translate('editor.settings.header')} style={config.headerStyle} onChange={(s) => updateConfig({ headerStyle: s })} />
                         </div>
                     </div>
                     
                     <div className="space-y-1">
                         <label className="block text-[10px] font-black text-zinc-500 uppercase">{translate('editor.settings.footer.text')}</label>
                         <input type="text" value={config.footerText ?? ''} onChange={(e) => updateConfig({ footerText: e.target.value })} className="w-full p-1 text-sm border border-[var(--ui-border)] rounded bg-[var(--ui-bg)] text-[var(--text-color)]" placeholder={translate('editor.settings.footer.placeholder')} />
                         <div className="mt-2">
                             <TextStyleEditor label={translate('editor.settings.footer')} style={config.footerStyle} onChange={(s) => updateConfig({ footerStyle: s })} />
                         </div>
                     </div>

                     <div className="pt-2">
                         <label className="block text-[10px] font-black text-zinc-500 uppercase mb-1">{translate('editor.settings.pageNumbers.style')}</label>
                         <select value={config.pageNumberStyle || 'arabic'} onChange={(e) => updateConfig({ pageNumberStyle: e.target.value as any })} className="w-full p-1 text-xs border border-[var(--ui-border)] rounded bg-[var(--ui-bg)] text-[var(--text-color)]">
                             <option value="arabic">{translate('editor.settings.pageNumbers.style.arabic')}</option>
                             <option value="roman">{translate('editor.settings.pageNumbers.style.roman')}</option>
                             <option value="futuristic">{translate('editor.settings.pageNumbers.style.futuristic')}</option>
                             <option value="binary">{translate('editor.settings.pageNumbers.style.binary')}</option>
                             <option value="hexadecimal">{translate('editor.settings.pageNumbers.style.hexadecimal')}</option>
                             <option value="cyberpunk">{translate('editor.settings.pageNumbers.style.cyberpunk')}</option>
                             <option value="morse">{translate('editor.settings.pageNumbers.style.morse')}</option>
                             <option value="barcode">{translate('editor.settings.pageNumbers.style.barcode')}</option>
                         </select>
                     </div>
                 </div>
            </div>
        </div>
    );
};
