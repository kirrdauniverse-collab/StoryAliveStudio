import React, { useState, useRef, useEffect } from 'react';
import { TOOLTIPS } from './tooltips';
import { StorySettings, GENRES, MOODS, AI_STYLES, LENGTH_OPTIONS, TRANS_STYLES, ANALYSIS_TYPES, TARGET_LANGUAGES, ModelCapability } from '../types';
import { generateComplexContent, getAvailableModels } from '../services/geminiService';
import { Wand2, Loader2, ImagePlus, X, PenTool, BookOpen, AlertTriangle, StopCircle, Bot, Minus, Plus, Trash2, User, MapPin, RotateCw, Save } from './Icons';
import { ModelManager } from './ModelManager';
import { CounterInput } from './CounterInput';
import { logger } from '../services/loggerService';
import { inferProviderFromModelId } from '../services/ai/aiBase';
import { beginNormalModeBudget, endNormalModeBudget } from '../services/ai/normalModeBudget';
import { t as translate } from '../services/i18n';

interface AIGeneratorProps {
    project: any;
    updateProject: (p: any) => void;
    onGenerate: (text: string, title?: string) => void;
    showToast: (msg: string, type: 'success' | 'error' | 'info') => void;
    providerSettings: any;
    setProviderSettings: (s: any) => void;
}

type GenerationMode = 'STORY' | 'TRANSLATION' | 'ANALYSIS' | 'BIBLE';

