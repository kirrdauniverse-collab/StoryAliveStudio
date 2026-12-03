import { TOOLTIPS } from './tooltips';
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Bot, Check, Play, ChevronDown, ChevronUp, X, Loader2, Search, Settings, Star, LogIn } from './Icons.tsx';
import { getAvailableModels, testConnection, saveApiKey, fetchProviderModels, refreshAvailableModels, exportAIConfigToFile, importAIConfigFromFile, generateVisionTestImage, generateOCRTestImage, getTestPromptForTask, refreshLocalLLMModels, getProviderSettings, registerModelProvider, CODE_TEST_TASKS, TEXT_TEST_PROMPTS, IMAGE_TEST_PROMPTS, VIDEO_TEST_PROMPTS, AUDIO_TEST_PROMPTS } from '../services/ai/aiBase.ts';
import { puter } from '@heyputer/puter.js';
import { ModelCapability, ProviderSettings } from '../types.ts';
import { Download, Upload } from './Icons.tsx';
import { t as translate } from '../services/i18n';
import { logger } from '../services/loggerService';
import { getThinkingControlSupport } from '../services/ai/thinkingControl';
// TASK-5: Egyéni szolgáltatók (custom OpenAI-kompatibilis végpontok) kezelése.
// A customProviders.ts modul tartalmazza a localStorage olvasást/írást és a
// CRUD segédfüggvényeket (addCustomProvider, removeCustomProvider, stb.).
import {
    getCustomProviders,
    addCustomProvider as addCustomProviderFn,
    removeCustomProvider as removeCustomProviderFn
} from '../services/ai/customProviders.ts';

interface ModelManagerProps {
    selectedModelId: string;
    onSelect: (model: ModelCapability) => void;
    providerSettings: ProviderSettings;
    setProviderSettings: (s: ProviderSettings) => void;
    size?: 'sm' | 'md' | 'lg';
    taskType?: string; // Optional: 'text', 'image', 'video', 'coder', etc.
}

const PROVIDERS = [
    { id: 'google', name: 'Google (Gemini)', url: 'https://aistudio.google.com/' },
    { id: 'openai', name: 'OpenAI', url: 'https://platform.openai.com/' },
    { id: 'deepseek', name: 'DeepSeek', url: 'https://platform.deepseek.com/' },
    { id: 'grok', name: 'xAI Grok', url: 'https://console.x.ai/' },
    { id: 'mistral', name: 'Mistral AI', url: 'https://console.mistral.ai/' },
    { id: 'qwen', name: 'Qwen', url: 'https://dashscope.aliyun.com/' },
    { id: 'glm', name: 'GLM (Zhipu)', url: 'https://open.bigmodel.cn/' },
    { id: 'kimi', name: 'Kimi (Moonshot)', url: 'https://platform.moonshot.cn/' },
    { id: 'ernie', name: 'Ernie (Baidu)', url: 'https://console.bce.baidu.com/' },
    { id: 'together', name: 'Together AI', url: 'https://api.together.xyz/settings/api-keys' },
    { id: 'puter', name: 'Puter.js', url: 'https://puter.com/' },
    { id: 'openrouter', name: 'OpenRouter', url: 'https://openrouter.ai/keys' },
    { id: 'pollinations', name: 'Pollinations.ai', url: 'https://pollinations.ai/' },
    { id: 'huggingface', name: 'HuggingFace', url: 'https://huggingface.co/settings/tokens' },
    // Helyi modellek (Ollama, LM Studio, GPT4All, Bionic) — ingyenes, nem igényel API kulcsot
    { id: 'local', name: '🖥️ Helyi modellek', url: '' },
    // Új szolgáltató hozzáadása (egyéni OpenAI-kompatibilis végpont)
    { id: 'custom-provider', name: '➕ Új szolgáltató', url: '' }
];

// ─── Vizuális teszt képek listája ───────────────────────────────────────────
const VISION_TEST_IMAGES = [
    {
        id: 'canvas',
        name: 'Rajzolt gyümölcstál',
        emoji: '🎨',
        desc: 'Canvas-alapú (offline, biztos működés)',
        url: null, // null = generateVisionTestImage()-t használ
        mime: 'image/png'
    },
    {
        id: 'fruit',
        name: 'Valós gyümölcstál',
        emoji: '🍇',
        desc: 'Fotó: Vegyes gyümölcsök (Wikimedia)',
        url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/6/6d/Good_Food_Display_-_NCI_Visuals_Online.jpg/320px-Good_Food_Display_-_NCI_Visuals_Online.jpg',
        mime: 'image/jpeg'
    },
    {
        id: 'cat',
        name: 'Macska',
        emoji: '🐈',
        desc: 'Fotó: Házimacska (Wikimedia)',
        url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/3/3a/Cat03.jpg/320px-Cat03.jpg',
        mime: 'image/jpeg'
    },
    {
        id: 'sunflower',
        name: 'Napraförgó',
        emoji: '🌻',
        desc: 'Fotó: Virzágos váza (Wikimedia)',
        url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/4/41/Sunflower_from_Silesia2.jpg/240px-Sunflower_from_Silesia2.jpg',
        mime: 'image/jpeg'
    },
    {
        id: 'city',
        name: 'Városrész',
        emoji: '🏙',
        desc: 'Fotó: Times Square, New York (Wikimedia)',
        url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/4/47/New_york_times_square-terabass.jpg/320px-New_york_times_square-terabass.jpg',
        mime: 'image/jpeg'
    },
    {
        id: 'text_ocr',
        name: 'OCR szöveg',
        emoji: '📝',
        desc: 'Canvas: "STORY ALIVE AI" nagy betűs felirat (OCR teszt)',
        url: null, // szöveges Canvas tesztkép
        mime: 'image/png',
        isOCR: true
    },
] as const;

type VisionTestImageId = typeof VISION_TEST_IMAGES[number]['id'];

/** Fetch egy kép URL-t és adja vissza data URL-ként */
const fetchImageAsDataUrl = async (url: string, mime: string): Promise<string> => {
    try {
        const res = await fetch(url, { cache: 'force-cache' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const blob = await res.blob();
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result as string);
            reader.onerror = reject;
            reader.readAsDataURL(blob);
        });
    } catch (e) {
        console.warn('Kép letöltési hiba, Canvas fallback:', e);
        return generateVisionTestImage(); // biztonsági fallback
    }
};



/** HIBA JAVÍTÁS (2026-10-04): Modell ID alapján kikövetkezteti a modell
 * funkcióját (text/image/video/audio/code). Ezt használjuk a kedvencek
 * funkció szerinti szűréséhez. */
const inferTaskFromModelId = (modelId: string): string => {
    const lower = (modelId || '').toLowerCase();
    if (lower.includes('dall-e') || lower.includes('flux') || lower.includes('stable-diffusion') ||
        lower.includes('imagen') || lower.includes('sdxl') || lower.includes('midjourney') ||
        lower.includes('playground') || lower.includes('nanobanana') || lower.includes('ideogram')) return 'image';
    if (lower.includes('tts') || lower.includes('speech') || lower.includes('whisper') ||
        lower.includes('voice') || lower.includes('audio')) return 'audio';
    if (lower.includes('veo') || lower.includes('sora') || lower.includes('video') ||
        lower.includes('kling') || lower.includes('wan')) return 'video';
    if (lower.includes('code') || lower.includes('coder') || lower.includes('codestral') ||
        lower.includes('deepseek-coder') || lower.includes('qwen-coder')) return 'code';
    return 'text';
};

/**
 * HIBA JAVÍTÁS (2026-10-04): Eldönti, hogy egy modell "ingyenes" vagy
 * "megújuló kredit" kategóriába tartozik-e. Ezt a "Csak ingyenes" pipa
 * használja a szűréshez.
 *
 * Az "ingyenes" definíció:
 * 1. `cost === '🆓'` (statikus registry-ből, pl. Google Gemini Flash)
 * 2. Modell ID végződése `:free` (OpenRouter ingyenes modellek,
 *    pl. `meta-llama/llama-3.1-8b-instruct:free`)
 * 3. Provider `pollinations` vagy `puter` (alapból ingyenes szolgáltatók)
 * 4. Helyi LLM modellek (offline futás, ingyenes)
 *
 * A "megújuló kredit" modellek (pl. OpenRouter :free modellek, amik
 * naponta új kvótát kapnak) szintén ide tartoznak.
 */
const isModelFree = (m: ModelCapability): boolean => {
    // 1. Statikus registry-ből jövő 🆓 jelzés
    if (m.cost === '🆓') return true;
    // 2. OpenRouter :free végződés
    const mid = (m.id || '').toLowerCase();
    if (mid.endsWith(':free') || mid.includes('/free') || mid.includes('-free')) return true;
    // 3. Ingyenes szolgáltatók
    if (m.providerId === 'pollinations' || m.providerId === 'puter') return true;
    // 4. Helyi LLM (offline, ingyenes)
    if (m.providerId === 'local') return true;
    // Minden más: fizetős vagy nem ismert
    return false;
};


