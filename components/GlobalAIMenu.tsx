import { TOOLTIPS } from './tooltips';
import React, { useState, useEffect } from 'react';
// TASK-5: A GlobalAIProvider union nem tartalmazza a dinamikus custom-<id>
// szolgáltatókat, így az activeTab state típusát `string`-re módosítottuk
// (lásd lentebb). Emiatt a GlobalAIProvider típusra már nincs közvetlen
// szükség ebben a modulban — eltávolítottuk az importból.
import { ProviderSettings, ModelCapability } from '../types';
import { Bot, X, ExternalLink, Shield, Moon, Check, Play, RefreshCw, Zap, Minus, Plus } from './Icons';
import { getAvailableModels, fetchProviderModels, refreshAvailableModels, testConnection, getAIProcessingStatus, registerModelProvider } from '../services/ai/aiBase';
import { CounterInput } from './CounterInput';
import { SmartTooltip } from './SmartTooltip';
import { logger } from '../services/loggerService';
import { t as translate } from '../services/i18n';
// TASK-5: Egyéni szolgáltatók dinamikus hozzáadása a PROVIDERS listához.
// A customProviders.ts modulból csak a listázó segédfüggvényt importáljuk —
// a CRUD műveletek a ModelManager-ben történnek; itt csak megjelenítés céljából
// olvassuk a custom provider-eket.
import { getCustomProviders } from '../services/ai/customProviders';

interface GlobalAIMenuProps {
    isOpen: boolean;
    onClose: () => void;
    providerSettings: ProviderSettings;
    setProviderSettings: (s: ProviderSettings) => void;
}

// TASK-5: A PROVIDERS tömböt kibővítjük a dinamikusan betöltött custom
// provider-ekkel. A custom provider-ek id-ja "custom-<timestamp>" formátumú,
// ami NEM szerepel a GlobalAIProvider union típusban — ezért a tömb id
// mezőjének típusát `string`-re állítjuk (a GlobalAIProvider típust csak a
// state-ben lévő activeTab-hoz használjuk, a tömbhöz nem). A keyField
// opcionális marad, mivel a custom provider-eknél nem hagyományos
// providerSettings-mezőt használunk (az API kulcs a custom_providers
// localStorage-ban van).
const PROVIDERS: { id: string, name: string, url?: string, keyField?: keyof ProviderSettings }[] = [
    { id: 'google', name: 'Google (Gemini)', url: 'https://aistudio.google.com/', keyField: 'googleApiKey' },
    { id: 'openai', name: 'OpenAI', url: 'https://platform.openai.com/', keyField: 'openaiApiKey' },
    { id: 'deepseek', name: 'DeepSeek', url: 'https://platform.deepseek.com/', keyField: 'deepseekApiKey' },
    { id: 'mistral', name: 'Mistral AI', url: 'https://console.mistral.ai/', keyField: 'mistralApiKey' },
    { id: 'openrouter', name: 'OpenRouter', url: 'https://openrouter.ai', keyField: 'openRouterApiKey' },
    { id: 'huggingface', name: 'HuggingFace', url: 'https://huggingface.co', keyField: 'huggingFaceToken' },
    { id: 'pollinations', name: 'Pollinations.ai', url: 'https://pollinations.ai' },
    { id: 'puter', name: 'Puter.js', url: 'https://puter.com', keyField: 'puterApiKey' },
    { id: 'together', name: 'Together AI', url: 'https://api.together.xyz/settings/api-keys', keyField: 'togetherApiKey' },
    // TASK-5: Dinamikusan hozzáadott egyéni szolgáltatók (custom-<id>).
    // Itt a modul betöltésekor kell elvégezni a kiterjesztést, mert a
    // PROVIDERS egy module-scope const — később nem módosítható. A
    // custom provider-ek mindegyike "🔧 Név" formátumú megjelenítéssel
    // jelenik meg a sidebar-ban. (Ha a felhasználó a futás közben ad hozzá
    // új custom providert, a SettingsModule-on keresztül, az új providert
    // csak a GlobalAIMenu újbóli megnyitása után látja — de ez megfelelő
    // a használati esetnek, mert a globális AI menü ritkán nyílik meg.)
    ...(() => {
        try {
            return getCustomProviders().map(cp => ({
                id: cp.id,
                name: `🔧 ${cp.name}`,
                url: '',
                keyField: undefined
            }));
        } catch {
            // Ha a localStorage nem elérhető (pl. SSR), ne omoljon össze.
            return [];
        }
    })(),
];

const CATEGORIES = [
    { id: 'textModel', name: translate('ai.global.taskType.text') },
    { id: 'imageModel', name: translate('ai.global.taskType.image') },
    { id: 'audioModel', name: translate('ai.global.taskType.audio') },
    { id: 'videoModel', name: translate('ai.global.taskType.video') },
    { id: 'coderModel', name: translate('ai.global.taskType.code') },
    { id: 'ocrModel', name: translate('ai.global.taskType.ocr') },
    { id: 'speechModel', name: translate('ai.global.taskType.speech') }
];

