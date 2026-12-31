import React, { useEffect, useState } from 'react';
import { Sparkles, X, Check, Wand2, AlertTriangle, Zap, RefreshCw, Wifi, Moon, Zap as BoltIcon } from './Icons';
import { ModelManager } from './ModelManager';
import { SmartInfo } from './SmartInfo';
import { CounterInput } from './CounterInput';
import { PROOFREAD_FORMATS } from './EditorConstants';
import { AIEditSettings, AIFormattingRoleStyle, ProviderSettings, Project } from '../types';
import { getProviderSettings, getAvailableModels, refreshAvailableModels, saveProviderSettings, testConnection, getModelFetchStatus, resetSessionBlacklist, registerModelProvider, inferProviderFromModelId } from '../services/ai/aiBase';
import { suggestLargeContextModel } from '../services/ai/providerMeta';
import { t as translate } from '../services/i18n';

interface TextEditorAIConfigProps {
    project: Project;
    updateProject: (p: Project) => void;
    aiConfigMode: 'fix' | 'expand' | 'continue' | 'proofread' | 'format' | null;
    setAiConfigMode: (mode: 'fix' | 'expand' | 'continue' | 'proofread' | 'format' | null) => void;
    aiSettings: AIEditSettings;
    setAiSettings: (settings: AIEditSettings) => void;
    handleAIAction: (mode: string, settings: AIEditSettings, resumeState?: any) => void;
    pausedFormatWork?: any;
    onDiscardPausedFormat?: () => void;
    /** C1 (2026-11-08): helyi (AI-hívás nélküli) gyorsformázás — azonnal,
     * ingyen, offline. A formázás módban jelenik meg másodlagos gombként. */
    handleLocalFormat?: () => void;
    markProofreadManual: () => void;
    providerSettings: ProviderSettings;
    setProviderSettings: (s: ProviderSettings) => void;
}

const FORMAT_PROFILE_ROLES: Array<{ key: keyof NonNullable<AIEditSettings['formattingProfile']>; label: string; defaultSize: number; defaultAlign: AIFormattingRoleStyle['alignment'] }> = [
    { key: 'bookTitle', label: 'Főcím', defaultSize: 28, defaultAlign: 'center' },
    { key: 'subtitle', label: 'Alcím', defaultSize: 18, defaultAlign: 'center' },
    { key: 'author', label: 'Szerző', defaultSize: 14, defaultAlign: 'center' },
    { key: 'chapterTitle', label: 'Fejezetcím', defaultSize: 20, defaultAlign: 'center' },
    { key: 'sectionTitle', label: 'Alfejezetcím', defaultSize: 16, defaultAlign: 'left' },
    { key: 'body', label: 'Normál szöveg', defaultSize: 12, defaultAlign: 'justify' },
    { key: 'dialogue', label: 'Párbeszéd', defaultSize: 12, defaultAlign: 'left' },
    { key: 'quote', label: 'Idézet', defaultSize: 11, defaultAlign: 'left' }
];