export const ModelManager: React.FC<ModelManagerProps> = ({ selectedModelId, onSelect, providerSettings, setProviderSettings, taskType }) => {
    const [isOpen, setIsOpen] = useState(false);
    const [googleModels, setGoogleModels] = useState<ModelCapability[]>([]);
    const [activeProvider, setActiveProvider] = useState(() => localStorage.getItem('ai_last_provider') || 'google');

    useEffect(() => {
        localStorage.setItem('ai_last_provider', activeProvider);
    }, [activeProvider]);
    const [expandedModelId, setExpandedModelId] = useState<string | null>(null);
    const [testingModelId, setTestingModelId] = useState<string | null>(null);
    const [testResult, setTestResult] = useState<{ id: string, success: boolean, message: string, imageUrl?: string, videoUrl?: string, audioUrl?: string, code?: string, testPrompt?: string, testTask?: string, codeTask?: string, promptId?: string } | null>(null);
    const [apiKeys, setApiKeys] = useState<Record<string, string>>({});
    const [searchQuery, setSearchQuery] = useState('');
    const [filterTask, setFilterTask] = useState<string | null>(null);
    // HIBA JAVÍTÁS (2026-10-04): Az "ingyenes" szűrő mostantól nem külön
    // fül, hanem egy PIPA (checkbox), ami bármely kategóriára vonatkozik.
    // Alapból AKTÍV — csak az ingyenes vagy megújuló kredit modellek
    // jelennek meg. A felhasználó kikapcsolhatja, ha fizetős modelleket
    // is látni akar.
    const [freeOnly, setFreeOnly] = useState(true);
    const [configuringProvider, setConfiguringProvider] = useState<typeof PROVIDERS[0] | null>(null);
    const [confirmBlacklist, setConfirmBlacklist] = useState<ModelCapability | null>(null);
    const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
    const [tempKey, setTempKey] = useState('');
    // HIBA JAVÍTÁS (2026-10-03): API kulcs megtekintése kapcsoló — a
    // felhasználó látni akarja a megadott kulcsot, hogy ellenőrizni tudja.
    const [showApiKey, setShowApiKey] = useState(false);
    const [showExportMenu, setShowExportMenu] = useState(false);
    const [realModels, setRealModels] = useState<Record<string, ModelCapability[]>>({});
    const [isLoadingModels, setIsLoadingModels] = useState(false);
    const [modelSettings, setModelSettings] = useState<Record<string, { favorite?: boolean, note?: string, blacklisted?: boolean, isFallback?: boolean, isDefault?: boolean, disableThinking?: boolean, lastTestResult?: { success: boolean, message: string, imageUrl?: string, videoUrl?: string, audioUrl?: string, code?: string, testPrompt?: string, testTask?: string, codeTask?: string, promptId?: string, timestamp: number } }>>({});
    const [testTypeOverride, setTestTypeOverride] = useState<Record<string, string>>({});
    // HIBA JAVÍTÁS (2026-10-22): Kódolás teszt játék választó.
    const [codeTaskOverride, setCodeTaskOverride] = useState<Record<string, string>>({});
    // HIBA JAVÍTÁS (2026-10-22): Minden teszt típushoz több választási lehetőség.
    const [promptIdOverride, setPromptIdOverride] = useState<Record<string, string>>({});
    const [selectedVisionImageId, setSelectedVisionImageId] = useState<VisionTestImageId>('canvas');
    const [visionImagePreviews, setVisionImagePreviews] = useState<Record<string, string>>({});

    // ── TASK-5: Egyéni szolgáltató (Custom Provider) UI állapot ────────────
    // A `addingCustomProvider` flag vezérli az "Új szolgáltató hozzáadása"
    // modal megjelenítését. A modalban a felhasználó megadja a nevet,
    // baseUrl-t, API kulcsot (opcionális) és a modellek listáját.
    // A `customProvidersVersion` egy számláló, ami akkor növekszik, amikor
    // a felhasználó hozzáad / töröl egy custom providert — így a React
    // újra-rendereli a PROVIDERS listát és a modell listát is, ami
    // érzékeli a localStorage-ban történt változást (a PROVIDERS most már
    // dinamikusan tartalmazza a custom provider-eket is).
    const [addingCustomProvider, setAddingCustomProvider] = useState(false);
    const [customProvidersVersion, setCustomProvidersVersion] = useState(0);
    // Modal űrlap mezői — csak a modal megnyitásakor élnek.
    const [newProviderName, setNewProviderName] = useState('');
    const [newProviderBaseUrl, setNewProviderBaseUrl] = useState('');
    const [newProviderApiKey, setNewProviderApiKey] = useState('');
    const [newProviderModels, setNewProviderModels] = useState('');
    const [newProviderError, setNewProviderError] = useState<string | null>(null);

    useEffect(() => {
    const saved = localStorage.getItem('ai_model_settings');
    if (saved) setModelSettings(JSON.parse(saved));
}, []);

// Persist selected model and provider settings
useEffect(() => {
    if (selectedModelId) {
        localStorage.setItem('selected_model_id', selectedModelId);
    }
    if (providerSettings) {
        localStorage.setItem('provider_settings', JSON.stringify(providerSettings));
    }
}, [selectedModelId, providerSettings]);

    const saveModelSetting = (modelId: string, setting: any, providerId?: string) => {
        const pId = providerId || activeProvider;
        const key = `${pId}:${modelId}`;
        const newSettings = { ...modelSettings, [key]: { ...modelSettings[key], ...setting } };
        setModelSettings(newSettings);
        localStorage.setItem('ai_model_settings', JSON.stringify(newSettings));
        
        // KRITIKUS: Frissítsük a globális model paramétereket is az aiBase számára
        if (setting.chunkSize || setting.concurrency || setting.maxTokens || setting.delay) {
            logger.debug(`Modell paraméterek frissítve: ${modelId}`, "ModelManager");
        }
    };

    const getModelsForProvider = (providerId: string, allAvailableModels: ModelCapability[]): ModelCapability[] => {
        // Helyi modellek (Ollama, LM Studio, GPT4All, Bionic)
        if (providerId === 'local') {
            const localModels = allAvailableModels.filter(m => m.providerId === 'local');
            if (localModels.length > 0) return localModels;
            return [
                { id: 'local-not-connected', displayName: 'Nem elérhető', description: 'A helyi modell szerver nem fut. Indítsd el a Bionic/Ollama szervert és kapcsold be a Beállítások "Helyi modellek" szekciójában.', isPro: false, isThinking: false, isFast: false, isImagen: false, isVeo: false, isTTS: false, contextWindow: 0, usageSnippet: '', bestFor: 'Helyi modell', type: '🖥️', cost: '🆓', testTask: 'text', providerId: 'local' }
            ];
        }
        // TASK-5: Egyéni szolgáltatók (custom-provider) placeholder ág.
        // Ez akkor aktív, amikor a felhasználó a "➕ Új szolgáltató" placeholder
        // bejegyzésre kattint a sidebar-ban. Két eset:
        //   (1) Nincs egyetlen custom provider sem — visszaadjuk a
        //       `custom-add-new` kártyát, amire kattintva a modal megnyílik.
        //   (2) Vannak custom provider-ek — visszaadjuk az ÖSSZES custom
        //       provider modelljeit egyesített listaként, hogy a felhasználó
        //       itt is lássa őket. Ezen felül a "Kezelés" UI panel is meg
        //       jelenik a jobb oldali oszlop tetején (az effectiveModels
        //       felett), ahol a custom provider-eket lehet törölni / hozzáadni.
        if (providerId === 'custom-provider') {
            const customProviders = getCustomProviders();
            if (customProviders.length === 0) {
                // Üres állapot — csak a "hozzáadás" kártyát mutatjuk.
                return [
                    { id: 'custom-add-new', displayName: 'Új szolgáltató hozzáadása', description: 'Kattints ide egy új OpenAI-kompatibilis szolgáltató hozzáadásához (URL + modell ID + API kulcs).', isPro: false, isThinking: false, isFast: false, isImagen: false, isVeo: false, isTTS: false, contextWindow: 0, usageSnippet: '', bestFor: 'Egyéni szolgáltató', type: '➕', cost: '🆓', testTask: 'text', providerId: 'custom-provider' }
                ];
            }
            // Vannak custom provider-ek — visszaadjuk az összes modelljüket
            // egyesítve. A providerId-t minden modellnél a SAJÁT customProvider
            // id-jára állítjuk (nem 'custom-provider'-re), hogy az onSelect
            // hívás a megfelelő custom providerhez rendelje a modellt, és
            // a getRawApiKey / getCustomProviderBaseUrl jól működjön.
            const allCustomModels: ModelCapability[] = [];
            for (const cp of customProviders) {
                for (const modelId of cp.models) {
                    if (!modelId || typeof modelId !== 'string') continue;
                    allCustomModels.push({
                        id: modelId,
                        displayName: modelId,
                        description: `${cp.name} egyéni modell`,
                        isPro: false,
                        isThinking: false,
                        isFast: true,
                        isImagen: false,
                        isVeo: false,
                        isTTS: false,
                        contextWindow: 0,
                        usageSnippet: '',
                        bestFor: 'Egyéni',
                        type: '📝',
                        cost: '🔑',
                        testTask: 'text',
                        providerId: cp.id
                    });
                }
            }
            return allCustomModels;
        }

        // TASK-5: Egy specifikus custom provider (custom-<id>) esetén a
        // getAvailableModels már regisztrálja a modelleket a megfelelő
        // providerId-val, így a `filtered` ág lent automatikusan megtalálja
        // őket. Nincs szükség külön ágra — a standard logika kezeli.

        const filtered = allAvailableModels.filter(m => m.providerId === providerId);
        if (filtered.length > 0) return filtered;

        return [
            { id: `${providerId}-default`, displayName: `${providerId} Default`, description: translate('models.title'), isPro: false, isThinking: false, isFast: true, isImagen: false, isVeo: false, isTTS: false, contextWindow: 8000, usageSnippet: '', bestFor: translate('common.preview'), type: '📝', cost: '🆓', testTask: 'text', providerId: providerId }
        ];
    };

    const hasKey = (pId: string) => {
        // A 'local', 'custom-provider' placeholder és a tényleges custom-<id>
        // provider-ek nem igényelnek API kulcsot a sidebar megjelenítéséhez
        // (a customProvider baseUrl + apiKey-ját a localStorage.custom_providers
        // tömb tárolja, nem a hagyományos api_key_<id> mechanizmus).
        if (pId === 'pollinations' || pId === 'puter' || pId === 'local' ||
            pId === 'custom-provider' || pId.startsWith('custom-')) return true;
        return !!apiKeys[pId];
    };

    useEffect(() => {
        // Frissítsük a meglévőkkel azonnal
        setGoogleModels(getAvailableModels());

        const loadGoogleModels = async () => {
            setIsLoadingModels(true);
            await refreshAvailableModels(true);
            // Helyi modellek frissítése is, hogy a Modell Menedzser lássa őket
            try {
                const settings = getProviderSettings();
                if (settings.localLLMEnabled) {
                    const localType = settings.localLLMType || 'lmstudio';
                    const localUrl = settings.localLLMUrl || '';
                    await refreshLocalLLMModels({ type: localType as any, url: localUrl });
                    logger.info('[ModelManager] Helyi modellek frissítve a Modell Menedzser megnyitásakor', 'ModelManager');
                }
            } catch (e: any) {
                logger.warn(`[ModelManager] Helyi modellek frissítése sikertelen: ${e?.message}`, 'ModelManager');
            }
            setGoogleModels(getAvailableModels());
            setIsLoadingModels(false);
        };

        if (isOpen) {
            loadGoogleModels();
        }

        const keys: Record<string, string> = {};
        PROVIDERS.forEach(p => {
            const key = localStorage.getItem(`api_key_${p.id}`);
            if (key) keys[p.id] = key;
        });
        setApiKeys(keys);

        // Ha van taskType, és még nincs kiválasztva semmi, töltsük be az utolsót
        if (taskType && selectedModelId === 'auto') {
            const lastModel = localStorage.getItem(`last_model_${taskType}`);
            if (lastModel) {
                // Megpróbáljuk megkeresni ezt a modellt a listákban
                const all = getAvailableModels();
                const found = all.find(m => m.id === lastModel);
                if (found) {
                    onSelect(found);
                }
            }
        }
    }, [isOpen, taskType]);

    const fetchedKeysRef = useRef<Record<string, string>>({});

    useEffect(() => {
        const loadAllModels = async () => {
            setIsLoadingModels(true);
            const newRealModels = { ...realModels };
            let updated = false;

            for (const p of PROVIDERS) {
                if (p.id !== 'google') {
                    const currentKey = apiKeys[p.id] || '';
                    // HIBA #4 javítás: az OpenRouter és Pollinations publikus
                    // modell listával rendelkezik (nem igényel kulcsot a LISTÁZÁSHOZ,
                    // csak a HASZNÁLATHOZ). A Puter SDK-n keresztül dolgozik.
                    // A HuggingFace és a többi szolgáltatóhoz KÖTELEZŐ a kulcs.
                    const isKeylessList = p.id === 'openrouter' || p.id === 'pollinations' || p.id === 'puter';
                    const hasKeyOrKeyless = !!currentKey || isKeylessList;
                    const needsFetch = hasKeyOrKeyless && (!newRealModels[p.id] || fetchedKeysRef.current[p.id] !== currentKey);

                    if (needsFetch) {
                        try {
                            const fetched = await fetchProviderModels(p.id);
                            if (fetched && fetched.length > 0) {
                                newRealModels[p.id] = fetched;
                                fetchedKeysRef.current[p.id] = currentKey;
                                updated = true;
                            }
                        } catch (e) {
                            console.warn(`[ModelManager] Modell lista lekérése sikertelen (${p.id}):`, e);
                        }
                    }
                }
            }

            if (updated) {
                setRealModels(newRealModels);
            }
            setIsLoadingModels(false);
        };

        if (isOpen) {
            loadAllModels();
        }
    }, [apiKeys, isOpen]);

    const handleTest = async (e: React.MouseEvent, model: ModelCapability) => {
        e.stopPropagation();
        e.preventDefault();
        setTestingModelId(model.id);
        setTestResult(null);

        // Vision/OCR teszt: felhasználó által választott kép lekérése
        const effectiveTask = (testTypeOverride ?? {})[model.id] || model.testTask || 'text';
        // HIBA JAVÍTÁS (2026-10-22): Kódolás teszt játék választó.
        const effectiveCodeTask = (codeTaskOverride ?? {})[model.id] || 'galaga';
        // HIBA JAVÍTÁS (2026-10-22): Minden teszt típushoz több választási lehetőség.
        const effectivePromptId = (promptIdOverride ?? {})[model.id];
        let customImageDataUrl: string | undefined;
        if (effectiveTask === 'vision' || effectiveTask === 'ocr') {
            const selectedImg = VISION_TEST_IMAGES.find(img => img.id === selectedVisionImageId);
            if (selectedImg?.id === 'text_ocr') {
                customImageDataUrl = generateOCRTestImage();
            } else if (selectedImg?.url) {
                customImageDataUrl = visionImagePreviews[selectedImg.id] || await fetchImageAsDataUrl(selectedImg.url, selectedImg.mime);
                // gyorsítótárba mentés
                setVisionImagePreviews(prev => ({ ...prev, [selectedImg.id]: customImageDataUrl! }));
            } else {
                customImageDataUrl = generateVisionTestImage(); // canvas fallback
            }
        }

        // HIBA #1/#4 javítás: A testTask-ot átadjuk a testConnection-nek.
        // HIBA JAVÍTÁS (2026-10-22): A codeTask és promptId-ot is átadjuk.
        // HIBA JAVÍTÁS (2026-11-01, PROVIDER REGISZTRÁCIÓ): A tesztelt modell →
        // provider összerendelést AZONNALIUL regisztráljuk, hogy a szerkesztő
        // AI (getAIEditSuggestions) is pontosan tudja, melyik providerhez
        // tartozik. Ez megelőzi a "teszten működik, de munkát nem végez" hibát
        // (ismeretlen provider → /undefined/chat/completions 404).
        if (model.providerId) {
            registerModelProvider(model.id, model.providerId);
        }
        const result = await testConnection(
            model.providerId || activeProvider,
            model.id,
            { customImageDataUrl, testTask: effectiveTask, codeTask: effectiveCodeTask, promptId: effectivePromptId }
        );
        // HIBA JAVÍTÁS (2026-10-03): A tesztpromptot megjelenítjük az eredmény panelen.
        // HIBA JAVÍTÁS (2026-10-22): A codeTask és promptId-ot is átadjuk a getTestPromptForTask-nak.
        const usedTestPrompt = getTestPromptForTask(effectiveTask as any, effectiveCodeTask, effectivePromptId);
        const testResultData = {
            id: model.id,
            success: result.success,
            message: result.message,
            imageUrl: result.imageUrl || (customImageDataUrl && (effectiveTask === 'vision' || effectiveTask === 'ocr') ? customImageDataUrl : undefined),
            videoUrl: result.videoUrl,
            audioUrl: result.audioUrl,
            code: result.code,
            testPrompt: usedTestPrompt,
            testTask: effectiveTask,
            codeTask: effectiveCodeTask,
            promptId: effectivePromptId
        };
        setTestResult(testResultData);

        // HIBA #5 javítás: Teszt eredmény perzisztálása a modelSettings-be.
        saveModelSetting(model.id, {
            lastTestResult: {
                success: testResultData.success,
                message: testResultData.message,
                imageUrl: testResultData.imageUrl,
                videoUrl: testResultData.videoUrl,
                audioUrl: testResultData.audioUrl,
                code: testResultData.code,
                testPrompt: usedTestPrompt,
                testTask: effectiveTask,
                codeTask: effectiveCodeTask,
                promptId: effectivePromptId,
                timestamp: Date.now()
            }
        }, model.providerId);

        setTestingModelId(null);
    };

    // JAVÍTÁS (2026-11-01, Pollinations modell nem marad meg): A realModels[activeProvider]
    // || getModelsForProvider short-circuit miatt, ha realModels truthy (de nem tartalmazza
    // a statikus modelleket), a statikus modellek eltűnnek. MOST: egyesítjük a dinamikus
    // és statikus listát (deduplikálással ID alapján), így mindkét forrás modelljei meg-
    // jelennek. Ez biztosítja, hogy a statikus Pollinations modellek (openai, mistral, llama)
    // is láthatók legyenek a jobb oldali panelen.
    const _dynamicModels = realModels[activeProvider];
    const _staticModels = getModelsForProvider(activeProvider, getAvailableModels());
    const models = (() => {
        if (!_dynamicModels || _dynamicModels.length === 0) return _staticModels;
        // Deduplikálás ID alapján — a statikus modellek előnyben (ha ütközés van).
        const seen = new Set<string>();
        const merged: ModelCapability[] = [];
        for (const m of _staticModels) {
            if (!seen.has(m.id)) { seen.add(m.id); merged.push(m); }
        }
        for (const m of _dynamicModels) {
            if (!seen.has(m.id)) { seen.add(m.id); merged.push(m); }
        }
        return merged;
    })()
        .map(m => ({ ...m, ...modelSettings[`${activeProvider}:${m.id}`] }))
        .filter(m => !m.blacklisted)
        .sort((a, b) => (b.favorite ? 1 : 0) - (a.favorite ? 1 : 0));

    // HIBA JAVÍTÁS (2026-10-03): "⭐ Kedvencek" virtuális tab.
    // A felhasználó panasza szerint a kedvencek "eltűnnek" amikor másik
    // provider-re vált, vagy másik picker-ben keresi őket. Ez azért
    // történt, mert a kedvencek provider-specifikusak (az `activeProvider`
    // kulcs alapján tárolódnak a modelSettings-ben), és a felhasználó
    // nem tudta átlátni, hogy melyik provider-nél melyik modellt
    // jelölte kedvencként.
    //
    // MEGOLDÁS: egy virtuális "_favorites_" provider, ami az ÖSSZES
    // provider-től összegyűjti a kedvenc modelleket, és egy helyen
    // mutatja meg. A kedvenceket funkció szerint szűrjük: ha taskType='text',
    // csak a text kedvenceket mutatjuk; ha 'image', csak image kedvenceket;
    // stb. — így a felhasználó kérése ("amit videóként kedveltem, csak
    // videogenerátorok között jelenjen meg") teljesül.
    const FAVORITES_VIRTUAL_ID = '_favorites_';
    const allFavoriteModels: ModelCapability[] = (() => {
        const result: ModelCapability[] = [];
        const seen = new Set<string>();
        // Végigmegyünk minden provider modelSettings bejegyzésén.
        for (const [key, setting] of Object.entries(modelSettings)) {
            if (!setting?.favorite) continue;
            // A kulcs formátuma: providerId:modelId
            const [providerId, ...modelIdParts] = key.split(':');
            const modelId = modelIdParts.join(':'); // modelId-ben is lehet ':'
            if (!providerId || !modelId) continue;
            if (seen.has(modelId)) continue;
            seen.add(modelId);

            // Megkeressük a modell metaadatait az összes ismert modellből.
            // Először a realModels-ből (ha már be volt töltve), különben
            // a getAvailableModels() globális listából.
            let model: ModelCapability | undefined;
            if (realModels[providerId]) {
                model = realModels[providerId].find(m => m.id === modelId);
            }
            if (!model) {
                const all = getAvailableModels();
                model = all.find(m => m.id === modelId && m.providerId === providerId);
            }
            if (model) {
                result.push({ ...model, ...setting });
            }
        }
        return result;
    })();

    // HIBA JAVÍTÁS (2026-10-03, MÁSODIK KÖR): A felhasználó panasza szerint
    // "bármely szolgáltatót választok, akkor is az összes kedvencet előre hozza
    // más szolgáltatótól is! Tehát például ha a google modellek közt böngészek,
    // akkor ne mutassa más a mistral kedvenceket, csak a google kedvenceket!"
    //
    // MEGOLDÁS: csak az AKTÍV SZOLGÁLTATÓ kedvenceit mutatjuk a lista elején.
    // A korábbi megoldás túl széles volt — minden kedvencet behúzott minden
    // szolgáltató listájába. Mostantól ha a Google tab-on vagyunk, csak a
    // Google kedvenceit látjuk; ha a Mistral tab-on, csak a Mistral kedvenceit.
    //
    // A "⭐ Kedvencek" virtuális tab továbbra is az ÖSSZES kedvencet mutatja
    // (függetlenül a szolgáltatótól) — ez az egyetlen hely, ahol minden
    // kedvenc látható együtt.
    //
    // A funkció szerinti szűrés is megmarad: ha taskType='text', csak a text
    // kedvenceket mutatjuk; ha 'image', csak image kedvenceket; stb.
    const favoriteModelsForCurrentTask: ModelCapability[] = (() => {
        if (activeProvider === FAVORITES_VIRTUAL_ID) return []; // már a kedvencek tab-on vagyunk
        if (allFavoriteModels.length === 0) return [];
        // HIBA JAVÍTÁS (2026-10-03, MÁSODIK KÖR): CSAK az aktív provider
        // kedvenceit mutatjuk — nem az összesét.
        const providerFavorites = allFavoriteModels.filter(m => m.providerId === activeProvider);
        if (providerFavorites.length === 0) return [];
        // Szűrjük a kedvenceket a taskType alapján.
        // Ha nincs taskType megadva, vagy fallback, minden kedvencet mutatunk
        // (de csak az aktív provider-től).
        if (!taskType || taskType === 'fallback') {
            return providerFavorites;
        }
        // Egyébként a taskType alapján szűrünk.
        // A modell testTask mezője alapján, vagy az ID alapján (ha nincs testTask).
        return providerFavorites.filter(m => {
            const modelTask = m.testTask || inferTaskFromModelId(m.id);
            return modelTask === taskType;
        });
    })();

    // Ha a "⭐ Kedvencek" virtuális tab aktív, a models listát felülírjuk
    // a kedvencekkel (funkció szerint szűrve).
    // KÜLÖN BEN: ha nem a kedvencek tab-on vagyunk, a kedvenceket elé
    // fűzzük a normál modell listának — de csak azokat, amik MÉG NINCSek
    // benne (duplikáció elkerülése).
    const effectiveModels: ModelCapability[] = (() => {
        if (activeProvider === FAVORITES_VIRTUAL_ID) {
            return allFavoriteModels;
        }
        // Normál provider tab — a kedvenceket elé fűzzük.
        const favoriteIds = new Set(favoriteModelsForCurrentTask.map(m => m.id));
        // A normál listából kiveszzük a kedvenceket (hogy ne legyen duplikáció),
        // majd a kedvencek listáját elé tesszük.
        const normalFiltered = models.filter(m => !favoriteIds.has(m.id));
        return [...favoriteModelsForCurrentTask, ...normalFiltered];
    })();


    // To find the currently selected model across all providers to display on the button
    // JAVÍTÁS (2026-11-01, Pollinations modell nem marad meg): A realModels[provider.id]
    // lehet, hogy NEM tartalmazza a kiválasztott modellt (pl. Pollinations dinamikus lista
    // nem tartalmazza a statikus 'openai' ID-t). Korábban a `||` short-circuit miatt a
    // getModelsForProvider nem futott le, ha realModels truthy volt. MOST: először
    // realModels-ben keresünk, HA nem találjuk, getModelsForProvider-ben is keresünk
    // (ami a statikus + dinamikus listát egyesíti a getAvailableModels-on keresztül).

    // TASK-5: A `allProviders` a statikus PROVIDERS lista + dinamikusan betöltött
    // custom provider-ek egyesített listája. A customProvider-ek mindegyike
    // saját bejegyzésként jelenik meg a bal oldali sidebar-ban ("🔧 Név"),
    // így a felhasználó közvetlenül rá tud kattintani, hogy a modellek listáját lássa.
    // A `customProvidersVersion` state függőségben van, tehát ha hozzáadunk/törlünk
    // egy custom providert, a useMemo újra lefut és frissíti a listát.
    const allProviders = useMemo(() => {
        const customs = getCustomProviders();
        // A custom provider-eket a statikus PROVIDERS UTÁN fűzzük hozzá,
        // megegyező { id, name, url } struktúrával, hogy a meglévő UI renderelés
        // (activeProvider összehasonlítás, hasKey, stb.) változatlanul működjön.
        const customEntries = customs.map(cp => ({
            id: cp.id,
            name: `🔧 ${cp.name}`,
            url: ''
        }));
        return [...PROVIDERS, ...customEntries];
        // A customProvidersVersion-et kifejezetten a függőségbe tesszük, hogy
        // amikor a felhasználó hozzáad/töröl egy custom providert, a lista frissüljön.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [customProvidersVersion]);

    let selectedModel: ModelCapability | undefined;
    for (const provider of allProviders) {
        const dynamicModels = realModels[provider.id];
        const staticModels = getModelsForProvider(provider.id, getAvailableModels());
        // Először a dinamikus listában keresünk, HA nem találjuk, a statikus+egyesített
        // listában keresünk. Ez biztosítja, hogy a statikus Pollinations modellek (openai,
        // mistral, llama) is megtalálhatók legyenek, ha a dinamikus lista nem tartalmazza őket.
        const found = (dynamicModels && dynamicModels.find(m => m.id === selectedModelId))
            || staticModels.find(m => m.id === selectedModelId);
        if (found) {
            selectedModel = found;
            break;
        }
    }
    if (!selectedModel && googleModels.length > 0) {
        selectedModel = googleModels[0];
    }

    return (
        <div className="relative inline-block text-left">
            <button
                type="button"
                onClick={(e) => { e.preventDefault(); setIsOpen(!isOpen); }}
                className="flex items-center gap-2 px-3 py-1.5 bg-indigo-50 dark:bg-indigo-900/20 text-indigo-700 dark:text-indigo-300 rounded-lg hover:bg-indigo-100 dark:hover:bg-indigo-900/40 transition-colors border border-indigo-200 dark:border-indigo-800"
                title={translate('models.title')}
            >
                <Bot className="w-5 h-5" />
                <span className="text-sm font-bold truncate max-w-[150px]">
                    {selectedModel?.displayName || translate('models.title')}
                </span>
                <span className="text-xs">{selectedModel?.type} {selectedModel?.cost}</span>
            </button>

            {isOpen && (
                <div className="fixed inset-0 z-[999999] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
                    <div className="bg-[var(--ui-bg)] rounded-2xl shadow-2xl w-full max-w-3xl max-h-[85vh] flex flex-col overflow-hidden border border-[var(--ui-border)] animate-fade-in">
                        <div className="flex items-center justify-between p-4 border-b border-[var(--ui-border)] bg-slate-50 dark:bg-slate-950">
                            <div className="flex items-center gap-3">
                                <div className="w-10 h-10 bg-indigo-600 rounded-xl flex items-center justify-center text-white shadow-lg shadow-indigo-600/20">
                                    <Bot className="w-6 h-6" />
                                </div>
                                <div>
                                    <h2 className="text-xl font-black text-[var(--text-color)]">{translate('models.title')}</h2>
                                    <div className="flex items-center gap-2">
                                        <p className="text-xs text-slate-500 dark:text-slate-400">
                                            {selectedModel ? `${translate('common.selected')}: ${selectedModel.displayName}` : translate('models.subtitle')}
                                        </p>
                                        {selectedModel?.bestFor && (
                                            <span className="px-2 py-0.5 bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 rounded-full text-[10px] font-black uppercase tracking-tighter">
                                                {selectedModel.bestFor}
                                            </span>
                                        )}
                                    </div>
                                </div>
                            </div>
                            <button type="button" onClick={(e) => { e.preventDefault(); setIsOpen(false); }} className="p-2 hover:bg-slate-200 dark:hover:bg-slate-800 rounded-full transition-colors">
                                <X className="w-5 h-5 text-slate-500" />
                            </button>
                        </div>

                        <div className="flex-1 flex overflow-hidden">
                            {/* Left Column: Provider List */}
                            <div className="w-1/3 border-r border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 overflow-y-auto p-2">

                                {activeProvider === 'puter' && (
                                    <>
                                        {/* HIBA #4 javítás: Ellenőrizzük, hogy a puter.ai SDK elérhető-e.
                                            Ha nem, mutatunk egy figyelmeztetést + útmutatót a script betöltéséhez. */}
                                        {typeof puter === 'undefined' || typeof (puter as any)?.ai === 'undefined' ? (
                                            <div className="w-full mb-3 px-3 py-2 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-xl text-[10px] text-amber-700 dark:text-amber-300">
                                                ⚠️ A Puter.js SDK nem érhető el. Töltsd újra az oldalt, vagy ellenőrizd, hogy a Puter.js script be van-e töltve.
                                            </div>
                                        ) : (
                                            <button
                                                onClick={async () => {
                                                    try {
                                                        // HIBA #4 javítás: puter.auth.signIn() hívás —
                                                        // OAuth/session alapú bejelentkezés a Puter.js-szel.
                                                        await (puter as any).auth.signIn();
                                                        // Sikeres bejelentkezés után frissítjük a modell listát.
                                                        const fetched = await fetchProviderModels('puter');
                                                        if (fetched && fetched.length > 0) {
                                                            setRealModels(prev => ({ ...prev, puter: fetched }));
                                                        }
                                                        alert(translate('toast.success'));
                                                    } catch (e: any) {
                                                        console.error('[Puter] Bejelentkezési hiba:', e);
                                                        const msg = e?.message || String(e);
                                                        alert(`Puter bejelentkezés sikertelen: ${msg}`);
                                                    }
                                                }}
                                                className="w-full mb-3 px-4 py-2 bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 rounded-xl text-xs font-black flex items-center justify-center gap-2 border border-indigo-200 dark:border-indigo-800 animate-pulse"
                                            >
                                                <LogIn className="w-4 h-4" /> {translate('common.start')}: PUTER
                                            </button>
                                        )}
                                    </>
                                )}
                                {/* HIBA JAVÍTÁS (2026-10-03): "⭐ Kedvencek" virtuális tab.
                                    Csak akkor jelenik meg, ha van legalább egy kedvenc
                                    modell. Kattintáskor az activeProvider = '_favorites_'
                                    lesz, és a effectiveModels listát a kedvencek adják. */}
                                {allFavoriteModels.length > 0 && (
                                    <div
                                        onClick={(e) => {
                                            e.preventDefault();
                                            setActiveProvider(FAVORITES_VIRTUAL_ID);
                                            setTestResult(null);
                                            setExpandedModelId(null);
                                        }}
                                        className={`w-full text-left px-4 py-3 rounded-xl text-sm font-bold transition-all mb-1 flex items-center justify-between cursor-pointer ${
                                            activeProvider === FAVORITES_VIRTUAL_ID
                                                ? 'bg-yellow-500 text-white shadow-md'
                                                : 'bg-[var(--ui-bg)] text-[var(--text-color)] opacity-90 border border-yellow-300/50 hover:bg-yellow-50 dark:hover:bg-yellow-900/20'
                                        }`}
                                        title={translate('models.favorites.tooltip') || 'Az összes kedvenc modell egy helyen, funkció szerint szűrve'}
                                    >
                                        <div className="flex flex-col">
                                            <span>⭐ {translate('models.favorites') || 'Kedvencek'}</span>
                                            <span className={`text-[9px] uppercase tracking-wider mt-0.5 ${activeProvider === FAVORITES_VIRTUAL_ID ? 'text-yellow-100' : 'text-yellow-600 dark:text-yellow-400'}`}>
                                                {allFavoriteModels.length} modell
                                            </span>
                                        </div>
                                        <Star className="w-4 h-4 fill-current" />
                                    </div>
                                )}
                                {/* TASK-5: A PROVIDERS.map helyett allProviders.map — így
                                    a dinamikusan hozzáadott custom provider-ek is megjelennek
                                    a sidebar-ban ("🔧 Név" formátumban). A custom provider-ek
                                    API kulcsát a localStorage.custom_providers tömb tárolja,
                                    így a hasKey() függvény true-t ad vissza (a customProvider
                                    ágban a hasKey true-t ad, lásd fentebb). */}
                                {allProviders.map(provider => {
                                    const keyExists = hasKey(provider.id);
                                    // A custom-provider placeholder + a tényleges custom
                                    // provider-ek (custom-<id>) nem igényelnek API kulcsot
                                    // a sidebar megjelenítéséhez (a customProvider baseUrl-jét
                                    // és apiKey-ját a custom_providers localStorage tárolja).
                                    const isCustomLike = provider.id === 'custom-provider' || provider.id.startsWith('custom-');
                                    const needsKeyButMissing = !isCustomLike &&
                                        provider.id !== 'pollinations' && provider.id !== 'google' && provider.id !== 'puter' && !keyExists;

                                    return (
                                        <div
                                            key={provider.id}
                                            onClick={(e) => {
                                                e.preventDefault();
                                                setActiveProvider(provider.id);
                                                setTestResult(null);
                                                setExpandedModelId(null);
                                                // USER REQUEST: Mentsük el a kiválasztott szolgáltatót is a globális beállításokba
                                                const currentSettings = JSON.parse(localStorage.getItem('provider_settings') || '{}');
                                                localStorage.setItem('provider_settings', JSON.stringify({
                                                    ...currentSettings,
                                                    globalAIProvider: provider.id
                                                }));
                                            }}
                                            className={`w-full text-left px-4 py-3 rounded-xl text-sm font-bold transition-all mb-1 flex items-center justify-between cursor-pointer ${activeProvider === provider.id
                                                ? 'bg-indigo-600 text-white shadow-md'
                                                : 'bg-[var(--ui-bg)] text-[var(--text-color)] opacity-70 border border-[var(--ui-border)] hover:opacity-100 hover:bg-slate-50 dark:hover:bg-slate-800'
                                                }`}
                                        >
                                            <div className="flex flex-col">
                                                <span className={`${needsKeyButMissing && activeProvider !== provider.id ? 'text-red-500 dark:text-red-400' : ''}`}>
                                                    {provider.name}
                                                </span>
                                                {needsKeyButMissing && (
                                                    <span className={`text-[9px] uppercase tracking-wider mt-0.5 ${activeProvider === provider.id ? 'text-indigo-200' : 'text-red-500'}`}>
                                                        {translate('common.required')}: API
                                                    </span>
                                                )}
                                            </div>
                                            <div className="flex items-center gap-2">
                                                {keyExists ? <Check className="w-4 h-4 text-emerald-400" /> : <div className="w-2 h-2 rounded-full bg-red-500" />}
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        e.preventDefault();
                                                        // TASK-5: Ha a kattintott provider egy custom-<id> vagy
                                                        // a `custom-provider` placeholder, akkor NEM az API kulcs
                                                        // modal-t nyitjuk (az API kulcs a localStorage.custom_providers
                                                        // tömbben van), hanem az egyéni szolgáltatók kezelő
                                                        // paneljére ugrunk és megnyitjuk a hozzáadás modal-t,
                                                        // ha a placeholder-re kattintottak.
                                                        if (provider.id === 'custom-provider') {
                                                            setActiveProvider('custom-provider');
                                                            setTestResult(null);
                                                            setExpandedModelId(null);
                                                            // Modal megnyitása egy új egyéni szolgáltatóhoz.
                                                            setNewProviderName('');
                                                            setNewProviderBaseUrl('');
                                                            setNewProviderApiKey('');
                                                            setNewProviderModels('');
                                                            setNewProviderError(null);
                                                            setAddingCustomProvider(true);
                                                            return;
                                                        }
                                                        if (provider.id.startsWith('custom-')) {
                                                            // Egy specifikus custom provider-re kattintva a
                                                            // gear ikon nem nyit API kulcs modal-t — csak
                                                            // kattintsunk a manage panel-re (a jobb oldalon
                                                            // megjelenik a listából, és onnan lehet törölni).
                                                            setActiveProvider('custom-provider');
                                                            setTestResult(null);
                                                            setExpandedModelId(null);
                                                            return;
                                                        }
                                                        setConfiguringProvider(provider);
                                                        setTempKey(apiKeys[provider.id] || '');
                                                        // HIBA JAVÍTÁS (2026-10-03): Modal megnyitásakor
                                                        // alapértelmezetten rejtett kulcs.
                                                        setShowApiKey(false);
                                                    }}
                                                    className="p-1 hover:bg-indigo-500/20 rounded-full"
                                                >
                                                    <Settings className="w-4 h-4" />
                                                </button>
                                            </div>
                                        </div>
                                    );
                                })}

                                <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
                                    {/* Exportálás — 4 opció a felhasználó számára */}
                                    <div className="relative">
                                        <button
                                            onClick={() => setShowExportMenu(!showExportMenu)}
                                            className="w-full flex items-center justify-center gap-1.5 px-2 py-2 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 rounded-lg text-[10px] font-black hover:bg-indigo-600 hover:text-white transition-all shadow-sm"
                                        >
                                            <Download className="w-3 h-3" /> Mentés (Exportálás) ▾
                                        </button>
                                        {showExportMenu && (
                                            <div className="absolute bottom-full left-0 right-0 mb-1 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg shadow-xl z-50 overflow-hidden">
                                                <button
                                                    onClick={async () => { await exportAIConfigToFile({ includeApiKeys: true, includeAllSettings: true, includeProjectContent: true }); setShowExportMenu(false); }}
                                                    className="w-full text-left px-3 py-2 text-[10px] font-bold hover:bg-indigo-50 dark:hover:bg-slate-700 transition-colors border-b border-slate-100 dark:border-slate-700"
                                                >
                                                    🔴 Teljes mentés (API kulcsok + beállítások + kedvencek + megjegyzések + tartalom)
                                                </button>
                                                <button
                                                    onClick={async () => { await exportAIConfigToFile({ includeApiKeys: true, includeAllSettings: true }); setShowExportMenu(false); }}
                                                    className="w-full text-left px-3 py-2 text-[10px] font-bold hover:bg-indigo-50 dark:hover:bg-slate-700 transition-colors border-b border-slate-100 dark:border-slate-700"
                                                >
                                                    🟠 Minden beállítás (API kulcsok + kedvencek + megjegyzések, tartalom nélkül)
                                                </button>
                                                <button
                                                    onClick={async () => { await exportAIConfigToFile({ includeAllSettings: true }); setShowExportMenu(false); }}
                                                    className="w-full text-left px-3 py-2 text-[10px] font-bold hover:bg-indigo-50 dark:hover:bg-slate-700 transition-colors border-b border-slate-100 dark:border-slate-700"
                                                >
                                                    🟡 Beállítások + kedvencek + megjegyzések (API kulcsok nélkül)
                                                </button>
                                                <button
                                                    onClick={async () => { await exportAIConfigToFile({ includeProjectContent: true }); setShowExportMenu(false); }}
                                                    className="w-full text-left px-3 py-2 text-[10px] font-bold hover:bg-indigo-50 dark:hover:bg-slate-700 transition-colors border-b border-slate-100 dark:border-slate-700"
                                                >
                                                    🟢 Tartalom + alap beállítások (API kulcsok és model adatok nélkül)
                                                </button>
                                                <button
                                                    onClick={async () => { await exportAIConfigToFile(); setShowExportMenu(false); }}
                                                    className="w-full text-left px-3 py-2 text-[10px] font-bold hover:bg-indigo-50 dark:hover:bg-slate-700 transition-colors"
                                                >
                                                    ⚪ Csak alap beállítások (minden érzékeny adat nélkül)
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                    <label className="flex items-center justify-center gap-1.5 px-2 py-2 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 rounded-lg text-[10px] font-black hover:bg-emerald-600 hover:text-white transition-all shadow-sm cursor-pointer" title={translate('common.import')}>
                                        <Upload className="w-3 h-3" /> {translate('common.import')}
                                        <input type="file" accept=".json" className="hidden" onChange={async (e) => {
                                            const file = e.target.files?.[0];
                                            if (file) {
                                                const ok = await importAIConfigFromFile(file);
                                                if (ok) window.location.reload();
                                            }
                                        }} />
                                    </label>
                                </div>
                            </div>

                            {/* Right Column: Model List */}
                            <div className="w-2/3 overflow-y-auto p-4 space-y-3 bg-[var(--ui-bg)]">
                                {/* TASK-5: Egyéni szolgáltatók kezelő UI panel.
                                    Ez a panel CSAK akkor jelenik meg, amikor a
                                    `custom-provider` placeholder az aktív szolgáltató.
                                    Ha vannak custom provider-ek, listázza őket (név,
                                    baseUrl, modellszám, törlés gomb), és legfelül egy
                                    "Új hozzáadása" gombot. Ha nincs egyetlen custom
                                    provider sem, egy üres állapotot mutat, ami szintén
                                    egy gombbal nyitja meg a hozzáadás modal-t. */}
                                {activeProvider === 'custom-provider' && (
                                    <div className="mb-4 p-4 bg-violet-50 dark:bg-violet-900/10 border border-violet-200 dark:border-violet-800/50 rounded-xl">
                                        <div className="flex items-center justify-between mb-3">
                                            <h3 className="text-sm font-black text-violet-700 dark:text-violet-300">
                                                🔧 Egyéni szolgáltatók kezelése
                                            </h3>
                                            <button
                                                type="button"
                                                onClick={(e) => {
                                                    e.preventDefault();
                                                    // Modal megnyitása — alapértelmezett
                                                    // értékekkel a form mezőkben.
                                                    setNewProviderName('');
                                                    setNewProviderBaseUrl('');
                                                    setNewProviderApiKey('');
                                                    setNewProviderModels('');
                                                    setNewProviderError(null);
                                                    setAddingCustomProvider(true);
                                                }}
                                                className="px-3 py-1.5 bg-violet-600 hover:bg-violet-700 text-white rounded-lg text-xs font-bold transition-all shadow-sm"
                                            >
                                                ➕ Új hozzáadása
                                            </button>
                                        </div>
                                        {(() => {
                                            const customs = getCustomProviders();
                                            if (customs.length === 0) {
                                                return (
                                                    <div className="text-center py-6 px-4 bg-white dark:bg-slate-900 rounded-lg border border-dashed border-violet-300 dark:border-violet-700">
                                                        <div className="text-3xl mb-2">📋</div>
                                                        <p className="text-sm text-slate-600 dark:text-slate-400 mb-3">
                                                            Még nincs egyetlen egyéni szolgáltató sem.
                                                            Adj hozzá egy OpenAI-kompatibilis végpontot
                                                            (pl. saját szerver, helyi LLM, vagy proxy),
                                                            hogy a Story Alive innen is tudjon modelleket hívni.
                                                        </p>
                                                        <button
                                                            type="button"
                                                            onClick={(e) => {
                                                                e.preventDefault();
                                                                setNewProviderName('');
                                                                setNewProviderBaseUrl('');
                                                                setNewProviderApiKey('');
                                                                setNewProviderModels('');
                                                                setNewProviderError(null);
                                                                setAddingCustomProvider(true);
                                                            }}
                                                            className="px-4 py-2 bg-violet-600 hover:bg-violet-700 text-white rounded-lg text-sm font-bold transition-all shadow-sm"
                                                        >
                                                            ➕ Új szolgáltató hozzáadása
                                                        </button>
                                                    </div>
                                                );
                                            }
                                            return (
                                                <div className="space-y-2 max-h-60 overflow-y-auto">
                                                    {customs.map(cp => (
                                                        <div
                                                            key={cp.id}
                                                            className="flex items-center justify-between p-3 bg-white dark:bg-slate-900 rounded-lg border border-violet-100 dark:border-violet-800/30 hover:border-violet-300 dark:hover:border-violet-700 transition-all"
                                                        >
                                                            <div className="flex-1 min-w-0 mr-3">
                                                                <div className="flex items-center gap-2 mb-0.5">
                                                                    <span className="text-sm font-bold text-[var(--text-color)] truncate">
                                                                        🔧 {cp.name}
                                                                    </span>
                                                                    <span className="px-1.5 py-0.5 bg-violet-100 dark:bg-violet-900/40 text-violet-700 dark:text-violet-300 rounded text-[10px] font-bold whitespace-nowrap">
                                                                        {cp.models.length} modell
                                                                    </span>
                                                                </div>
                                                                <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate" title={cp.baseUrl}>
                                                                    {cp.baseUrl}
                                                                </div>
                                                                {cp.models.length > 0 && (
                                                                    <div className="text-[10px] text-slate-400 dark:text-slate-500 truncate mt-0.5">
                                                                        Modellek: {cp.models.slice(0, 3).join(', ')}{cp.models.length > 3 ? ', …' : ''}
                                                                    </div>
                                                                )}
                                                            </div>
                                                            <button
                                                                type="button"
                                                                onClick={(e) => {
                                                                    e.preventDefault();
                                                                    if (window.confirm(`Biztosan törlöd a "${cp.name}" egyéni szolgáltatót?`)) {
                                                                        removeCustomProviderFn(cp.id);
                                                                        // State frissítés → React újra-rendereli a listát
                                                                        // és a modell listát is (a customProvidersVersion
                                                                        // függőség miatt a useMemo újra lefut).
                                                                        setCustomProvidersVersion(v => v + 1);
                                                                        // Ha épp a törölt custom provider volt aktív,
                                                                        // váltson vissza a placeholder-re.
                                                                        if (activeProvider === cp.id) {
                                                                            setActiveProvider('custom-provider');
                                                                        }
                                                                        // Modell lista frissítése, hogy a getAvailableModels
                                                                        // újra lefusson és a törölt custom modelleket
                                                                        // eltávolítsa a térképből.
                                                                        setGoogleModels(getAvailableModels());
                                                                    }
                                                                }}
                                                                className="px-2.5 py-1 bg-red-50 dark:bg-red-900/20 hover:bg-red-100 dark:hover:bg-red-900/40 text-red-600 dark:text-red-400 rounded text-xs font-bold border border-red-200 dark:border-red-800/50 transition-all whitespace-nowrap"
                                                            >
                                                                🗑 Törlés
                                                            </button>
                                                        </div>
                                                    ))}
                                                </div>
                                            );
                                        })()}
                                    </div>
                                )}
                                <div className="flex flex-wrap items-center gap-2 mb-4 p-2 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800">
                                    {/* HIBA JAVÍTÁS (2026-10-04): Az "ingyenes" már nem
                                        külön fül, hanem egy PIPA, ami bármely kategóriára
                                        vonatkozik. Alapból aktív — csak ingyenes vagy
                                        megújuló kredit modellek jelennek meg. */}
                                    {[
                                        { id: 'all', label: translate('models.filter.all'), icon: '🌟' },
                                        { id: 'text', label: translate('models.filter.text'), icon: '📝' },
                                        { id: 'image', label: translate('models.filter.image'), icon: '🎨' },
                                        { id: 'video', label: translate('models.filter.video'), icon: '🎬' },
                                        { id: 'audio', label: translate('models.filter.audio'), icon: '🔊' },
                                        { id: 'code', label: translate('models.filter.code'), icon: '💻' }
                                    ].map(f => (
                                        <button
                                            key={f.id}
                                            onClick={() => setFilterTask(f.id === 'all' ? null : f.id)}
                                            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                                                (filterTask === f.id || (f.id === 'all' && !filterTask))
                                                ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/20 scale-105'
                                                : 'bg-[var(--ui-bg)] text-[var(--text-color)] opacity-70 border border-[var(--ui-border)] hover:border-indigo-300'
                                            }`}
                                        >
                                            <span>{f.icon}</span>
                                            {f.label}
                                        </button>
                                    ))}
                                    {/* HIBA JAVÍTÁS (2026-10-04): "Csak ingyenes" pipa.
                                        Bármely kategóriára vonatkozik — ha be van pipálva,
                                        csak az ingyenes vagy megújuló kredit modellek
                                        jelennek meg. Alapból aktív. */}
                                    <label className={`ml-auto flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-all ${
                                        freeOnly
                                        ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/20 scale-105'
                                        : 'bg-[var(--ui-bg)] text-[var(--text-color)] opacity-70 border border-[var(--ui-border)] hover:border-emerald-300'
                                    }`} title={freeOnly ? 'Csak ingyenes vagy megújuló kredit modellek mutatása. Kattints a kikapcsoláshoz.' : 'Minden modell mutatása (fizetős is). Kattints a bekapcsoláshoz.'}>
                                        <input
                                            type="checkbox"
                                            checked={freeOnly}
                                            onChange={(e) => setFreeOnly(e.target.checked)}
                                            className="sr-only"
                                        />
                                        <span className="text-base">🆓</span>
                                        <span>Csak ingyenes</span>
                                        {freeOnly && <span className="text-[9px] uppercase tracking-wider opacity-80">aktív</span>}
                                    </label>
                                </div>
                                <div className="relative mb-4">
                                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                                    <input
                                        type="text"
                                        placeholder={translate('models.search')}
                                        value={searchQuery}
                                        onChange={(e) => setSearchQuery(e.target.value)}
                                        className="w-full pl-10 pr-4 py-2 rounded-xl border border-[var(--ui-border)] bg-[var(--ui-bg)] text-[var(--text-color)] text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                                    />
                                </div>
                                {effectiveModels
                                    .filter(m => m.displayName.toLowerCase().includes(searchQuery.toLowerCase()))
                                    .filter(m => {
                                        if (!filterTask) {
                                            // HIBA JAVÍTÁS (2026-10-04): Ha nincs kategória
                                            // szűrő, de a "Csak ingyenes" pipa aktív, csak
                                            // az ingyenes modellek jelennek meg.
                                            if (freeOnly) {
                                                return isModelFree(m);
                                            }
                                            return true;
                                        }
                                        // HIBA JAVÍTÁS (2026-10-04): A korábbi 'free'
                                        // kategória ELTÁVOLÍTVA — mostantól a "Csak ingyenes"
                                        // pipa végzi a szűrést, bármely kategóriára.
                                        // Ha a pipa aktív, a kategória szűrővel KOMBINÁLVA
                                        // csak az ingyenes modellek jelennek meg.
                                        if (filterTask === 'text') {
                                            const isText = m.testTask === 'text' || (!m.testTask && !m.isImagen && !m.isVeo && !m.isTTS);
                                            return isText && (!freeOnly || isModelFree(m));
                                        }
                                        if (filterTask === 'image') {
                                            const isImage = m.isImagen || m.testTask === 'image' ||
                                                   m.id.toLowerCase().includes('image') ||
                                                   m.id.toLowerCase().includes('dall-e') ||
                                                   m.id.toLowerCase().includes('flux') ||
                                                   m.id.toLowerCase().includes('diffusion') ||
                                                   m.id.toLowerCase().includes('stable');
                                            return isImage && (!freeOnly || isModelFree(m));
                                        }
                                        if (filterTask === 'video') {
                                            const isVideo = m.isVeo || m.testTask === 'video' ||
                                                   m.id.toLowerCase().includes('veo') ||
                                                   m.id.toLowerCase().includes('video') ||
                                                   m.id.toLowerCase().includes('sora') ||
                                                   m.id.toLowerCase().includes('kling');
                                            return isVideo && (!freeOnly || isModelFree(m));
                                        }
                                        if (filterTask === 'audio') {
                                            const isAudio = m.isTTS || m.testTask === 'audio' ||
                                                   m.id.toLowerCase().includes('tts') ||
                                                   m.id.toLowerCase().includes('speech') ||
                                                   m.id.toLowerCase().includes('audio') ||
                                                   m.id.toLowerCase().includes('voice');
                                            return isAudio && (!freeOnly || isModelFree(m));
                                        }
                                        if (filterTask === 'code') {
                                            const isCode = m.testTask === 'code' ||
                                                   m.id.toLowerCase().includes('code') ||
                                                   m.id.toLowerCase().includes('coder') ||
                                                   m.id.toLowerCase().includes('codestral') ||
                                                   m.id.toLowerCase().includes('starcoder') ||
                                                   m.id.toLowerCase().includes('deepseek-coder') ||
                                                   m.id.toLowerCase().includes('qwen-coder');
                                            return isCode && (!freeOnly || isModelFree(m));
                                        }
                                        return !freeOnly || isModelFree(m);
                                    })
                                    .map((model, idx) => {
                                    const isSelected = model.id === selectedModelId;
                                    const isExpanded = model.id === expandedModelId;
                                    const isTesting = model.id === testingModelId;
                                    // HIBA #5 javítás: Ha nincs friss testResult (pl. a felhasználó
                                    // újranyitotta a ModelManagert), de van perzisztens
                                    // lastTestResult a modelSettings-ben, azt mutatjuk.
                                    const persistentResult = modelSettings[`${activeProvider}:${model.id}`]?.lastTestResult;
                                    const result = testResult?.id === model.id ? testResult : (persistentResult ? { id: model.id, ...persistentResult } : null);
                                    // HIBA #5 javítás: A modell tartalék / alapértelmezett státusza.
                                    const modelSetting = modelSettings[`${activeProvider}:${model.id}`] || {};
                                    const thinkingSupport = getThinkingControlSupport(model.providerId, model.id, model.isThinking);
                                    const thinkingDisabled = modelSetting.disableThinking === true || model.disableThinking === true;
                                    const isFallback = !!modelSetting.isFallback ||
                                        providerSettings.fallbackModel1 === model.id ||
                                        providerSettings.fallbackModel2 === model.id ||
                                        providerSettings.fallbackModel3 === model.id;
                                    const isDefaultModel =
                                        providerSettings.defaultTextModel === model.id ||
                                        providerSettings.defaultImageModel === model.id ||
                                        providerSettings.defaultVideoModel === model.id ||
                                        providerSettings.defaultAudioModel === model.id ||
                                        providerSettings.defaultCoderModel === model.id;

                                    return (
                                        <div
                                            key={`${activeProvider}:${model.id}:${idx}`}
                                            className={`bg-[var(--ui-bg)] rounded-xl border transition-all overflow-hidden ${isSelected ? 'border-indigo-500 ring-1 ring-indigo-500 shadow-md' : 'border-[var(--ui-border)] hover:border-indigo-300 dark:hover:border-indigo-700'
                                                }`}
                                        >
                                            <div
                                                className="p-3 flex items-center justify-between cursor-pointer"
                                                onClick={() => setExpandedModelId(isExpanded ? null : model.id)}
                                            >
                                                <div className="flex items-center gap-3">
                                                    <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-[var(--ui-bg)] border border-[var(--ui-border)] text-lg">
                                                        {model.type}
                                                    </div>
                                                    <div>
                                                        <div className="font-bold text-sm text-[var(--text-color)] flex items-center gap-2">
                                                            {model.displayName}
                                                            {isSelected && <Check className="w-4 h-4 text-indigo-500" />}
                                                        </div>
                                                        <div className="text-xs text-slate-500 flex items-center gap-2">
                                                            <span>{model.cost}</span>
                                                            {model.isThinking && <span className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400 text-[10px] font-bold">{translate('models.capabilities.thinking')}</span>}
                                                            {model.isFast && <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400 text-[10px] font-bold">{translate('models.parameters.speed')}</span>}
                                                        </div>
                                                    </div>
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            e.preventDefault();
                                                            saveModelSetting(model.id, { favorite: !model.favorite }, model.providerId);
                                                        }}
                                                        className={`p-1 rounded-full ${model.favorite ? 'text-yellow-500' : 'text-slate-400'}`}
                                                    >
                                                        <Star className={`w-4 h-4 ${model.favorite ? 'fill-current' : ''}`} />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            e.preventDefault();
                                                            setConfirmBlacklist(model);
                                                        }}
                                                        className="p-1 text-slate-400 hover:text-red-500 rounded-full"
                                                    >
                                                        <X className="w-4 h-4" />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            e.preventDefault();
                                                            setEditingNoteId(model.id);
                                                            setExpandedModelId(model.id);
                                                        }}
                                                        className="p-1 text-slate-400 hover:text-indigo-500 rounded-full"
                                                    >
                                                        <Settings className="w-4 h-4" />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            e.preventDefault();
                                                            // TASK-5: A `custom-add-new` placeholder kártya
                                                            // NEM egy igazi modell — ha a felhasználó rákattint
                                                            // az "Add" gombra, nyissuk meg az "Új szolgáltató
                                                            // hozzáadása" modal-t ahelyett, hogy az onSelect
                                                            // hívást végrehajtanánk (aminek nincs értelme ezen
                                                            // a kártyán, mert model.id = 'custom-add-new').
                                                            if (model.id === 'custom-add-new') {
                                                                setNewProviderName('');
                                                                setNewProviderBaseUrl('');
                                                                setNewProviderApiKey('');
                                                                setNewProviderModels('');
                                                                setNewProviderError(null);
                                                                setAddingCustomProvider(true);
                                                                return;
                                                            }
                                                            // HIBA JAVÍTÁS (2026-11-01, PROVIDER REGISZTRÁCIÓ):
                                                            // Modell kiválasztáskor AZONNALIUL regisztráljuk a
                                                            // modell → provider összerendelést — így a szerkesztő
                                                            // AI mindig pontosan tudja a providert (megelőzi az
                                                            // "ismeretlen provider" → /undefined 404 hibát).
                                                            if (model.providerId) {
                                                                registerModelProvider(model.id, model.providerId);
                                                            }
                                                            onSelect(model);
                                                            // USER REQUEST (2026-10-03): Ha a felhasználó a
                                                            // Tartalék (fallback) slot-ról nyitotta meg a
                                                            // modellválasztót (taskType === 'fallback'), akkor
                                                            // az "Add" gomb CSAK a fallback slot-ot frissítse —
                                                            // NE írja felül a fő modell mezőket (textModel,
                                                            // defaultTextModel, activeModelId). A parent onSelect
                                                            // (handleSettingChange('fallbackModel1', m.id))
                                                            // már pontosan a megfelelő slot-ot állítja be.
                                                            // Korábban az "Add" gomb minden kontextusban
                                                            // felülírta a fő modellt is, ami a felhasználó
                                                            // számára úgy tűnt, hogy a választás nem oda kerül,
                                                            // ahová ő nyitotta a pickert — emiatt külön
                                                            // "Tartalék" gombot kellett használnia.
                                                            if (taskType === 'fallback') {
                                                                // Csak perzisztáljuk a last_model_fallback emlékezetet,
                                                                // hogy legközelebb ugyanez a modell legyen az alapértelmezett.
                                                                try {
                                                                    localStorage.setItem('last_model_fallback', model.id);
                                                                } catch {}
                                                                setIsOpen(false);
                                                                return;
                                                            }
                                                            // Normál eset: fő modell választó — frissítsük a
                                                            // megfelelő mezőket.
                                                            const taskKeyMap: Record<string, keyof ProviderSettings> = {
                                                                'text': 'textModel',
                                                                'image': 'imageModel',
                                                                'video': 'videoModel',
                                                                'audio': 'audioModel',
                                                                'code': 'coderModel'
                                                            };
                                                            // HIBA 1 JAVÍTÁS: A defaultXModel mezőket is frissíteni kell,
                                                            // különben a TextEditor (promptModelId = defaultTextModel || textModel)
                                                            // a régi defaultot használja, és a beállítás "nem változik meg".
                                                            const defaultKeyMap: Record<string, keyof ProviderSettings> = {
                                                                'text': 'defaultTextModel',
                                                                'image': 'defaultImageModel',
                                                                'video': 'defaultVideoModel',
                                                                'audio': 'defaultAudioModel',
                                                                'code': 'defaultCoderModel'
                                                            };
                                                            // HIBA JAVÍTÁS (2026-10-03, KULCSFIX):
                                                            // Korábban a taskKey = (model.testTask as string) || 'text'
                                                            // volt — ez a MODELL saját típusát használta. Így ha a
                                                            // felhasználó a "Képgenerálás" slot-ban (taskType='image')
                                                            // választott egy text modellt, a modell testTask='text'
                                                            // volt, tehát a textModel mezőbe került — EZ A HIBA.
                                                            //
                                                            // MOSTANTÓL: ha van taskType prop (a parent komponens
                                                            // állítja be, pl. SettingsModule-ben taskType='image'),
                                                            // azt használjuk — ez garantálja, hogy a modell a
                                                            // megfelelő slot-ba kerüljön, függetlenül a modell saját
                                                            // típusától. Csak ha nincs taskType, fallback-elünk
                                                            // a model.testTask-ra.
                                                            const taskKey = taskType || (model.testTask as string) || 'text';
                                                            const key = taskKeyMap[taskKey] || 'textModel';
                                                            const defaultKey = defaultKeyMap[taskKey] || 'defaultTextModel';

                                                            // HIBA 1 JAVÍTÁS: A setProviderSettings hívás is megtörténik
                                                            // a megfelelő mező (textModel ÉS defaultTextModel) frissítésével.
                                                            // HIBA JAVÍTÁS (folytatás): Az `activeModelId` mezőt is
                                                            // frissíteni kell, mert a resolveModel() és handleAIAction()
                                                            // ezt a mezőt olvassa alapértelmezett forced modelként,
                                                            // amikor aiSettings.forcedModel === 'auto'. Korábban csak a
                                                            // textModel frissült, így a választott modell csak részben
                                                            // lépett életbe — a TextEditorAIConfig-on kívüli modulok
                                                            // (AudiobookCreator, MovieMaker, stb.) továbbra is a régi
                                                            // activeModelId-t használták.
                                                            const updated: any = {
                                                                ...providerSettings,
                                                                [key]: model.id,
                                                                [defaultKey]: model.id,
                                                                globalAIProvider: model.providerId as any
                                                            };
                                                            // Csak text típusú modell esetén állítjuk be az
                                                            // activeModelId-t — image/video/audio modelleknek van
                                                            // saját aktív mezőjük.
                                                            if (taskKey === 'text') {
                                                                updated.activeModelId = model.id;
                                                            }
                                                            setProviderSettings(updated);
                                                            // Azonnali perzisztencia — ne várjuk meg a useEffect-et,
                                                            // mert közben loadFromBackend felülírhatja a localStorage-t.
                                                            try {
                                                                localStorage.setItem('provider_settings', JSON.stringify(updated));
                                                            } catch {}

                                                            // Feladat-specifikus emlékezet mentése
                                                            if (taskType || model.testTask) {
                                                                localStorage.setItem(`last_model_${taskType || model.testTask}`, model.id);
                                                            }
                                                            
                                                            setIsOpen(false);
                                                        }}
                                                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${isSelected
                                                            ? 'bg-indigo-600 text-white'
                                                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                                                            }`}
                                                        // HIBA JAVÍTÁS (2026-10-03): A felhasználó nem értette,
                                                        // hogy az "Add" gomb hova teszi a modellt. Most a gomb
                                                        // tooltip-je egyértelműen jelzi a működést:
                                                        // - Ha fallback slot-ról nyitották: "Kiválasztás az
                                                        //   aktuális tartalék slot-ba (nem íródik felül a fő modell)"
                                                        // - Egyébként: "Kiválasztás fő modellként"
                                                        title={taskType === 'fallback'
                                                            ? 'Kiválasztás az aktuális tartalék slot-ba (a fő modell nem változik)'
                                                            : 'Kiválasztás fő modellként'}
                                                    >
                                                        {/* HIBA JAVÍTÁS (2026-10-03): A gomb felirata
                                                            egyértelműsítve: "Kiválaszt" (nem "Hozzáadás"),
                                                            jelezve, hogy a modell a megfelelő slot-ba kerül. */}
                                                        {isSelected ? '✓ Kiválasztva' : (taskType === 'fallback' ? '✓ Ebbe a slot-ba' : '✓ Kiválaszt')}
                                                    </button>
                                                </div>
                                            </div>

                                            {isExpanded && (
                                                <div className="p-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 text-sm space-y-3">
                                                    {editingNoteId === model.id ? (
                                                        <div className="flex gap-2">
                                                            <input
                                                                type="text"
                                                                value={model.note || ""}
                                                                onChange={(e) => saveModelSetting(model.id, { note: e.target.value }, model.providerId)}
                                                                className="flex-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                                                                placeholder={translate('models.notes.add')}
                                                            />
                                                            <button
                                                                type="button"
                                                                onClick={() => setEditingNoteId(null)}
                                                                className="px-3 py-1.5 bg-indigo-600 text-white rounded-lg text-xs font-bold"
                                                            >
                                                                {translate('common.save')}
                                                            </button>
                                                        </div>
                                                    ) : (
                                                        <p className="text-slate-700 dark:text-slate-300">{model.note || model.description}</p>
                                                    )}

                                                    <div className="grid grid-cols-2 gap-4">
                                                        <div>
                                                            <span className="block text-xs font-bold text-slate-500 uppercase mb-1">{translate('common.preview')}:</span>
                                                            <span className="text-slate-800 dark:text-slate-200">{model.bestFor}</span>
                                                        </div>
                                                        <div>
                                                            <span className="block text-xs font-bold text-slate-500 uppercase mb-1">{translate('models.parameters.contextWindow')}:</span>
                                                            <span className="text-slate-800 dark:text-slate-200">{model.contextWindow > 0 ? `${(model.contextWindow / 1000).toFixed(0)}k token` : 'N/A'}</span>
                                                        </div>
                                                    </div>

                                                    <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
                                                        <h4 className="text-[10px] font-black text-indigo-600 dark:text-indigo-400 uppercase tracking-widest mb-3 flex items-center gap-2">
                                                            <Settings className="w-3 h-3" /> {translate('common.reset')}
                                                            {model._lastSuccess && <span className="text-[9px] lowercase font-normal opacity-60">({translate('common.success')}: {new Date(model._lastSuccess).toLocaleDateString()})</span>}
                                                        </h4>
                                                        <div className="grid grid-cols-2 gap-x-4 gap-y-3">
                                                            <div>
                                                                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">{translate('models.parameters.maxOutput')}</label>
                                                                <input 
                                                                    type="number" 
                                                                    value={model.maxTokens ?? 4096} 
                                                                    onChange={e => saveModelSetting(model.id, { maxTokens: e.target.value === "" ? undefined : parseInt(e.target.value) }, model.providerId)}
                                                                    className="w-full px-2 py-1 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-xs outline-none focus:ring-1 focus:ring-indigo-500"
                                                                />
                                                            </div>
                                                            <div>
                                                                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">{translate('common.apply')}: Chunk</label>
                                                                <input 
                                                                    type="number" 
                                                                    value={model.chunkSize ?? 4000} 
                                                                    onChange={e => saveModelSetting(model.id, { chunkSize: e.target.value === "" ? undefined : parseInt(e.target.value) }, model.providerId)}
                                                                    className="w-full px-2 py-1 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-xs outline-none focus:ring-1 focus:ring-indigo-500"
                                                                />
                                                            </div>
                                                            <div>
                                                                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">{translate('common.processing')}</label>
                                                                <input 
                                                                    type="number" min="1" max="10"
                                                                    value={model.concurrency ?? 1} 
                                                                    onChange={e => saveModelSetting(model.id, { concurrency: e.target.value === "" ? undefined : parseInt(e.target.value) }, model.providerId)}
                                                                    className="w-full px-2 py-1 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-xs outline-none focus:ring-1 focus:ring-indigo-500"
                                                                />
                                                            </div>
                                                            <div>
                                                                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">{translate('common.pause')} (s)</label>
                                                                <input
                                                                    type="number" step="0.1"
                                                                    value={model.delay ?? 0.5}
                                                                    onChange={e => saveModelSetting(model.id, { delay: e.target.value === "" ? undefined : parseFloat(e.target.value) }, model.providerId)}
                                                                    className="w-full px-2 py-1 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-xs outline-none focus:ring-1 focus:ring-indigo-500"
                                                                />
                                                            </div>
                                                            {/* ═══ Task C1 (2026-11-06): VÁZLAT-KONTEXTUS NAGY MUNKÁKHOZ ═══ */}
                                                            <div className="col-span-2 flex items-start justify-between gap-3 bg-indigo-50/60 dark:bg-indigo-900/20 p-3 rounded-lg border border-indigo-200/50 dark:border-indigo-800/50">
                                                                <div>
                                                                    <div className="flex items-center gap-1.5">
                                                                        <label className="text-[10px] font-black text-indigo-700 dark:text-indigo-300 uppercase tracking-wide">Vázlat-kontextus</label>
                                                                        <span className="text-[9px] text-slate-400">({translate('common.success')}: nagy munkákhoz)</span>
                                                                    </div>
                                                                    <p className="text-[9px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                                                                        Nagy munkáknál (teljes elemzés, formázás, teljes könyv) a rendszer elkészíti a történet
                                                                        VÁZLATÁT, és minden kisebb csomag elé odaadja kontextusként — az eddigi eredmények
                                                                        rövid kivonatával együtt. Így a kismodellek is megtartják a nagy munka szálát.
                                                                        A vázlat egyszer készül, gyorsítótárban tárolódik.
                                                                    </p>
                                                                </div>
                                                                <button
                                                                    onClick={() => saveModelSetting(model.id, { contextOutline: !(model.contextOutline === true) }, model.providerId)}
                                                                    className={`w-10 h-5 rounded-full transition-all relative flex-shrink-0 mt-1 ${model.contextOutline === true ? 'bg-indigo-600' : 'bg-slate-300 dark:bg-slate-700'}`}
                                                                    title="Vázlat-kontextus be/ki nagy munkákhoz"
                                                                >
                                                                    <div className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow-sm transition-all ${model.contextOutline === true ? 'left-5' : 'left-0.5'}`} />
                                                                </button>
                                                            </div>
                                                            {/* Per-model, opt-in reasoning control. Unsupported combinations fail closed. */}
                                                            <div className={`col-span-2 flex items-start justify-between gap-3 p-3 rounded-lg border ${thinkingSupport.supported ? 'bg-violet-50/60 dark:bg-violet-900/20 border-violet-200/60 dark:border-violet-800/50' : 'bg-slate-100/70 dark:bg-slate-800/40 border-slate-200 dark:border-slate-700'}`}>
                                                                <div className="min-w-0">
                                                                    <div className="flex items-center gap-1.5">
                                                                        <label className={`text-[10px] font-black uppercase tracking-wide ${thinkingSupport.supported ? 'text-violet-700 dark:text-violet-300' : 'text-slate-500'}`}>Gondolkodás kikapcsolása</label>
                                                                        <span className="text-[9px] text-slate-400">(alapból kikapcsolva)</span>
                                                                    </div>
                                                                    <p className="text-[9px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                                                                        {thinkingSupport.supported
                                                                            ? thinkingSupport.explanation + ' Bekapcsolva a modell gyorsabb, de összetett feladatoknál kevésbé alapos lehet.'
                                                                            : thinkingSupport.explanation}
                                                                    </p>
                                                                </div>
                                                                <button
                                                                    type="button"
                                                                    disabled={!thinkingSupport.supported}
                                                                    aria-pressed={thinkingDisabled}
                                                                    onClick={() => saveModelSetting(model.id, { disableThinking: !thinkingDisabled }, model.providerId)}
                                                                    className={`w-10 h-5 rounded-full transition-all relative flex-shrink-0 mt-1 ${!thinkingSupport.supported ? 'bg-slate-200 dark:bg-slate-700 opacity-50 cursor-not-allowed' : thinkingDisabled ? 'bg-violet-600' : 'bg-slate-300 dark:bg-slate-700'}`}
                                                                    title={thinkingSupport.supported ? 'Gondolkodás kikapcsolása ennél a modellnél' : thinkingSupport.explanation}
                                                                >
                                                                    <div className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow-sm transition-all ${thinkingDisabled ? 'left-5' : 'left-0.5'}`} />
                                                                </button>
                                                            </div>
                                                            <div className="col-span-2">
                                                                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">{translate('common.reset')} Stop Sequences</label>
                                                                <input 
                                                                    type="text" 
                                                                    value={model.stopSequences || ""} 
                                                                    onChange={e => saveModelSetting(model.id, { stopSequences: e.target.value }, model.providerId)}
                                                                    className="w-full px-2 py-1 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-xs outline-none focus:ring-1 focus:ring-indigo-500"
                                                                    placeholder="e.g. \n\n, END, USER:"
                                                                />
                                                            </div>
                                                        </div>
                                                    </div>

                                                    <div className="pt-3 border-t border-slate-200 dark:border-slate-700 flex flex-col gap-3">
                                                        {/* Teszt típus automatikus meghatározása */}
                                                        {(() => {
                                                            // Széles körű képmodell felismerés (Pollinations dinamikus modellek is)
                                                            const IMAGE_KEYWORDS = ['flux', 'dall-e', 'imagen', 'turbo', 'sdxl', 'stable-diffusion', 'nanobanana', 'playground', 'midjourney', 'unity', 'art', 'draw', 'paint', 'kandinsky', 'wuerstchen', 'pixart', 'cogview', 'deepfloyd', 'emu', 'ideogram', 'janus', 'kolors', 'recraft', 'sana', 'lumina'];
                                                            const AUDIO_KEYWORDS = ['tts', 'speech', 'audio', 'voice', 'whisper', 'asr', 'sound'];
                                                            const VIDEO_KEYWORDS = ['veo', 'video', 'sora', 'kling', 'wan', 'animate', 'movie'];
                                                            const CODE_KEYWORDS = ['code', 'coder', 'codestral', 'starcoder', 'codellama', 'deepseek-coder', 'qwen-coder'];
                                                            const VISION_KEYWORDS = ['vision', 'pixtral', 'llava', 'bakllava', 'idefics', 'cogvlm', 'internvl', 'qwen-vl', 'phi-vision'];
                                                            const OCR_KEYWORDS = ['ocr', 'reader', 'document', 'doctr'];

                                                            const mid = model.id?.toLowerCase() || '';
                                                            const autoTask = model.testTask ||
                                                                (IMAGE_KEYWORDS.some(k => mid.includes(k)) ? 'image' :
                                                                 AUDIO_KEYWORDS.some(k => mid.includes(k)) ? 'audio' :
                                                                 VIDEO_KEYWORDS.some(k => mid.includes(k)) ? 'video' :
                                                                 CODE_KEYWORDS.some(k => mid.includes(k)) ? 'code' :
                                                                 OCR_KEYWORDS.some(k => mid.includes(k)) ? 'ocr' :
                                                                 VISION_KEYWORDS.some(k => mid.includes(k)) ? 'vision' :
                                                                 'text');

                                                            const effectiveTask = testTypeOverride[model.id] || autoTask;

                                                            // HIBA #1 javítás: A teszt típus választó egyértelmű —
                                                            // Text (szöveg), Image (képgenerálás), Video, Audio, Code,
                                                            // Vision (kép felismerés), OCR (szövegfelismerés képen).
                                                            // Nincs többé dupla OCR / dupla Vision bejegyzés.
                                                            const TEST_TYPE_OPTIONS = [
                                                                { value: 'text',   label: `💬 ${translate('models.filter.text')}`,         desc: translate('models.test') },
                                                                { value: 'image',  label: `🎨 ${translate('models.filter.image')}`,         desc: translate('common.preview') },
                                                                { value: 'video',  label: `🎬 ${translate('models.filter.video')}`,         desc: translate('common.preview') },
                                                                { value: 'audio',  label: `🔊 ${translate('models.filter.audio')}`,         desc: translate('common.preview') },
                                                                { value: 'code',   label: `💻 ${translate('models.filter.code')}`,          desc: translate('common.preview') },
                                                                { value: 'vision', label: `👁 ${translate('models.capabilities.vision')}`, desc: translate('common.preview') },
                                                                { value: 'ocr',    label: `📝 OCR`,                                         desc: translate('common.preview') },
                                                            ];

                                                            const currentOption = TEST_TYPE_OPTIONS.find(o => o.value === effectiveTask) || TEST_TYPE_OPTIONS[0];
                                                            const isVis = effectiveTask === 'vision' || effectiveTask === 'ocr';
                                                            const isCode = effectiveTask === 'code';
                                                            const isText = effectiveTask === 'text';
                                                            const isImage = effectiveTask === 'image';
                                                            const isVideo = effectiveTask === 'video';
                                                            const isAudio = effectiveTask === 'audio';
                                                            // HIBA JAVÍTÁS (2026-10-22): Kódolás teszt játék választó.
                                                            const effectiveCodeTask = (codeTaskOverride ?? {})[model.id] || 'galaga';
                                                            // HIBA JAVÍTÁS (2026-10-22): Minden teszt típushoz több választási lehetőség.
                                                            const effectivePromptId = (promptIdOverride ?? {})[model.id];
                                                            // Segédfüggvény: visszaadja az aktuális teszt típushoz tartozó prompt listát.
                                                            const getPromptOptions = () => {
                                                                if (isText) return TEXT_TEST_PROMPTS;
                                                                if (isImage) return IMAGE_TEST_PROMPTS;
                                                                if (isVideo) return VIDEO_TEST_PROMPTS;
                                                                if (isAudio) return AUDIO_TEST_PROMPTS;
                                                                if (isCode) return CODE_TEST_TASKS;
                                                                return [];
                                                            };
                                                            const promptOptions = getPromptOptions();
                                                            // Fix Tailwind osztályok (a Tailwind CSS 4 nem támogatja a dinamikus osztályokat).
                                                            const colorSchemeKey = isCode ? 'code' : isImage ? 'image' : isVideo ? 'video' : isAudio ? 'audio' : isText ? 'text' : 'default';
                                                            const COLOR_SCHEMES: Record<string, { bg: string; border: string; text: string; active: string; hover: string }> = {
                                                                code:   { bg: 'bg-violet-50/40 dark:bg-violet-900/10',   border: 'border-violet-100 dark:border-violet-800/30',   text: 'text-violet-600 dark:text-violet-400',   active: 'bg-violet-600 text-white shadow-md scale-105',     hover: 'bg-white dark:bg-slate-800 text-violet-700 dark:text-violet-400 hover:bg-violet-100 dark:hover:bg-violet-900/30 border border-violet-200 dark:border-violet-800' },
                                                                image:  { bg: 'bg-pink-50/40 dark:bg-pink-900/10',       border: 'border-pink-100 dark:border-pink-800/30',       text: 'text-pink-600 dark:text-pink-400',       active: 'bg-pink-600 text-white shadow-md scale-105',       hover: 'bg-white dark:bg-slate-800 text-pink-700 dark:text-pink-400 hover:bg-pink-100 dark:hover:bg-pink-900/30 border border-pink-200 dark:border-pink-800' },
                                                                video:  { bg: 'bg-sky-50/40 dark:bg-sky-900/10',         border: 'border-sky-100 dark:border-sky-800/30',         text: 'text-sky-600 dark:text-sky-400',         active: 'bg-sky-600 text-white shadow-md scale-105',       hover: 'bg-white dark:bg-slate-800 text-sky-700 dark:text-sky-400 hover:bg-sky-100 dark:hover:bg-sky-900/30 border border-sky-200 dark:border-sky-800' },
                                                                audio:  { bg: 'bg-amber-50/40 dark:bg-amber-900/10',     border: 'border-amber-100 dark:border-amber-800/30',     text: 'text-amber-600 dark:text-amber-400',     active: 'bg-amber-600 text-white shadow-md scale-105',     hover: 'bg-white dark:bg-slate-800 text-amber-700 dark:text-amber-400 hover:bg-amber-100 dark:hover:bg-amber-900/30 border border-amber-200 dark:border-amber-800' },
                                                                text:   { bg: 'bg-emerald-50/40 dark:bg-emerald-900/10', border: 'border-emerald-100 dark:border-emerald-800/30', text: 'text-emerald-600 dark:text-emerald-400', active: 'bg-emerald-600 text-white shadow-md scale-105', hover: 'bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-900/30 border border-emerald-200 dark:border-emerald-800' },
                                                                default:{ bg: 'bg-slate-50/40 dark:bg-slate-900/10',     border: 'border-slate-100 dark:border-slate-800/30',     text: 'text-slate-600 dark:text-slate-400',     active: 'bg-slate-600 text-white shadow-md scale-105',     hover: 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-900/30 border border-slate-200 dark:border-slate-800' },
                                                            };
                                                            const scheme = COLOR_SCHEMES[colorSchemeKey] || COLOR_SCHEMES.default;

                                                            return (
                                                                <div className="flex flex-col gap-3">
                                                                    {/* Teszt típus választó */}
                                                                    <div className="flex items-center gap-2">
                                                                        <span className="text-[10px] font-bold text-slate-500 uppercase shrink-0">{translate('models.test')}:</span>
                                                                        <select
                                                                            value={effectiveTask}
                                                                            onChange={e => setTestTypeOverride(prev => ({ ...prev, [model.id]: e.target.value }))}
                                                                            className="flex-1 text-xs px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 outline-none focus:ring-1 focus:ring-indigo-500"
                                                                        >
                                                                            {TEST_TYPE_OPTIONS.map(opt => (
                                                                                <option key={opt.value} value={opt.value}>{opt.label} – {opt.desc}</option>
                                                                            ))}
                                                                        </select>
                                                                        {testTypeOverride[model.id] && testTypeOverride[model.id] !== autoTask && (
                                                                            <button
                                                                                onClick={() => setTestTypeOverride(prev => { const n = {...prev}; delete n[model.id]; return n; })}
                                                                                className="text-[10px] text-slate-400 hover:text-red-500 shrink-0"
                                                                                title={translate('common.reset')}
                                                                            >✕ auto</button>
                                                                        )}
                                                                    </div>

                                                                    {/* HIBA JAVÍTÁS (2026-10-22): Prompt választó MINDEN teszt típushoz. */}
                                                                    {promptOptions.length > 0 && (
                                                                        <div className={`flex flex-col gap-2 p-2 ${scheme.bg} rounded-lg border ${scheme.border}`}>
                                                                            <div className="flex items-center justify-between">
                                                                                <span className={`text-[10px] font-black ${scheme.text} uppercase tracking-wider`}>
                                                                                    {isCode ? '🎮 Játék választó:' : '📝 Prompt választó:'}
                                                                                </span>
                                                                                <span className="text-[10px] text-slate-400">
                                                                                    {promptOptions.find(t => t.id === (isCode ? effectiveCodeTask : effectivePromptId))?.emoji} {promptOptions.find(t => t.id === (isCode ? effectiveCodeTask : effectivePromptId))?.label}
                                                                                </span>
                                                                            </div>
                                                                            <div className="flex gap-1.5 flex-wrap">
                                                                                {promptOptions.map(opt => {
                                                                                    const selectedId = isCode ? effectiveCodeTask : effectivePromptId;
                                                                                    const isSelected = selectedId === opt.id || (!selectedId && promptOptions.indexOf(opt) === 0);
                                                                                    return (
                                                                                        <button
                                                                                            key={opt.id}
                                                                                            type="button"
                                                                                            onClick={() => {
                                                                                                if (isCode) {
                                                                                                    setCodeTaskOverride(prev => ({ ...prev, [model.id]: opt.id }));
                                                                                                } else {
                                                                                                    setPromptIdOverride(prev => ({ ...prev, [model.id]: opt.id }));
                                                                                                }
                                                                                            }}
                                                                                            className={`flex items-center gap-1 px-2 py-1.5 rounded-lg text-[10px] font-bold transition-all ${
                                                                                                isSelected
                                                                                                    ? scheme.active
                                                                                                    : scheme.hover
                                                                                            }`}
                                                                                            title={(opt as any).prompt?.substring(0, 100) + '...'}
                                                                                        >
                                                                                            <span className="text-sm">{opt.emoji}</span>
                                                                                            <span>{opt.label}</span>
                                                                                        </button>
                                                                                    );
                                                                                })}
                                                                            </div>
                                                                        </div>
                                                                    )}

                                                                    {/* Teszt k\u00e9p v\u00e1laszt\u00f3 (Vizu\u00e1lis / OCR m\u00f3dhoz) */}
                                                                    {isVis && (
                                                                        <div className="flex flex-col gap-2 p-2 bg-indigo-50/40 dark:bg-indigo-900/10 rounded-lg border border-indigo-100 dark:border-indigo-800/30">
                                                                            <div className="flex items-center justify-between">
                                                                                <span className="text-[10px] font-black text-indigo-600 dark:text-indigo-400 uppercase tracking-wider">
                                                                                    {effectiveTask === 'ocr' ? `OCR ${translate('common.preview')}` : `${translate('models.capabilities.vision')} ${translate('common.preview')}`} – {translate('common.filter')}:
                                                                                </span>
                                                                                <span className="text-[10px] text-slate-400">
                                                                                    {VISION_TEST_IMAGES.find(i => i.id === selectedVisionImageId)?.name}
                                                                                </span>
                                                                            </div>
                                                                            <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-thin">
                                                                                {VISION_TEST_IMAGES.map(img => {
                                                                                    const isSelected = selectedVisionImageId === img.id;
                                                                                    // Dinamikusan generált Canvas k\u00e9pek
                                                                                    const previewSrc = img.id === 'text_ocr' ? generateOCRTestImage()
                                                                                        : img.id === 'canvas' ? generateVisionTestImage()
                                                                                        : (visionImagePreviews[img.id] || img.url || '');
                                                                                    return (
                                                                                        <button
                                                                                            key={img.id}
                                                                                            type="button"
                                                                                            onClick={() => {
                                                                                                setSelectedVisionImageId(img.id as VisionTestImageId);
                                                                                                // El\u0151t\u00f6lt\u00e9s gyors\u00edt\u00f3t\u00e1rba
                                                                                                if (img.url && !visionImagePreviews[img.id]) {
                                                                                                    fetchImageAsDataUrl(img.url, img.mime).then(dataUrl =>
                                                                                                        setVisionImagePreviews(prev => ({ ...prev, [img.id]: dataUrl }))
                                                                                                    );
                                                                                                }
                                                                                            }}
                                                                                            className={`relative flex-shrink-0 rounded-lg overflow-hidden transition-all ${
                                                                                                isSelected
                                                                                                    ? 'ring-2 ring-indigo-500 ring-offset-1 scale-105 shadow-md'
                                                                                                    : 'ring-1 ring-slate-200 dark:ring-slate-700 hover:ring-indigo-300 hover:scale-102 opacity-70 hover:opacity-100'
                                                                                            }`}
                                                                                            title={img.desc}
                                                                                        >
                                                                                            {previewSrc ? (
                                                                                                <img
                                                                                                    src={previewSrc}
                                                                                                    alt={img.name}
                                                                                                    className="w-[72px] h-[54px] object-cover"
                                                                                                    loading="lazy"
                                                                                                />
                                                                                            ) : (
                                                                                                <div className="w-[72px] h-[54px] bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-2xl">
                                                                                                    {img.emoji}
                                                                                                </div>
                                                                                            )}
                                                                                            {isSelected && (
                                                                                                <div className="absolute inset-0 bg-indigo-500/20 flex items-center justify-center">
                                                                                                    <span className="text-white text-base drop-shadow font-bold">\u2713</span>
                                                                                                </div>
                                                                                            )}
                                                                                            <div className="absolute bottom-0 left-0 right-0 bg-black/50 text-white text-[8px] text-center px-0.5 py-0.5 leading-tight truncate">
                                                                                                {img.emoji} {img.name}
                                                                                            </div>
                                                                                        </button>
                                                                                    );
                                                                                })}
                                                                            </div>
                                                                            <p className="text-[9px] text-slate-400 italic">
                                                                                {VISION_TEST_IMAGES.find(i => i.id === selectedVisionImageId)?.desc}
                                                                            </p>
                                                                        </div>
                                                                    )}

                                                                    {/* Nem vizu\u00e1lis tesztek le\u00edr\u00e1sa */}
                                                                    {!isVis && (
                                                                        <div className={`flex gap-2 items-center p-2 rounded-lg border text-[11px] text-slate-600 dark:text-slate-300 ${
                                                                            effectiveTask === 'image' ? 'bg-pink-50/50 dark:bg-pink-900/10 border-pink-100 dark:border-pink-800/30' :
                                                                            effectiveTask === 'audio' ? 'bg-amber-50/50 dark:bg-amber-900/10 border-amber-100 dark:border-amber-800/30' :
                                                                            effectiveTask === 'code'  ? 'bg-violet-50/50 dark:bg-violet-900/10 border-violet-100 dark:border-violet-800/30' :
                                                                            effectiveTask === 'video' ? 'bg-sky-50/50 dark:bg-sky-900/10 border-sky-100 dark:border-sky-800/30' :
                                                                            'bg-slate-50/50 dark:bg-slate-800/30 border-slate-100 dark:border-slate-700'
                                                                        }`}>
                                                                            <span className="text-lg">{currentOption.label.split(' ')[0]}</span>
                                                                            <span><b>{currentOption.label.slice(currentOption.label.indexOf(' ')+1)}:</b> {currentOption.desc}</span>
                                                                        </div>
                                                                    )}
                                                                </div>
                                                            );
                                                        })()}

                                                        <div className="flex items-center justify-between flex-wrap gap-2">
                                                            <button
                                                                type="button"
                                                                onClick={(e) => handleTest(e, { ...model, testTask: (testTypeOverride[model.id] || model.testTask) as any })}
                                                                disabled={isTesting}
                                                                className="flex items-center gap-2 px-3 py-1.5 bg-emerald-100 text-emerald-700 hover:bg-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-400 dark:hover:bg-emerald-900/50 rounded-lg text-xs font-bold transition-colors disabled:opacity-50"
                                                            >
                                                                {isTesting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
                                                                {translate('models.test')}
                                                            </button>
                                                            <div className="flex items-center gap-2">
                                                                {/* HIBA #5 javítás: Tartalék modell gomb.
                                                                    Beállítja a modellt a fallbackModel1/2/3 valamelyikére
                                                                    (az első üres helyre). Ha már be van állítva tartaléknak,
                                                                    kiveszi onnan. */}
                                                                <button
                                                                    type="button"
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        e.preventDefault();
                                                                        // HIBA #5 javítás: Tartalék modell toggle.
                                                                        // Ha már be van állítva tartaléknak, kiveszi.
                                                                        const ps = { ...providerSettings };
                                                                        const isAlreadyFallback = ps.fallbackModel1 === model.id || ps.fallbackModel2 === model.id || ps.fallbackModel3 === model.id;
                                                                        if (isAlreadyFallback) {
                                                                            if (ps.fallbackModel1 === model.id) ps.fallbackModel1 = undefined;
                                                                            if (ps.fallbackModel2 === model.id) ps.fallbackModel2 = undefined;
                                                                            if (ps.fallbackModel3 === model.id) ps.fallbackModel3 = undefined;
                                                                        } else {
                                                                            // Első üres helyre tesszük.
                                                                            if (!ps.fallbackModel1) ps.fallbackModel1 = model.id;
                                                                            else if (!ps.fallbackModel2) ps.fallbackModel2 = model.id;
                                                                            else if (!ps.fallbackModel3) ps.fallbackModel3 = model.id;
                                                                            else {
                                                                                // Ha mind a 3 hely foglalt, felülírjuk a 3.-at.
                                                                                ps.fallbackModel3 = model.id;
                                                                            }
                                                                        }
                                                                        // HIBA 1 JAVÍTÁS: A fallbackModel1/2/3 beállításakor
                                                                        // is hívjuk a setProviderSettings-t, és azonnal
                                                                        // perzisztáljuk a localStorage-be.
                                                                        setProviderSettings(ps);
                                                                        try {
                                                                            localStorage.setItem('provider_settings', JSON.stringify(ps));
                                                                        } catch {}
                                                                        // modelSettings-ben is megjelöljük (gyorsabb UI frissítés).
                                                                        saveModelSetting(model.id, { isFallback: !isAlreadyFallback }, model.providerId);
                                                                    }}
                                                                    className={`flex items-center gap-1 px-2 py-1.5 rounded-lg text-[10px] font-bold transition-colors ${
                                                                        isFallback
                                                                        ? 'bg-amber-500 text-white hover:bg-amber-600'
                                                                        : 'bg-amber-50 text-amber-700 hover:bg-amber-100 dark:bg-amber-900/30 dark:text-amber-400 dark:hover:bg-amber-900/50 border border-amber-200 dark:border-amber-800'
                                                                    }`}
                                                                    // HIBA JAVÍTÁS (2026-10-03): A tooltip egyértelműsítve,
                                                                    // jelezve, hogy a "Tartalék" gomb az első ÜRES slot-ba
                                                                    // teszi a modellt — nem az aktuális slot-ba. A
                                                                    // felhasználó használja inkább a "✓ Kiválaszt"
                                                                    // gombot, ha az aktuális slot-ba akarja tenni.
                                                                    title={'Tartalék modell beállítása — az első ÜRES tartalék slot-ba teszi (nem az aktuális slot-ba). Ha az aktuális slot-ba akarod tenni, használd a "✓ Kiválaszt" gombot!'}
                                                                >
                                                                    🛟 Tartalék (üres slot-ba)
                                                                </button>
                                                                {/* HIBA #5 javítás: Alapértelmezett modell gomb.
                                                                    A modell képessége alapján beállítja a megfelelő
                                                                    defaultXModel-t (defaultTextModel, defaultImageModel, stb.). */}
                                                                <button
                                                                    type="button"
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        e.preventDefault();
                                                                        // HIBA #5 javítás: Alapértelmezett modell beállítása
                                                                        // a képesség alapján (testTask vagy autoTask).
                                                                        const IMAGE_KEYWORDS = ['flux', 'dall-e', 'imagen', 'turbo', 'sdxl', 'stable-diffusion', 'nanobanana', 'playground', 'midjourney', 'unity', 'art', 'draw', 'paint', 'kandinsky', 'wuerstchen', 'pixart', 'cogview', 'deepfloyd', 'emu', 'ideogram', 'janus', 'kolors', 'recraft', 'sana', 'lumina'];
                                                                        const AUDIO_KEYWORDS = ['tts', 'speech', 'audio', 'voice', 'whisper', 'asr', 'sound'];
                                                                        const VIDEO_KEYWORDS = ['veo', 'video', 'sora', 'kling', 'wan', 'animate', 'movie'];
                                                                        const CODE_KEYWORDS = ['code', 'coder', 'codestral', 'starcoder', 'codellama', 'deepseek-coder', 'qwen-coder'];
                                                                        const mid = model.id?.toLowerCase() || '';
                                                                        const task = model.testTask ||
                                                                            (model.isImagen || IMAGE_KEYWORDS.some(k => mid.includes(k)) ? 'image' :
                                                                             model.isVeo || VIDEO_KEYWORDS.some(k => mid.includes(k)) ? 'video' :
                                                                             model.isTTS || AUDIO_KEYWORDS.some(k => mid.includes(k)) ? 'audio' :
                                                                             CODE_KEYWORDS.some(k => mid.includes(k)) ? 'code' :
                                                                             'text');
                                                                        const ps = { ...providerSettings };
                                                                        const isAlreadyDefault =
                                                                            (task === 'text' && ps.defaultTextModel === model.id) ||
                                                                            (task === 'image' && ps.defaultImageModel === model.id) ||
                                                                            (task === 'video' && ps.defaultVideoModel === model.id) ||
                                                                            (task === 'audio' && ps.defaultAudioModel === model.id) ||
                                                                            (task === 'code' && ps.defaultCoderModel === model.id);
                                                                        if (isAlreadyDefault) {
                                                                            // Ha már alapértelmezett, kiveszi.
                                                                            if (task === 'text') ps.defaultTextModel = undefined;
                                                                            if (task === 'image') ps.defaultImageModel = undefined;
                                                                            if (task === 'video') ps.defaultVideoModel = undefined;
                                                                            if (task === 'audio') ps.defaultAudioModel = undefined;
                                                                            if (task === 'code') ps.defaultCoderModel = undefined;
                                                                        } else {
                                                                            if (task === 'text') ps.defaultTextModel = model.id;
                                                                            if (task === 'image') ps.defaultImageModel = model.id;
                                                                            if (task === 'video') ps.defaultVideoModel = model.id;
                                                                            if (task === 'audio') ps.defaultAudioModel = model.id;
                                                                            if (task === 'code') ps.defaultCoderModel = model.id;
                                                                            // HIBA JAVÍTÁS: A "⭐ Alapértelmezett" gombnak azonnal
                                                                            // életbe lépő modellváltást kell okoznia. Korábban csak
                                                                            // a defaultXModel frissült, de a resolveModel() és más
                                                                            // AI hívások az activeModelId / textModel / imageModel
                                                                            // mezőket olvasták — így a választás sosem lépett
                                                                            // érvénybe. Most ezt a négy mezőt is frissítjük:
                                                                            //   1. defaultXModel — tartós alapértelmezett
                                                                            //   2. XModel — jelenleg aktív (ha nem volt külön kiválasztva)
                                                                            //   3. activeModelId — globálisan aktív modell
                                                                            //   4. globalAIProvider — a modell szolgáltatója
                                                                            // Így a "Default" gomb is azonnal él.
                                                                            if (task === 'text') {
                                                                                ps.textModel = ps.textModel || model.id;
                                                                                ps.activeModelId = model.id;
                                                                            }
                                                                            if (task === 'image') {
                                                                                ps.imageModel = ps.imageModel || model.id;
                                                                            }
                                                                            if (task === 'video') {
                                                                                ps.videoModel = ps.videoModel || model.id;
                                                                            }
                                                                            if (task === 'audio') {
                                                                                ps.audioModel = ps.audioModel || model.id;
                                                                            }
                                                                            if (task === 'code') {
                                                                                ps.coderModel = ps.coderModel || model.id;
                                                                            }
                                                                            ps.globalAIProvider = model.providerId as any;
                                                                        }
                                                                        // HIBA 1 JAVÍTÁS: Az alapértelmezett modell beállításakor
                                                                        // is hívjuk a setProviderSettings-t, és azonnal
                                                                        // perzisztáljuk a localStorage-be — így a TextEditor
                                                                        // promptModelId = defaultTextModel || textModel logikája
                                                                        // azonnal érvényesül, és a loadFromBackend sem írja felül.
                                                                        setProviderSettings(ps);
                                                                        try {
                                                                            localStorage.setItem('provider_settings', JSON.stringify(ps));
                                                                        } catch {}
                                                                        saveModelSetting(model.id, { isDefault: !isAlreadyDefault }, model.providerId);
                                                                    }}
                                                                    className={`flex items-center gap-1 px-2 py-1.5 rounded-lg text-[10px] font-bold transition-colors ${
                                                                        isDefaultModel
                                                                        ? 'bg-indigo-600 text-white hover:bg-indigo-700'
                                                                        : 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-900/30 dark:text-indigo-400 dark:hover:bg-indigo-900/50 border border-indigo-200 dark:border-indigo-800'
                                                                    }`}
                                                                    title={'Alapértelmezett modell beállítása a képesség alapján'}
                                                                >
                                                                    ⭐ Alapértelmezett
                                                                </button>
                                                            </div>
                                                        </div>

                                                        {result && (
                                                            <div className={`mt-2 p-3 rounded-lg text-xs font-medium border ${result.success ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-900/20 dark:border-emerald-800 dark:text-emerald-300' : 'bg-red-50 border-red-200 text-red-800 dark:bg-red-900/20 dark:border-red-800 dark:text-red-300'}`}>
                                                                <div className="flex flex-col gap-3">
                                                                    {/* HIBA JAVÍTÁS (2026-10-03): Teszt prompt megjelenítése.
                                                                        A felhasználó látni akarja, hogy milyen prompttal
                                                                        teszteltük a modellt — ez segít értelmezni a választ,
                                                                        különösen kép/video teszteknél. */}
                                                                    {result.testPrompt && (
                                                                        <div className="p-2 bg-blue-50 dark:bg-blue-900/20 rounded border border-blue-200 dark:border-blue-800/50">
                                                                            <div className="flex items-center gap-1 mb-1">
                                                                                <span className="text-[10px] font-black text-blue-600 dark:text-blue-400 uppercase tracking-widest">
                                                                                    📝 Teszt prompt {result.testTask && <span className="opacity-60">({result.testTask})</span>}
                                                                                </span>
                                                                            </div>
                                                                            <div className="whitespace-pre-wrap text-[11px] text-blue-800 dark:text-blue-200 italic">"{result.testPrompt}"</div>
                                                                        </div>
                                                                    )}
                                                                    <div className="whitespace-pre-wrap p-2 bg-white/50 dark:bg-black/20 rounded border border-black/5 leading-relaxed max-h-48 overflow-y-auto scrollbar-thin text-slate-700 dark:text-slate-300">{result.message}</div>

                                                                    {(result.imageUrl || result.videoUrl || result.audioUrl || result.code) && (
                                                                        <div className="flex flex-col gap-4 p-4 bg-indigo-50/30 dark:bg-indigo-900/10 rounded-xl border border-indigo-100/50 dark:border-indigo-800/30 shadow-inner">
                                                                            {result.imageUrl && (
                                                                                <div className="flex flex-col gap-2">
                                                                                    <div className="flex items-center justify-between">
                                                                                        <span className="text-[10px] font-black text-indigo-600 dark:text-indigo-400 uppercase tracking-widest">
                                                                                            {result.message?.toLowerCase().includes('vizuális') || result.message?.toLowerCase().includes('elemzés') ? `${translate('models.capabilities.vision')} ${translate('common.preview')}` : `${translate('common.preview')} ${translate('models.filter.image')}`}
                                                                                        </span>
                                                                                        <div className="flex gap-1 items-center">
                                                                                            <span className="px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-800 text-[9px] font-bold text-indigo-700 dark:text-indigo-300">IMAGE</span>
                                                                                            {/* HIBA JAVÍTÁS (2026-10-22): "Újra" gomb a Pollinations kép újratöltéséhez. */}
                                                                                            {result.imageUrl && result.imageUrl.includes('image.pollinations.ai') && (
                                                                                                <button
                                                                                                    onClick={() => {
                                                                                                        const url = new URL(result.imageUrl!);
                                                                                                        const newSeed = Math.floor(Math.random() * 1000000);
                                                                                                        url.searchParams.set('seed', String(newSeed));
                                                                                                        setTestResult(prev => prev ? { ...prev, imageUrl: url.toString() } : prev);
                                                                                                    }}
                                                                                                    className="px-2 py-0.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded text-[9px] font-bold transition-all"
                                                                                                    title="Kép újratöltése új seed-del"
                                                                                                >↻ Újra</button>
                                                                                            )}
                                                                                        </div>
                                                                                    </div>
                                                                                    <div className="rounded-lg overflow-hidden border border-white dark:border-slate-800 shadow-sm bg-white dark:bg-slate-950">
                                                                                        <img
                                                                                            src={result.imageUrl}
                                                                                            alt="Test result"
                                                                                            className="w-full h-auto max-h-[400px] object-contain"
                                                                                            referrerPolicy="no-referrer"
                                                                                        />
                                                                                    </div>
                                                                                    {result.imageUrl && result.imageUrl.includes('image.pollinations.ai') && (
                                                                                        <div className="text-[10px] text-amber-600 dark:text-amber-400 italic px-2 py-1 bg-amber-50 dark:bg-amber-900/20 rounded">
                                                                                            ⏳ A Pollinations kép generálása 30 másodpercet is igénybe vehet. Ha a kép nem jelenik meg, kattints az "Újra" gombra.
                                                                                        </div>
                                                                                    )}
                                                                                </div>
                                                                            )}

                                                                            {result.videoUrl && (
                                                                                <div className="flex flex-col gap-2">
                                                                                    <div className="flex items-center justify-between">
                                                                                        <span className="text-[10px] font-black text-indigo-600 dark:text-indigo-400 uppercase tracking-widest">{translate('models.filter.video')} {translate('common.preview')}</span>
                                                                                        <span className="px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-800 text-[9px] font-bold text-indigo-700 dark:text-indigo-300">VIDEO</span>
                                                                                    </div>
                                                                                    <div className="rounded-lg overflow-hidden border border-white dark:border-slate-800 shadow-sm bg-black">
                                                                                        <video
                                                                                            src={result.videoUrl}
                                                                                            controls
                                                                                            autoPlay
                                                                                            className="w-full h-auto max-h-[400px]"
                                                                                        />
                                                                                    </div>
                                                                                </div>
                                                                            )}

                                                                            {result.audioUrl && (
                                                                                <div className="flex flex-col gap-2">
                                                                                    <div className="flex items-center justify-between">
                                                                                        <span className="text-[10px] font-black text-indigo-600 dark:text-indigo-400 uppercase tracking-widest">{translate('models.capabilities.audio')} {translate('common.preview')}</span>
                                                                                        <span className="px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-800 text-[9px] font-bold text-indigo-700 dark:text-indigo-300">AUDIO</span>
                                                                                    </div>
                                                                                    <audio
                                                                                        src={result.audioUrl}
                                                                                        controls
                                                                                        autoPlay
                                                                                        className="w-full h-10 filter hue-rotate-15"
                                                                                    />
                                                                                </div>
                                                                            )}

                                                                            {result.code && (
                                                                                <div className="flex flex-col gap-2">
                                                                                    <div className="flex items-center justify-between">
                                                                                        <span className="text-[10px] font-black text-indigo-600 dark:text-indigo-400 uppercase tracking-widest">
                                                                                            {translate('models.capabilities.code')}
                                                                                            {result.codeTask && (
                                                                                                <span className="ml-1 opacity-60 normal-case font-normal">
                                                                                                    ({CODE_TEST_TASKS.find(t => t.id === result.codeTask)?.emoji} {CODE_TEST_TASKS.find(t => t.id === result.codeTask)?.label})
                                                                                                </span>
                                                                                            )}
                                                                                        </span>
                                                                                        <div className="flex gap-1">
                                                                                            <button
                                                                                                onClick={() => {
                                                                                                    const win = window.open('', '_blank');
                                                                                                    if (win) {
                                                                                                        win.document.write(result.code!);
                                                                                                        win.document.close();
                                                                                                    }
                                                                                                }}
                                                                                                className="px-2 py-0.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded text-[9px] font-bold transition-all"
                                                                                                title="Játék megnyitása új fülben (irányítható)"
                                                                                            >↗ Új fül</button>
                                                                                            <button
                                                                                                onClick={(e) => {
                                                                                                    const iframe = (e.currentTarget.closest('.flex.flex-col.gap-2')?.querySelector('iframe') as HTMLIFrameElement);
                                                                                                    if (iframe?.requestFullscreen) {
                                                                                                        iframe.requestFullscreen().catch(() => {});
                                                                                                    }
                                                                                                }}
                                                                                                className="px-2 py-0.5 bg-violet-600 hover:bg-violet-700 text-white rounded text-[9px] font-bold transition-all"
                                                                                                title="Teljes képernyő"
                                                                                            >⛶ Teljes</button>
                                                                                        </div>
                                                                                    </div>
                                                                                    <div className="rounded-lg overflow-hidden border border-white dark:border-slate-800 shadow-sm bg-black h-[400px] relative">
                                                                                        <iframe
                                                                                            srcDoc={result.code}
                                                                                            title="Code Preview"
                                                                                            className="w-full h-full border-0"
                                                                                            sandbox="allow-scripts allow-same-origin allow-popups allow-forms"
                                                                                        />
                                                                                    </div>
                                                                                    <div className="text-[10px] text-slate-500 dark:text-slate-400 italic px-2 py-1 bg-slate-50 dark:bg-slate-900/50 rounded">
                                                                                        💡 Irányítás: kattints a játékra először (fókusz), aztán használd a billentyűzetet/egeret. A "Új fül" gomb új ablakban nyitja, ahol teljesen irányítható.
                                                                                    </div>
                                                                                </div>
                                                                            )}
                                                                        </div>
                                                                    )}
                                                                </div>
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {configuringProvider && (
                <div className="fixed inset-0 z-[1000000000] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
                    <div className="bg-[var(--ui-bg)] rounded-2xl shadow-2xl w-full max-w-md p-6 border border-[var(--ui-border)] animate-fade-in max-h-[90vh] overflow-y-auto">
                        <div className="flex justify-between items-center mb-4">
                            <h3 className="text-lg font-bold text-[var(--text-color)]">{configuringProvider.name} {translate('common.required')}</h3>
                            <button type="button" onClick={(e) => { e.preventDefault(); setConfiguringProvider(null); }} className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full">
                                <X className="w-5 h-5 text-slate-500" />
                            </button>
                        </div>
                        {/* HIBA #4 javítás: szolgáltató-specifikus útmutató a kulcs beszerzéséhez. */}
                        {configuringProvider.id === 'openrouter' && (
                            <p className="text-sm text-amber-700 dark:text-amber-300 mb-3 p-3 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-lg">
                                🔑 OpenRouter API kulcs szükséges. Szerezz be egyet ingyen: <a href="https://openrouter.ai/keys" target="_blank" rel="noopener noreferrer" className="font-bold underline">https://openrouter.ai/keys</a>
                            </p>
                        )}
                        {configuringProvider.id === 'huggingface' && (
                            <p className="text-sm text-amber-700 dark:text-amber-300 mb-3 p-3 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-lg">
                                🔑 HuggingFace token szükséges. Hozz létre egyet (read jogosultság elég): <a href="https://huggingface.co/settings/tokens" target="_blank" rel="noopener noreferrer" className="font-bold underline">https://huggingface.co/settings/tokens</a>
                            </p>
                        )}
                        {configuringProvider.id === 'pollinations' && (
                            <p className="text-sm text-emerald-700 dark:text-emerald-300 mb-3 p-3 bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 rounded-lg">
                                🆓 Pollinations: API kulcs NEM kötelező — alapesetben ingyenes és kulcs nélkül is működik (csak lassabb lehet). Ha van API tokened, opcionálisan megadhatod a gyorsabb kérésekért.
                            </p>
                        )}
                        <p className="text-sm text-slate-600 dark:text-slate-400 mb-4">
                            {translate('common.required')}
                        </p>
                        {/* HIBA JAVÍTÁS (2026-10-03): API kulcs megtekintése
                            kapcsoló. A felhasználó panasza szerint "nem látom
                            az API kulcsot, csak pontokat" — mostantól egy "szem"
                            ikonnal meg lehet tekinteni a kulcsot, hogy a
                            felhasználó ellenőrizni tudja, helyesen adta-e meg. */}
                        <div className="relative">
                            <input
                                type={showApiKey ? 'text' : 'password'}
                                value={tempKey}
                                onChange={(e) => setTempKey(e.target.value)}
                                placeholder="sk-..."
                                className="w-full px-4 py-2 pr-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm focus:ring-2 focus:ring-indigo-500 outline-none mb-4 font-mono"
                            />
                            <button
                                type="button"
                                onClick={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    setShowApiKey(!showApiKey);
                                }}
                                className="absolute right-2 top-2 p-1 text-slate-400 hover:text-indigo-500 transition-colors"
                                title={showApiKey ? 'Kulcs elrejtése' : 'Kulcs megtekintése'}
                            >
                                {showApiKey ? (
                                    // Szem ikon (átcsúszott — nyitott szem, ha látható)
                                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5">
                                        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
                                        <circle cx="12" cy="12" r="3"/>
                                    </svg>
                                ) : (
                                    // Áthúzott szem ikon (ha rejtett)
                                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5">
                                        <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/>
                                        <line x1="1" y1="1" x2="23" y2="23"/>
                                    </svg>
                                )}
                            </button>
                        </div>
                        {tempKey && (
                            <p className="text-[10px] text-slate-400 mb-3">
                                {tempKey.length} karakter • {tempKey.startsWith('sk-') || tempKey.startsWith('sk_') ? 'formátum OK' : 'ellenőrizd a formátumot'}
                            </p>
                        )}
                        <div className="flex justify-between items-center">
                            <a href={configuringProvider.url} target="_blank" rel="noopener noreferrer" className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline font-bold">
                                {translate('common.add')} &rarr;
                            </a>
                            <div className="flex gap-2">
                                <button type="button" onClick={(e) => { e.preventDefault(); setConfiguringProvider(null); }} className="px-4 py-2 rounded-xl text-sm font-bold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 transition-colors">
                                    {translate('common.cancel')}
                                </button>
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.preventDefault();
                                        saveApiKey(configuringProvider.id, tempKey);
                                        setApiKeys(prev => ({ ...prev, [configuringProvider.id]: tempKey }));
                                        setConfiguringProvider(null);
                                        // USER REQUEST: Frissítsük a modelleket azonnal a kulcs mentése után
                                        const refreshPromise = configuringProvider.id === 'google'
                                            ? refreshAvailableModels(true)
                                            : fetchProviderModels(configuringProvider.id);

                                        refreshPromise.then((models) => {
                                            if (configuringProvider.id === 'google') {
                                                setGoogleModels(getAvailableModels().filter(m => m.providerId === 'google'));
                                            } else {
                                                setRealModels(prev => ({
                                                    ...prev,
                                                    [configuringProvider.id]: Array.isArray(models) ? models : []
                                                }));
                                            }
                                        });
                                    }}
                                    className="px-4 py-2 rounded-xl text-sm font-bold bg-indigo-600 text-white hover:bg-indigo-700 transition-colors"
                                >
                                    {translate('common.save')}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
            {/* TASK-5: "Új egyéni szolgáltató hozzáadása" modal.
                A formmezők: név (kötelező), baseUrl (kötelező), API kulcs
                (opcionális — nyílt szervernél üresen hagyható), és a modellek
                listája (kötelező — soronként egy modell ID). A mentés gomb
                validálja a kötelező mezőket, majd meghívja az
                addCustomProvider() segédfüggvényt, ami létrehozza a bejegyzést
                a localStorage.custom_providers tömbben. A modal a
                configuringProvider modal-hoz hasonló stílust használ (z-[…]
                overlay, max-w-md, fade-in animáció, azonos színséma). */}
            {addingCustomProvider && (
                <div className="fixed inset-0 z-[1000000000] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
                    <div className="bg-[var(--ui-bg)] rounded-2xl shadow-2xl w-full max-w-md p-6 border border-[var(--ui-border)] animate-fade-in max-h-[90vh] overflow-y-auto">
                        <div className="flex justify-between items-center mb-4">
                            <h3 className="text-lg font-bold text-[var(--text-color)]">
                                ➕ Új egyéni szolgáltató
                            </h3>
                            <button
                                type="button"
                                onClick={(e) => {
                                    e.preventDefault();
                                    setAddingCustomProvider(false);
                                    setNewProviderError(null);
                                }}
                                className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full"
                            >
                                <X className="w-5 h-5 text-slate-500" />
                            </button>
                        </div>
                        <p className="text-sm text-slate-600 dark:text-slate-400 mb-4">
                            Adj hozzá egy OpenAI-kompatibilis API végpontot. A Story Alive
                            ezután a megadott baseUrl/ chat/completions végponton fog
                            modelleket hívni Bearer hitelesítéssel.
                        </p>

                        {/* Kötelező: Név */}
                        <div className="mb-4">
                            <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                                Név <span className="text-red-500">*</span>
                            </label>
                            <input
                                type="text"
                                value={newProviderName}
                                onChange={(e) => setNewProviderName(e.target.value)}
                                placeholder="pl. Saját szerver"
                                className="w-full px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm focus:ring-2 focus:ring-violet-500 outline-none"
                            />
                        </div>

                        {/* Kötelező: Base URL */}
                        <div className="mb-4">
                            <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                                Base URL <span className="text-red-500">*</span>
                            </label>
                            <input
                                type="text"
                                value={newProviderBaseUrl}
                                onChange={(e) => setNewProviderBaseUrl(e.target.value)}
                                placeholder="https://api.example.com/v1"
                                className="w-full px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm focus:ring-2 focus:ring-violet-500 outline-none font-mono"
                            />
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                                OpenAI-kompatibilis végpont (a <code className="font-mono">/chat/completions</code> végpontnak elérhetőnek kell lennie).
                            </p>
                        </div>

                        {/* Opcionális: API kulcs */}
                        <div className="mb-4">
                            <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                                API kulcs <span className="text-slate-400 font-normal">(opcionális)</span>
                            </label>
                            <input
                                type={showApiKey ? 'text' : 'password'}
                                value={newProviderApiKey}
                                onChange={(e) => setNewProviderApiKey(e.target.value)}
                                placeholder="Bearer token (opcionális nyílt szervernél)"
                                className="w-full px-4 py-2 pr-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm focus:ring-2 focus:ring-violet-500 outline-none font-mono"
                            />
                            <button
                                type="button"
                                onClick={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    setShowApiKey(!showApiKey);
                                }}
                                className="mt-1 text-[11px] text-violet-600 dark:text-violet-400 hover:underline"
                            >
                                {showApiKey ? '🔒 Kulcs elrejtése' : '👁 Kulcs megtekintése'}
                            </button>
                        </div>

                        {/* Kötelező: Modellek listája */}
                        <div className="mb-4">
                            <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                                Modellek <span className="text-red-500">*</span>
                            </label>
                            <textarea
                                value={newProviderModels}
                                onChange={(e) => setNewProviderModels(e.target.value)}
                                placeholder={'gpt-4o\nmy-model-7b\nqwen-2.5'}
                                rows={5}
                                className="w-full px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm focus:ring-2 focus:ring-violet-500 outline-none font-mono resize-y"
                            />
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                                Soronként egy modell ID. Ezek lesznek a kiválasztható modellek ehhez a szolgáltatóhoz.
                            </p>
                        </div>

                        {/* Hibaüzenet, ha validáció elbukik */}
                        {newProviderError && (
                            <div className="mb-4 p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg">
                                <p className="text-sm text-red-700 dark:text-red-300 font-bold">
                                    ⚠ {newProviderError}
                                </p>
                            </div>
                        )}

                        {/* Gombok: Mégse / Mentés */}
                        <div className="flex justify-end gap-2">
                            <button
                                type="button"
                                onClick={(e) => {
                                    e.preventDefault();
                                    setAddingCustomProvider(false);
                                    setNewProviderError(null);
                                }}
                                className="px-4 py-2 rounded-xl text-sm font-bold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 transition-colors"
                            >
                                {translate('common.cancel') || 'Mégse'}
                            </button>
                            <button
                                type="button"
                                onClick={(e) => {
                                    e.preventDefault();
                                    // Validáció: kötelező mezők ellenőrzése.
                                    const name = newProviderName.trim();
                                    const baseUrl = newProviderBaseUrl.trim();
                                    const models = newProviderModels
                                        .split('\n')
                                        .map(s => s.trim())
                                        .filter(s => s.length > 0);

                                    if (!name) {
                                        setNewProviderError('A név megadása kötelező.');
                                        return;
                                    }
                                    if (!baseUrl) {
                                        setNewProviderError('A Base URL megadása kötelező.');
                                        return;
                                    }
                                    // URL formátum ellenőrzés (laza — elfogadunk http/https
                                    // URL-t, de akár localhost-t is).
                                    try {
                                        const u = new URL(baseUrl);
                                        if (!['http:', 'https:'].includes(u.protocol)) {
                                            setNewProviderError('A Base URL csak http:// vagy https:// protokollt támogat.');
                                            return;
                                        }
                                    } catch {
                                        setNewProviderError('A Base URL formátuma érvénytelen (pl. "https://api.example.com/v1").');
                                        return;
                                    }
                                    if (models.length === 0) {
                                        setNewProviderError('Legalább egy modell ID-t meg kell adni (soronként egyet).');
                                        return;
                                    }

                                    // Mentés — az addCustomProvider generálja az ID-t és
                                    // a createdAt időbélyeget, és frissíti a localStorage-t.
                                    addCustomProviderFn({
                                        name,
                                        baseUrl,
                                        apiKey: newProviderApiKey.trim(),
                                        models
                                    });

                                    // Modal bezárása és űrlap mezőinek visszaállítása.
                                    setAddingCustomProvider(false);
                                    setNewProviderName('');
                                    setNewProviderBaseUrl('');
                                    setNewProviderApiKey('');
                                    setNewProviderModels('');
                                    setNewProviderError(null);

                                    // State frissítés, hogy a PROVIDERS lista és a
                                    // modell lista újra-renderelődjön (a customProvidersVersion
                                    // függőség miatt a useMemo újra lefut).
                                    setCustomProvidersVersion(v => v + 1);
                                    // Modell lista frissítése, hogy a getAvailableModels
                                    // regisztrálja az új custom provider modelljeit.
                                    setGoogleModels(getAvailableModels());

                                    logger.info(`[TASK-5] Új egyéni szolgáltató hozzáadva: "${name}" (${baseUrl}, ${models.length} modell)`, 'ModelManager');
                                }}
                                className="px-4 py-2 rounded-xl text-sm font-bold bg-violet-600 text-white hover:bg-violet-700 transition-colors"
                            >
                                {translate('common.save') || 'Mentés'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
            {confirmBlacklist && (
                <div className="fixed inset-0 z-[1000000] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
                    <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-sm p-6 border border-slate-200 dark:border-slate-800 animate-fade-in">
                        <h3 className="text-lg font-bold text-slate-800 dark:text-white mb-2">{translate('common.confirm')}: {translate('models.blacklist')}?</h3>
                        <p className="text-sm text-slate-600 dark:text-slate-400 mb-6">
                            {translate('common.selected')}: <span className="font-bold text-slate-800 dark:text-white">{confirmBlacklist.displayName}</span>
                        </p>
                        <div className="flex justify-end gap-2">
                            <button type="button" onClick={() => setConfirmBlacklist(null)} className="px-4 py-2 rounded-xl text-sm font-bold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 transition-colors">
                                {translate('common.cancel')}
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    saveModelSetting(confirmBlacklist.id, { blacklisted: true }, confirmBlacklist.providerId);
                                    setConfirmBlacklist(null);
                                }}
                                className="px-4 py-2 rounded-xl text-sm font-bold bg-red-600 text-white hover:bg-red-700 transition-colors"
                            >
                                {translate('models.blacklist')}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};