const AIGenerator: React.FC<AIGeneratorProps> = ({ project, updateProject, onGenerate, showToast, providerSettings, setProviderSettings }) => {
    const savedForm = (() => { try { return JSON.parse(localStorage.getItem('sa_ai_writer_form') || '{}'); } catch { return {}; } })();
    const [mode, setMode] = useState<GenerationMode>(savedForm.mode || 'STORY');
    // JAVÍTÁS (2026-11-02): Prompt mód — szerkesztő tartalom alapján (alapértelmezett)
    // vagy teljesen izolált (csak a megadott prompt). STORY módban ez határozza meg,
    // hogy az AI a szerkesztőben lévő tartalmat folytatja/bővíti (true), vagy a
    // megadott promptból nulláról generál (false).
    const [useEditorAsBasis, setUseEditorAsBasis] = useState<boolean>(savedForm.useEditorAsBasis !== false);
    const [settings, setSettings] = useState<StorySettings>({
        genre: savedForm.settings?.genre || GENRES[0],
        mood: savedForm.settings?.mood || MOODS[0],
        style: savedForm.settings?.style || AI_STYLES[0],
        lengthCategory: savedForm.settings?.lengthCategory || 'short_story',
        customWordCount: savedForm.settings?.customWordCount || LENGTH_OPTIONS['short_story'].defaultWords,
        prompt: savedForm.settings?.prompt || '',
        customInstruction: savedForm.settings?.customInstruction || ''
    } as StorySettings);
    useEffect(() => {
        try { const { referenceImage, referenceImageMimeType, ...rest } = settings as any;
          localStorage.setItem('sa_ai_writer_form', JSON.stringify({ mode, useEditorAsBasis, settings: rest })); } catch {}
    }, [mode, useEditorAsBasis, settings]);
    const [extraParams, setExtraParams] = useState({
        targetLanguage: TARGET_LANGUAGES[0],
        transStyle: TRANS_STYLES[0],
        analysisType: ANALYSIS_TYPES[0]
    });
    const [loading, setLoading] = useState(false);
    const [analysisResult, setAnalysisResult] = useState<string>('');
    const [analysisError, setAnalysisError] = useState<string>('');
    // Kettős elemzési mód (2026-12-19, Sanyi döntése): alapértelmezett a
    // biztonságos részletelemzés, a teljes kézirat elemzése külön választható.
    const [analysisScope, setAnalysisScope] = useState<'excerpt' | 'full'>('excerpt');
    const [biblePreview, setBiblePreview] = useState<{ bible: any; contentHash: string; bibleHash: string; projectId: string } | null>(null);
    const analysisRequestRef = useRef(0);
    const simpleHash = (value: string) => { let h = 0; for (let i = 0; i < value.length; i++) { h = ((h << 5) - h + value.charCodeAt(i)) | 0; } return String(h); };
    // HIBA JAVÍTÁS (2026-10-04): A selectedModel induláskor a
    // providerSettings.textModel-ből inicializálódjon — ne 'auto'-ból.
    // Így minden AI munka a SettingsModule-ben beállított fő modellt használja.
    const [selectedModel, setSelectedModel] = useState<string>(providerSettings?.textModel || providerSettings?.defaultTextModel || 'auto');
    const [availableModels, setAvailableModels] = useState<ModelCapability[]>([]);
    const abortControllerRef = useRef<AbortController | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    // ══════════════════════════════════════════════════════════
    //  Task 3: Stílus Variációk — alternatív hangulatú újra-generálás
    //  6 kattintható kis gomb, amelyek a meglévő prompt-ot kiegészítve
    //  (suffix) újra generálják a történetet más-más hangulat/tónus
    //  beállítással. Csak a "Történet" (STORY) módban jelennek meg,
    //  és csak ha már van prompt a textarea-ban. A gombok a generálás
    //  gomb felett jelennek meg, színkódolt gradiensekkel + hover
    //  scale-105 effekt.
    // ══════════════════════════════════════════════════════════
    const [activeStyle, setActiveStyle] = useState<string | null>(null);

    const STYLE_VARIATIONS: { id: string; emoji: string; label: string; suffix: string; gradient: string }[] = [
        { id: 'dramatic',      emoji: '🌙', label: 'Drámai',      suffix: ' drámai, feszült tónusban, erős érzelmekkel',    gradient: 'from-slate-600 to-slate-800' },
        { id: 'visionary',     emoji: '🌈', label: 'Víziós',      suffix: ' vizionárius, költői, képekben gazdag stílusban', gradient: 'from-fuchsia-500 to-pink-500' },
        { id: 'action',        emoji: '⚡', label: 'Akció',       suffix: ' gyors tempójú, akció dús, feszült stílusban',   gradient: 'from-amber-500 to-orange-500' },
        { id: 'contemplative', emoji: '💭', label: 'Elmélkedő', suffix: ' elgondolkodó, filozófiai, mély stílusban',       gradient: 'from-blue-500 to-cyan-500' },
        { id: 'lighthearted',  emoji: '😄', label: 'Könnyed',     suffix: ' könnyed, humoros, olvasmányos stílusban',       gradient: 'from-emerald-500 to-teal-500' },
        { id: 'dark',          emoji: '🖤', label: 'Sötét',       suffix: ' sötét, komor, feszült atmoszférában',          gradient: 'from-zinc-700 to-zinc-900' },
    ];

    // ══════════════════════════════════════════════════════════
    //  Task 3: Szószám & Becsült Olvasási Idő — élő statisztika
    //  A "Történet" tab prompt textarea-ja alatt jelenik meg, és
    //  valós időben frissül ahogy a felhasználó gépel. A becsült
    //  olvasási idő = (szavak × 5) / 200 szó/perc, feltételezve,
    //  hogy a generált történet kb. 5x hosszabb lesz a prompt-nál.
    //  Ha a prompt első sora rövid (≤ 60 kar.) és van további sor,
    //  akkor azt lehetséges címként ("cím javaslat") jelöljük.
    // ══════════════════════════════════════════════════════════
    const promptWordCount = settings.prompt.trim() ? settings.prompt.trim().split(/\s+/).length : 0;
    const estimatedReadingMinutes = (promptWordCount * 5) / 200; // 5x-es bővítés, 200 szó/perc
    const promptFirstLine = settings.prompt.split('\n')[0].trim();
    const isTitleSuggestion = promptWordCount > 0 && settings.prompt.includes('\n') && promptFirstLine.length > 0 && promptFirstLine.length <= 60;

    useEffect(() => {
        setAvailableModels(getAvailableModels());
    }, []);

    // HIBA JAVÍTÁS (2026-10-04): Ha a providerSettings.textModel megváltozik
    // (pl. a felhasználó a SettingsModule-ben más modellt állít be), és a
    // selectedModel még 'auto' vagy elavult, frissítsük.
    useEffect(() => {
        const mainTextModel = providerSettings?.textModel || providerSettings?.defaultTextModel;
        if (mainTextModel && (selectedModel === 'auto' || selectedModel !== mainTextModel)) {
            // Csak akkor frissítünk, ha a selectedModel nem egy explicit
            // modellválasztás eredménye (pl. a felhasználó nem választott
            // modellt az AIGenerator popup-ban). Ezt úgy détektáljuk, hogy
            // a selectedModel 'auto'-e, vagy nem egyezik a textModel-lel.
            // BIZTONSÁGOS frissítés: csak ha 'auto' volt.
            if (selectedModel === 'auto') {
                setSelectedModel(mainTextModel);
            }
        }
    }, [providerSettings?.textModel, providerSettings?.defaultTextModel]);

    const handleAbort = () => {
        if (abortControllerRef.current) {
            abortControllerRef.current.abort();
            logger.info("AI Generálás megszakítva a felhasználó által.", "AIGenerator");
        }
    };

    const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) {
            const reader = new FileReader();
            reader.onloadend = () => {
                const result = reader.result as string;

                // Auto-convert BMP to JPEG to avoid API errors (Gemini doesn't support BMP)
                if (file.type === 'image/bmp') {
                    const img = new Image();
                    img.onload = () => {
                        const canvas = document.createElement('canvas');
                        canvas.width = img.width;
                        canvas.height = img.height;
                        const ctx = canvas.getContext('2d');
                        if (ctx) {
                            ctx.drawImage(img, 0, 0);
                            const jpegUrl = canvas.toDataURL('image/jpeg');
                            setSettings({
                                ...settings,
                                referenceImage: jpegUrl,
                                referenceImageMimeType: 'image/jpeg'
                            });
                        }
                    };
                    img.src = result;
                } else {
                    setSettings({
                        ...settings,
                        referenceImage: result,
                        referenceImageMimeType: file.type
                    });
                }
            };
            reader.readAsDataURL(file);
        }
    };

    const removeImage = () => {
        setSettings({
            ...settings,
            referenceImage: undefined,
            referenceImageMimeType: undefined
        });
        if (fileInputRef.current) fileInputRef.current.value = '';
    };

    // ══════════════════════════════════════════════════════════
    //  Task 3: Refaktorált generálási logika.
    //  A `executeGeneration` végzi a tényleges AI hívást. A `handleSubmit`
    //  (form submit) ÉS a "Stílus Variációk" gombok is ezt hívják. Az
    //  opcionális `promptOverride` paraméterrel a stílus gombok egy
    //  kiegészített prompt-tal (eredeti prompt + stílus suffix) tudnak
    //  újra generálni anélkül, hogy a settings.prompt state-et módosítanák
    //  (így az eredeti prompt megmarad a textarea-ban).
    // ══════════════════════════════════════════════════════════
    const executeGeneration = async (promptOverride?: string) => {
        const effectivePrompt = promptOverride !== undefined ? promptOverride : settings.prompt;

        const isContextBased = mode === 'TRANSLATION' || mode === 'ANALYSIS';
        // JAVÍTÁS (2026-11-02): Izolált STORY módban kötelező a prompt, mert
        // a szerkesztő tartalom nem kerül elküldésre — csak a prompt alapján
        // generál az AI. Szerkesztő-alapú módban a prompt opcionális (az AI
        // a meglévő tartalmat folytathatja).
        const requiresPrompt = (mode === 'STORY' && !useEditorAsBasis) || isContextBased;
        const hasContext = isContextBased ? !!project.content : (useEditorAsBasis && !!project.content);
        if (!effectivePrompt && !hasContext && requiresPrompt && !settings.referenceImage) {
            showToast(useEditorAsBasis ? 'Adj meg egy témát vagy használj szerkesztő tartalmat!' : 'Adj meg egy témát (izolált módban kötelező)!', 'error');
            return;
        }
        if (!effectivePrompt && mode === 'STORY' && !useEditorAsBasis && !settings.referenceImage) {
            showToast('Izolált módban kötelező megadni egy témát/leírást!', 'error');
            return;
        }

        logger.info(`AI Generálás Kérés: Mód=${mode}, Műfaj=${settings.genre}, Stílus=${settings.style}, Hossz=${settings.customWordCount}, PromptMód=${useEditorAsBasis ? 'szerkesztő-alapú' : 'izolált'}`, "AIGenerator");

        // Check for mature content permission
        if (settings.genre === 'Erotikus (18+)') {
            const providerSettings = localStorage.getItem('provider_settings');
            const parsed = providerSettings ? JSON.parse(providerSettings) : {};
            if (!parsed.allowMatureContent) {
                logger.warn("Felnőtt tartalom kísérlet blokkolva (18+ tiltva).", "AIGenerator");
                showToast('A felnőtt tartalmak generálásához engedélyezd a 18+ opciót a Beállításokban!', 'error');
                return;
            }
        }

        setLoading(true);
        abortControllerRef.current = new AbortController();
        const normalBudgetScope = providerSettings?.nightShiftEnabled === false ? beginNormalModeBudget() : null;

        try {
            if (mode === 'ANALYSIS') {
                setBiblePreview(null);
                setAnalysisResult('');
                setAnalysisError('');
                const requestId = ++analysisRequestRef.current;
                const analysisModel = (project.aiModels && project.aiModels.analysis) || selectedModel;
                if (analysisScope === 'full' && extraParams.analysisType === 'Karakter és Helyszín kinyerés') {
                    // Teljes kézirat: Story Bible előnézet készül, mentés csak
                    // külön jóváhagyással, a kézirat soha nem módosul.
                    const { analyzeStoryForBible } = await import('../services/geminiService');
                    const bible = await analyzeStoryForBible(project.content, project.storyBible, settings.customInstruction, abortControllerRef.current.signal);
                    if (requestId !== analysisRequestRef.current) return;
                    if (!bible || !Array.isArray(bible.characters) || !Array.isArray(bible.locations)) throw new Error('A Story Bible kinyerés eredménye hiányos, előnézet nem készült.');
                    setBiblePreview({ bible, contentHash: simpleHash(project.content || ''), bibleHash: simpleHash(JSON.stringify(project.storyBible || null)), projectId: project.id });
                    setAnalysisResult(JSON.stringify(bible, null, 2));
                    showToast('Story Bible előnézet kész! Mentés csak a külön jóváhagyó gombbal történik.', 'success');
                    return;
                }
                const { analyzeTextOnly } = await import('../services/ai/textOnlyAnalysis');
                const result = await analyzeTextOnly({
                    text: analysisScope === 'full' ? project.content : effectivePrompt,
                    prompt: settings.customInstruction,
                    analysisType: extraParams.analysisType,
                    modelId: analysisModel,
                    signal: abortControllerRef.current.signal,
                });
                setAnalysisResult(result.rawText);
                showToast('Elemzés kész! Az eredmény a szövegmező alatt látható, a kézirat nem módosult.', 'success');
                return;
            }

            const result = await generateComplexContent(mode, {
                prompt: effectivePrompt,
                genre: settings.genre,
                mood: settings.mood,
                style: settings.style,
                // JAVÍTÁS (2026-11-02): STORY módban a useEditorAsBasis határozza meg,
                // hogy a szerkesztő tartalom (project.content) elküldésre kerül-e.
                // TRANSLATION/ANALYSIS módok mindig a szerkesztő tartalmat használják.
                contextText: (mode === 'STORY' && !useEditorAsBasis) ? undefined : project.content,
                targetLanguage: extraParams.targetLanguage,
                transStyle: extraParams.transStyle,
                analysisType: extraParams.analysisType,
                wordCount: settings.customWordCount,
                image: settings.referenceImage,
                imageMimeType: settings.referenceImageMimeType,
                customInstruction: settings.customInstruction,
                modelId: selectedModel,
                storyBible: project.storyBible
            }, abortControllerRef.current.signal);
            onGenerate(result.content, result.title);
            showToast(translate('toast.success'), 'success');
        } catch (err: any) {
            if (err.message === 'ABORTED' || err.name === 'AbortError') {
                const puterMayContinue = inferProviderFromModelId(selectedModel) === 'puter' || selectedModel.toLowerCase().startsWith('puter:') || selectedModel.toLowerCase().startsWith('claude');
                showToast(puterMayContinue ? 'A StoryAlive megszakította a várakozást. A Puter szolgáltatónál a már elindított feladat még futhat; ellenőrizd a szolgáltatói felületet.' : 'A megszakítás elküldve. A szolgáltató a már átvett kérést még befejezheti.', 'info');
            } else {
                console.error(err);
                logger.error(`AI Generálás Hiba: ${err.message}`, "AIGenerator");
                if (mode === 'ANALYSIS') setAnalysisError(err.message || 'Hiba történt az elemzés során.');
                showToast(err.message || translate('toast.error'), 'error');
            }
        } finally {
            if (normalBudgetScope) endNormalModeBudget(normalBudgetScope);
            setLoading(false);
            abortControllerRef.current = null;
        }
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        // A sima "Generálás" gomb alapértelmezett (nincs stílus variáció),
        // töröljük az aktív stílus kijelölést.
        setActiveStyle(null);
        await executeGeneration();
    };

    const ModeTab = ({ id, label, icon, tooltip }: { id: GenerationMode, label: string, icon: React.ReactNode, tooltip?: string }) => (
        <button
            onClick={() => setMode(id)}
            title={tooltip || label}
            className={`flex items-center gap-2 px-6 py-3 rounded-t-xl font-bold transition-all ${mode === id
                ? 'bg-white dark:bg-slate-800 text-indigo-700 dark:text-indigo-400 border-b-4 border-indigo-600 shadow-sm'
                : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
        >
            {icon}
            <span>{label}</span>
        </button>
    );

    return (
        <div className="h-full overflow-y-auto p-4 md:p-10 flex justify-center bg-white dark:bg-slate-900 transition-colors">
            <div className="w-full max-w-4xl flex flex-col">
                <div className="flex-shrink-0 flex overflow-x-auto no-scrollbar border-b border-slate-200 dark:border-slate-700 mb-6">
                    <ModeTab id="STORY" label="Történet" icon={<PenTool className="w-4 h-4" />} tooltip={TOOLTIPS.ai.modeStory} />
                    <ModeTab id="TRANSLATION" label="Fordítás" icon={<Wand2 className="w-4 h-4" />} tooltip={TOOLTIPS.ai.modeTranslation} />
                    <ModeTab id="ANALYSIS" label="Elemzés" icon={<AlertTriangle className="w-4 h-4" />} tooltip={TOOLTIPS.ai.modeAnalysis} />
                    <ModeTab id="BIBLE" label="Story Bible" icon={<BookOpen className="w-4 h-4" />} tooltip={TOOLTIPS.ai.modeBible} />
                </div>

                <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-700 p-6 md:p-10">
                    <form onSubmit={handleSubmit} className="space-y-8">
                        {mode === 'BIBLE' && (
                            <div className="space-y-6">
                                <div className="flex justify-between items-center">
                                    <h3 className="text-lg font-black text-indigo-600 dark:text-indigo-400 uppercase tracking-wider flex items-center gap-2">
                                        <BookOpen className="w-5 h-5" /> Story Bible
                                    </h3>
                                    <button 
                                        type="button"
                                        onClick={() => {
                                            const bible = project.storyBible || { characters: [], locations: [], plotPoints: [], notes: '' };
                                            updateProject({ ...project, storyBible: bible });
                                            showToast("Változtatások rögzítve a memóriában.", "info");
                                        }}
                                        className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold hover:bg-emerald-700 transition-all shadow-lg"
                                    >
                                        <Save className="w-3 h-3" /> {translate('common.save')}
                                    </button>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                    <div className="space-y-4">
                                        <div className="flex justify-between items-center">
                                            <label className="text-sm font-bold text-slate-700 dark:text-slate-300 flex items-center gap-2">
                                                <User className="w-4 h-4" /> Karakterek (Bio & Tech)
                                            </label>
                                            <button 
                                                type="button"
                                                onClick={() => {
                                                    const bible = project.storyBible || { characters: [], locations: [], plotPoints: [], notes: '' };
                                                    bible.characters.push({ id: Date.now().toString(), name: 'Új Karakter', description: '', type: 'bio', importance: 'minor' });
                                                    updateProject({ ...project, storyBible: { ...bible } });
                                                }}
                                                className="p-1.5 bg-indigo-100 dark:bg-indigo-900/40 text-indigo-600 rounded-lg hover:bg-indigo-200"
                                            >
                                                <Plus className="w-4 h-4" />
                                            </button>
                                        </div>
                                        <div className="space-y-3 max-h-64 overflow-y-auto pr-2 no-scrollbar">
                                            {(project.storyBible?.characters || []).map((c: any) => (
                                                <div key={c.id} className="p-3 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 rounded-xl space-y-2">
                                                    <div className="flex gap-2">
                                                        <input 
                                                            className="flex-1 bg-transparent border-b border-slate-300 dark:border-slate-700 font-bold text-sm outline-none focus:border-indigo-500" 
                                                            value={c.name} 
                                                            onChange={(e) => {
                                                                c.name = e.target.value;
                                                                updateProject({...project});
                                                            }}
                                                        />
                                                        <select 
                                                            className="text-[10px] bg-slate-200 dark:bg-slate-800 rounded px-1"
                                                            value={c.type}
                                                            onChange={(e) => {
                                                                c.type = e.target.value;
                                                                updateProject({...project});
                                                            }}
                                                        >
                                                            <option value="bio">Bio</option>
                                                            <option value="tech">Tech</option>
                                                            <option value="other">Egyéb</option>
                                                        </select>
                                                        <button onClick={() => {
                                                            project.storyBible.characters = project.storyBible.characters.filter((x: any) => x.id !== c.id);
                                                            updateProject({...project});
                                                        }} className="text-red-500"><Trash2 className="w-3 h-3" /></button>
                                                    </div>
                                                    <textarea 
                                                        className="w-full bg-transparent text-xs text-slate-500 outline-none resize-none" 
                                                        rows={2} 
                                                        value={c.description}
                                                        placeholder="Leírás, képességek, szerep..."
                                                        onChange={(e) => {
                                                            c.description = e.target.value;
                                                            updateProject({...project});
                                                        }}
                                                    />
                                                </div>
                                            ))}
                                        </div>
                                    </div>

                                    <div className="space-y-4">
                                        <div className="flex justify-between items-center">
                                            <label className="text-sm font-bold text-slate-700 dark:text-slate-300 flex items-center gap-2">
                                                <MapPin className="w-4 h-4" /> Helyszínek & Világ
                                            </label>
                                            <button 
                                                type="button"
                                                onClick={() => {
                                                    const bible = project.storyBible || { characters: [], locations: [], plotPoints: [], notes: '' };
                                                    bible.locations.push({ id: Date.now().toString(), name: 'Új Helyszín', description: '' });
                                                    updateProject({ ...project, storyBible: { ...bible } });
                                                }}
                                                className="p-1.5 bg-indigo-100 dark:bg-indigo-900/40 text-indigo-600 rounded-lg hover:bg-indigo-200"
                                            >
                                                <Plus className="w-4 h-4" />
                                            </button>
                                        </div>
                                        <div className="space-y-3 max-h-64 overflow-y-auto pr-2 no-scrollbar">
                                            {(project.storyBible?.locations || []).map((l: any) => (
                                                <div key={l.id} className="p-3 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 rounded-xl space-y-2">
                                                    <div className="flex gap-2">
                                                        <input 
                                                            className="flex-1 bg-transparent border-b border-slate-300 dark:border-slate-700 font-bold text-sm outline-none focus:border-indigo-500" 
                                                            value={l.name} 
                                                            onChange={(e) => {
                                                                l.name = e.target.value;
                                                                updateProject({...project});
                                                            }}
                                                        />
                                                        <button onClick={() => {
                                                            project.storyBible.locations = project.storyBible.locations.filter((x: any) => x.id !== l.id);
                                                            updateProject({...project});
                                                        }} className="text-red-500"><Trash2 className="w-3 h-3" /></button>
                                                    </div>
                                                    <textarea 
                                                        className="w-full bg-transparent text-xs text-slate-500 outline-none resize-none" 
                                                        rows={2} 
                                                        value={l.description}
                                                        placeholder="Klíma, technológiai szint, hangulat..."
                                                        onChange={(e) => {
                                                            l.description = e.target.value;
                                                            updateProject({...project});
                                                        }}
                                                    />
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                </div>

                                <div className="space-y-2">
                                    <label className="text-sm font-bold text-slate-700 dark:text-slate-300 flex items-center gap-2">Általános Világépítési Jegyzetek</label>
                                    <textarea 
                                        className="w-full p-4 border dark:border-slate-600 rounded-xl bg-slate-50 dark:bg-slate-900 dark:text-white h-32 resize-none focus:ring-2 focus:ring-indigo-500 outline-none" 
                                        placeholder="Mágiarendszer, politikai helyzet, múltbeli események..."
                                        value={project.storyBible?.notes || ''}
                                        onChange={(e) => {
                                            const bible = project.storyBible || { characters: [], locations: [], plotPoints: [], notes: '' };
                                            updateProject({ ...project, storyBible: { ...bible, notes: e.target.value } });
                                        }}
                                    />
                                </div>

                                <div className="p-4 bg-indigo-50 dark:bg-indigo-950/40 rounded-xl border border-indigo-100 dark:border-indigo-900 flex items-center justify-between">
                                    <div className="flex items-center gap-3">
                                        <Bot className="w-10 h-10 text-indigo-500" />
                                        <div>
                                            <h4 className="text-sm font-black text-indigo-700 dark:text-indigo-400 uppercase">AI Adatbányászat</h4>
                                            <p className="text-[10px] text-indigo-600/70 font-bold">Kinyerjük a karaktereket és helyszíneket a meglévő szövegből?</p>
                                        </div>
                                    </div>
                                    <button 
                                        type="button"
                                        onClick={() => {
                                            setMode('ANALYSIS');
                                            setExtraParams({ ...extraParams, analysisType: 'Karakter és Helyszín kinyerés' });
                                            showToast("Válaszd a 'Karakter és Helyszín kinyerés' opciót és kattints a generálásra!", "info");
                                        }}
                                        className="px-4 py-2 bg-indigo-600 text-white rounded-lg text-xs font-black shadow-md hover:bg-indigo-700 flex items-center gap-2"
                                    >
                                        <RotateCw className="w-3 h-3" /> ADATKINYERÉS INDÍTÁSA
                                    </button>
                                </div>
                            </div>
                        )}

                        {mode !== 'BIBLE' && (
                            <>
                        {mode === 'STORY' && (
                            <div className="space-y-6">
                                {/* ══════════════════════════════════════════════════════════
                                    Task 19: Történet sablonok — 8 kattintható kártya
                                    Kattintásra automatikusan kitölti a prompt-ot,
                                    és beállítja a műfajt, hangulatot, stílust.
                                    Gradient háttér (indigo → purple → pink),
                                    hover scale effekt (hover:scale-105).
                                    Toast értesítés: "Sablon betöltve: [név]".
                                    ══════════════════════════════════════════════════════════ */}
                                <div>
                                    <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-3">
                                        📚 Történet Sablonok
                                    </label>
                                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                                        {[
                                            { emoji: '🐉', name: 'Sárkány Küldetés', genre: 'Fantasy', mood: 'Feszült', style: 'Klasszikus Mesélő', prompt: 'Egy fiatal hős elindul, hogy megállítson egy ősi sárkányt, amely évszázadok óta rettegíti a vidéket. A küldetés során titkos szövetségeket, rejtett kincseket és az önfeláldozás igazi jelentését ismeri fel.' },
                                            { emoji: '🚀', name: 'Űr Kalandozás', genre: 'Sci-Fi', mood: 'Reményteli', style: 'Modern Minimalista', prompt: 'Egy űrhajó legénysége ismeretlen bolygórendszerbe érkezik. Felfedezik a bolygó titkait, és szembe kell nézniük azzal a kérdéssel, hogy az emberiség hogyan viselkedik egy idegen civilizációval való első találkozáskor.' },
                                            { emoji: '💕', name: 'Romantikus Találkozás', genre: 'Romantikus', mood: 'Szenvedélyes', style: 'Lírai', prompt: 'Két ember egy könyvesboltban találkozik egy esős estén. A sorsuk lassan összefonódik, miközben mindketten saját múltjuk démonaival küzdenek, és megtanulják, hogy a szeretet néha a legnehezebb választásokat követeli meg.' },
                                            { emoji: '🔪', name: 'Rejtélyes Gyilkosság', genre: 'Krimi', mood: 'Feszült', style: 'Tömör', prompt: 'Egy zárt kastélyban résztvevők gyűlnek össze egy hétvégi vacsorára. Az első este a házigazda holtan marad. Mindenkinek indítéka van — a nyomozónak kevesebb mint 24 órája van megfejteni a rejtélyt, mielőtt a gyilkos ismét lecsap.' },
                                            { emoji: '👻', name: 'Kísérteties Kastély', genre: 'Horror', mood: 'Sötét', style: 'Sötét & Nyers', prompt: 'Egy magányos utazó viharos éjszakán menedéket keres egy elhagyatott kastélyban. Az éjszaka előrehaladtával felfedezi, hogy a kastély falai között valami más is él — valami, ami évszázadok óta éhezik a vérről és a félelemtől.' },
                                            { emoji: '⚔️', name: 'Háborús Hőstett', genre: 'Történelmi', mood: 'Feszült', style: 'Narratív', prompt: 'Egy fiatal katona egy elveszettnek hitt csatában találja magát. Amikor a parancsnokság összeomlik, neki kell átvennie a vezetést, és döntenie kell arról, hogy hány emberéletet áldozzon fel egyetlen stratégiai győzelemért.' },
                                            { emoji: '🧙', name: 'Varázsló Tanonc', genre: 'Fantasy', mood: 'Euforikus', style: 'Humoros', prompt: 'Ebb-erek, a legjobb tanonc az Akadémián — legalábbis ő annak hiszi. Amikor véletlenül kienged egy ősi démon az Archívum mélyéről, a tanoncnak és barátainak meg kell menteniük a várost, mielőtt az összes professzor visszatér a konferenciáról.' },
                                            { emoji: '🌆', name: 'Cyberpunk Jövő', genre: 'Cyberpunk', mood: 'Kaotikus', style: 'Forgatókönyv', prompt: 'A 2099-es Neo-Budapesten egy hacker felfedez egy vállalati összeesküvést, amely az összes ember agyát digitális rabszolgaságba akarja kényszeríteni. Az idő keskenyedik, a város neonfényei izzanak, és az igazi küzdelem csak most kezdődik.' },
                                        ].map((tpl) => (
                                            <button
                                                key={tpl.name}
                                                type="button"
                                                onClick={() => {
                                                    setSettings({
                                                        ...settings,
                                                        genre: tpl.genre,
                                                        mood: tpl.mood,
                                                        style: tpl.style,
                                                        prompt: tpl.prompt
                                                    });
                                                    showToast(`Sablon betöltve: ${tpl.name}`, 'success');
                                                    logger.info(`Történet sablon betöltve: ${tpl.name} (műfaj=${tpl.genre}, hangulat=${tpl.mood}, stílus=${tpl.style})`, "AIGenerator");
                                                }}
                                                className="group relative overflow-hidden rounded-xl p-3 text-left bg-gradient-to-br from-indigo-500 via-purple-500 to-pink-500 text-white shadow-lg shadow-indigo-900/20 hover:scale-105 hover:shadow-xl hover:shadow-purple-900/30 transition-all duration-200 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
                                                title={`${tpl.genre} · ${tpl.mood} · ${tpl.style}`}
                                            >
                                                <div className="flex items-center gap-2 mb-1">
                                                    <span className="text-2xl group-hover:scale-110 transition-transform duration-200">{tpl.emoji}</span>
                                                    <span className="font-black text-xs leading-tight">{tpl.name}</span>
                                                </div>
                                                <div className="text-[10px] font-semibold text-white/80 uppercase tracking-wider">
                                                    {tpl.genre} · {tpl.mood} · {tpl.style}
                                                </div>
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                                    <div>
                                        <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-2">Műfaj</label>
                                        <select className="w-full p-3 border dark:border-slate-600 rounded-xl bg-slate-50 dark:bg-slate-900 dark:text-white" value={settings.genre} onChange={(e) => setSettings({ ...settings, genre: e.target.value })}>
                                            {GENRES.map(g => <option key={g} value={g}>{g}</option>)}
                                        </select>
                                    </div>
                                    <div>
                                        <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-2">Hangulat</label>
                                        <select className="w-full p-3 border dark:border-slate-600 rounded-xl bg-slate-50 dark:bg-slate-900 dark:text-white" value={settings.mood} onChange={(e) => setSettings({ ...settings, mood: e.target.value })}>
                                            {MOODS.map(m => <option key={m} value={m}>{m}</option>)}
                                        </select>
                                    </div>
                                    <div>
                                        <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-2">Stílus</label>
                                        <select className="w-full p-3 border dark:border-slate-600 rounded-xl bg-slate-50 dark:bg-slate-900 dark:text-white" value={settings.style} onChange={(e) => setSettings({ ...settings, style: e.target.value })}>
                                            {AI_STYLES.map(s => <option key={s} value={s}>{s}</option>)}
                                        </select>
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                    <div>
                                        <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-2">Hosszúság (Típus)</label>
                                        <select
                                            className="w-full p-3 border dark:border-slate-600 rounded-xl bg-slate-50 dark:bg-slate-900 dark:text-white"
                                            value={settings.lengthCategory}
                                            onChange={(e) => {
                                                const cat = e.target.value as keyof typeof LENGTH_OPTIONS;
                                                setSettings({
                                                    ...settings,
                                                    lengthCategory: cat,
                                                    customWordCount: LENGTH_OPTIONS[cat].defaultWords
                                                });
                                            }}
                                        >
                                            {Object.entries(LENGTH_OPTIONS).map(([key, val]) => (
                                                <option key={key} value={key}>{val.label}</option>
                                            ))}
                                        </select>
                                    </div>
                                    <div>
                                        <CounterInput 
                                            label="Szavak száma (Cél)"
                                            value={settings.customWordCount}
                                            onChange={v => setSettings({ ...settings, customWordCount: v })}
                                            min={100} max={100000} step={100}
                                        />
                                    </div>
                                </div>
                            </div>
                        )}

                        {mode === 'TRANSLATION' && (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                <div>
                                    <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-2">Célnyelv</label>
                                    <select className="w-full p-3 border dark:border-slate-600 rounded-xl bg-slate-50 dark:bg-slate-900 dark:text-white" value={extraParams.targetLanguage} onChange={(e) => setExtraParams({ ...extraParams, targetLanguage: e.target.value })}>
                                        {TARGET_LANGUAGES.map(l => <option key={l} value={l}>{l}</option>)}
                                    </select>
                                </div>
                                <div>
                                    <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-2">Fordítás Stílusa</label>
                                    <select className="w-full p-3 border dark:border-slate-600 rounded-xl bg-slate-50 dark:bg-slate-900 dark:text-white" value={extraParams.transStyle} onChange={(e) => setExtraParams({ ...extraParams, transStyle: e.target.value })}>
                                        {TRANS_STYLES.map(s => <option key={s} value={s}>{s}</option>)}
                                    </select>
                                </div>
                            </div>
                        )}

                        {mode === 'ANALYSIS' && (
                            <div>
                                <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-2">Elemzés módja</label>
                                <div className="flex gap-2 mb-3">
                                    <button type="button" onClick={() => setAnalysisScope('excerpt')} className={`flex-1 px-3 py-2 rounded-xl text-sm font-bold border-2 ${analysisScope === 'excerpt' ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300' : 'border-slate-300 dark:border-slate-600 text-slate-500'}`}>Részletelemzés</button>
                                    <button type="button" onClick={() => setAnalysisScope('full')} className={`flex-1 px-3 py-2 rounded-xl text-sm font-bold border-2 ${analysisScope === 'full' ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300' : 'border-slate-300 dark:border-slate-600 text-slate-500'}`}>Teljes kézirat elemzése</button>
                                </div>
                                <p className="text-xs text-slate-400 mb-3">{analysisScope === 'excerpt' ? 'Csak a külön szövegmező tartalma kerül elemzésre, semmi nem módosul.' : 'A teljes kézirat kerül elemzésre, az eredmény külön panelen jelenik meg, a kézirat nem módosul. Story Bible mentése csak külön jóváhagyással történik.'}</p>
                                <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-2">Elemzés Típusa</label>
                                <select className="w-full p-3 border dark:border-slate-600 rounded-xl bg-slate-50 dark:bg-slate-900 dark:text-white" value={extraParams.analysisType} onChange={(e) => setExtraParams({ ...extraParams, analysisType: e.target.value })}>
                                    {ANALYSIS_TYPES.map(a => <option key={a} value={a}>{a}</option>)}
                                </select>
                            </div>
                        )}

                        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                            <div className="lg:col-span-2">
                                <div className="flex justify-between items-center mb-2">
                                    <label className="block text-sm font-bold text-slate-700 dark:text-slate-300">Téma / Leírás / Szöveg</label>
                                    <div className="flex items-center gap-2">
                                        <span className="text-xs text-slate-500 dark:text-slate-400">Modell:</span>
                                        <ModelManager
                                            // JAVÍTÁS (2026-11-04, feladat-specifikus modellválasztás):
                                            // A selectedModelId a projekt-specifikus modellből jön
                                            // (project.aiModels[mode]), ha van. Különben a globális
                                            // selectedModel state-ből.
                                            selectedModelId={
                                                (project.aiModels && project.aiModels[mode.toLowerCase()])
                                                ? project.aiModels[mode.toLowerCase()]
                                                : selectedModel
                                            }
                                            onSelect={(m) => {
                                                // JAVÍTÁS (2026-11-04): A választott modellt a
                                                // projekt-specifikus aiModels mezőbe mentjük (az AI
                                                // Író módja alapján: story, translation, analysis),
                                                // NEM a globális providerSettings-be. Így minden AI
                                                // Író funkció külön modellt használhat, és a globális
                                                // alapértelmezett modell nem változik.
                                                const modeKey = mode.toLowerCase();
                                                const newAiModels = { ...(project.aiModels || {}), [modeKey]: m.id };
                                                updateProject({ ...project, aiModels: newAiModels });
                                                setSelectedModel(m.id);
                                            }}
                                            providerSettings={providerSettings}
                                            setProviderSettings={setProviderSettings}
                                            taskType="text"
                                        />
                                    </div>
                                </div>

                            {/* ══════════════════════════════════════════════════════════
                                JAVÍTÁS (2026-11-02): Prompt mód választó —
                                "Szerkesztő tartalom alapján" vs "Teljesen izolált".
                                STORY módban ez határozza meg, hogy az AI a szerkesztőben
                                lévő tartalmat folytatja/bővíti (alapértelmezett), vagy
                                a megadott promptból nulláról generál.
                                TRANSLATION/ANALYSIS módok már a szerkesztő tartalmat
                                használják bemenetként, ott ez a kapcsoló nem jelenik meg.
                                ══════════════════════════════════════════════════════════ */}
                            {mode === 'STORY' && (
                                <div className="mb-3">
                                    <div className="flex gap-2 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                                        <button
                                            type="button"
                                            onClick={() => setUseEditorAsBasis(true)}
                                            className={`flex-1 px-3 py-2 rounded-md text-xs font-bold border-2 transition-all flex items-center justify-center gap-1.5 ${
                                                useEditorAsBasis
                                                    ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300'
                                                    : 'border-transparent text-slate-500 dark:text-slate-400 hover:bg-white dark:hover:bg-slate-700'
                                            }`}
                                            title={translate('ai.promptMode.editorBased')}
                                        >
                                            📝 <span>{translate('ai.promptMode.editorBased')}</span>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setUseEditorAsBasis(false)}
                                            className={`flex-1 px-3 py-2 rounded-md text-xs font-bold border-2 transition-all flex items-center justify-center gap-1.5 ${
                                                !useEditorAsBasis
                                                    ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300'
                                                    : 'border-transparent text-slate-500 dark:text-slate-400 hover:bg-white dark:hover:bg-slate-700'
                                            }`}
                                            title={translate('ai.promptMode.isolated')}
                                        >
                                            🚀 <span>{translate('ai.promptMode.isolated')}</span>
                                        </button>
                                    </div>
                                    <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-1 px-1 leading-tight">
                                        {useEditorAsBasis
                                            ? translate('ai.promptMode.editorBased.desc')
                                            : translate('ai.promptMode.isolated.desc')}
                                    </p>
                                </div>
                            )}

                            <textarea className="w-full p-4 border dark:border-slate-600 rounded-xl bg-slate-50 dark:bg-slate-900 dark:text-white h-48 resize-none focus:ring-2 focus:ring-indigo-500 outline-none mb-4" placeholder={translate('ai.prompt.placeholder')} value={settings.prompt} onChange={(e) => setSettings({ ...settings, prompt: e.target.value })} />

                                {/* ══════════════════════════════════════════════════════════
                                    Task 3: Szószám & Becsült Olvasási Idő — élő statisztika
                                    a prompt textarea alatt (csak STORY módban, ha van
                                    prompt). Valós időben frissül ahogy a felhasználó
                                    gépel. Formátum:
                                    "📝 42 szó · ⏱️ ~1.1 perc eredmény · 🎯 cím javaslat: [...]"
                                    ══════════════════════════════════════════════════════════ */}
                                {mode === 'STORY' && promptWordCount > 0 && (
                                    <div className="flex items-center gap-2 text-xs text-slate-400 -mt-2 mb-4 whitespace-nowrap overflow-hidden">
                                        <span>📝 {promptWordCount} szó</span>
                                        <span aria-hidden="true">·</span>
                                        <span>⏱️ ~{estimatedReadingMinutes.toFixed(1)} perc eredmény</span>
                                        {isTitleSuggestion && (
                                            <>
                                                <span aria-hidden="true">·</span>
                                                <span className="truncate max-w-[240px]">🎯 cím javaslat: {promptFirstLine}</span>
                                            </>
                                        )}
                                    </div>
                                )}
                                
                                <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-2">Egyedi Utasítás (Opcionális)</label>
                                <textarea 
                                    className="w-full p-3 border dark:border-slate-600 rounded-xl bg-slate-50 dark:bg-slate-900 dark:text-white h-20 resize-none focus:ring-2 focus:ring-indigo-500 outline-none text-sm" 
                                    placeholder="Pl.: Ne használj dőlt betűt; Írj E/1 személyben..." 
                                    value={settings.customInstruction || ''} 
                                    onChange={(e) => setSettings({ ...settings, customInstruction: e.target.value })} 
                                />
                                {mode === 'ANALYSIS' && analysisError && (
                        <div className="mt-4 p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-sm whitespace-pre-wrap">{analysisError}</div>
                    )}
                    {mode === 'ANALYSIS' && analysisResult && (
                                    <div className="mt-4">
                                        <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-2">Elemzés eredménye (a kézirat nem módosult)</label>
                                        <pre className="w-full p-3 border dark:border-slate-600 rounded-xl bg-slate-50 dark:bg-slate-900 dark:text-white text-sm whitespace-pre-wrap break-words max-h-80 overflow-auto">{analysisResult}</pre>
                                    </div>
                                )}
                                {mode === 'ANALYSIS' && biblePreview && (
                                    <div className="mt-4 p-3 border-2 border-amber-400 rounded-xl bg-amber-50 dark:bg-amber-900/20">
                                        <p className="text-sm font-bold text-slate-700 dark:text-slate-200 mb-2">Story Bible előnézet — még nincs mentve</p>
                                        <p className="text-xs text-slate-500 dark:text-slate-300 mb-3">Új javaslat: {biblePreview.bible.characters?.length || 0} szereplő, {biblePreview.bible.locations?.length || 0} helyszín, {biblePreview.bible.plotPoints?.length || 0} cselekménypont. Jelenlegi: {project.storyBible?.characters?.length || 0} szereplő, {project.storyBible?.locations?.length || 0} helyszín.</p>
                                        <div className="text-xs text-slate-600 dark:text-slate-200 mb-3 max-h-60 overflow-auto space-y-2">
                                            <div><strong>Szereplők a javaslatban:</strong>{(biblePreview.bible.characters || []).map((c: any, i: number) => { const existing = (project.storyBible?.characters || []).find((e: any) => e.name === c.name); const label = !existing ? 'új' : (existing.description === c.description ? 'meglévő, változatlan' : 'módosított javaslat, a meglévő adat megmarad'); return <div key={i}>• {c.name} — {c.description} <em>({label})</em>{existing && existing.description !== c.description ? <div className="ml-3 text-slate-400">Régi: {existing.description}</div> : null}</div>; })}</div>
                                            <div><strong>Helyszínek a javaslatban:</strong>{(biblePreview.bible.locations || []).map((c: any, i: number) => { const existing = (project.storyBible?.locations || []).find((e: any) => e.name === c.name); const label = !existing ? 'új' : (existing.description === c.description ? 'meglévő, változatlan' : 'módosított javaslat, a meglévő adat megmarad'); return <div key={i}>• {c.name} — {c.description} <em>({label})</em></div>; })}</div>
                                            <div><strong>Cselekménypontok a javaslatban:</strong>{(biblePreview.bible.plotPoints || []).map((c: any, i: number) => <div key={i}>• {c.description} <em>({c.status})</em></div>)}</div>
                                            <p className="text-slate-400">A névegyezés önmagában nem jelent biztos azonosságot. Jóváhagyáskor csak az új bejegyzések adódnak hozzá, a meglévő adatok, a javaslatból hiányzó bejegyzések és a jegyzetek megmaradnak, automatikus törlés vagy felülírás nem történik.</p>
                                        </div>
                                        <div className="flex gap-2">
                                            <button type="button" className="flex-1 px-3 py-2 rounded-xl bg-emerald-600 text-white text-sm font-bold" onClick={async () => {
                                                if (project.id !== biblePreview.projectId || simpleHash(project.content || '') !== biblePreview.contentHash || simpleHash(JSON.stringify(project.storyBible || null)) !== biblePreview.bibleHash) { showToast('Az előnézet elavult, mert a projekt, a kézirat vagy a Story Bible időközben megváltozott. Készíts új kinyerést!', 'error'); setBiblePreview(null); return; }
                                                try {
                                                    const { mergeStoryBiblePreserving } = await import('../services/ai/storyAnalyzer');
                                                    updateProject({ ...project, storyBible: mergeStoryBiblePreserving(project.storyBible, biblePreview.bible) });
                                                } catch (e) {
                                                    showToast('A Story Bible mentése nem sikerült, az előnézet megmaradt. Próbáld újra!', 'error');
                                                    return;
                                                }
                                                setBiblePreview(null);
                                                showToast('Story Bible frissítve a programban, a mentés külön folyamatban történik. A kézirat nem módosult.', 'success');
                                            }}>Story Bible frissítése</button>
                                            <button type="button" className="flex-1 px-3 py-2 rounded-xl bg-slate-500 text-white text-sm font-bold" onClick={() => { setBiblePreview(null); showToast('Előnézet elvetve, semmi nem módosult.', 'success'); }}>Elvetés</button>
                                        </div>
                                    </div>
                                )}
                            </div>
                            <div className="flex flex-col">
                                <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-2">Referencia Kép (opcionális)</label>
                                <div className="flex-grow border-2 border-dashed border-slate-300 dark:border-slate-600 rounded-xl flex items-center justify-center cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-700 relative overflow-hidden group" onClick={() => fileInputRef.current?.click()}>
                                    {settings.referenceImage ? (
                                        <>
                                            <img src={settings.referenceImage} alt="Reference" className="w-full h-full object-cover" />
                                            <button onClick={(e) => { e.stopPropagation(); removeImage(); }} className="absolute top-2 right-2 bg-red-500 text-white p-2 rounded-full shadow-lg hover:bg-red-600 transform scale-0 group-hover:scale-100 transition-transform"><X className="w-4 h-4" /></button>
                                        </>
                                    ) : (
                                        <div className="text-center p-6"><ImagePlus className="w-10 h-10 text-slate-300 mx-auto mb-2" /><p className="text-xs text-slate-400">Inspirációs kép feltöltése</p></div>
                                    )}
                                    <input type="file" ref={fileInputRef} className="hidden" accept="image/*" onChange={handleImageUpload} />
                                </div>
                            </div>
                        </div>

                        {/* ══════════════════════════════════════════════════════════
                            Task 3: Stílus Variációk — 6 alternatív hangulatú gomb
                            a generálás gomb felett (csak STORY módban és ha van
                            prompt). Kattintásra a meglévő prompt-ot kiegészítve
                            (suffix) újra generálja a történetet más tónusban a
                            refaktorált `executeGeneration`-ön keresztül. A gombok
                            színkódoltak (különböző tailwind gradiensek), és hover
                            scale-105 effekt. Az aktív stílus ring kiemoléssel.
                            ══════════════════════════════════════════════════════════ */}
                        {mode === 'STORY' && settings.prompt.trim() && (
                            <div className="space-y-2">
                                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                                    🎭 Stílus Variációk — alternatív hangulatú újra-generálás
                                </label>
                                <div className="flex flex-wrap gap-2">
                                    {STYLE_VARIATIONS.map((sv) => (
                                        <button
                                            key={sv.id}
                                            type="button"
                                            disabled={loading}
                                            onClick={() => {
                                                setActiveStyle(sv.id);
                                                logger.info(`Stílus Variáció: ${sv.label} (id=${sv.id}) — újra generálás kiegészített prompt-tal.`, "AIGenerator");
                                                // A meglévő prompt-ot kiegészítjük a stílus
                                                // suffix-szal, majd meghívjuk a refaktorált
                                                // generálási logikát (az eredeti prompt
                                                // megmarad a textarea-ban).
                                                executeGeneration(settings.prompt + sv.suffix);
                                            }}
                                            className={`px-3 py-1.5 rounded-full text-xs font-bold bg-gradient-to-r ${sv.gradient} text-white shadow-md hover:scale-105 hover:shadow-lg transition-all duration-200 active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:scale-100 flex items-center gap-1.5 ${activeStyle === sv.id ? 'ring-2 ring-offset-2 ring-indigo-500 dark:ring-offset-slate-800' : ''}`}
                                            title={`Újra generálás: ${sv.label} tónusban`}
                                        >
                                            <span>{sv.emoji}</span>
                                            <span>{sv.label}</span>
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}

                        {loading ? (
                            <button 
                                type="button" 
                                onClick={handleAbort}
                                className="w-full py-4 bg-red-600 hover:bg-red-700 text-white font-bold rounded-xl shadow-xl hover:shadow-2xl transform active:scale-[0.98] transition-all flex flex-col items-center justify-center gap-1 text-lg"
                            >
                                <div className="flex items-center gap-2">
                                    <StopCircle className="w-6 h-6" />
                                    <span>Megszakítás</span>
                                </div>
                                <span className="text-xs font-normal opacity-80">(A folyamat leállítása)</span>
                            </button>
                        ) : (
                            <button type="submit" className="w-full py-4 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl shadow-xl hover:shadow-2xl transform active:scale-[0.98] transition-all flex flex-col items-center justify-center gap-1 text-lg">
                                <div className="flex items-center gap-2">
                                    <Wand2 className="w-6 h-6" />
                                    <span>{translate('ai.generate')}</span>
                                </div>
                            </button>
                        )}
                        </>
                        )}
                    </form>
                </div>
            </div>
        </div>
    );
};

export default AIGenerator;