export const TextEditorAIConfig: React.FC<TextEditorAIConfigProps> = ({
    project, updateProject, aiConfigMode, setAiConfigMode, aiSettings, setAiSettings, handleAIAction, handleLocalFormat, markProofreadManual, providerSettings, setProviderSettings, pausedFormatWork, onDiscardPausedFormat
}) => {
    const [availableModels, setAvailableModels] = useState<any[]>([]);
    const [refreshing, setRefreshing] = useState(false);
    const [testingConnection, setTestingConnection] = useState(false);

    const loadModels = () => {
        const models = getAvailableModels();
        setAvailableModels(models);
    };

    useEffect(() => {
        // Csak betöltjük a meglévőket, nem kényszerítünk teljes hálózati frissítést minden megnyitáskor
        loadModels();
        // JAVÍTÁS (2026-11-04, feladat-specifikus modellválasztás): ELTÁVOLÍTVA a
        // forcedModel reset useEffect — korábban minden popup nyitáskor a forcedModel
        // visszaállt 'auto'-ra, így a felhasználó modellválasztása elveszett. MOSTANTÓL
        // a forcedModel megmarad, és a felhasználó által választott modell projekt-
        // specifikusan (project.aiModels[mode]) tárolódik — nem a globális beállításokat
        // írja felül.
    }, [aiConfigMode]);

    const handleSettingChange = (key: keyof ProviderSettings, val: any) => {
        const newSettings = { ...providerSettings, [key]: val };
        setProviderSettings(newSettings);
        // KRITIKUS: Azonnal mentsük a localStorage-be is, mert a
        // getProviderSettings() a localStorage-ből olvas, nem a React state-ből.
        try {
            localStorage.setItem('provider_settings', JSON.stringify(newSettings));
        } catch {}
    };

    const updateFormattingRole = (key: keyof NonNullable<AIEditSettings['formattingProfile']>, patch: Partial<AIFormattingRoleStyle>) => {
        const role = FORMAT_PROFILE_ROLES.find(item => item.key === key);
        const current = aiSettings.formattingProfile?.[key];
        const defaults: AIFormattingRoleStyle = {
            enabled: false,
            fontFamily: 'Times New Roman',
            fontSize: role?.defaultSize || 12,
            bold: false,
            italic: false,
            underline: false,
            color: '#222222',
            alignment: role?.defaultAlign || 'left'
        };
        setAiSettings({
            ...aiSettings,
            formattingProfile: {
                ...(aiSettings.formattingProfile || {}),
                [key]: { ...defaults, ...(current || {}), ...patch }
            }
        });
    };

    const handleRefreshSystem = async () => {
        setRefreshing(true);
        await refreshAvailableModels(true); // Force refresh
        loadModels();
        setRefreshing(false);
    };

    if (!aiConfigMode) return null;

    // Find currently selected model to show description
    const activeSelectedModelId = (project.aiModels && aiConfigMode && project.aiModels[aiConfigMode]) ? project.aiModels[aiConfigMode] : (aiConfigMode === 'fix' ? (providerSettings.coderModel || providerSettings.textModel || 'gemini-3.8-flash') : (providerSettings.textModel || providerSettings.defaultTextModel || 'gemini-3.8-flash'));
    const selectedModel = availableModels.find(m => m.id === activeSelectedModelId) || availableModels.find(m => m.id === aiSettings.forcedModel);
    const isLocalSelectedModel = selectedModel?.providerId === 'local' || String(activeSelectedModelId).startsWith('local:');
    const thinkingEnabledForSelected = providerSettings.localModelThinkingEnabled?.[activeSelectedModelId] === true || providerSettings.localModelThinkingEnabled?.[activeSelectedModelId.replace(/^local:/, '')] === true;

    // D2 (2026-11-08, Kiro suggestLargeContextModel mintája): ha a szöveg
    // hosszú és a modell kontextusa kicsi, figyelmeztetjük a felhasználót,
    // hogy nagyobb kontextusú modellt érdemes választani (az AUTO darabolás
    // helyett) — hosszú könyveknél jobb eredményt ad.
    const projectWordCount = (() => {
        try {
            const text = (project.content || '').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ');
            return text.trim() ? text.trim().split(/\s+/).length : 0;
        } catch { return 0; }
    })();
    const largeContextHint = suggestLargeContextModel(
        aiSettings.forcedModel || providerSettings.textModel,
        selectedModel?.contextWindow,
        projectWordCount
    );

    const { error: fetchError } = getModelFetchStatus();

    return (
        <div className="fixed inset-0 z-[9999] bg-black/60 flex items-center justify-center backdrop-blur-sm animate-fade-in p-2">
            <div className="bg-[var(--ui-bg)] rounded-xl shadow-2xl w-[450px] p-6 border border-[var(--ui-border)] max-h-[90vh] overflow-y-auto">
                <div className="flex justify-between items-center mb-6">
                    <h3 className="text-lg font-bold text-zinc-900 dark:text-white flex items-center gap-2">
                        <Sparkles className="w-5 h-5 text-indigo-500" />
                        {aiConfigMode === 'expand' ? translate('editor.ai.expand') :
                         aiConfigMode === 'continue' ? translate('editor.ai.continue') :
                         aiConfigMode === 'fix' ? translate('editor.ai.improve') :
                         aiConfigMode === 'proofread' ? 'Helyesírás' : 'Formázás'}
                    </h3>
                    <button onClick={() => setAiConfigMode(null)} className="text-zinc-400 hover:text-zinc-600"><X className="w-5 h-5" /></button>
                </div>

                {fetchError && (
                    <div className="mb-4 p-3 bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 rounded-lg flex items-start gap-2">
                        <AlertTriangle className="w-5 h-5 text-red-500 flex-shrink-0 mt-0.5" />
                        <div className="overflow-hidden">
                            <p className="text-xs font-bold text-red-700 dark:text-red-300">Modell lista hiba!</p>
                            <p className="text-[10px] text-red-600 dark:text-red-400 mt-1 break-words">
                                {fetchError}
                            </p>
                            <button
                                onClick={handleRefreshSystem}
                                className="mt-2 text-[10px] bg-red-100 dark:bg-red-800 text-red-700 dark:text-red-200 px-2 py-1 rounded hover:bg-red-200"
                            >
                                Újrapróbálás
                            </button>
                        </div>
                    </div>
                )}

                {!providerSettings.allowMatureContent && (
                    <div className="mb-4 p-3 bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 rounded-lg flex items-start gap-2">
                        <AlertTriangle className="w-5 h-5 text-red-500 flex-shrink-0 mt-0.5" />
                        <div>
                            <p className="text-xs font-bold text-red-700 dark:text-red-300">18+ Tartalom Blokkolva!</p>
                            <p className="text-[10px] text-red-600 dark:text-red-400 mt-1">
                                Ha a szöveg felnőtt témájú, az AI elutasíthatja a kérést. Engedélyezd a 18+ módot a Beállításokban!
                            </p>
                        </div>
                    </div>
                )}

                <div className="space-y-6">
                    {/* Model Selector */}
                    <div>
                        <div className="flex justify-between items-center mb-1">
                            <label className="text-xs font-bold text-zinc-500 uppercase flex items-center gap-1">
                                <Zap className="w-3 h-3" /> AI Modell
                            </label>
                            <div className="flex gap-2">
                                <button disabled={testingConnection} onClick={async () => {
                                    setTestingConnection(true);
                                    try {
                                        const modelId = aiSettings.forcedModel && aiSettings.forcedModel !== 'auto' ? aiSettings.forcedModel : undefined;
                                        const providerId = selectedModel?.providerId || (modelId ? inferProviderFromModelId(modelId) : 'google');
                                        const result = await testConnection(providerId, modelId);
                                        alert(result.success ? `Sikeres kapcsolat! ${result.message || ''}` : `Sikertelen kapcsolódás! ${result.message || ''}`);
                                    } finally { setTestingConnection(false); }
                                }} className="text-[10px] text-emerald-500 hover:text-emerald-400 flex items-center gap-1" title={translate('ai.global.testConnection')}>
                                    <Wifi className="w-3 h-3" /> Teszt
                                </button>
                                <button onClick={handleRefreshSystem} className={`text-[10px] text-indigo-500 hover:text-indigo-400 flex items-center gap-1 ${refreshing ? 'animate-spin' : ''}`} title={translate('ai.global.refreshModels')}>
                                    <RefreshCw className="w-3 h-3" /> {translate('common.refresh')}
                                </button>
                            </div>
                        </div>

                        <ModelManager
                            // HIBA JAVÍTÁS (2026-10-04, KULCSFIX):
                            // Korábban, ha az aiSettings.forcedModel nem 'auto'
                            // volt (tehát korábban már választottál modellt az AI
                            // popup-ban), a selectedModelId = aiSettings.forcedModel
                            // — ami egy RÉGI, ELAVULT modell lehet. Ezért "idegen
                            // modell szerepelt főmodellként" az AI popup-ban.
                            //
                            // MEGOLDÁS: a selectedModelId MINDIG a providerSettings
                            // mezőkből jön (textModel / coderModel), soha nem az
                            // elavult aiSettings.forcedModel-ből. Az aiSettings.forcedModel
                            // értékét a 'useTextEditorAI' hook újraindítás/megszakítás
                            // után visszaállítja 'auto'-ra, így a rendszer mindig a
                            // SettingsModule-ben beállított fő modellt használja.
                            selectedModelId={
                                (project.aiModels && aiConfigMode && project.aiModels[aiConfigMode])
                                ? project.aiModels[aiConfigMode]
                                : (aiConfigMode === 'fix' ? (providerSettings.coderModel || providerSettings.textModel || 'gemini-3.8-flash') :
                                   (providerSettings.textModel || providerSettings.defaultTextModel || 'gemini-3.8-flash'))
                            }
                            onSelect={(m) => {
                                // JAVÍTÁS (2026-11-04, feladat-specifikus modellválasztás):
                                // A felhasználó által választott modellt a PROJEKT-SPECIFIKUS
                                // aiModels mezőbe mentjük (project.aiModels[aiConfigMode]),
                                // NEM a globális providerSettings-be. Így:
                                // 1. A globális alapértelmezett modell (SettingsModule) nem változik
                                // 2. Minden AI funkció külön modellt használhat (fix → mistral,
                                //    format → gemini, stb.)
                                // 3. A választás projekt-specifikus — másik projektben más modell
                                //    lehet az alapértelmezett
                                if (aiConfigMode) {
                                    const newAiModels = { ...(project.aiModels || {}), [aiConfigMode]: m.id };
                                    updateProject({ ...project, aiModels: newAiModels, lastModified: Date.now() });
                                }
                                // A forcedModel-t is frissítjük, hogy a useTextEditorAI azonnal
                                // használja az új modellt (a resolveModel a settings.forcedModel-t
                                // nézi először).
                                setAiSettings({ ...aiSettings, forcedModel: m.id });
                                // HIBA JAVÍTÁS (2026-11-01, PROVIDER REGISZTRÁCIÓ): A modell
                                // → provider összerendelést AZONNALIUL regisztráljuk, hogy a
                                // szerkesztő AI (getAIEditSuggestions) is pontosan tudja,
                                // melyik provider-hez tartozik a kiválasztott modell. Ez
                                // megelőzi a "teszten működik, de munkát nem végez" hibát
                                // (ismeretlen provider → /undefined/chat/completions 404).
                                if (m.providerId) {
                                    registerModelProvider(m.id, m.providerId);
                                }
                            }}
                            providerSettings={providerSettings}
                            setProviderSettings={setProviderSettings}
                            taskType={aiConfigMode || 'text'}
                        />

                        {isLocalSelectedModel && (
                            <div className="mt-3 p-3 rounded-lg border border-violet-200 dark:border-violet-800 bg-violet-50/60 dark:bg-violet-950/20 space-y-2">
                                <div className="flex items-center justify-between gap-3">
                                    <div><h4 className="text-sm font-semibold text-violet-900 dark:text-violet-100">Modell gondolkodása (Reasoning)</h4><p className="text-[10px] text-violet-800/80 dark:text-violet-200/80 mt-1">{thinkingEnabledForSelected ? 'Bekapcsolva: a modell gondolkodási módja aktív.' : 'Kikapcsolva: közvetlen végső választ kérünk.'}</p></div>
                                    <label className="relative inline-flex items-center cursor-pointer flex-shrink-0"><input type="checkbox" className="sr-only peer" checked={thinkingEnabledForSelected} onChange={(e) => handleSettingChange('localModelThinkingEnabled', { ...(providerSettings.localModelThinkingEnabled || {}), [activeSelectedModelId]: e.target.checked })} /><div className="w-9 h-5 bg-zinc-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-violet-600"></div></label>
                                </div>
                                <p className="text-[10px] text-zinc-600 dark:text-zinc-300">Alapértelmezésben kikapcsolt. Csak a kiválasztott helyi modellre vonatkozik. Egyes chat-sablonok figyelmen kívül hagyhatják a kapcsolót.</p>
                            </div>
                        )}
                        {selectedModel && selectedModel.bestFor && (
                            <p className="text-[10px] text-indigo-600 dark:text-indigo-400 mt-2 bg-indigo-50 dark:bg-indigo-900/20 p-2 rounded border border-indigo-100 dark:border-indigo-800">
                                💡 <strong>Erőssége:</strong> {selectedModel.bestFor}
                            </p>
                        )}
                    </div>

                    {(aiConfigMode === 'fix' || aiConfigMode === 'proofread') && providerSettings && (
                        <div className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/20 space-y-2">
                            <div className="flex items-center justify-between gap-3">
                                <div>
                                    <h4 className="text-sm font-semibold text-emerald-900 dark:text-emerald-100">Ingyenes magyar helyesírás-ellenőrzés (Hunspell)</h4>
                                    <p className="text-[10px] text-emerald-800/80 dark:text-emerald-200/80 mt-1">Opcionális segítség a Javítás és Korrektúra feladatokhoz</p>
                                </div>
                                <label className="relative inline-flex items-center cursor-pointer flex-shrink-0">
                                    <input type="checkbox" className="sr-only peer" checked={providerSettings.hunspellEnabled === true} onChange={(e) => handleSettingChange('hunspellEnabled', e.target.checked)} />
                                    <div className="w-9 h-5 bg-zinc-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-600"></div>
                                </label>
                            </div>
                            <p className="text-[10px] text-zinc-600 dark:text-zinc-300">A magyar szótár helyben fut. A kéziratot nem küldi el külső helyesírás-ellenőrzőnek; a talált szavakat csak ellenőrzési támpontként adja át a kiválasztott AI-modellnek. Tulajdonneveket, kitalált neveket és tájnyelvi alakokat nem javít automatikusan.</p>
                            {providerSettings.hunspellEnabled === true && !/^(hu(?:-|$)|hungarian|magyar)/i.test(providerSettings.contentLanguage || 'hu') && (
                                <p className="text-[10px] text-amber-700 dark:text-amber-300">A beépített szótár csak magyar nyelvű kézirathoz használható.</p>
                            )}
                        </div>
                    )}

                    {(aiConfigMode === 'fix' || aiConfigMode === 'proofread') && providerSettings && (
                        <div className="p-3 rounded-lg border border-violet-200 dark:border-violet-800 bg-violet-50/60 dark:bg-violet-950/20 space-y-3">
                            <div className="flex items-center justify-between gap-3">
                                <div>
                                    <h4 className="text-sm font-semibold text-violet-900 dark:text-violet-100">Független AI-ellenőrzés</h4>
                                    <p className="text-[10px] text-violet-800/80 dark:text-violet-200/80 mt-1">Másik modell külön ellenőrzi a javításokat. Bizonytalanság vagy hiba esetén a javaslat félrekerül.</p>
                                </div>
                                <label className="relative inline-flex items-center cursor-pointer flex-shrink-0">
                                    <input type="checkbox" className="sr-only peer" checked={providerSettings.independentReviewEnabled === true} onChange={(e) => handleSettingChange('independentReviewEnabled', e.target.checked)} />
                                    <div className="w-9 h-5 bg-zinc-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-violet-600"></div>
                                </label>
                            </div>
                            {providerSettings.independentReviewEnabled === true && (
                                <div className="space-y-3">
                                    <div>
                                        <label className="block text-[10px] font-bold text-zinc-500 uppercase mb-1">Ellenőrző modell (az elsődlegestől eltérő)</label>
                                        <ModelManager
                                            selectedModelId={providerSettings.independentReviewModel || ""}
                                            onSelect={(m) => { handleSettingChange('independentReviewModel', m.id); if (m.providerId) registerModelProvider(m.id, m.providerId); }}
                                            providerSettings={providerSettings}
                                            setProviderSettings={setProviderSettings}
                                            taskType="fallback"
                                        />
                                        <p className="text-[9px] text-zinc-500 mt-1">Itt külön jelöld ki az ellenőrzőt. A rendszer nem fogad el olyan ellenőrzést, amelyet az elsődleges modell végzett.</p>
                                    </div>
                                    <div>
                                        <label className="block text-[10px] font-bold text-zinc-500 uppercase mb-1">Ellenőrzés gyakorisága</label>
                                        <select value={providerSettings.independentReviewMode || 'selective'} onChange={(e) => handleSettingChange('independentReviewMode', e.target.value)} className="w-full text-xs rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2 py-2 text-zinc-900 dark:text-white">
                                            <option value="selective">Szelektív – csak tényleges szövegváltoztatásokat</option>
                                            <option value="all">Alapos – minden javaslatot</option>
                                        </select>
                                    </div>
                                    <div className="grid grid-cols-2 gap-2 text-[10px] text-zinc-700 dark:text-zinc-300">
                                        <label className="flex items-center gap-2"><input type="checkbox" checked={providerSettings.independentReviewMeaning !== false} onChange={(e) => handleSettingChange('independentReviewMeaning', e.target.checked)} /> Jelentés és tények</label>
                                        <label className="flex items-center gap-2"><input type="checkbox" checked={providerSettings.independentReviewNames !== false} onChange={(e) => handleSettingChange('independentReviewNames', e.target.checked)} /> Nevek és kitalált szavak</label>
                                        <label className="flex items-center gap-2"><input type="checkbox" checked={providerSettings.independentReviewWordBoundaries !== false} onChange={(e) => handleSettingChange('independentReviewWordBoundaries', e.target.checked)} /> Szóhatárok és kötőjelek</label>
                                        <label className="flex items-center gap-2"><input type="checkbox" checked={providerSettings.independentReviewStyle !== false} onChange={(e) => handleSettingChange('independentReviewStyle', e.target.checked)} /> Szerzői stílus</label>
                                        <label className="flex items-center gap-2"><input type="checkbox" checked={providerSettings.independentReviewPunctuation !== false} onChange={(e) => handleSettingChange('independentReviewPunctuation', e.target.checked)} /> Írásjelek és párbeszéd</label>
                                    </div>
                                    <p className="text-[9px] text-amber-700 dark:text-amber-300">Bekapcsolva további modellhívásokat és várakozást jelent. Az ellenőrző csak jóváhagyási jelzést ad; a javaslatról továbbra is te döntesz.</p>
                                </div>
                            )}
                        </div>
                    )}

                    {(aiConfigMode === 'fix' || aiConfigMode === 'proofread') && providerSettings && (
                        <div className="p-3 rounded-lg border border-sky-200 dark:border-sky-800 bg-sky-50/60 dark:bg-sky-950/20 space-y-3">
                            <div className="flex items-center justify-between gap-3">
                                <div>
                                    <h4 className="text-sm font-semibold text-sky-900 dark:text-sky-100">Többnyelvű nyelvi ellenőrzés</h4>
                                    <p className="text-[10px] text-sky-800/80 dark:text-sky-200/80 mt-1">LanguageTool – a kézirat tartalmi nyelvéhez igazítva</p>
                                </div>
                                <label className="relative inline-flex items-center cursor-pointer flex-shrink-0">
                                    <input type="checkbox" className="sr-only peer" checked={providerSettings.languageToolEnabled === true} onChange={(e) => handleSettingChange('languageToolEnabled', e.target.checked as any)} />
                                    <div className="w-9 h-5 bg-zinc-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-sky-600"></div>
                                </label>
                            </div>
                            <p className="text-[10px] text-zinc-600 dark:text-zinc-300">Alapból kikapcsolva. Bekapcsolva a javítandó szövegrész elküldésre kerül a megadott LanguageTool-szervernek; a találatok csak támpontok, az AI ellenőrzi őket. Az ingyenes nyilvános API automatizált használata nem engedélyezett: saját szerver vagy hitelesített Plus/Enterprise hozzáférés szükséges.</p>
                            {/^(hu(?:-|$)|hungarian|magyar)/i.test(providerSettings.contentLanguage || 'hu') && (
                                <p className="text-[10px] text-amber-700 dark:text-amber-300">A jelenlegi LanguageTool-nyelvkódlista nem tartalmaz magyar támogatást. Magyar szövegnél az AI-modell saját nyelvi képességei dolgoznak; a LanguageTool nem küld kérést.</p>
                            )}
                            {providerSettings.languageToolEnabled === true && (
                                <div className="space-y-2">
                                    <div>
                                        <label className="block text-[10px] font-medium text-zinc-600 dark:text-zinc-300 mb-1">LanguageTool szerver címe</label>
                                        <input type="url" value={providerSettings.languageToolBaseUrl || ''} onChange={(e) => handleSettingChange('languageToolBaseUrl', e.target.value)} placeholder="http://localhost:8081/v2 vagy https://api.languagetoolplus.com/v2" className="w-full text-xs rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2 py-2 text-zinc-900 dark:text-white" />
                                        <p className="text-[9px] text-zinc-500 mt-1">Saját szerver alapcíme: http://localhost:8081/v2. Távoli szerverhez HTTPS szükséges.</p>
                                    </div>
                                    <div>
                                        <label className="block text-[10px] font-medium text-zinc-600 dark:text-zinc-300 mb-1">LanguageTool felhasználónév (Plus/Enterprise)</label>
                                        <input type="text" autoComplete="off" value={providerSettings.languageToolUsername || ''} onChange={(e) => handleSettingChange('languageToolUsername', e.target.value)} className="w-full text-xs rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2 py-2 text-zinc-900 dark:text-white" />
                                    </div>
                                    <div>
                                        <label className="block text-[10px] font-medium text-zinc-600 dark:text-zinc-300 mb-1">LanguageTool API-kulcs (Plus/Enterprise)</label>
                                        <input type="password" autoComplete="new-password" value={providerSettings.languageToolApiKey || ''} onChange={(e) => handleSettingChange('languageToolApiKey', e.target.value)} className="w-full text-xs rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2 py-2 text-zinc-900 dark:text-white" />
                                    </div>
                                    <p className="text-[9px] text-zinc-500">A támogatott nyelvek és az API leírása: <a href="https://dev.languagetool.org/languages" target="_blank" rel="noreferrer" className="underline text-sky-600 dark:text-sky-300">nyelvek</a> · <a href="https://languagetool.org/http-api/" target="_blank" rel="noreferrer" className="underline text-sky-600 dark:text-sky-300">API</a>.</p>
                                </div>
                            )}
                        </div>
                    )}

                    {/* API Call Frequency & Fallback */}
                    {providerSettings && (
                        <div className="space-y-4">
                            <div className="flex items-center justify-between bg-zinc-50 dark:bg-zinc-800/50 p-3 rounded-lg border border-zinc-200 dark:border-zinc-700">
                                <div className="cursor-default">
                                    <div className="flex items-center gap-1">
                                        <h4 className="text-sm font-medium text-zinc-900 dark:text-white">{translate('settings.section.fallback')}</h4>
                                        <SmartInfo text={translate('settings.fallback.enable.desc')} />
                                    </div>
                                    <p className="text-[10px] text-zinc-500">Hiba esetén öngyógyító üzemmód.</p>
                                </div>
                                <label className="relative inline-flex items-center cursor-pointer">
                                    <input type="checkbox" className="sr-only peer" checked={providerSettings.enableAutoFallback === true} onChange={(e) => handleSettingChange('enableAutoFallback', e.target.checked as any)} />
                                    <div className="w-9 h-5 bg-zinc-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-indigo-600"></div>
                                </label>
                            </div>

                            {providerSettings.enableAutoFallback && (
                                <div className="p-3 bg-indigo-50/50 dark:bg-indigo-900/10 rounded-lg border border-indigo-200/50 dark:border-indigo-800/50 space-y-4 animate-fade-in">
                                    <h5 className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 uppercase tracking-widest">Tartalék modellek sorrendje</h5>

                                    <div className="space-y-3">
                                        <div className="flex items-center gap-2">
                                            <span className="w-5 h-5 flex items-center justify-center bg-indigo-600 text-white text-[10px] font-bold rounded-full">1</span>
                                            <div className="flex-1">
                                                <ModelManager
                                                    selectedModelId={providerSettings.fallbackModel1 || ""}
                                                    onSelect={(m) => { handleSettingChange('fallbackModel1', m.id); if (m.providerId) registerModelProvider(m.id, m.providerId); }}
                                                    providerSettings={providerSettings}
                                                    setProviderSettings={setProviderSettings}
                                                    taskType="fallback"
                                                />
                                            </div>
                                        </div>

                                        <div className="flex items-center gap-2">
                                            <span className="w-5 h-5 flex items-center justify-center bg-indigo-400 text-white text-[10px] font-bold rounded-full">2</span>
                                            <div className="flex-1">
                                                <ModelManager
                                                    selectedModelId={providerSettings.fallbackModel2 || ""}
                                                    onSelect={(m) => { handleSettingChange('fallbackModel2', m.id); if (m.providerId) registerModelProvider(m.id, m.providerId); }}
                                                    providerSettings={providerSettings}
                                                    setProviderSettings={setProviderSettings}
                                                    taskType="fallback"
                                                />
                                            </div>
                                        </div>

                                        <div className="flex items-center gap-2">
                                            <span className="w-5 h-5 flex items-center justify-center bg-indigo-300 text-white text-[10px] font-bold rounded-full">3</span>
                                            <div className="flex-1">
                                                <ModelManager
                                                    selectedModelId={providerSettings.fallbackModel3 || ""}
                                                    onSelect={(m) => { handleSettingChange('fallbackModel3', m.id); if (m.providerId) registerModelProvider(m.id, m.providerId); }}
                                                    providerSettings={providerSettings}
                                                    setProviderSettings={setProviderSettings}
                                                    taskType="fallback"
                                                />
                                            </div>
                                        </div>
                                    </div>
                                    <p className="text-[9px] text-zinc-400 italic text-center">A rendszer felülről lefelé haladva próbálja ki a modelleket hiba esetén.</p>
                                </div>
                            )}

                            <div className="flex items-center justify-between bg-indigo-50 dark:bg-indigo-900/20 p-3 rounded-lg border border-indigo-100 dark:border-indigo-800">
                                <div>
                                    <div className="flex items-center gap-1">
                                        <h4 className="text-sm font-medium text-indigo-900 dark:text-indigo-100 flex items-center gap-1">
                                            <Moon className="w-3 h-3" /> Éjjeli Műszak
                                        </h4>
                                        <SmartInfo text="Átmeneti hálózati/kvóta hibánál ugyanazzal a modellel és paraméterekkel próbálkozik újra. Ha az automatikus fallback aktív, a beállított hibaküszöb után másik modellre is válthat. Végleges hiba vagy megtagadás esetén fallbackkel azonnal modellt vált. A Stop gomb megszakítja." />
                                    </div>
                                    <p className="text-[10px] text-indigo-600 dark:text-indigo-400">Folyamatos háttérmunka; a Stop gombbal megszakítható.</p>
                                </div>
                                <label className="relative inline-flex items-center cursor-pointer">
                                    <input type="checkbox" className="sr-only peer" checked={providerSettings.nightShiftEnabled !== false} onChange={(e) => handleSettingChange('nightShiftEnabled', e.target.checked as any)} />
                                    <div className="w-9 h-5 bg-zinc-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-indigo-600"></div>
                                </label>
                            </div>

                            {providerSettings.nightShiftEnabled && (
                                <div className="p-3 bg-zinc-100 dark:bg-zinc-800/30 rounded-lg border border-dashed border-zinc-300 dark:border-zinc-700 space-y-3">
                                    <div>
                                        <div className="flex justify-between items-center mb-1">
                                            <label className="text-[10px] font-bold text-zinc-500 uppercase cursor-pointer">{translate('settings.fallback.threshold')}</label>
                                            <span className="text-[10px] font-mono text-indigo-500">{providerSettings.nightShiftFallbackThreshold || 3} hiba</span>
                                        </div>
                                        <input type="range" min="1" max="5" value={providerSettings.nightShiftFallbackThreshold || 3} onChange={e => handleSettingChange('nightShiftFallbackThreshold', parseInt(e.target.value))} className="w-full h-1 bg-zinc-300 rounded-lg appearance-none cursor-pointer accent-indigo-600" />
                                    </div>

                                    {/* ─── MAX PRÓBÁLKOZÁSOK CSÚSZKA ───────────────────────── */}
                                    <div>
                                        <div className="flex justify-between items-center mb-1">
                                            <label className="text-[10px] font-bold text-zinc-500 uppercase cursor-pointer">
                                                Max próbálkozások
                                                <SmartInfo text="A 0 nem állít általános próbálkozási plafont az átmeneti hálózati/kvóta hibákra, de egyetlen modell sem próbálkozhat korlátlanul: hibás JSON-nál legfeljebb 2, ismétlődő átmeneti hibánál legfeljebb 6 próbát kap ugyanaz a modell. Ezután másik modellre vált, vagy biztonságosan leáll." />
                                            </label>
                                            <span className="text-[10px] font-mono text-indigo-500">
                                                {(() => {
                                                    const v = providerSettings.nightShiftMaxRetries ?? 0;
                                                    return v === 0 ? '∞ végtelen' : `${v}x`;
                                                })()}
                                            </span>
                                        </div>
                                        <div className="flex gap-1 items-center">
                                            {[
                                                { v: 1, label: '1' },
                                                { v: 3, label: '3' },
                                                { v: 10, label: '10' },
                                                { v: 20, label: '20' },
                                                { v: 50, label: '50' },
                                                { v: 100, label: '100' },
                                                { v: 0, label: '∞' },
                                            ].map(opt => (
                                                <button
                                                    key={opt.v}
                                                    onClick={() => handleSettingChange('nightShiftMaxRetries', opt.v)}
                                                    className={`flex-1 py-1 text-[9px] font-bold rounded transition-all ${
                                                        (providerSettings.nightShiftMaxRetries ?? 0) === opt.v
                                                            ? 'bg-indigo-600 text-white shadow'
                                                            : 'bg-zinc-200 dark:bg-zinc-700 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-300 dark:hover:bg-zinc-600'
                                                    }`}
                                                >
                                                    {opt.label}
                                                </button>
                                            ))}
                                        </div>
                                    </div>

                                    {/* ─── AI MEGTAGADÁS STRATÉGIA ──────────────────────── */}
                                    <div>
                                        <label className="text-[10px] font-bold text-zinc-500 uppercase cursor-pointer block mb-1">
                                            AI megtagadás (refusal) kezelése
                                            <SmartInfo text="Ha az AI megtagadja a választ (tartalom szűrés miatt): 'Stratégiák+modell' = először próbálja a 3 stratégiát (Felnőtt Regényíró → Technikai Robot → Orvosi/Anatómiai), aztán váltson modellt. 'Csak stratégia' = csak a 3 stratégiát próbálja. 'Csak modellváltás' = azonnal váltson a következő modellre." />
                                        </label>
                                        <select
                                            value={providerSettings.nightShiftRefusalStrategy || 'both'}
                                            onChange={e => handleSettingChange('nightShiftRefusalStrategy', e.target.value as any)}
                                            className="w-full p-1.5 text-[10px] border border-zinc-300 dark:border-zinc-700 rounded bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300"
                                        >
                                            <option value="both">Stratégiák + Modellváltás (ajánlott)</option>
                                            <option value="retry_strategies">Csak Stratégiák (3x)</option>
                                            <option value="switch_model">Csak Modellváltás (azonnali)</option>
                                        </select>
                                        <p className="text-[9px] text-zinc-400 mt-1">
                                            🎭 3 stratégia: Felnőtt Regényíró → Technikai Robot → Orvosi/Anatómiai/Edukációs
                                        </p>
                                    </div>

                                    {/* ─── 429 BACKOFF SCHEDULE MEGJELENÍTÉSE ──────────── */}
                                    <div className="p-2 bg-indigo-50 dark:bg-indigo-900/20 rounded border border-indigo-100 dark:border-indigo-800">
                                        <label className="text-[9px] font-bold text-indigo-600 dark:text-indigo-400 uppercase block mb-1">
                                            Rate Limit (429) várakozási ütemezés
                                        </label>
                                        <div className="flex gap-1 items-center text-[9px] font-mono text-indigo-500">
                                            {(providerSettings.nightShiftBackoffSchedule || [5, 10, 20, 60, 120, 240]).map((sec, i, arr) => (
                                                <span key={i} className="flex items-center gap-1">
                                                    <span className="px-1.5 py-0.5 bg-indigo-100 dark:bg-indigo-800/50 rounded">{sec}mp</span>
                                                    {i < arr.length - 1 && <span className="text-zinc-400">→</span>}
                                                </span>
                                            ))}
                                        </div>
                                        <p className="text-[8px] text-zinc-400 mt-1">Egyre hosszabb várakozás rate limit esetén. Az utolsó érték ismétlődik.</p>
                                    </div>

                                    <label className="flex items-center gap-2 cursor-pointer">
                                        <input type="checkbox" checked={providerSettings.nightShiftHardRetry !== false} onChange={e => handleSettingChange('nightShiftHardRetry', e.target.checked)} className="rounded text-indigo-600 w-3 h-3 cursor-pointer" />
                                        <span className="text-[10px] text-zinc-600 dark:text-zinc-400">Szigorú újrapróbálás (Hard Retry)</span>
                                    </label>
                                </div>
                            )}

                            <div className="flex items-center justify-between bg-indigo-50 dark:bg-indigo-900/20 p-3 rounded-lg border border-indigo-100 dark:border-indigo-800">
                                <div>
                                    <h4 className="text-sm font-medium text-indigo-900 dark:text-indigo-100">{translate('settings.throttling.strictJson')}</h4>
                                    <p className="text-[10px] text-indigo-600 dark:text-indigo-400">Response Schema kényszerítése (stabilabb válaszok).</p>
                                </div>
                                <label className="relative inline-flex items-center cursor-pointer">
                                    <input type="checkbox" className="sr-only peer" checked={providerSettings.useStrictJsonSchema !== false} onChange={(e) => handleSettingChange('useStrictJsonSchema', e.target.checked as any)} />
                                    <div className="w-9 h-5 bg-zinc-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-indigo-600"></div>
                                </label>
                            </div>

                            <div>
                                <div className="flex justify-between items-center mb-1">
                                    <label className="text-xs font-bold text-zinc-500 uppercase">{translate('settings.throttling.chunkSize')}</label>
                                    <div className="flex items-center gap-2">
                                        <label className="flex items-center gap-1 cursor-pointer">
                                            <input
                                                type="checkbox"
                                                checked={providerSettings.autoChunkSize !== false}
                                                onChange={(e) => handleSettingChange('autoChunkSize', e.target.checked)}
                                                className="rounded text-indigo-600 w-3 h-3"
                                            />
                                            <span className="text-[10px] text-zinc-500 font-bold uppercase">Automatikus</span>
                                        </label>
                                        <SmartInfo text="KÉZI módban akár 200 karakter is megadható. A számmezőben beállított érték célméret: a csomag teljes mondathatáron zárul, kis csomagoknál inkább felfelé kerekít. Szót vagy mondatot soha nem vág ketté. AUTO módban a modell kontextusához igazodik." />
                                    </div>
                                    <span className={`text-xs font-mono ${providerSettings.autoChunkSize !== false ? 'text-zinc-400' : 'text-indigo-500'}`}>
                                        {providerSettings.autoChunkSize !== false ? 'Dinamikus (modellhez igazodva)' : `${providerSettings.aiChunkSize || 4000} kar. (célméret)`}
                                    </span>
                                </div>
                                <div className="flex items-center gap-3">
                                <input
                                    type="range" min="100" max="150000" step="100"
                                    disabled={providerSettings.autoChunkSize !== false}
                                    value={providerSettings.aiChunkSize || 4000}
                                    onChange={(e) => handleSettingChange('aiChunkSize', parseInt(e.target.value))}
                                    className={`flex-1 min-w-0 h-2 rounded-lg appearance-none cursor-pointer ${providerSettings.autoChunkSize !== false ? 'bg-zinc-100 dark:bg-zinc-800 accent-zinc-400 cursor-not-allowed' : 'bg-zinc-200 dark:bg-zinc-700 accent-indigo-600 cursor-pointer'}`}
                                />
                                    <label className="flex items-center gap-1 text-[10px] text-zinc-500 whitespace-nowrap">
                                        <input type="number" min="100" max="150000" step="1"
                                            key={providerSettings.aiChunkSize || 4000}
                                            disabled={providerSettings.autoChunkSize !== false}
                                            defaultValue={providerSettings.aiChunkSize || 4000}
                                            onBlur={(e) => {
                                                const value = Number(e.target.value);
                                                if (e.target.value !== '' && Number.isFinite(value))
                                                    handleSettingChange('aiChunkSize', Math.min(150000, Math.max(100, Math.round(value))));
                                                else e.target.value = String(providerSettings.aiChunkSize || 4000);
                                            }}
                                            className="w-20 rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2 py-1 text-right text-xs font-mono text-zinc-900 dark:text-white disabled:opacity-50"
                                            aria-label="Csomagmeret karakterben" />
                                        kar.
                                    </label>
                                </div>
                                <p className="text-[10px] text-zinc-500 mt-1">
                                    {providerSettings.autoChunkSize !== false
                                        ? 'AUTO mód: a modell ismert kontextusához és óvatos képességprofiljához igazodik. Ismeretlen/gyenge helyi modellnél kisebb csomag és egyetlen párhuzamos kérés; formázásnál további csökkentés.'
                                        : 'KÉZI mód: a megadott érték célméret. A csomag teljes mondathatáron zárul; kis csomagoknál inkább felfelé kerekít. Egy szó vagy mondat sem kerül kettévágásra.'}
                                </p>
                            </div>

                            <div>
                                <div className="flex justify-between mb-1">
                                    <label className="text-xs font-bold text-zinc-500 uppercase">{translate('settings.throttling.callFrequency')}</label>
                                    <SmartInfo text="Mennyi idő teljen el két API hívás között." />
                                    <span className="text-xs font-mono text-indigo-500">{providerSettings.apiCallFrequency}s</span>
                                </div>
                                <input
                                    type="range" min="5" max="60" step="5"
                                    value={providerSettings.apiCallFrequency || 5}
                                    onChange={(e) => handleSettingChange('apiCallFrequency', parseInt(e.target.value))}
                                    className="w-full h-2 bg-zinc-200 dark:bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-indigo-600"
                                />
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <div className="flex items-center gap-1 mb-1">
                                        <label className="text-[10px] font-bold text-zinc-500 uppercase cursor-pointer">{translate('settings.throttling.textDelay')}</label>
                                        <SmartInfo text="Minden szöveges AI válasz utáni várakozás (másodpercben). Segít elkerülni a szolgáltatók által küldött 'Too Many Requests' hibaüzeneteket." />
                                    </div>
                                    <CounterInput
                                        value={providerSettings.textGenerationDelay || 0.5}
                                        onChange={v => handleSettingChange('textGenerationDelay', v)}
                                        min={0} max={10} step={0.1}
                                    />
                                </div>
                                <div>
                                    <div className="flex items-center gap-1 mb-1">
                                        <label className="text-[10px] font-bold text-zinc-500 uppercase cursor-pointer">{translate('settings.throttling.imageDelay')}</label>
                                        <SmartInfo text="Képgenerálási műveletek közötti várakozás. A képgenerálás erőforrásigényes, így a szolgáltatók gyakran korlátozzák a gyakoriságát." />
                                    </div>
                                    <CounterInput
                                        value={providerSettings.imageGenerationDelay || 2}
                                        onChange={v => handleSettingChange('imageGenerationDelay', v)}
                                        min={0} max={30} step={0.5}
                                    />
                                </div>
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <div className="flex items-center gap-1 mb-1">
                                        <label className="text-[10px] font-bold text-zinc-500 uppercase cursor-pointer">{translate('settings.throttling.analysisDelay')}</label>
                                        <SmartInfo text="A szöveg elemzése (pl. prompt készítés) előtti rövid szünet. Biztosítja az API stabilitását sorozatos hívásoknál." />
                                    </div>
                                    <CounterInput
                                        value={providerSettings.analysisDelay || 1}
                                        onChange={v => handleSettingChange('analysisDelay', v)}
                                        min={0} max={10} step={0.1}
                                    />
                                </div>
                                <div>
                                    <div className="flex items-center gap-1 mb-1">
                                        <label className="text-[10px] font-bold text-zinc-500 uppercase cursor-pointer">{translate('settings.throttling.maxConcurrent')}</label>
                                        <SmartInfo text="Hány AI művelet futhat egyszerre a háttérben. Több szál = gyorsabb feldolgozás, de nagyobb az esélye az API kitiltásnak vagy kvóta túllépésnek." />
                                    </div>
                                    <CounterInput
                                        value={providerSettings.maxConcurrentThreads || 1}
                                        onChange={v => handleSettingChange('maxConcurrentThreads', v)}
                                        min={1} max={10} step={1}
                                    />
                                </div>
                            </div>
                        </div>
                    )}

                    {aiConfigMode === 'format' || aiConfigMode === 'proofread' ? (
                        <>
                            {/* D2: nagy-kontextus figyelmeztetés hosszú szövegnél */}
                            {largeContextHint && (
                                <div className="mb-4 p-3 bg-amber-50 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-800 rounded-lg flex items-start gap-2">
                                    <AlertTriangle className="w-5 h-5 text-amber-500 flex-shrink-0 mt-0.5" />
                                    <p className="text-[10px] text-amber-700 dark:text-amber-300 leading-relaxed">{largeContextHint}</p>
                                </div>
                            )}
                            <div>
                                {aiConfigMode === 'format' && (
                                    <div className="mb-4 p-3 bg-indigo-50 dark:bg-indigo-900/30 rounded-lg text-xs text-indigo-800 dark:text-indigo-200">
                                        <strong>Figyelem – AI-formázás:</strong> Elfogadáskor a jelenlegi kézi bekezdés- és tipográfiai formázást az AI eredménye váltja fel. Az AI-val formázott blokkokban a Safi-szabály, az automatikus első soros behúzás, a szóelválasztás és az üres sorok automatikus kezelése nem érvényesül. Az eredeti beállításaidat nem módosítjuk. A margók, oldalméret és az üres első oldal továbbra is az alkalmazás beállítása szerint működik. Később továbbra is formázhatsz kézzel.
                                    </div>
                                )}
                                {/* C1: AI-NÉLKÜLI gyorsformázás — azonnal, ingyen, offline */}
                                {aiConfigMode === 'format' && handleLocalFormat && (
                                    <div className="mb-4 p-3 bg-emerald-50 dark:bg-emerald-900/30 border border-emerald-200 dark:border-emerald-800 rounded-lg">
                                        <div className="flex items-center justify-between gap-3">
                                            <div className="text-[11px] text-emerald-800 dark:text-emerald-200 leading-tight">
                                                <strong>⚡ Gyors formázás (AI nélkül)</strong>
                                                <div className="text-[9px] text-emerald-600 dark:text-emerald-400 mt-0.5">Azonnali, ingyenes, determinisztikus — a publikáció típusának megfelelő szabályokkal (forgatókönyv-nél Hollywoodi szabvány).</div>
                                            </div>
                                            <button
                                                onClick={() => { handleLocalFormat(); setAiConfigMode(null); }}
                                                className="flex-shrink-0 px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow"
                                                title="Nem hív AI-t — a beépített szabályok alapján formáz (markdown, címsorok, listák; forgatókönyv-nél jelenetfejléc/karakter/dialógus elrendezés)"
                                            >
                                                <BoltIcon className="w-3.5 h-3.5" /> Formázás most
                                            </button>
                                        </div>
                                    </div>
                                )}
                                <label className="block text-sm font-bold text-zinc-700 dark:text-zinc-300 mb-2">{translate('bookbinder.interior.publicationType')}</label>
                                <select className="w-full p-2 bg-zinc-100 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-600 rounded text-zinc-900 dark:text-white" value={aiSettings.formatType} onChange={(e) => setAiSettings({ ...aiSettings, formatType: e.target.value })}>
                                    {PROOFREAD_FORMATS.map(f => <option key={f.id} value={f.id}>{f.label}</option>)}
                                </select>
                            </div>

                            {aiConfigMode === 'format' && aiSettings.formatType === 'book' && (
                                <details className="mt-3 rounded-lg border border-violet-200 dark:border-violet-800 bg-violet-50/50 dark:bg-violet-950/20">
                                    <summary className="cursor-pointer select-none px-3 py-2 text-xs font-bold text-violet-800 dark:text-violet-200">Könyv tipográfiája — opcionális szerepstílusok</summary>
                                    <div className="px-3 pb-3 space-y-2">
                                        <p className="text-[10px] text-zinc-600 dark:text-zinc-400">Csak a bekapcsolt szerepekre adunk kötelező tipográfiai mintát. A kikapcsolt elemeket a modell a kézirat alapján formázza. A méret pontban (pt) értendő.</p>
                                        {FORMAT_PROFILE_ROLES.map(role => {
                                            const style = aiSettings.formattingProfile?.[role.key] || { enabled: false };
                                            return (
                                                <details key={role.key} className="rounded border border-zinc-200 dark:border-zinc-700 bg-white/70 dark:bg-zinc-900/50">
                                                    <summary className="flex items-center gap-2 px-2 py-2 cursor-pointer text-[11px] font-semibold text-zinc-700 dark:text-zinc-200">
                                                        <input type="checkbox" checked={style.enabled === true} onClick={e => e.stopPropagation()} onChange={e => updateFormattingRole(role.key, { enabled: e.target.checked })} className="rounded text-indigo-600" />
                                                        {role.label}
                                                        <span className="ml-auto text-[9px] font-normal text-zinc-400">{style.enabled ? 'Aktív' : 'Automatikus'}</span>
                                                    </summary>
                                                    <div className="grid grid-cols-2 gap-2 p-2 pt-0">
                                                        <label className="text-[9px] text-zinc-500">Betűméret (pt)<input type="number" min="6" max="72" value={style.fontSize ?? role.defaultSize} onChange={e => updateFormattingRole(role.key, { fontSize: Math.min(72, Math.max(6, Number(e.target.value) || role.defaultSize)) })} className="mt-1 w-full rounded border p-1 text-xs bg-white dark:bg-zinc-800 dark:border-zinc-600 dark:text-white" /></label>
                                                        <label className="text-[9px] text-zinc-500">Betűtípus<input type="text" value={style.fontFamily ?? 'Times New Roman'} onChange={e => updateFormattingRole(role.key, { fontFamily: e.target.value })} className="mt-1 w-full rounded border p-1 text-xs bg-white dark:bg-zinc-800 dark:border-zinc-600 dark:text-white" /></label>
                                                        <label className="text-[9px] text-zinc-500">Szín<input type="color" value={style.color ?? '#222222'} onChange={e => updateFormattingRole(role.key, { color: e.target.value })} className="mt-1 block h-7 w-full rounded border bg-white dark:bg-zinc-800 dark:border-zinc-600" /></label>
                                                        <label className="text-[9px] text-zinc-500">Igazítás<select value={style.alignment ?? role.defaultAlign} onChange={e => updateFormattingRole(role.key, { alignment: e.target.value as AIFormattingRoleStyle['alignment'] })} className="mt-1 w-full rounded border p-1 text-xs bg-white dark:bg-zinc-800 dark:border-zinc-600 dark:text-white"><option value="left">Balra</option><option value="center">Középre</option><option value="right">Jobbra</option><option value="justify">Sorkizárt</option></select></label>
                                                        <div className="col-span-2 flex flex-wrap gap-3">
                                                            <label className="flex items-center gap-1 text-[10px]"><input type="checkbox" checked={style.bold === true} onChange={e => updateFormattingRole(role.key, { bold: e.target.checked })} /> Félkövér</label>
                                                            <label className="flex items-center gap-1 text-[10px]"><input type="checkbox" checked={style.italic === true} onChange={e => updateFormattingRole(role.key, { italic: e.target.checked })} /> Dőlt</label>
                                                            <label className="flex items-center gap-1 text-[10px]"><input type="checkbox" checked={style.underline === true} onChange={e => updateFormattingRole(role.key, { underline: e.target.checked })} /> Aláhúzott</label>
                                                        </div>
                                                    </div>
                                                </details>
                                            );
                                        })}
                                    </div>
                                </details>
                            )}

                            {/* VISSZATETT OPCIÓK */}
                            {aiConfigMode === 'format' && providerSettings.nightShiftEnabled !== false && providerSettings.enableAutoFallback === false && (
                        <div className="p-3 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/20 space-y-2">
                            <div className="flex items-center justify-between gap-3">
                                <div><h4 className="text-sm font-bold text-amber-900 dark:text-amber-200">Intelligens formázási helyreállítás</h4>
                                <p className="text-[10px] text-amber-800 dark:text-amber-300 mt-1">Hibás JSON után másik használható modellre válthat. Ha minden modell kimerült, megáll és beavatkozásra vár.</p></div>
                                <label className="relative inline-flex items-center cursor-pointer flex-shrink-0">
                                    <input type="checkbox" className="sr-only peer" checked={aiSettings.formatRecoveryEnabled === true} onChange={e => setAiSettings({ ...aiSettings, formatRecoveryEnabled: e.target.checked })} />
                                    <div className="w-9 h-5 bg-zinc-300 rounded-full peer peer-checked:bg-amber-600 after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:after:translate-x-4"></div>
                                </label>
                            </div>
                            {pausedFormatWork && <p className="text-xs font-semibold text-amber-800 dark:text-amber-200">A formázás biztonságos folytatási ponton várakozik. Módosítsd a modellt, promptot vagy csomagméretet, majd folytasd.</p>}
                        </div>
                    )}

                    <div className="space-y-2 pt-2 border-t dark:border-zinc-700">
                                <label className="flex items-center gap-2 cursor-pointer" title="Eltávolítja a felesleges elválasztó üres sorokat a bekezdések közül">
                                    <input type="checkbox" checked={aiConfigMode === 'format' ? false : aiSettings.removeEmptyLines} disabled={aiConfigMode === 'format'} onChange={e => setAiSettings({ ...aiSettings, removeEmptyLines: e.target.checked })} className="rounded text-indigo-600" />
                                    <span className="text-sm text-zinc-700 dark:text-zinc-300">Üres sorok eltávolítása</span>
                                </label>
                                <label className="flex items-center gap-2 cursor-pointer" title="Üres sorokat szúr be a párbeszédek közé a jobb olvashatóságért">
                                    <input type="checkbox" checked={aiConfigMode === 'format' ? false : aiSettings.insertEmptyLines} disabled={aiConfigMode === 'format'} onChange={e => setAiSettings({ ...aiSettings, insertEmptyLines: e.target.checked })} className="rounded text-indigo-600" />
                                    <span className="text-sm text-zinc-700 dark:text-zinc-300">Sorközök beszúrása (Párbeszéd)</span>
                                </label>
                                <label className="flex items-center gap-2 cursor-pointer" title="Az AI megpróbálja elhelyezni a kötőjeleket a sorok végén">
                                    <input type="checkbox" checked={aiConfigMode === 'format' ? false : aiSettings.autoHyphenate} disabled={aiConfigMode === 'format'} onChange={e => setAiSettings({ ...aiSettings, autoHyphenate: e.target.checked })} className="rounded text-indigo-600" />
                                    <span className="text-sm text-zinc-700 dark:text-zinc-300">{translate('editor.settings.layout.hyphenation')} (Hyphen)</span>
                                </label>
                                <label className="flex items-center gap-2 cursor-pointer" title="Speciális tördelési szabály: Párbeszédek belsőbb behúzása">
                                    <input type="checkbox" checked={aiConfigMode === 'format' ? false : aiSettings.dialogueIndent} disabled={aiConfigMode === 'format'} onChange={e => setAiSettings({ ...aiSettings, dialogueIndent: e.target.checked })} className="rounded text-indigo-600" />
                                    <span className="text-sm text-zinc-700 dark:text-zinc-300">Safi szabály (Párbeszéd)</span>
                                </label>
                            </div>
                        </>
                    ) : aiConfigMode === 'fix' ? (
                        <>
                            <div>
                                <div className="flex justify-between mb-2">
                                    <label className="text-sm font-bold text-zinc-700 dark:text-zinc-300 cursor-pointer">Javítás Szigorúsága</label>
                                    <span className="text-xs font-mono text-indigo-500">{aiSettings.strictness}%</span>
                                </div>
                                <input type="range" min="1" max="100" value={aiSettings.strictness} onChange={(e) => setAiSettings({ ...aiSettings, strictness: parseInt(e.target.value) })} className="w-full h-2 bg-zinc-200 dark:bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-indigo-600" />
                                <div className="flex justify-between text-[10px] text-zinc-400 mt-1 cursor-default">
                                    <span>Csak helyesírás</span>
                                    <span>Normál</span>
                                    <span>Pedáns (Stílus is)</span>
                                </div>
                            </div>
                        </>
                    ) : (
                        <>
                            {(aiConfigMode === 'continue' || aiConfigMode === 'expand') && (
                                <div className="space-y-4">
                                    {aiConfigMode === 'continue' && (
                                        <div>
                                            <div className="flex justify-between mb-2">
                                                <label className="text-sm font-bold text-zinc-700 dark:text-zinc-300 cursor-pointer">Változatok száma</label>
                                                <span className="text-xs font-mono text-indigo-500">{aiSettings.variationCount}</span>
                                            </div>
                                            <input type="range" min="1" max="3" step="1" value={aiSettings.variationCount} onChange={(e) => setAiSettings({ ...aiSettings, variationCount: parseInt(e.target.value) })} className="w-full h-2 bg-zinc-200 dark:bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-indigo-600" />
                                        </div>
                                    )}
                                    <div>
                                        <div className="flex justify-between mb-2">
                                            <label className="text-sm font-bold text-zinc-700 dark:text-zinc-300 cursor-pointer">
                                                {aiConfigMode === 'expand' ? 'Részletesség' : 'Szigorúság'}
                                            </label>
                                            <span className="text-xs font-mono text-indigo-500">{aiSettings.strictness}%</span>
                                        </div>
                                        <input type="range" min="1" max="100" value={aiSettings.strictness} onChange={(e) => setAiSettings({ ...aiSettings, strictness: parseInt(e.target.value) })} className="w-full h-2 bg-zinc-200 dark:bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-indigo-600" />
                                    </div>
                                    <div>
                                        <div className="flex justify-between mb-2">
                                            <label className="text-sm font-bold text-zinc-700 dark:text-zinc-300 cursor-pointer">Munka mértéke / Hossz</label>
                                            <span className="text-xs font-mono text-indigo-500">{aiSettings.creativity}%</span>
                                        </div>
                                        <input type="range" min="1" max="100" value={aiSettings.creativity} onChange={(e) => setAiSettings({ ...aiSettings, creativity: parseInt(e.target.value) })} className="w-full h-2 bg-zinc-200 dark:bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-indigo-600" />
                                    </div>
                                </div>
                            )}
                        </>
                    )}

                    {(aiConfigMode === "fix" || aiConfigMode === "format" || aiConfigMode === "proofread") && (
                        <div className="space-y-3 rounded-lg border border-indigo-200 dark:border-indigo-900 p-3">

                            <div className="space-y-2">
                                <label className="flex items-center justify-between gap-3 text-sm font-bold text-zinc-700 dark:text-zinc-300">
                                    <span>Többszörös minőségellenőrzés</span>
                                    <input
                                        aria-label="Többszörös minőségellenőrzés"
                                        type="checkbox"
                                        checked={(aiSettings.qualityPasses || 1) > 1}
                                        onChange={(e) => setAiSettings({ ...aiSettings, qualityPasses: e.target.checked ? 2 : 1 })}
                                        className="h-4 w-4 accent-indigo-600"
                                    />
                                </label>
                                {(aiSettings.qualityPasses || 1) > 1 && (
                                    <div>
                                        <div className="flex justify-between items-center mb-1">
                                            <label className="text-sm font-bold text-zinc-700 dark:text-zinc-300">Ellenőrzési körök száma</label>
                                            <span className="text-xs font-mono text-indigo-500">{aiSettings.qualityPasses} / 3</span>
                                        </div>
                                        <input aria-label="Ellenőrzési körök száma" type="range" min="2" max="3" step="1" value={aiSettings.qualityPasses} onChange={(e) => setAiSettings({ ...aiSettings, qualityPasses: parseInt(e.target.value) })} className="w-full h-2 bg-zinc-200 dark:bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-indigo-600" />
                                        <div className="flex justify-between text-[10px] text-zinc-500"><span>2 - Ellenőrzés</span><span>3 - Alapos</span></div>
                                    </div>
                                )}
                                <p className="text-[10px] text-zinc-500">Bekapcsolva a további körök csak sikeres első eredmény után indulnak. A javítás/korrektúra újabb, különálló hibákat keres; a formázás a teljes eredményt ellenőrzi újra. Sikertelen kör esetén az előző sikeres eredmény megmarad.</p>
                            </div>

                            <div className="flex justify-between items-center">
                                <label className="text-sm font-bold text-zinc-700 dark:text-zinc-300">Javaslatellen?rz?s szigor?s?ga</label>
                                <span className="text-xs font-mono text-indigo-500">{aiSettings.validationStrictness ?? 40}%</span>
                            </div>
                            <input aria-label="Javaslatellen?rz?s szigor?s?ga" type="range" min="1" max="100" value={aiSettings.validationStrictness ?? 40} onChange={(e) => setAiSettings({ ...aiSettings, validationStrictness: parseInt(e.target.value) })} className="w-full h-2 bg-zinc-200 dark:bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-indigo-600" />
                            <div className="flex justify-between text-[10px] text-zinc-500"><span>Enged?keny</span><span>Norm?l</span><span>Szigor?</span></div>
                            <p className="text-[10px] text-zinc-500">1%-on minden formázási javaslat megjelenik ellenőrzésre, akár szövegváltozással is. Semmi nem kerül automatikusan elfogadásra; a média- és beágyazott utasítások védelme aktív marad.</p>
                        </div>
                    )}

                    <div className="space-y-2 pt-2 border-t dark:border-zinc-700">
                        <label className="block text-xs font-bold text-zinc-500 mb-1 uppercase">{translate('editor.ai.customPrompt')}</label>
                        <textarea
                            className="w-full h-16 p-2 bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-600 rounded text-xs text-zinc-800 dark:text-white resize-none focus:ring-1 focus:ring-indigo-500 outline-none"
                            placeholder={translate('editor.ai.customPrompt.placeholder')}
                            value={aiConfigMode ? (aiSettings.customInstructionsByMode?.[aiConfigMode] || '') : ''}
                            onChange={(e) => {
                                if (!aiConfigMode) return;
                                setAiSettings({ ...aiSettings, customInstructionsByMode: { ...(aiSettings.customInstructionsByMode || {}), [aiConfigMode]: e.target.value } });
                            }}
                        />
                    </div>
                </div>
                <div className="mt-8 flex justify-between items-center gap-3 flex-wrap">
                    <button
                        onClick={() => {
                            resetSessionBlacklist();
                            localStorage.removeItem('ai_models_last_refresh');
                            localStorage.removeItem('ai_dynamic_models');
                            window.location.reload();
                        }}
                        className="text-[10px] text-zinc-400 hover:text-zinc-600 flex items-center gap-1"
                        title="Motor újraindítása és lista kényszerített frissítése"
                    >
                        <RefreshCw className="w-3 h-3" /> Motor RESET
                    </button>
                    <div className="flex gap-3">
                        <button onClick={() => setAiConfigMode(null)} className="px-4 py-2 text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-white font-bold text-sm">{translate('common.cancel')}</button>

                        {pausedFormatWork && aiConfigMode === 'format' && onDiscardPausedFormat && (
                            <button onClick={() => { if (window.confirm('Végleg leállítod ezt a formázási munkát és törlöd a mentett folytatási pontot? A kézirat változatlan marad.')) { onDiscardPausedFormat(); setAiConfigMode(null); } }} className="px-3 py-2 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg text-xs font-bold">Leállítás és mentett folytatási pont törlése</button>
                        )}

                        {aiConfigMode === 'proofread' && (
                            <button
                                onClick={() => { markProofreadManual(); setAiConfigMode(null); }}
                                className="px-4 py-2 bg-zinc-200 hover:bg-zinc-300 text-zinc-800 rounded-lg text-sm font-bold shadow flex items-center gap-2"
                            >
                                <Check className="w-4 h-4" /> Kész (Manuális)
                            </button>
                        )}

                        <button onClick={() => {
                            if (aiConfigMode === 'format' && !window.confirm('Az AI-formázás felülírhatja a dokumentum jelenlegi kézi formázását, beleértve a bekezdésbehúzásokat, a párbeszédek tagolását és az üres sorokat. A margók, oldalméret és az üres első oldal beállítása megmarad. A manuális formázás később továbbra is használható. Folytatod?')) return;
                            handleAIAction(aiConfigMode!, aiSettings, pausedFormatWork || undefined);
                        }} className="px-6 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-sm font-bold shadow-lg flex items-center gap-2">
                            <Wand2 className="w-4 h-4" /> {pausedFormatWork && aiConfigMode === 'format' ? 'Folytatás' : translate('common.start')}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};
