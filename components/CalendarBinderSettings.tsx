import React from 'react';
import { t as translate } from '../services/i18n';
import { BookConfiguration, CalendarEventCategory, CalendarEventEntry, CalendarCategoryStyle, ProviderSettings } from '../types';
import { CounterInput } from './CounterInput';
import { Check, Wand2, Loader2 } from './Icons';
import { discoverCalendarEvents } from '../services/ai/aiCalendar';
import { logger } from '../services/loggerService';
import { ModelManager } from './ModelManager';

interface CalendarBinderSettingsProps {
    config: BookConfiguration;
    setConfig: React.Dispatch<React.SetStateAction<BookConfiguration>>;
    /** Opcionális visszahívás: az AI eseménykeresés sikeres végeztével hívódik
     * (T5: a hívó így újrarendezheti a naptár tartalmát az új eseményekkel). */
    onEventsDiscovered?: (eventCount: number) => void;
    /** AI modellválasztáshoz (2026-11-09): minden AI működéshez tartozzon
     * modellválasztó — az eseménykeresés is a ModelManager-en keresztül
     * választ modellt, a választás a projekt config-jában (calendarAiModel)
     * tárolódik. */
    providerSettings?: ProviderSettings;
    setProviderSettings?: (s: ProviderSettings) => void;
}

const CATEGORIES: { id: CalendarEventCategory, label: string }[] = [
    { id: 'ASTRONOMY', label: 'Csillagászat' },
    { id: 'CAR_MOTO', label: 'Autós/Motoros találkozók' },
    { id: 'EXHIBITIONS', label: 'Kiállítások' },
    { id: 'TOURS', label: 'Túrák' },
    { id: 'FESTIVALS', label: 'Fesztiválok' },
    { id: 'CONCERTS', label: 'Koncertek' },
    { id: 'SPORTS', label: 'Sportesemények' },
    { id: 'HISTORY', label: 'Történelmi évfordulók' },
    { id: 'TECH', label: 'Technológiai bemutatók' },
    { id: 'GASTRO', label: 'Gasztro események' },
    { id: 'NATURE', label: 'Természeti jelenségek' },
    { id: 'ART', label: 'Művészeti események' },
    // E2 (2026-11-08, Kiro-naptárkategóriák): 4 új kategória
    { id: 'NAMEDAYS', label: 'Névnap-lista (éves)' },
    { id: 'MOON', label: 'Holdfázisok' },
    { id: 'SCHOOL', label: 'Iskolai naptár' },
    { id: 'FILM', label: 'Filmfesztiválok' }
];

const DEFAULT_CATEGORY_STYLES: Record<CalendarEventCategory, { color: string; symbol: string }> = {
    ASTRONOMY: { color: '#7c3aed', symbol: '✦' },
    CAR_MOTO: { color: '#dc2626', symbol: '◆' },
    EXHIBITIONS: { color: '#0d9488', symbol: '▣' },
    TOURS: { color: '#16a34a', symbol: '➤' },
    FESTIVALS: { color: '#ea580c', symbol: '★' },
    CONCERTS: { color: '#9333ea', symbol: '♪' },
    SPORTS: { color: '#2563eb', symbol: '●' },
    HISTORY: { color: '#92400e', symbol: '⚑' },
    TECH: { color: '#0891b2', symbol: '⚙' },
    GASTRO: { color: '#c2410c', symbol: '◆' },
    NATURE: { color: '#15803d', symbol: '♧' },
    ART: { color: '#be185d', symbol: '✿' },
    NAMEDAYS: { color: '#7c3aed', symbol: '✧' },
    MOON: { color: '#475569', symbol: '☾' },
    SCHOOL: { color: '#1d4ed8', symbol: '✎' },
    FILM: { color: '#0f172a', symbol: '▣' }
};

