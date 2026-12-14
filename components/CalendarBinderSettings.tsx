import React from 'react';
import { t as translate } from '../services/i18n';
import { BookConfiguration, CalendarEventCategory, ProviderSettings } from '../types';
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
        const next = current.includes(id) 
            ? current.filter(c => c !== id) 
            : [...current, id];
        setConfig(prev => ({ ...prev, calendarEventCategories: next }));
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
                // Here we would store these events in the project's metadata or similar
                // For now, let's assume we add them to a new property 'discoveredEvents'
                setConfig(prev => ({ 
                    ...prev, 
                    discoveredEvents: events,
                    includeEvents: true 
                }));
                logger.info(`Sikeresen beillesztve ${events.length} esemény a naptárba.`, "CalendarConfig");
                // T5: a hívó értesítése — a naptár tartalma így azonnal
                // újrarendezhető az új eseményekkel (nem kell kézzel újra
                // generálni a ✨ ELRENDEZÉS gombbal).
                onEventsDiscovered?.(events.length);
            }
        } catch (e: any) {
            if (e?.name === 'AbortError') logger.info('A naptári események AI-keresése megszakadt; a szolgáltató oldali kérés még futhat.', "CalendarConfig");
            else logger.error(`Hiba az események AI keresése során: ${e}`, "CalendarConfig");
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
                
                <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                    {CATEGORIES.map(cat => (
                        <button
                            key={cat.id}
                            onClick={() => toggleCategory(cat.id)}
                            className={`flex items-center justify-between p-2 rounded-lg border transition-all text-xs font-medium ${
                                config.calendarEventCategories?.includes(cat.id)
                                    ? 'bg-indigo-600 border-indigo-500 text-white shadow-md'
                                    : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:border-indigo-400'
                            }`}
                        >
                            <span>{cat.label}</span>
                            {config.calendarEventCategories?.includes(cat.id) && <Check className="w-3 h-3" />}
                        </button>
                    ))}
                </div>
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