// Mock models for demonstration. In a real app, these would be fetched dynamically based on the API key.
// Removed MOCK_MODELS as they are now centralized in aiBase.ts

export const GlobalAIMenu: React.FC<GlobalAIMenuProps> = ({ isOpen, onClose, providerSettings, setProviderSettings }) => {
    // TASK-5: Az activeTab típusát `string`-re változtatjuk, hogy a dinamikus
    // custom provider id-k (formátum: "custom-<timestamp>") is tárolhatók
    // legyenek. A GlobalAIProvider union nem tartalmazza a custom id-ket,
    // így ha az activeTab GlobalAIProvider típusú maradt volna, a
    // `setActiveTab(p.id)` hívás nem fordult volna le. A string típus nem
    // változtatja meg a viselést — az összehasonlítások (activeTab === 'google'
    // stb.) továbbra is működnek.
    const [activeTab, setActiveTab] = useState<string>(providerSettings.globalAIProvider || 'google');
    const [fetchedModels, setFetchedModels] = useState<ModelCapability[]>([]);
    const [isFetching, setIsFetching] = useState(false);
    const [testResult, setTestResult] = useState<{ id: string; success: boolean; message: string; loading: boolean } | null>(null);

    useEffect(() => {
        let isMounted = true;
        
        // Először töltsük be az AZONNAL elérhető modelleket (statikus + ami a localStorage-ban van)
        const initialModels = getAvailableModels();
        setFetchedModels(initialModels);

        const loadModels = async () => {
            if (isFetching) return;
            setIsFetching(true);
            try {
                const currentProviderInfo = PROVIDERS.find(p => p.id === activeTab);
                
                // Ne várjuk meg (await) a frissítést, ha már vannak modellek, 
                // vagy ha várjuk is meg, frissítsük a UI-t utána
                if (activeTab === 'google') {
                    await refreshAvailableModels(true);
                } else if (currentProviderInfo) {
                    const apiKey = currentProviderInfo.keyField ? providerSettings[currentProviderInfo.keyField] as string : '';
                    if (apiKey || activeTab === 'pollinations' || activeTab === 'puter') {
                        await fetchProviderModels(activeTab);
                    }
                }
                
                if (isMounted) {
                    // Frissítsük a listát az új eredményekkel
                    setFetchedModels(getAvailableModels());
                    logger.debug("Modell lista a háttérben frissítve.", "GlobalAI");
                }
            } catch (err) {
                logger.error("Hiba a modellek háttér-frissítésekor", "GlobalAI");
            } finally {
                if (isMounted) setIsFetching(false);
            }
        };
        
        if (isOpen) {
            loadModels();
        }
        return () => { isMounted = false; };
    }, [activeTab, isOpen]); 

    if (!isOpen) return null;

    const handleManualRefresh = async () => {
        setIsFetching(true);
        logger.info(`Kézi frissítés indítva: ${activeTab}`, "GlobalAIMenu");
        if (activeTab === 'google') {
            await refreshAvailableModels(true);
        } else {
            const currentProviderInfo = PROVIDERS.find(p => p.id === activeTab);
            const apiKey = currentProviderInfo?.keyField ? providerSettings[currentProviderInfo.keyField] as string : '';
            if (apiKey || activeTab === 'pollinations' || activeTab === 'puter') {
                await fetchProviderModels(activeTab);
            }
        }
        setFetchedModels(getAvailableModels());
        setIsFetching(false);
    };

    const handleKeyChange = (field: keyof ProviderSettings, value: string) => {
        setProviderSettings({ ...providerSettings, [field]: value });
        
        // Szinkronizáljuk a közvetlen localStorage kulcsokkal is a biztonság kedvéért
        const providerId = PROVIDERS.find(p => p.keyField === field)?.id;
        if (providerId) {
            localStorage.setItem(`api_key_${providerId}`, value);
        }
    };

    const handleModelChange = (category: string, modelId: string) => {
        if (getAIProcessingStatus()) {
            logger.warn("AI művelet közben nem válthatsz modellt!", "GlobalAIMenu");
            return;
        }
        setProviderSettings({ ...providerSettings, [category]: modelId });
    };

    const toggleFreeOnly = () => {
        setProviderSettings({ ...providerSettings, freeModelsOnly: !providerSettings.freeModelsOnly });
    };

    const toggleNightShift = () => {
        setProviderSettings({ ...providerSettings, nightShiftEnabled: !(providerSettings.nightShiftEnabled ?? true) });
    };

    const handleTestModel = async (model: ModelCapability) => {
        setTestResult({ id: model.id, success: false, message: "Tesztelés...", loading: true });
        try {
            const result = await testConnection(activeTab, model.id);
            setTestResult({ 
                id: model.id, 
                success: result.success, 
                message: result.message, 
                loading: false 
            });
            if (result.success) {
                logger.info(`Sikeres modell teszt: ${model.id}`, "GlobalAI");
            } else {
                logger.warn(`Sikertelen modell teszt: ${model.id}`, "GlobalAI");
            }
        } catch (err: any) {
            setTestResult({ id: model.id, success: false, message: `Hiba: ${err.message}`, loading: false });
        }
    };

    const currentProviderInfo = PROVIDERS.find(p => p.id === activeTab);
    const allModels = fetchedModels.length > 0 ? fetchedModels : getAvailableModels();
    
    // Filter models based on the active provider
    // If 'system' is selected, we show Google models (or models that don't have a specific providerId other than google)
    const providerModels = allModels.filter(m => 
        activeTab === 'system' ? m.providerId === 'google' : m.providerId === activeTab
    );

    const availableModels = { 
        textModel: providerModels.filter(m => m.testTask === 'text').map(m => ({ id: m.id, name: m.displayName, desc: `${m.type} ${m.cost} ${m.description}`, free: !m.isPro })),
        imageModel: providerModels.filter(m => m.testTask === 'image').map(m => ({ id: m.id, name: m.displayName, desc: `${m.type} ${m.cost} ${m.description}`, free: !m.isPro })),
        videoModel: providerModels.filter(m => m.testTask === 'video').map(m => ({ id: m.id, name: m.displayName, desc: `${m.type} ${m.cost} ${m.description}`, free: !m.isPro })),
        audioModel: providerModels.filter(m => m.testTask === 'audio').map(m => ({ id: m.id, name: m.displayName, desc: `${m.type} ${m.cost} ${m.description}`, free: !m.isPro })),
        coderModel: providerModels.filter(m => m.testTask === 'code').map(m => ({ id: m.id, name: m.displayName, desc: `${m.type} ${m.cost} ${m.description}`, free: !m.isPro })),
    };

    return (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[999999] flex items-center justify-center p-4">
            <div className="bg-white dark:bg-zinc-900 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden border border-zinc-200 dark:border-zinc-800 animate-fade-in">
                
                {/* Header */}
                <div className="flex items-center justify-between p-4 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-indigo-600 rounded-xl flex items-center justify-center text-white shadow-lg shadow-indigo-600/20">
                            <Bot className="w-6 h-6" />
                        </div>
                        <div>
                            <h2 className="text-xl font-black text-zinc-800 dark:text-white">AI Szolgáltatók & Modellek</h2>
                            <p className="text-xs text-zinc-500 dark:text-zinc-400">Globális mesterséges intelligencia beállítások</p>
                        </div>
                    </div>
                    <button onClick={onClose} className="p-2 hover:bg-zinc-200 dark:hover:bg-zinc-800 rounded-full transition-colors">
                        <X className="w-5 h-5 text-zinc-500" />
                    </button>
                </div>

                {/* Main Content */}
                <div className="flex flex-1 overflow-hidden flex-col md:flex-row">
                    
                    {/* Sidebar - Providers */}
                    <div className="w-full md:w-64 bg-zinc-50 dark:bg-zinc-950 border-r border-zinc-200 dark:border-zinc-800 p-4 flex flex-col gap-2 overflow-y-auto">
                        <div className="flex items-center justify-between mb-2">
                            <h3 className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Szolgáltatók</h3>
                            <button 
                                onClick={handleManualRefresh}
                                disabled={isFetching}
                                className={`p-1.5 rounded-lg hover:bg-zinc-200 dark:hover:bg-zinc-800 transition-all ${isFetching ? 'animate-spin text-indigo-500' : 'text-zinc-500'}`}
                                title={translate('ai.global.refreshModels')}
                            >
                                <RefreshCw className="w-3.5 h-3.5" />
                            </button>
                        </div>
                        {PROVIDERS.map(p => (
                            <button
                                key={p.id}
                                onClick={() => {
                                    setActiveTab(p.id);
                                    // TASK-5: A p.id most már `string` típusú lehet
                                    // (custom-<id> formátum is), de a ProviderSettings
                                    // globalAIProvider mezője GlobalAIProvider union
                                    // típusú. A statikus provider-ek id-i eleve GlobalAIProvider
                                    // típusúak, a custom-<id> stringeket pedig `as any`
                                    // casttal engedjük át — a hagyományos működés nem
                                    // változik, de a custom provider-ek is beállíthatóak.
                                    const newSettings = { ...providerSettings, globalAIProvider: p.id as any };
                                    setProviderSettings(newSettings);
                                    // USER REQUEST: Mentsük el azonnal a localStorage-ba is
                                    localStorage.setItem('provider_settings', JSON.stringify(newSettings));
                                }}
                                title={`${p.name} szolgáltató kiválasztása`}
                                className={`w-full text-left px-4 py-3 rounded-xl transition-all flex items-center justify-between ${
                                    activeTab === p.id 
                                        ? 'bg-indigo-600 text-white shadow-md' 
                                        : 'hover:bg-zinc-200 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                                }`}
                            >
                                <span className="font-bold text-sm">{p.name}</span>
                                {activeTab === p.id && <Check className="w-4 h-4" />}
                            </button>
                        ))}

                        <div className="mt-auto pt-4 border-t border-zinc-200 dark:border-zinc-800 flex flex-col gap-3">
                            <button 
                                onClick={toggleFreeOnly}
                                className={`flex items-center gap-3 p-3 rounded-xl border transition-all ${
                                    providerSettings.freeModelsOnly 
                                        ? 'bg-emerald-50 dark:bg-emerald-900/20 border-emerald-500 text-emerald-700 dark:text-emerald-400' 
                                        : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400'
                                }`}
                                title="Csak azokat a modelleket mutatja, amelyek használata ingyenes"
                            >
                                <Shield className="w-5 h-5 flex-shrink-0" />
                                <div className="text-left">
                                    <div className="font-bold text-sm leading-tight">Pénztárcavédő</div>
                                    <div className="text-[10px] opacity-80">Csak ingyenes modellek</div>
                                </div>
                            </button>

                            <button 
                                onClick={toggleNightShift}
                                className={`flex items-center gap-3 p-3 rounded-xl border transition-all ${
                                    providerSettings.nightShiftEnabled 
                                        ? 'bg-indigo-50 dark:bg-indigo-900/20 border-indigo-500 text-indigo-700 dark:text-indigo-400' 
                                        : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400'
                                }`}
                                title="Végtelen újrapróbálkozás és stabilabb modellhasználat nagy feladatokhoz"
                            >
                                <Moon className="w-5 h-5 flex-shrink-0" />
                                <div className="text-left">
                                    <div className="font-bold text-sm leading-tight">Éjszakai Munka</div>
                                    <div className="text-[10px] opacity-80">Végtelen újrapróbálkozás</div>
                                </div>
                            </button>
                        </div>
                    </div>

                    {/* Content Area */}
                    <div className="flex-1 p-6 overflow-y-auto bg-white dark:bg-zinc-900">
                        <div className="max-w-2xl mx-auto">
                            
                            {/* 1. SECTION: RESILIENCE & AUTOMATION */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-8">
                                {/* NIGHT SHIFT PANEL */}
                                <div className="space-y-4">
                                    <div className="flex items-center justify-between bg-zinc-100 dark:bg-zinc-800/50 p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm">
                                        <div>
                                            <div className="flex items-center gap-2">
                                                <h4 className="text-sm font-black text-zinc-800 dark:text-white uppercase tracking-tight">Éjszakai Műszak</h4>
                                                <SmartTooltip content="Az 'Éjjeli Műszak' lehetővé teszi a rendszer számára, hogy hiba esetén automatikusan újrapróbálja a kérést, vagy másik modellre váltson, amíg a feladat el nem készül.">
                                                    <div className="w-4 h-4 bg-zinc-200 dark:bg-zinc-700 rounded-full flex items-center justify-center text-[10px] cursor-help font-normal">?</div>
                                                </SmartTooltip>
                                            </div>
                                            <p className="text-[10px] text-zinc-500 font-medium">Automatikus hibakezelés és újrapróbálás</p>
                                        </div>
                                        <button 
                                            onClick={toggleNightShift}
                                            className={`w-12 h-6 rounded-full transition-all relative ${providerSettings.nightShiftEnabled ? 'bg-indigo-600' : 'bg-zinc-300 dark:bg-zinc-700'}`}
                                        >
                                            <div className={`absolute top-1 w-4 h-4 rounded-full bg-white shadow-sm transition-all ${providerSettings.nightShiftEnabled ? 'left-7' : 'left-1'}`} />
                                        </button>
                                    </div>

                                    {providerSettings.nightShiftEnabled && (
                                        <div className="space-y-4 p-5 bg-indigo-50/30 dark:bg-indigo-900/10 rounded-2xl border border-indigo-200/30 animate-fade-in shadow-inner">
                                            <div className="grid grid-cols-1 gap-4">
                                                <CounterInput 
                                                    label="Fallback Küszöb"
                                                    value={providerSettings.nightShiftFallbackThreshold || 5}
                                                    onChange={v => setProviderSettings({ ...providerSettings, nightShiftFallbackThreshold: v })}
                                                    min={1} max={20}
                                                />
                                                <div className="space-y-1.5">
                                                    <div className="flex items-center gap-2">
                                                        <label className="text-[10px] font-black text-zinc-500 uppercase">Tartalék Modellek</label>
                                                        <SmartTooltip content="Vesszővel elválasztott modell ID-k (pl. gpt-4o, gemini-1.5-flash). Ha az elsődleges modell eléri a hiba küszöböt, a rendszer sorban megpróbálja ezeket.">
                                                            <div className="w-3.5 h-3.5 bg-zinc-200 dark:bg-zinc-700 rounded-full flex items-center justify-center text-[8px] cursor-help font-normal">?</div>
                                                        </SmartTooltip>
                                                    </div>
                                                    <input 
                                                        type="text" 
                                                        placeholder="pl. gemini-1.5-flash, gpt-4o-mini"
                                                        value={providerSettings.nightShiftFallbackModels || ""}
                                                        onChange={(e) => setProviderSettings({ ...providerSettings, nightShiftFallbackModels: e.target.value })}
                                                        className="w-full bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3 py-2 text-xs font-mono focus:ring-1 ring-indigo-500 outline-none"
                                                    />
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                </div>

                                {/* FALLBACK PANEL */}
                                <div className="space-y-4">
                                    <div className="flex items-center justify-between bg-zinc-100 dark:bg-zinc-800/50 p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm">
                                        <div>
                                            <div className="flex items-center gap-2">
                                                <h4 className="text-sm font-black text-zinc-800 dark:text-white uppercase tracking-tight">Fallback Rendszer</h4>
                                                <SmartTooltip content="A Fallback rendszer lehetővé teszi 3 előre meghatározott modell beállítását, amelyekre a rendszer sorban vált, ha az elsődleges modell nem érhető el vagy hibát ad vissza.">
                                                    <div className="w-4 h-4 bg-zinc-200 dark:bg-zinc-700 rounded-full flex items-center justify-center text-[10px] cursor-help font-normal">?</div>
                                                </SmartTooltip>
                                            </div>
                                            <p className="text-[10px] text-zinc-500 font-medium">Alternatív modellek automatikus használata</p>
                                        </div>
                                        <button 
                                            onClick={() => setProviderSettings({ ...providerSettings, enableAutoFallback: !providerSettings.enableAutoFallback })}
                                            className={`w-12 h-6 rounded-full transition-all relative ${providerSettings.enableAutoFallback ? 'bg-emerald-600' : 'bg-zinc-300 dark:bg-zinc-700'}`}
                                        >
                                            <div className={`absolute top-1 w-4 h-4 rounded-full bg-white shadow-sm transition-all ${providerSettings.enableAutoFallback ? 'left-7' : 'left-1'}`} />
                                        </button>
                                    </div>

                                    {providerSettings.enableAutoFallback && (
                                        <div className="space-y-3 p-5 bg-emerald-50/30 dark:bg-emerald-900/10 rounded-2xl border border-emerald-200/30 animate-fade-in shadow-inner">
                                            {[1, 2, 3].map(num => (
                                                <div key={num} className="space-y-1">
                                                    <label className="text-[10px] font-black text-zinc-500 uppercase">{num}. Tartalék Modell</label>
                                                    <input 
                                                        type="text" 
                                                        placeholder="Modell ID (pl. gpt-4o)"
                                                        value={(providerSettings as any)[`fallbackModel${num}`] || ""}
                                                        onChange={(e) => setProviderSettings({ ...providerSettings, [`fallbackModel${num}`]: e.target.value } as any)}
                                                        className="w-full bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3 py-2 text-xs font-mono focus:ring-1 ring-emerald-500 outline-none"
                                                    />
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            </div>

                            {/* 2. SECTION: PERFORMANCE DELAYS */}
                            <div className="bg-zinc-50 dark:bg-zinc-950 p-6 rounded-3xl border border-zinc-200 dark:border-zinc-800 mb-8 shadow-sm">
                                <h3 className="text-xs font-black text-zinc-400 uppercase tracking-widest mb-6 flex items-center gap-2">
                                    Teljesítmény és Késleltetés
                                    <SmartTooltip content="Ezekkel a beállításokkal finomhangolhatod az AI válaszok sebességét és a párhuzamos feldolgozást.">
                                        <div className="w-4 h-4 bg-zinc-200 dark:bg-zinc-700 rounded-full flex items-center justify-center text-[10px] cursor-help font-normal">?</div>
                                    </SmartTooltip>
                                </h3>
                                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-6">
                                    <div className="space-y-2">
                                        <div className="flex items-center gap-2">
                                            <label className="text-[10px] font-black text-zinc-500 uppercase">Szöveg Késleltetés</label>
                                            <SmartTooltip content="A generált szöveg megjelenésének sebessége (ms). Alacsonyabb érték = gyorsabb válasz, magasabb = 'írógép' hatás.">
                                                <div className="w-3.5 h-3.5 bg-zinc-200 dark:bg-zinc-700 rounded-full flex items-center justify-center text-[8px] cursor-help font-normal">?</div>
                                            </SmartTooltip>
                                        </div>
                                        <CounterInput 
                                            value={providerSettings.textGenerationDelay || 0}
                                            onChange={(v) => setProviderSettings({ ...providerSettings, textGenerationDelay: v })}
                                            min={0} max={2000} step={50}
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <div className="flex items-center gap-2">
                                            <label className="text-[10px] font-black text-zinc-500 uppercase">Kép Késleltetés</label>
                                            <SmartTooltip content="Mesterséges várakozás a kép generálása előtt (szimulált munkaidő vagy API korlátok miatt).">
                                                <div className="w-3.5 h-3.5 bg-zinc-200 dark:bg-zinc-700 rounded-full flex items-center justify-center text-[8px] cursor-help font-normal">?</div>
                                            </SmartTooltip>
                                        </div>
                                        <CounterInput
                                            value={providerSettings.imageGenerationDelay || 0}
                                            onChange={(v) => setProviderSettings({ ...providerSettings, imageGenerationDelay: v })}
                                            min={0} max={5000} step={100}
                                        />
                                    </div>
                                    {/* HIBA JAVÍTÁS (2026-10-04): Konfigurálható
                                        válaszvárakozási idő (timeout). Ha a modell
                                        nem válaszol ennyi másodpercen belül, a
                                        kérés megszakítódik és a rendszer
                                        újrapróbálkozik / stratégiát vált /
                                        modellt vált. 30-120 sec közötti
                                        intervallum, ahogy a felhasználó kérte. */}
                                    <div className="space-y-2">
                                        <div className="flex items-center gap-2">
                                            <label className="text-[10px] font-black text-zinc-500 uppercase">Válasz Timeout (mp)</label>
                                            <SmartTooltip content="Ha a modell nem válaszol ennyi másodpercen belül, a kérés megszakítódik és újrapróbálkozás / stratégia váltás / modell váltás történik. 30-120 mp között ajánlott.">
                                                <div className="w-3.5 h-3.5 bg-zinc-200 dark:bg-zinc-700 rounded-full flex items-center justify-center text-[8px] cursor-help font-normal">?</div>
                                            </SmartTooltip>
                                        </div>
                                        <CounterInput
                                            value={providerSettings.modelResponseTimeout ?? 60}
                                            onChange={(v) => setProviderSettings({ ...providerSettings, modelResponseTimeout: v })}
                                            min={30} max={300} step={10}
                                        />
                                    </div>
                                    {/* ═══ Task L1 (2026-11-06): HELYI MODELL VÁRAKOZÁS + AZONNALI FOLYTATÁS ═══
                                        A helyi modellek (Ollama / LM Studio / GPT4All) gyenge gépen lassúak —
                                        a válaszvárakozás akár 1 ÓRÁIG állítható (3600 mp). A "Sikeres válasz
                                        után azonnali folytatás" kapcsolóval a sikeres válasz feldolgozása után
                                        a rendszer NEM várja le a beállított szünetet, hanem azonnal küldi a
                                        következő feladatot (sikertelen válasz után továbbra is vár). */}
                                    <div className="space-y-2">
                                        <div className="flex items-center gap-2">
                                            <label className="text-[10px] font-black text-zinc-500 uppercase">Helyi modell Timeout (mp)</label>
                                            <SmartTooltip content="Helyi modellek (Ollama / LM Studio / GPT4All) válaszvárakozása. Lassú gépen akár 1 ÓRA (3600 mp) is lehet — addig vár a rendszer a válaszra, mielőtt hibát dobna. Alapértelmezés: 300 mp.">
                                                <div className="w-3.5 h-3.5 bg-zinc-200 dark:bg-zinc-700 rounded-full flex items-center justify-center text-[8px] cursor-help font-normal">?</div>
                                            </SmartTooltip>
                                        </div>
                                        <CounterInput
                                            value={providerSettings.localLLMResponseTimeout ?? 300}
                                            onChange={(v) => setProviderSettings({ ...providerSettings, localLLMResponseTimeout: v })}
                                            min={30} max={3600} step={30}
                                        />
                                    </div>
                                    <div className="flex items-center justify-between bg-zinc-100 dark:bg-zinc-800/50 p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm">
                                        <div>
                                            <div className="flex items-center gap-2">
                                                <h4 className="text-sm font-black text-zinc-800 dark:text-white uppercase tracking-tight">Azonnali folytatás</h4>
                                                <SmartTooltip content="Helyi modelleknél: sikeres válasz esetén a rendszer NEM várja le a beállított szünetet (a modell 'Pause' / késleltetés), hanem a válasz feldolgozása után AZONNAL elküldi a következő feladatot. Sikertelen válasz után továbbra is érvényes a szünet.">
                                                    <div className="w-4 h-4 bg-zinc-200 dark:bg-zinc-700 rounded-full flex items-center justify-center text-[10px] cursor-help font-normal">?</div>
                                                </SmartTooltip>
                                            </div>
                                            <p className="text-[10px] text-zinc-500 font-medium">Sikeres válasz után nincs szünet (helyi modellek)</p>
                                        </div>
                                        <button
                                            onClick={() => setProviderSettings({ ...providerSettings, localLLMFastForward: !(providerSettings.localLLMFastForward === true) })}
                                            className={`w-12 h-6 rounded-full transition-all relative ${providerSettings.localLLMFastForward === true ? 'bg-emerald-600' : 'bg-zinc-300 dark:bg-zinc-700'}`}
                                        >
                                            <div className={`absolute top-1 w-4 h-4 rounded-full bg-white shadow-sm transition-all ${providerSettings.localLLMFastForward === true ? 'left-7' : 'left-1'}`} />
                                        </button>
                                    </div>
                                    <div className="space-y-2">
                                        <div className="flex items-center gap-2">
                                            <label className="text-[10px] font-black text-zinc-500 uppercase">Elemzés Késleltetés</label>
                                            <SmartTooltip content="Várakozás az elemzési eredmények megjelenítése előtt.">
                                                <div className="w-3.5 h-3.5 bg-zinc-200 dark:bg-zinc-700 rounded-full flex items-center justify-center text-[8px] cursor-help font-normal">?</div>
                                            </SmartTooltip>
                                        </div>
                                        <CounterInput 
                                            value={providerSettings.analysisDelay || 0}
                                            onChange={(v) => setProviderSettings({ ...providerSettings, analysisDelay: v })}
                                            min={0} max={3000} step={100}
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <div className="flex items-center gap-2">
                                            <label className="text-[10px] font-black text-zinc-500 uppercase">Max Szálak</label>
                                            <SmartTooltip content="Egyidejűleg futtatható AI kérések száma. Több szál = gyorsabb párhuzamos feldolgozás, de nagyobb API kvóta terhelés.">
                                                <div className="w-3.5 h-3.5 bg-zinc-200 dark:bg-zinc-700 rounded-full flex items-center justify-center text-[8px] cursor-help font-normal">?</div>
                                            </SmartTooltip>
                                        </div>
                                        <CounterInput 
                                            value={providerSettings.maxConcurrentThreads || 1}
                                            onChange={(v) => setProviderSettings({ ...providerSettings, maxConcurrentThreads: v })}
                                            min={1} max={10}
                                        />
                                    </div>
                                </div>
                            </div>

                            <div className="mb-8">
                                <div className="flex items-center justify-between mb-2">
                                    <h2 className="text-2xl font-black text-zinc-800 dark:text-white">{currentProviderInfo?.name}</h2>
                                    <button 
                                        onClick={handleManualRefresh}
                                        disabled={isFetching}
                                        className={`flex items-center gap-2 px-3 py-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 transition-all text-xs font-bold ${isFetching ? 'text-indigo-500' : 'text-zinc-600 dark:text-zinc-400'}`}
                                    >
                                        <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`} />
                                        {isFetching ? translate('common.refresh') + '...' : translate('ai.global.refreshModels')}
                                    </button>
                                </div>
                                {currentProviderInfo?.url && (
                                    <a href={currentProviderInfo.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm text-indigo-600 dark:text-indigo-400 hover:underline font-bold">
                                        Regisztráció / Weboldal <ExternalLink className="w-3 h-3" />
                                    </a>
                                )}
                            </div>

                            {activeTab === 'puter' ? (
                                <div className="mb-8 p-4 bg-indigo-50 dark:bg-indigo-900/10 rounded-xl border border-indigo-200 dark:border-indigo-900/30">
                                    <div className="flex items-start gap-3">
                                        <Zap className="w-5 h-5 text-indigo-600 mt-1" />
                                        <div>
                                            <h4 className="font-bold text-indigo-900 dark:text-indigo-300">Puter.js - Nincs szükség kulcsra</h4>
                                            <p className="text-xs text-indigo-700 dark:text-indigo-400 opacity-80">
                                                A Puter ingyenesen biztosít hozzáférést a modellekhez a böngészőből. Csak győződj meg róla, hogy be vagy jelentkezve a Puter.com-on.
                                            </p>
                                        </div>
                                    </div>
                                </div>
                            ) : currentProviderInfo?.keyField && (
                                <div className="mb-8 p-4 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl">
                                    <label className="block text-sm font-bold text-zinc-700 dark:text-zinc-300 mb-2">API Kulcs megadása</label>
                                    <input 
                                        type="password" 
                                        value={(providerSettings[currentProviderInfo.keyField] as string) || ''}
                                        onChange={(e) => handleKeyChange(currentProviderInfo.keyField!, e.target.value)}
                                        placeholder="sk-..."
                                        className="w-full bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-lg px-4 py-2 text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono"
                                    />
                                    <p className="text-xs text-zinc-500 mt-2">A kulcsot kizárólag a böngésződ tárolja helyileg.</p>
                                </div>
                            )}

                            {/* Test Result Display */}
                            {testResult && (
                                <div className={`mb-8 p-4 rounded-xl border animate-slide-in ${
                                    testResult.loading ? 'bg-zinc-100 border-zinc-200 text-zinc-600' :
                                    testResult.success ? 'bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-900/20 dark:border-emerald-800 dark:text-emerald-400' :
                                    'bg-red-50 border-red-200 text-red-700 dark:bg-red-900/20 dark:border-red-800 dark:text-red-400'
                                }`}>
                                    <div className="flex items-center justify-between mb-1">
                                        <span className="text-xs font-black uppercase tracking-widest flex items-center gap-2">
                                            {testResult.loading ? <RefreshCw className="w-3 h-3 animate-spin" /> : (testResult.success ? <Check className="w-3 h-3" /> : <X className="w-3 h-3" />)}
                                            Teszt Eredmény: {testResult.id}
                                        </span>
                                        <button onClick={() => setTestResult(null)} className="text-xs opacity-50 hover:opacity-100">{translate('common.close')}</button>
                                    </div>
                                    <p className="text-sm font-medium">{testResult.message}</p>
                                </div>
                            )}

                            <div className="space-y-6">
                                <h3 className="text-lg font-bold text-zinc-800 dark:text-white border-b border-zinc-200 dark:border-zinc-800 pb-2">Modellek kiválasztása</h3>
                                
                                {CATEGORIES.map(cat => {
                                    const models = availableModels[cat.id as keyof typeof availableModels] || [];
                                    const filteredModels = providerSettings.freeModelsOnly ? models.filter(m => m.free) : models;
                                    
                                    if (models.length === 0) return null;

                                    return (
                                        <div key={cat.id} className="flex flex-col gap-2">
                                            <label className="text-sm font-bold text-zinc-700 dark:text-zinc-300">{cat.name}</label>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    {filteredModels.map(model => {
                                        const isSelected = providerSettings[cat.id as keyof ProviderSettings] === model.id || 
                                                           (!providerSettings[cat.id as keyof ProviderSettings] && model.id === filteredModels[0]?.id);
                                        return (
                                            <div
                                                key={`${activeTab}:${cat.id}:${model.id}`}
                                                onClick={() => { handleModelChange(cat.id, model.id); registerModelProvider(model.id, activeTab); }}
                                                            className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
                                                                isSelected 
                                                                    ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/20 ring-1 ring-indigo-500' 
                                                                    : 'border-zinc-200 dark:border-zinc-800 hover:border-indigo-300 dark:hover:border-indigo-700'
                                                            }`}
                                                        >
                                                            <div className="flex items-center justify-between mb-1">
                                                                <span className={`font-bold text-sm ${isSelected ? 'text-indigo-700 dark:text-indigo-300' : 'text-zinc-800 dark:text-zinc-200'}`}>
                                                                    {model.name}
                                                                </span>
                                                                <div className="flex items-center gap-2">
                                                                    <button
                                                                        onClick={(e) => {
                                                                            e.stopPropagation();
                                                                            const mObj = providerModels.find(pm => pm.id === model.id);
                                                                            if (mObj) handleTestModel(mObj);
                                                                        }}
                                                                        disabled={testResult?.loading}
                                                                        title="Modell tesztelése egy rövid feladattal"
                                                                        className={`p-1 hover:bg-zinc-200 dark:hover:bg-zinc-700 rounded-full transition-colors ${testResult?.loading && testResult.id === model.id ? 'animate-spin text-indigo-500' : 'text-zinc-500'}`}
                                                                    >
                                                                        <Play className="w-3 h-3" />
                                                                    </button>
                                                                    {model.free && <span className="text-[9px] font-black uppercase bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-400 px-1.5 py-0.5 rounded">Ingyenes</span>}
                                                                </div>
                                                            </div>
                                                            <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-tight">{model.desc}</p>
                                                        </div>
                                                    );
                                                })}
                                                {filteredModels.length === 0 && (
                                                    <div className="col-span-2 p-3 text-sm text-zinc-500 italic bg-zinc-50 dark:bg-zinc-950 rounded-xl border border-zinc-200 dark:border-zinc-800">
                                                        Nincs elérhető ingyenes modell ebben a kategóriában ennél a szolgáltatónál.
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>

                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};