const normalizeDateInput = (date: string, year: number): string => {
    if (/^\d{4}-\d{2}-\d{2}$/.test(date)) return date;
    if (/^\d{2}-\d{2}$/.test(date)) return `${year}-${date}`;
    return `${year}-01-01`;
};

export const CalendarBinderSettings: React.FC<CalendarBinderSettingsProps> = ({ config, setConfig, onEventsDiscovered, providerSettings, setProviderSettings }) => {
    const [isSearching, setIsSearching] = React.useState(false);

    // A hatályos AI modell: projekt-specifikus választás → globális fő szövegmodell
    // → 'auto'. (2026-11-09: az eseménykereséshez is modellválasztó tartozik.)
    const calendarModel = config.calendarAiModel
        || providerSettings?.textModel
        || providerSettings?.defaultTextModel
        || 'auto';

    const toggleCategory = (id: CalendarEventCategory) => {
        const current = config.calendarEventCategories || [];
        const next = current.includes(id) ? current.filter(c => c !== id) : [...current, id];
        setConfig(prev => ({ ...prev, calendarEventCategories: next }));
    };

    const updateCategoryStyle = (id: CalendarEventCategory, patch: Partial<CalendarCategoryStyle>) => {
        setConfig(prev => ({
            ...prev,
            calendarCategoryStyles: {
                ...(prev.calendarCategoryStyles || {}),
                [id]: { ...DEFAULT_CATEGORY_STYLES[id], ...(prev.calendarCategoryStyles?.[id] || {}), ...patch }
            }
        }));
    };

    const updateEvent = (index: number, patch: Partial<CalendarEventEntry>) => {
        setConfig(prev => ({
            ...prev,
            discoveredEvents: (prev.discoveredEvents || []).map((event, i) => i === index ? { ...event, ...patch } : event)
        }));
    };

    const removeEvent = (index: number) => {
        setConfig(prev => ({ ...prev, discoveredEvents: (prev.discoveredEvents || []).filter((_, i) => i !== index) }));
    };

    const addManualEvent = () => {
        const year = config.calendarYear || new Date().getFullYear();
        const now = new Date();
        const date = now.getFullYear() === year
            ? `${year}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
            : `${year}-01-01`;
        const category = config.calendarEventCategories?.[0] || 'HISTORY';
        const newEvent: CalendarEventEntry = {
            id: `manual-${Date.now()}`, date, title: 'Új esemény', description: '',
            category, status: 'confirmed', source: 'manual', enabled: true
        };
        setConfig(prev => ({ ...prev, discoveredEvents: [...(prev.discoveredEvents || []), newEvent], includeEvents: true }));
    };

    const handleAIDiscovery = async () => {
        if (!config.calendarEventCategories || config.calendarEventCategories.length === 0) {
            alert("Kérlek válassz legalább egy kategóriát!");
            return;
        }

        setIsSearching(true);
        try {
            const events = await discoverCalendarEvents(
                config.calendarYear || 2026,
                config.calendarEventCategories,
                config.calendarCountry || 'hu',
                calendarModel
            );
            
            if (events.length > 0) {
                const incoming: CalendarEventEntry[] = events.map((event, index) => ({
                    ...event,
                    id: `ai-${Date.now()}-${index}`,
                    status: 'suggested',
                    source: 'ai',
                    enabled: true
                }));
                setConfig(prev => {
                    const existing = prev.discoveredEvents || [];
                    const keys = new Set(existing.map(e => `${e.date}|${e.category}|${String(e.title || '').trim().toLowerCase()}`));
                    const fresh = incoming.filter(e => {
                        const key = `${e.date}|${e.category}|${String(e.title || '').trim().toLowerCase()}`;
                        if (keys.has(key)) return false;
                        keys.add(key);
                        return true;
                    });
                    return { ...prev, discoveredEvents: [...existing, ...fresh], includeEvents: true };
                });
                logger.info(`AI-javaslatok beolvasva: ${incoming.length} esemény (megerősítésre várnak).`, "CalendarConfig");
                onEventsDiscovered?.(incoming.length);
            }
        } catch (e) {
            logger.error(`Hiba az események AI keresése során: ${e}`, "CalendarConfig");
        } finally {
            setIsSearching(false);
        }
    };

    return (
        <div className="space-y-6 animate-fade-in">
            <h3 className="font-bold text-xl dark:text-white flex items-center gap-2">
                <span className="p-1.5 bg-indigo-500 rounded-lg text-white">📅</span>
                Naptár Specifikus Beállítások
            </h3>

            <div className="grid grid-cols-2 gap-4">
                <CounterInput 
                    label="Naptár Éve"
                    value={config.calendarYear || new Date().getFullYear()}
                    onChange={v => setConfig(prev => ({ ...prev, calendarYear: v }))}
                    min={2000} max={2100}
                />
                <div className="space-y-2">
                    <label className="text-xs font-bold text-slate-500 uppercase">Ország (Ünnepek)</label>
                    <select 
                        value={config.calendarCountry || 'hu'} 
                        onChange={e => setConfig(prev => ({ ...prev, calendarCountry: e.target.value }))}
                        className="w-full p-2 border rounded dark:bg-slate-900 dark:border-slate-700 dark:text-white"
                    >
                        <option value="hu">Magyarország</option>
                        <option value="us">USA</option>
                        <option value="uk">Egyesült Királyság</option>
                        <option value="de">Németország</option>
                    </select>
                </div>
            </div>

            <div className="space-y-3 pt-4 border-t dark:border-slate-700">
                <div className="flex items-center justify-between mb-2">
                    <h4 className="text-sm font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">Események Keresése (AI)</h4>
                    <button
                        onClick={handleAIDiscovery}
                        disabled={isSearching}
                        className={`flex items-center gap-2 px-4 py-2 rounded-xl font-bold text-xs transition-all ${
                            isSearching 
                                ? 'bg-zinc-100 dark:bg-zinc-800 text-zinc-400 cursor-not-allowed' 
                                : 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-lg shadow-indigo-600/20 active:scale-95'
                        }`}
                    >
                        {isSearching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
                        {isSearching ? translate('common.search') : translate('common.search')}
                    </button>
                </div>
                <p className="text-[10px] text-slate-500 dark:text-slate-400 mb-2">
                    Válaszd ki azokat a kategóriákat, amikről az AI információt gyűjtsön és beillessze a naptár napjaihoz.
                </p>

                {/* AI MODELLVÁLASZTÓ (2026-11-09): minden AI működéshez modellválasztó
                    tartozik — a választás a projekt BookConfiguration-jában
                    (calendarAiModel) tárolódik, tehát projektenként megadható. */}
                {providerSettings && (
                    <div className="flex flex-wrap items-center gap-2 mb-3 p-2 bg-slate-50 dark:bg-slate-800/60 rounded-lg border border-slate-200 dark:border-slate-700">
                        <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 shrink-0">🤖 AI modell:</span>
                        <ModelManager
                            selectedModelId={calendarModel}
                            onSelect={(m) => {
                                logger.info(`Naptár eseménykeresés modell: ${m.id}`, "CalendarConfig");
                                setConfig(prev => ({ ...prev, calendarAiModel: m.id }));
                            }}
                            providerSettings={providerSettings}
                            setProviderSettings={setProviderSettings}
                            size="sm"
                            taskType="text"
                        />
                        {/* Ha van projekt-specifikus választás, felajánljuk a visszaállást
                            a globális fő szövegmodellre (calendarAiModel törlése). */}
                        {config.calendarAiModel && (
                            <button
                                onClick={() => setConfig(prev => ({ ...prev, calendarAiModel: undefined }))}
                                className="text-[9px] font-bold text-slate-400 hover:text-indigo-500 underline"
                                title="Visszaállás a globálisan beállított fő szövegmodellre"
                            >
                                visszaállítás
                            </button>
                        )}
                    </div>
                )}
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {CATEGORIES.map(cat => {
                        const selected = !!config.calendarEventCategories?.includes(cat.id);
                        const categoryStyle = config.calendarCategoryStyles?.[cat.id] || DEFAULT_CATEGORY_STYLES[cat.id];
                        return (
                            <div key={cat.id} className="rounded-lg border border-slate-200 dark:border-slate-700 p-2 space-y-2 bg-white dark:bg-slate-800/60">
                                <button
                                    onClick={() => toggleCategory(cat.id)}
                                    className={`w-full flex items-center justify-between p-2 rounded-md border transition-all text-xs font-medium ${
                                        selected ? 'bg-indigo-600 border-indigo-500 text-white shadow-md' : 'bg-transparent border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:border-indigo-400'
                                    }`}
                                >
                                    <span className="flex items-center gap-2"><span>{categoryStyle.symbol}</span>{cat.label}</span>
                                    {selected && <Check className="w-3 h-3" />}
                                </button>
                                {selected && (
                                    <div className="flex items-center gap-3 px-1">
                                        <label className="flex items-center gap-1 text-[10px] text-slate-500">
                                            Szín <input type="color" value={categoryStyle.color} onChange={e => updateCategoryStyle(cat.id, { color: e.target.value })} className="w-7 h-6 p-0 border-0 bg-transparent cursor-pointer" />
                                        </label>
                                        <label className="flex items-center gap-1 text-[10px] text-slate-500">
                                            Jel <input type="text" value={categoryStyle.symbol} maxLength={3} onChange={e => updateCategoryStyle(cat.id, { symbol: e.target.value })} className="w-12 p-1 text-center border rounded dark:bg-slate-900 dark:border-slate-600 dark:text-white" />
                                        </label>
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            </div>

            <div className="space-y-3 pt-4 border-t dark:border-slate-700">
                <div className="flex items-center justify-between gap-2">
                    <div>
                        <h4 className="text-sm font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">Események szerkesztése</h4>
                        <p className="text-[10px] text-slate-500">Az AI által javasolt dátumokat ellenőrizd, mielőtt megerősíted őket.</p>
                    </div>
                    <button type="button" onClick={addManualEvent} className="text-xs px-3 py-2 rounded-lg border border-indigo-300 text-indigo-600 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/30">
                        + Saját esemény
                    </button>
                </div>
                {(config.discoveredEvents || []).length === 0 ? (
                    <p className="text-xs text-slate-400 italic">Még nincs esemény. Válassz kategóriát, majd kérj AI-javaslatokat, vagy adj hozzá saját eseményt.</p>
                ) : (
                    <div className="space-y-3">
                        {(config.discoveredEvents || []).map((event, index) => {
                            const eventStyle = config.calendarCategoryStyles?.[event.category] || DEFAULT_CATEGORY_STYLES[event.category];
                            const color = event.color || eventStyle.color;
                            return (
                                <div key={event.id || `${event.date}-${event.category}-${index}`} className={`rounded-lg border p-3 space-y-2 ${event.status === 'confirmed' ? 'border-emerald-300 dark:border-emerald-800' : 'border-amber-300 dark:border-amber-800 border-dashed'}`}>
                                    <div className="flex items-center justify-between gap-2">
                                        <span className={`text-[10px] font-bold uppercase tracking-wide ${event.status === 'confirmed' ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300'}`}>
                                            {event.status === 'confirmed' ? 'Megerősített' : event.source === 'manual' ? 'Saját esemény' : 'AI-javaslat · ellenőrizendő'}
                                        </span>
                                        <div className="flex items-center gap-3">
                                            <label className="flex items-center gap-1 text-[10px] text-slate-500">
                                                <input type="checkbox" checked={event.enabled !== false} onChange={e => updateEvent(index, { enabled: e.target.checked })} />
                                                Naptárban
                                            </label>
                                            <button type="button" onClick={() => removeEvent(index)} className="text-[10px] text-red-600 hover:underline">Törlés</button>
                                        </div>
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                        <label className="text-[10px] text-slate-500 space-y-1">
                                            Dátum
                                            <input type="date" value={normalizeDateInput(event.date, config.calendarYear || new Date().getFullYear())} onChange={e => updateEvent(index, { date: e.target.value })} className="w-full p-2 border rounded text-xs dark:bg-slate-900 dark:border-slate-600 dark:text-white" />
                                        </label>
                                        <label className="text-[10px] text-slate-500 space-y-1 sm:col-span-2">
                                            Esemény neve
                                            <input type="text" value={event.title} onChange={e => updateEvent(index, { title: e.target.value })} className="w-full p-2 border rounded text-xs dark:bg-slate-900 dark:border-slate-600 dark:text-white" />
                                        </label>
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                        <label className="text-[10px] text-slate-500 space-y-1">
                                            Kategória
                                            <select value={event.category} onChange={e => updateEvent(index, { category: e.target.value as CalendarEventCategory })} className="w-full p-2 border rounded text-xs dark:bg-slate-900 dark:border-slate-600 dark:text-white">
                                                {CATEGORIES.map(cat => <option key={cat.id} value={cat.id}>{cat.label}</option>)}
                                            </select>
                                        </label>
                                        <label className="text-[10px] text-slate-500 space-y-1">
                                            Saját szín
                                            <input type="color" value={color} onChange={e => updateEvent(index, { color: e.target.value })} className="w-full h-9 p-1 border rounded dark:bg-slate-900 dark:border-slate-600" />
                                        </label>
                                        <label className="text-[10px] text-slate-500 space-y-1">
                                            Jel
                                            <input type="text" value={event.symbol || eventStyle.symbol} maxLength={3} onChange={e => updateEvent(index, { symbol: e.target.value })} className="w-full p-2 border rounded text-xs dark:bg-slate-900 dark:border-slate-600 dark:text-white" />
                                        </label>
                                    </div>
                                    <label className="block text-[10px] text-slate-500 space-y-1">
                                        Megjegyzés
                                        <textarea value={event.description || ''} onChange={e => updateEvent(index, { description: e.target.value })} rows={2} className="w-full p-2 border rounded text-xs dark:bg-slate-900 dark:border-slate-600 dark:text-white" />
                                    </label>
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="text-[10px] text-slate-500">A „Megerősített” státusz a saját ellenőrzésedet jelzi.</span>
                                        <button type="button" onClick={() => updateEvent(index, { status: event.status === 'confirmed' ? 'suggested' : 'confirmed' })} className={`text-xs px-3 py-2 rounded-lg ${event.status === 'confirmed' ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300' : 'bg-emerald-600 text-white'}`}>
                                            {event.status === 'confirmed' ? 'Vissza javaslatra' : 'Megerősítem'}
                                        </button>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            <div className="flex flex-col gap-2 pt-4 border-t dark:border-slate-700">
                <label className="flex items-center gap-3 cursor-pointer group">
                    <input 
                        type="checkbox" 
                        checked={config.includeNameDays} 
                        onChange={e => setConfig(prev => ({ ...prev, includeNameDays: e.target.checked }))}
                        className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 accent-indigo-600"
                    />
                    <span className="text-sm font-medium text-slate-700 dark:text-slate-300 group-hover:text-indigo-500 transition-colors">Névnapok megjelenítése</span>
                </label>
                <label className="flex items-center gap-3 cursor-pointer group">
                    <input 
                        type="checkbox" 
                        checked={config.includeEvents} 
                        onChange={e => setConfig(prev => ({ ...prev, includeEvents: e.target.checked }))}
                        className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 accent-indigo-600"
                    />
                    <span className="text-sm font-medium text-slate-700 dark:text-slate-300 group-hover:text-indigo-500 transition-colors">Választott AI események beillesztése</span>
                </label>
            </div>
        </div>
    );
};
