import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Project, MovieState, MovieScene, ProviderSettings, StoryBible, MoviePacingResult as PacingResult, ProjectUpdate } from '../types';
import { analyzeStoryForBible, generateMovieScriptFromBible, generateVideo, generateImage, generateVisualPrompt } from '../services/geminiService';
import { generateHuggingFaceVideo } from '../services/externalAPIs';
import { logger } from '../services/loggerService';
import { 
    Film, Wand2, Loader2, Trash2, ArrowRight, Play, RefreshCw, 
    AlertTriangle, Settings, Video, Bot, Monitor, Clapperboard, 
    Camera, Music, Layers, Share2, Download, ChevronRight, ChevronLeft,
    Check, Maximize2, Clock, Zap, User, FileText, Sparkles, Edit3, Eye, StopCircle
} from './Icons';
import { ModelManager } from './ModelManager';
import { t as translate } from '../services/i18n';
import { isLocalComfyUIEnabled } from '../services/comfyUiGeneration';
import { NormalModeBudgetStatus } from './NormalModeBudgetStatus';
import { generateMovieMP4 } from '../services/mediaExport';
import { saveFile } from '../services/fileService';

interface MovieMakerProps {
  project: Project;
  updateProject: ProjectUpdate;
  showToast: (msg: string, type: 'success' | 'error' | 'info') => void;
  debugMode: boolean;
  providerSettings: ProviderSettings;
  setProviderSettings: (s: ProviderSettings) => void;
}

const MOVIE_MOODS = [
    { id: 'cinematic', label: 'Cinematic', prompt: 'High-end cinema look, shallow depth of field, anamorphic lens flares, rich shadows, 8k resolution.', color: '#3498db' },
    { id: 'vintage', label: 'Vintage 8mm', prompt: 'Old 8mm film stock, grainy texture, light leaks, warm nostalgic colors, slightly shaky handheld camera.', color: '#f39c12' },
    { id: 'noir', label: 'Dark Noir', prompt: 'Noir aesthetic, monochrome with deep blacks, high contrast lighting, rainy atmosphere, smoke and shadows.', color: '#2c3e50' },
    { id: 'scifi', label: 'Sci-Fi Neon', prompt: 'Futuristic sci-fi look, teal and orange color grading, neon highlights, sharp digital clarity, atmospheric fog.', color: '#9b59b6' },
    { id: 'horror', label: 'Gothic Horror', prompt: 'Low-key lighting, desaturated colors, eerie shadows, foggy background, cold blue and grey tones.', color: '#c0392b' }
];

// === NEW: Camera Movement Options (Feature 2) ===
const CAMERA_MOVEMENTS = [
    { id: 'close-up', label: 'Közeli', emoji: '🔍', hint: 'Közeli (Close-up)' },
    { id: 'wide', label: 'Távoli', emoji: '🏞️', hint: 'Távoli (Wide)' },
    { id: 'top-down', label: 'Felülről', emoji: '⬇️', hint: 'Felülről (Top-down)' },
    { id: 'tracking', label: 'Követő', emoji: '🏃', hint: 'Követő (Tracking)' },
    { id: 'static', label: 'Stabil', emoji: '⬛', hint: 'Stabil (Static)' },
    { id: 'pan', label: 'Pásztázó', emoji: '↔️', hint: 'Pásztázó (Pan)' },
    { id: 'dutch', label: 'Döntött', emoji: '📐', hint: 'Döntött (Dutch angle)' },
];

// === NEW: Music Mood Options (Feature 3) ===
const MUSIC_MOODS = [
    { id: 'tense', label: 'Feszült', emoji: '😰', color: '#ef4444' },
    { id: 'melancholic', label: 'Melankolikus', emoji: '🌧️', color: '#6366f1' },
    { id: 'cheerful', label: 'Víg', emoji: '😊', color: '#eab308' },
    { id: 'epic', label: 'Epikus', emoji: '⚔️', color: '#f97316' },
    { id: 'romantic', label: 'Romantikus', emoji: '❤️', color: '#ec4899' },
    { id: 'action', label: 'Akciódús', emoji: '💥', color: '#dc2626' },
];

// === NEW: Visual Styles for Auto-Detection (Feature 5) ===
const VISUAL_STYLES = [
    { id: 'realistic', label: 'Realista', emoji: '📷', prompt: 'Realistic photorealistic rendering, natural lighting, true-to-life colors, high detail.' },
    { id: 'animation', label: 'Animációs', emoji: '🎨', prompt: 'Animated style, vibrant saturated colors, stylized characters, smooth cartoon rendering.' },
    { id: 'bw', label: 'Fekete-fehér', emoji: '⚫', prompt: 'Black and white monochrome, high contrast, classic film noir aesthetic, silver gelatin look.' },
    { id: 'sepia', label: 'Sepia', emoji: '🟤', prompt: 'Sepia toned, warm vintage film look, old photograph aesthetic, soft grain.' },
    { id: 'cyberpunk', label: 'Cyberpunk', emoji: '🌃', prompt: 'Cyberpunk neon-lit aesthetic, holographic magenta and cyan colors, dark rainy atmosphere, futuristic city.' },
    { id: 'watercolor', label: 'Akvarell', emoji: '🖌️', prompt: 'Watercolor painting style, soft bleeding edges, flowing pigments, artistic brush strokes on textured paper.' },
];

// === NEW: Script Formats (Feature 7) ===
const SCRIPT_FORMATS = [
    { 
        id: 'hollywood', label: 'Hollywoodi', sub: 'Amerikai', 
        desc: '12pt Courier, 1.5" bal margó, JELENETFEJ ALL CAPS',
        headingTransform: 'uppercase' as const,
        cardClass: 'ml-2',
    },
    { 
        id: 'european', label: 'Európai', sub: 'European', 
        desc: 'A4 formátum, 2.5cm margók, sorszámozott jelenetek',
        headingTransform: 'none' as const,
        cardClass: 'ml-1',
    },
    {
        id: 'saf', label: 'Magyar (SAF)', sub: 'Hungarian',
        desc: 'Szabványos magyar, középre zárt dialógus, 3cm margók',
        headingTransform: 'none' as const,
        cardClass: 'ml-4',
    },
];

// === NEW: Jelenet Sablonok (Smart Feature 1) — 8 kattintható kártya a SCRIPT lépésben ===
// Kattintásra kitölti a jelenet leírás textarea-t (customInstruction state).
const SCENE_TEMPLATES: { id: string; emoji: string; title: string; desc: string; content: string; }[] = [
    {
        id: 'sunset-bath',
        emoji: '🌅',
        title: 'Naplemente Fürdetés',
        desc: 'Romantikus jelenet, két szereplő, naplemente fények',
        content: 'A naplemente arany-narancs fényben úszik a tenger felett. Két szereplő lassan sétál a parton, kezük finoman összeér. A lágy hullámok a lábukat nyaldossák, miközben hosszú, mély pillantással nézik egymást. A fények meleg, romantikus hangulatot teremtenek, a kamera lassú, közelítő mozgással követi őket. A háttérben sirályok köröznek, és a távolban egy vitorlás tűnik fel.',
    },
    {
        id: 'night-chase',
        emoji: '🌃',
        title: 'Éjszakai Üldözés',
        desc: 'Akció, városi éjszaka, autós hajsza',
        content: 'Az éjszakai város neonfényei villannak, ahogy két autó száguld az esős utcákon. Az esőcseppek a szélvédőn csillognak, a reflektorok kéken hasítják a sötétséget. A sofőr arcán feszültség és izzadság látszik, a kamera gyors vágásokkal és dinamikus követőkocsi-felvételekkel mutatja az üldözést. A háttérben szirénák hangja felerősödik, a kanyarokban a gumik csikorognak.',
    },
    {
        id: 'museum-murder',
        emoji: '🏛️',
        title: 'Múzeumi Gyilkosság',
        desc: 'Krimi, múzeumi helyszín, feszült nyomozás',
        content: 'A múzeum hűvös, márvány termeiben feszült csend uralkodik éjszaka. A nyomozó lassan halad a kiállított relikviák között, zseblámpája fénycsóvája a falakon táncol. Hirtelen megáll: a padlón egy sötét folt. A kamera közelre ugrik az arcára, a feszültség szinte tapintható. Az oszlopok között árnyékok rejtik a titkot, valahol a mélyben léptek zaja hallatszik.',
    },
    {
        id: 'rainy-farewell',
        emoji: '🌧️',
        title: 'Esős Búcsú',
        desc: 'Dráma, esős pályaudvar, elválás',
        content: 'Az eső sűrűn veri a pályaudvar peronját, a gőz mögött a vonat fényei elmosódnak. Két alak áll egymással szemben, esernyő nélkül, arcukon esőcseppek és könnyek. Az idő lassítva folyik: egy utolsó kézfogás, egy hosszú pillantás, majd a vonat ajtaja csukódik. A kamera távoli és félközeli beállításokkal örökíti meg a búcsú pillanatát, a gőz és eső mögött a vonat lassan eltűnik.',
    },
    {
        id: 'birthday-surprise',
        emoji: '🎂',
        title: 'Születésnapi Meglepetés',
        desc: 'Vígjáték, családi összejövetel',
        content: 'A nappaliban színes lufik és konfetti, a család tagjai a kanapé mögött bújnak, visszafojtott nevetéssel. A születésnapos belép az ajtón — a villany felkapcsolódik, mindenki "Meglepetés!" kiáltással előugrik. A tortán 30 gyertya lángja táncol. A kamera gyors, vidám vágásokkal mutatja az ölelkezést, a meghatottságot és a nevetést, majd egy közelivel az ajándékozás pillanatát.',
    },
    {
        id: 'space-station-panic',
        emoji: '🚀',
        title: 'Űrállomás Pánik',
        desc: 'Sci-fi, űrállomás, vészhelyzet',
        content: 'Az űrállomás fémszikrázó folyosóin vészvilágítás villog pirosan. Az asztronauta sisakján riasztó jelzések hosszú sorokban futnak, miközben a súlytalanság miatt lassan sodródik a mennyezet felé. A Föld kék íve az ablakon túl. Szikrák pattannak a vezérlőpanelből, a levegő szisztematikusan fogy. A kamera gyors, kézi stílusú, feszült közeli képekkel érzékelteti a pánikot.',
    },
    {
        id: 'castle-adventure',
        emoji: '🏰',
        title: 'Kastély Kaland',
        desc: 'Fantasy, régi kastély, titokzatos éjszaka',
        content: 'A régi kastély tornyai az éjszakai égbe nyúlnak, holdfény ezüstöli a ködszalagot, ami a bástya körül kering. A hős lassan nyitja a tölgyfa kaput, ami nyikordulva enged. Fáklyafény imbolyog a falakon, árnyékok táncolnak a kőfalakon. Valahol a mélyben dobolás hallatszik. A kamera lassú, gótikus beállításokkal, madártávlatból mutatja a kastélyt, majd közelre ugrik a hős arcára.',
    },
    {
        id: 'circus-mystery',
        emoji: '🎪',
        title: 'Cirkuszi Rejtély',
        desc: 'Misztikus, cirkusz, eltűnt artist',
        content: 'A cirkusz sátra éjszaka, a közönség már rég hazament. A porond közepén egy magányos bohóc talál egy véres kendőt. A levegőben még mindig ott lóg az üres trapéz, lassan himbálva. A fények félig le vannak kapcsolva, csak a reflektorok pislantanak. A kamera lassan körbejár, titokzatos árnyékokat, elhagyott kellékeket mutatva, miközben az eltűnt artist nyomát kutatja.',
    },
];

// === NEW: Felvétel Típus (Smart Feature 2) — 6 kattintható gomb a SETTINGS lépésben ===
// A gombok csak vizuális státuszt állítanak (shotType state), a generálásnál
// a SHOT_TYPE_PROMPTS leírás beépül a vizuális promptba.
const SHOT_TYPES: { id: string; emoji: string; label: string; desc: string; }[] = [
    { id: 'close-up', emoji: '🎯', label: 'Közeli (Close-up)', desc: 'Arc, részlet' },
    { id: 'medium', emoji: '👤', label: 'Félközeli (Medium)', desc: 'Felsőtest, párbeszéd' },
    { id: 'wide', emoji: '🌅', label: 'Távoli (Wide)', desc: 'Teljes jelenet, környezet' },
    { id: 'aerial', emoji: '🦅', label: 'Madártávlat (Aerial)', desc: 'Drón felvétel felülről' },
    { id: 'handheld', emoji: '🎬', label: 'Dolgozó kamera (Handheld)', desc: 'Dokumentum stílus, kézi kamera' },
    { id: 'orbit', emoji: '🔄', label: 'Forgó (Orbit)', desc: 'Körbejárás a téma körül' },
];

// A választott felvétel típushoz tartozó angol leírás, ami a promptba kerül.
const SHOT_TYPE_PROMPTS: Record<string, string> = {
    'close-up': 'Extreme close-up shot, focusing on face and fine details, shallow depth of field, blurred background.',
    'medium': 'Medium shot, framing the upper body, ideal for dialogue scenes, natural perspective.',
    'wide': 'Wide establishing shot, capturing the full scene and environment, expansive framing.',
    'aerial': 'Aerial drone shot from above, bird\'s-eye perspective, sweeping motion over the scene.',
    'handheld': 'Handheld documentary-style camera, slightly shaky, raw and immersive feel.',
    'orbit': 'Orbiting shot, camera circling around the subject, 360-degree rotation.',
};

// === NEW: Pacing Analysis (Feature 4) ===
// (PacingResult a M10-től a types.ts-ben él: MoviePacingResult — perzisztencia)

const PACING_META = {
    slow: { label: 'Lassú', color: '#22c55e', bgColor: 'rgba(34,197,94,0.15)' },
    medium: { label: 'Közepes', color: '#eab308', bgColor: 'rgba(234,179,8,0.15)' },
    fast: { label: 'Gyors', color: '#ef4444', bgColor: 'rgba(239,68,68,0.15)' },
};

// === NEW: Character Stats (Feature 8) ===
interface CharacterStat {
    name: string;
    count: number;
    firstScene: number;
    lastScene: number;
}

// === NEW: Helper functions ===
function detectCameraForScene(scene: MovieScene): string {
    const text = `${scene.description || ''} ${scene.camera || ''} ${scene.audio || ''} ${scene.mood || ''}`.toLowerCase();
    if (/fut|harc|üldöz|rohan|kard|lö|csata|verek|ugr|menek|támad|robban/.test(text)) return 'tracking';
    if (/arc|szem|mosoly|könny|érzés|pillant|néz|mosolyg|sír/.test(text)) return 'close-up';
    if (/táj|hegy|város|tenger|erdő|puszta|távol|panorá|kiterjed|végtelen|horizont/.test(text)) return 'wide';
    if (/fentről|madártáv|légi|felülről|tetejér|rámutat/.test(text)) return 'top-down';
    if (/feszült|izgalom|nyomás|félelem|bizarr|nyugtal|diszkomfort/.test(text)) return 'dutch';
    if (/panoráma|körbe|nézés|pásztáz|sétál|környezet|bemutat/.test(text)) return 'pan';
    return 'static';
}

function detectMusicMoodForScene(scene: MovieScene): string {
    const text = `${scene.description || ''} ${scene.mood || ''} ${scene.audio || ''}`.toLowerCase();
    if (/harc|csata|robban|fegyver|üldöz|verek|rohan|lö|támad|harcos/.test(text)) return 'action';
    if (/szerelmes|csók|szív|romant|szerelm|simogat|ölel|kedves/.test(text)) return 'romantic';
    if (/hős|hősi|epik|nagy|méltóság|dics|ünnep|harcra fel|hadsereg/.test(text)) return 'epic';
    if (/félelem|retteg|sötét|borzong|szorong|ijeszt|veszély|fenyeget/.test(text)) return 'tense';
    if (/szomorú|búcsú|könny|melankol|veszteség|gyász|magány|egyedül/.test(text)) return 'melancholic';
    if (/nevet|mosoly|vidám|öröm|nevetés|mulat|vicc|játék|ünnepl/.test(text)) return 'cheerful';
    return 'epic';
}

function analyzePacing(scenes: MovieScene[]): PacingResult[] {
    return scenes.map((scene, idx) => {
        const text = (scene.description || '').toLowerCase();
        const wordCount = (scene.description || '').split(/\s+/).filter(Boolean).length;
        const hasDialogue = /[""„"]/.test(scene.description || '') || /\-\s+[A-ZÁÉÍÓÖŐÚÜŰ]/.test(scene.description || '');
        const actionKeywords = (text.match(/fut|harc|üldöz|robban|ugrik|vág|csap|üt|lö|kiált|ordít|gyors|azonnal|hirtelen|rohan|támad|esik|zaklat/g) || []).length;
        const slowKeywords = (text.match(/lassan|gondolat|érez|néz|csend|lassú|tűnőd|emlék|álmod|sír|áll|pihen|szundikál|mereng|csendes/g) || []).length;
        
        let score = 50;
        if (actionKeywords > 0) score += actionKeywords * 12;
        if (slowKeywords > 0) score -= slowKeywords * 10;
        if (hasDialogue) score += 8;
        if (wordCount > 50) score += 4;
        if (wordCount < 20 && !hasDialogue) score -= 5;
        score = Math.max(0, Math.min(100, score));
        
        let level: 'slow' | 'medium' | 'fast';
        if (score < 40) level = 'slow';
        else if (score < 70) level = 'medium';
        else level = 'fast';
        
        const reason = `${actionKeywords} akció · ${slowKeywords} lassú · ${hasDialogue ? 'párbeszédes' : 'leírásos'} · ${wordCount} szó`;
        return { sceneId: scene.id, sceneNumber: idx + 1, level, score, reason };
    });
}

function autoDetectVisualStyle(content: string, bible?: StoryBible | null): string {
    const locations = bible?.locations?.map(l => `${l.name} ${l.description} ${l.visualDescription || ''} ${l.timeOfDay || ''} ${l.weather || ''}`).join(' ') || '';
    const characters = bible?.characters?.map(c => `${c.name} ${c.description} ${c.visualDescription || ''}`).join(' ') || '';
    const plotPoints = bible?.plotPoints?.map(p => p.description).join(' ') || '';
    const notes = bible?.notes || '';
    const text = `${content || ''} ${locations} ${characters} ${plotPoints} ${notes}`.toLowerCase();
    if (/cyber|neon|robot|android|űr|jövő|futuris|virtuális|gép|hack|műhold|adatbáz|metaverzum|lézer|hologram|-digitális/.test(text)) return 'cyberpunk';
    if (/házasság|régi|emlék|nosztalg|múlt|emlékez|gyermekkor|nagymama|nagypapa|hagyomány|1950|1960|1970|archív/.test(text)) return 'sepia';
    if (/gyász|sötét|bűn|nyomoz|noir|árnyék|hidegvér|gyilkos|rendőr|bűnügy|titok/.test(text)) return 'bw';
    if (/mese|tündér|varázs|animated|rajz|gyermek|manó|sárkány|herceg|tündérmese|boszorkány|varázsl/.test(text)) return 'animation';
    if (/festmény|akvarell|művész|ecset|fest|paletta|festő|festék/.test(text)) return 'watercolor';
    return 'realistic';
}

function computeCharacterList(scenes: MovieScene[]): CharacterStat[] {
    const map = new Map<string, CharacterStat>();
    const STOP_WORDS = new Set(['A', 'Az', 'És', 'De', 'Hogy', 'Mert', 'Ha', 'Mikor', 'Hol', 'Itt', 'Ott', 'Ez', 'Egy', 'The', 'And', 'But', 'When', 'Then', 'His', 'Her', 'Nem', 'Igen', 'Volt', 'Egy', 'Már', 'Még', 'Csak', 'Mint', 'Ilyen', 'Olyan', 'Ezután', 'Amikor', 'Ahogy', 'Minden', 'Semmi']);
    scenes.forEach((scene, idx) => {
        const chars = scene.characters || [];
        // Also extract capitalized names from description as fallback
        const descMatches = (scene.description || '').match(/(?:^|\.\s+|\.\s*\n)([A-ZÁÉÍÓÖŐÚÜŰ][a-záéíóöőúüű]{2,})/g) || [];
        const dialogMatches = (scene.description || '').match(/[""„][^"""]*?["""]\s*[,\-–]?\s*([A-ZÁÉÍÓÖŐÚÜŰ][a-záéíóöőúüű]{2,})/g) || [];
        const allChars = [...chars, ...descMatches.map(c => c.trim().replace(/^[.\s]+/, '')), ...dialogMatches.map(c => c.trim())];
        const seen = new Set<string>();
        allChars.forEach(raw => {
            const clean = raw.trim().replace(/[,.!?;:"""]+$/, '').split(/\s+/)[0];
            if (!clean || clean.length < 3 || seen.has(clean)) return;
            if (STOP_WORDS.has(clean)) return;
            seen.add(clean);
            const existing = map.get(clean);
            if (existing) {
                existing.count++;
                existing.lastScene = idx + 1;
            } else {
                map.set(clean, { name: clean, count: 1, firstScene: idx + 1, lastScene: idx + 1 });
            }
        });
    });
    return Array.from(map.values())
        .sort((a, b) => b.count - a.count || a.firstScene - b.firstScene)
        .slice(0, 24);
}

function formatTime(seconds: number): string {
    const m = Math.floor(seconds / 60);
    const s = Math.round(seconds % 60);
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

const MovieMaker: React.FC<MovieMakerProps> = ({ project, updateProject, showToast, debugMode, providerSettings, setProviderSettings }) => {
  const [step, setStep] = useState<MovieState['step']>(project.movieState?.step || 'ANALYZE');
  const [scenes, setScenes] = useState<MovieScene[]>(project.movieState?.scenes || []);
  const [style, setStyle] = useState<string>(project.movieState?.style || MOVIE_MOODS[0].prompt);
  const [customInstruction, setCustomInstruction] = useState<string>('');
  // === NEW: Felvétel Típus (Smart Feature 2) — alapértelmezetten 'close-up' ===
  // A SETTINGS lépésben választható ki, a generateOneScene a SHOT_TYPE_PROMPTS
  // megfelelő leírását beépíti a vizuális promptba.
  // M10: a generálási beállítások a projektből inicializálódnak → modulváltás
  // vagy újratöltés után is megmaradnak.
  const [shotType, setShotType] = useState<string>(project.movieState?.shotType || 'close-up');
  const [isProcessing, setIsProcessing] = useState(false);
  // HIBA JAVÍTÁS (2026-10-04): A selectedModel induláskor a
  // providerSettings.videoModel-ből inicializálódjon — ne 'auto'-ból.
  // Így a MovieMaker a SettingsModule-ben beállított modellt használja.
  const [selectedModel, setSelectedModel] = useState<string>(providerSettings?.videoModel || providerSettings?.defaultVideoModel || 'auto');
  // HIBA JAVÍTÁS (2026-10-04): Ha a providerSettings.videoModel megváltozik,
  // frissítsük a selectedModel-t (ha 'auto' volt).
  useEffect(() => {
    const mainVideoModel = providerSettings?.videoModel || providerSettings?.defaultVideoModel;
    if (mainVideoModel && selectedModel === 'auto') {
      setSelectedModel(mainVideoModel);
    }
  }, [providerSettings?.videoModel, providerSettings?.defaultVideoModel]);
  const [activeMood, setActiveMood] = useState(MOVIE_MOODS[0].id);
  const [aspectRatio, setAspectRatio] = useState<'16:9' | '9:16' | '21:9'>(project.movieState?.aspectRatio || '16:9');

  // === NEW: Enhanced state for new features (M10: mind perzisztált) ===
  const [selectedSceneId, setSelectedSceneId] = useState<string | null>(null);
  const [sceneMeta, setSceneMeta] = useState<Record<string, { cameraMovement: string; musicMood: string; }>>(project.movieState?.sceneMeta || {});
  const [scriptFormat, setScriptFormat] = useState<string>(project.movieState?.scriptFormat || 'hollywood');
  const [pacingResults, setPacingResults] = useState<PacingResult[] | null>(project.movieState?.pacingResults || null);
  const [pacingLoading, setPacingLoading] = useState(false);
  const [autoStyle, setAutoStyle] = useState<string | null>(project.movieState?.autoStyle || null);
  const [autoStyleLoading, setAutoStyleLoading] = useState(false);
  const [storyboardLoading, setStoryboardLoading] = useState(false);

  const timelineRef = useRef<HTMLDivElement>(null);
  const generationAbortRef = useRef<AbortController | null>(null);
  const productionStopRef = useRef(false);
  const beginGeneration = () => { const controller = new AbortController(); generationAbortRef.current = controller; return controller; };
  const stopGeneration = () => { productionStopRef.current = true; generationAbortRef.current?.abort(); showToast('A StoryAlive megszakította a várakozást. A már átvett ComfyUI/Veo feladat a szolgáltató oldalán még futhat.', 'info'); };

  useEffect(() => {
    // M10: funkcionális frissítés + a kameramozgás/zene-metaadat, a
    // forgatókönyv-formátum, a tempó-elemzés, az auto-stílus és a generálási
    // beállítások perzisztálása → modulváltás vagy újratöltés után megmaradnak.
    updateProject(prev => ({
      ...prev,
      movieState: { step, scenes, style, sceneMeta, scriptFormat, pacingResults, autoStyle, aspectRatio, shotType }
    }));
  }, [step, scenes, style, sceneMeta, scriptFormat, pacingResults, autoStyle, aspectRatio, shotType]);

  // === NEW: Auto-populate scene meta (camera movement + music mood) when scenes change ===
  useEffect(() => {
    if (scenes.length === 0) return;
    setSceneMeta(prev => {
      const next = { ...prev };
      let changed = false;
      scenes.forEach(s => {
        if (!next[s.id]) {
          next[s.id] = {
            cameraMovement: detectCameraForScene(s),
            musicMood: detectMusicMoodForScene(s),
          };
          changed = true;
        }
      });
      // Clean up removed scenes
      const sceneIds = new Set(scenes.map(s => s.id));
      Object.keys(next).forEach(id => {
        if (!sceneIds.has(id)) {
          delete next[id];
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  }, [scenes]);

  // === NEW: Derived values via useMemo ===
  const totalDuration = useMemo(() => scenes.reduce((sum, s) => sum + (s.duration || 5), 0), [scenes]);
  const characterList = useMemo(() => computeCharacterList(scenes), [scenes]);
  const maxDuration = useMemo(() => scenes.length > 0 ? Math.max(...scenes.map(s => s.duration || 5), 1) : 1, [scenes]);
  const selectedScene = useMemo(() => scenes.find(s => s.id === selectedSceneId) || null, [scenes, selectedSceneId]);
  const movieChapterGroups = useMemo(() => {
      const groups = new Map<string, { title: string; scenes: MovieScene[] }>();
      scenes.forEach(scene => {
          const key = scene.chapterId || scene.chapterTitle;
          if (!key) return;
          const group = groups.get(key) || { title: scene.chapterTitle || key, scenes: [] };
          group.scenes.push(scene);
          groups.set(key, group);
      });
      return Array.from(groups.entries()).map(([id, group]) => ({ id, ...group }));
  }, [scenes]);

  // === NEW: update scene meta helper ===
  const updateSceneMeta = (sceneId: string, updates: Partial<{ cameraMovement: string; musicMood: string; }>) => {
    setSceneMeta(prev => ({
      ...prev,
      [sceneId]: { 
        cameraMovement: prev[sceneId]?.cameraMovement || 'static', 
        musicMood: prev[sceneId]?.musicMood || 'epic', 
        ...updates 
      },
    }));
  };

  // --- ANALYSIS ---
  const handleAnalyze = async () => {
      if (!project.content) { showToast("Nincs tartalom a szerkesztőben!", 'error'); return; }
      setIsProcessing(true);
       const controller = beginGeneration();
      try {
          logger.info("Történet elemzése a Story Bible-höz...", "MovieMaker");
          const bible = await analyzeStoryForBible(project.content, project.storyBible, "Fókuszálj a vizuális elemekre a filmhez!", controller.signal);
          updateProject(prev => ({ ...prev, storyBible: bible }));
          setStep('SCRIPT');
          showToast("Elemzés kész! Kinyertük a karaktereket és helyszíneket.", 'success');
      } catch (e: any) {
          if (e?.name === 'AbortError') showToast('Az elemzés megszakadt. A szolgáltató oldali kérés még befejeződhet.', 'info');
          else { logger.error(`Elemzési hiba: ${e}`, "MovieMaker"); showToast("Hiba a történet elemzésekor.", 'error'); }
      } finally {
          if (generationAbortRef.current === controller) generationAbortRef.current = null;
           setIsProcessing(false);
      }
  };

  // --- SCRIPT GENERATION ---
  const handleGenerateScript = async () => {
    if (!project.content) { showToast("Nincs tartalom a szerkesztőben!", 'error'); return; }
    if (!project.storyBible || !project.storyBible.characters || project.storyBible.characters.length === 0) {
        showToast("Kérlek, előbb végezd el az elemzést!", 'error');
        setStep('ANALYZE');
        return;
    }
    
    setIsProcessing(true);
     const controller = beginGeneration();
    try {
      logger.info("Film forgatókönyv generálása Bible alapján...", "MovieMaker");
      // === NEW: Jelenet leírás (sablon/egyedi) beépítése a promptba (Smart Feature 1) ===
      // Ha a felhasználó választott egy sablont vagy saját leírást írt be a
      // SCRIPT lépésben, azt hozzáfűzzük a stílushoz, hogy a forgatókönyv-
      // generáló AI figyelembe vegye a kívánt jelenet irányt.
      const trimmedInstruction = customInstruction.trim();
      const enhancedStyle = trimmedInstruction
          ? `${style}\n\n[Jelenet leírás (sablon/egyedi)]: ${trimmedInstruction}`
          : style;
      const newScenes = await generateMovieScriptFromBible(project.content, project.storyBible, activeMood, enhancedStyle, controller.signal);
      setScenes(newScenes);
      setSceneMeta({}); // Reset meta so it re-detects for new scenes
      setPacingResults(null);
      setAutoStyle(null);
      setSelectedSceneId(null);
      setStep('SETTINGS');
      showToast("Forgatókönyv elkészült!", 'success');
    } catch (e: any) {
      if (e?.name === 'AbortError') showToast('A forgatókönyv-generálás megszakadt. A szolgáltató oldali kérés még befejeződhet.', 'info');
      else { logger.error(`Szkript hiba: ${e}`, "MovieMaker"); showToast("Hiba a forgatókönyv generálásakor.", 'error'); }
    } finally {
      if (generationAbortRef.current === controller) generationAbortRef.current = null;
      setIsProcessing(false);
    }
  };

  // --- KEYFRAME PRODUCTION ---
  const generateOneScene = async (sceneId: string) => {
      const scene = scenes.find(s => s.id === sceneId);
      if (!scene || isProcessing) return;

      setIsProcessing(true);
       const controller = beginGeneration();
      updateScene(sceneId, { status: 'loading' });

      try {
          // === NEW: Felvétel Típus (shotType) beépítése a vizuális promptba (Smart Feature 2) ===
          // A SETTINGS lépésben kiválasztott felvétel típushoz tartozó angol nyelvű
          // leírást hozzáfűzzük a stílushoz, így a keyframe generáló AI tudja,
          // milyen kameraállás/kompozíció legyen a képen.
          const shotTypePrompt = SHOT_TYPE_PROMPTS[shotType] || '';
          const baseStyle = shotTypePrompt ? `${style}. ${shotTypePrompt}` : style;
          const fullPrompt = project.storyBible 
              ? generateVisualPrompt(scene, project.storyBible, baseStyle) 
              : `${baseStyle}. Camera: ${scene.camera || 'Cinematic'}. ${scene.description}`;
              
          logger.info(`Keyframe generálása: ${sceneId} Prompt: ${fullPrompt}`, "MovieMaker");
          
          const imageUri = await generateImage(fullPrompt, aspectRatio, controller.signal);
          const localVideoEnabled = isLocalComfyUIEnabled('video');
          let videoUri: string | null = null;
          let videoErrorMessage = '';
          if (localVideoEnabled) {
              try {
                  videoUri = await generateVideo(fullPrompt, controller.signal);
              } catch (videoError: any) {
                  if (videoError?.name === 'AbortError') { updateScene(sceneId, { status: 'success', imageUrl: imageUri }); showToast('A jelenet képe elkészült; a videó várakozása megszakadt, a távoli feladat még futhat.', 'info'); return; }
                  videoErrorMessage = videoError?.message || String(videoError);
                  logger.error(`Helyi videógenerálási hiba (${sceneId}): ${videoErrorMessage}`, "MovieMaker");
              }
          }

          updateScene(sceneId, {
              status: 'success',
              imageUrl: imageUri,
              ...(localVideoEnabled ? { videoUrl: videoUri } : {})
          });
          const sceneNumber = scenes.findIndex(s => s.id === sceneId) + 1;
          showToast(
              localVideoEnabled && !videoUri
                  ? `${translate('movie.scene')} #${sceneNumber} képe kész, a videó nem sikerült: ${videoErrorMessage}`
                  : `${translate('movie.scene')} #${sceneNumber} kész!`,
              localVideoEnabled && !videoUri ? 'info' : 'success'
          );
      } catch (e: any) {
          const message = e?.message || String(e);
          logger.error(`Generálási hiba (${sceneId}): ${message}`, "MovieMaker");
          updateScene(sceneId, { status: 'error' });
          showToast(`Hiba történt a kép generálása közben: ${message}`, 'error');
      } finally {
          if (generationAbortRef.current === controller) generationAbortRef.current = null;
           setIsProcessing(false);
      }
  };

  const startProduction = async () => {
      const pending = scenes.filter(s => s.status === 'pending' || s.status === 'error');
      if (pending.length === 0) { showToast("Minden jelenet kész!", 'info'); return; }
      
      for (const scene of pending) {
          await generateOneScene(scene.id);
          // Wait to respect rate limits
          await new Promise(r => setTimeout(r, 5000));
      }
  };

  // === NEW: Pacing Analysis Handler (Feature 4) ===
  const handleAnalyzePacing = async () => {
    if (scenes.length === 0) {
      showToast("Előbb generálj forgatókönyvet!", 'error');
      return;
    }
    setPacingLoading(true);
    showToast("Tempó elemzés folyamatban...", 'info');
    // Heuristic computation simulating AI analysis
    await new Promise(r => setTimeout(r, 800));
    const results = analyzePacing(scenes);
    setPacingResults(results);
    setPacingLoading(false);
    const slowCount = results.filter(r => r.level === 'slow').length;
    const fastCount = results.filter(r => r.level === 'fast').length;
    showToast(`Tempó elemzés kész! ${slowCount} lassú, ${results.length - slowCount - fastCount} közepes, ${fastCount} gyors jelenet.`, 'success');
  };

  // === NEW: Auto-detect Visual Style Handler (Feature 5) ===
  const handleAutoDetectStyle = async () => {
    if (!project.content) {
      showToast("Nincs tartalom a stílusdetektáláshoz!", 'error');
      return;
    }
    setAutoStyleLoading(true);
    showToast("Vizuális stílus detektálása...", 'info');
    await new Promise(r => setTimeout(r, 600));
    const detected = autoDetectVisualStyle(project.content, project.storyBible);
    setAutoStyle(detected);
    const styleObj = VISUAL_STYLES.find(s => s.id === detected);
    if (styleObj) {
      setStyle(prev => prev.includes(styleObj.prompt) ? prev : `${styleObj.prompt} ${prev}`.trim());
    }
    setAutoStyleLoading(false);
    showToast(`Stílus javaslat: ${styleObj?.label || detected}`, 'success');
  };

  // === NEW: Storyboard Generation Handler (Feature 6) ===
  const handleGenerateStoryboard = async () => {
    if (scenes.length === 0) {
      showToast("Nincsenek jelenetek a storyboardhoz!", 'error');
      return;
    }
    setStoryboardLoading(true);
    showToast("Storyboard generálása — minden jelenethez kép...", 'info');
    try {
      await startProduction();
      showToast("Storyboard generálás befejeződött!", 'success');
    } catch (e: any) {
      showToast("Hiba a storyboard generálásakor.", 'error');
    } finally {
      setStoryboardLoading(false);
    }
  };

  const exportMovie = async (requestedScenes: MovieScene[] = scenes, requestedFilename?: string) => {
      const readyScenes = requestedScenes.filter(scene => scene.status === 'success' && (scene.imageUrl || scene.videoUrl));
      if (readyScenes.length === 0) {
          showToast('Nincs exportálható, elkészült jelenet ebben a filmrészben.', 'error');
          return;
      }

      const safeTitle = (requestedFilename || 'StoryAlive_Film.mp4').replace(/[<>:"\/\\|?*]/g, '_');
      const filename = safeTitle.toLowerCase().endsWith('.mp4') ? safeTitle : `${safeTitle}.mp4`;
      setIsProcessing(true);
      showToast('MP4 film renderelése elindult…', 'info');
      try {
          const video = await generateMovieMP4(readyScenes, aspectRatio, (current, total, title) => {
              showToast(`MP4 renderelés: ${current}/${total} — ${title}`, 'info');
          });
          await saveFile(video, filename, 'MP4 film');
          showToast(`${filename} mentése elkészült.`, 'success');
      } catch (error: any) {
          const message = error?.message || String(error);
          logger.error(`MP4 film export hiba: ${message}`, 'MovieMaker');
          showToast(`A film MP4 exportja sikertelen: ${message}`, 'error');
      } finally {
          setIsProcessing(false);
      }
  };

  const updateScene = (id: string, updates: Partial<MovieScene>) => {
      setScenes(prev => prev.map(s => s.id === id ? { ...s, ...updates } : s));
  };

  const handleReset = () => {
      if(confirm("Biztosan törlöd a filmtervet?")) {
          setScenes([]);
          setSceneMeta({});
          setPacingResults(null);
          setAutoStyle(null);
          setSelectedSceneId(null);
          // === NEW: új state-ek resetelése (Smart Features) ===
          setCustomInstruction('');
          setShotType('close-up');
          setStep('ANALYZE');
      }
  }

  // --- RENDER HELPERS ---
  const getAspectRatioClass = () => {
      if (aspectRatio === '9:16') return 'aspect-[9/16] max-w-[200px] mx-auto';
      if (aspectRatio === '21:9') return 'aspect-[21/9]';
      return 'aspect-video';
  };

  // === NEW: Get cumulative start time for a scene ===
  const getSceneStartTime = (sceneId: string) => {
    const idx = scenes.findIndex(s => s.id === sceneId);
    if (idx < 0) return 0;
    return scenes.slice(0, idx).reduce((sum, s) => sum + (s.duration || 5), 0);
  };

  // === NEW: Get pacing color for a scene (if analyzed) ===
  const getPacingColor = (sceneId: string): string | null => {
    if (!pacingResults) return null;
    const result = pacingResults.find(p => p.sceneId === sceneId);
    if (!result) return null;
    return PACING_META[result.level].color;
  };

  return (
    <div className="h-full flex flex-col bg-[#050505] text-zinc-200 font-sans relative overflow-hidden">
      
      {/* Cinematic Vignette */}
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,rgba(60,60,60,0.1),transparent_80%)] pointer-events-none"></div>

      <header className="bg-zinc-900/80 backdrop-blur-2xl border-b border-white/5 p-4 flex items-center justify-between z-20">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 bg-white/5 rounded-2xl flex items-center justify-center border border-white/10 shadow-inner group">
                <Clapperboard className="w-6 h-6 text-indigo-400 group-hover:rotate-[-10deg] transition-transform" />
            </div>
            <div>
                <h1 className="text-xl font-black tracking-tight text-white uppercase italic flex items-center gap-2">
                    Director Studio
                    <span className="bg-indigo-600 text-[10px] not-italic px-2 py-0.5 rounded-full tracking-widest">PRO</span>
                </h1>
                <p className="text-[10px] text-zinc-500 font-bold tracking-widest uppercase">AI Cinematic Engine</p>
                <NormalModeBudgetStatus />
            </div>
          </div>

          <div className="flex items-center gap-6">
            <div className="hidden md:flex items-center gap-8 text-[10px] font-black uppercase tracking-[0.2em] text-zinc-500">
                <span className={step === 'ANALYZE' ? 'text-indigo-500' : ''}>00. Elemzés</span>
                <ChevronRight className="w-3 h-3" />
                <span className={step === 'SCRIPT' ? 'text-indigo-500' : ''}>01. Forgatókönyv</span>
                <ChevronRight className="w-3 h-3" />
                <span className={step === 'SETTINGS' ? 'text-indigo-500' : ''}>02. Koncepció</span>
                <ChevronRight className="w-3 h-3" />
                <span className={step === 'PRODUCTION' ? 'text-indigo-500' : ''}>03. Produkció</span>
            </div>

            <div className="h-8 w-[1px] bg-white/10"></div>

            {isProcessing && <button type="button" onClick={stopGeneration} className="flex items-center gap-2 rounded-lg border border-red-500/40 bg-red-600/15 px-3 py-2 text-xs font-bold text-red-300 hover:bg-red-600/25"><StopCircle className="h-4 w-4" /> Megszakítás</button>}
             <ModelManager 
                selectedModelId={selectedModel}
                onSelect={(m) => setSelectedModel(m.id)} 
                providerSettings={providerSettings}
                setProviderSettings={setProviderSettings}
                size="sm"
            />
            
            {step !== 'SCRIPT' && (
                <button onClick={handleReset} className="p-2 text-zinc-600 hover:text-red-500 transition-colors">
                    <Trash2 className="w-5 h-5" />
                </button>
            )}
          </div>
      </header>

      <main className="flex-1 overflow-hidden relative z-10">
        
        {/* STEP 0: ANALYZE */}
        {step === 'ANALYZE' && (
            <div className="h-full flex flex-col items-center justify-center p-8 space-y-12 animate-fade-in">
                <div className="text-center space-y-4 max-w-2xl">
                    <div className="inline-block p-4 bg-indigo-600/10 rounded-full mb-4">
                        <Bot className="w-12 h-12 text-indigo-500 animate-pulse" />
                    </div>
                    <h2 className="text-5xl font-black text-white italic tracking-tighter uppercase leading-none">
                        Készítsük elő a <span className="text-transparent bg-clip-text bg-gradient-to-r from-indigo-500 to-purple-500">Filmet!</span>
                    </h2>
                    <p className="text-zinc-400 text-lg">
                        Első lépésként az AI kielemzi a történetet és kinyeri a karaktereket, valamint a helyszíneket a <span className="text-white font-bold">Story Bible</span> számára, hogy a film vizuálisan konzisztens maradjon.
                    </p>
                </div>

                <div className="w-full max-w-xl space-y-6">
                    <button 
                        onClick={handleAnalyze} 
                        disabled={isProcessing}
                        className="w-full bg-indigo-600 hover:bg-indigo-500 text-white font-black py-5 rounded-2xl shadow-xl shadow-indigo-500/20 flex items-center justify-center gap-3 transition-all active:scale-[0.98] disabled:opacity-50 text-xl uppercase italic"
                    >
                        {isProcessing ? <Loader2 className="animate-spin w-6 h-6" /> : <Play className="w-6 h-6" />}
                        Történet Elemzése (Karakterek & Helyszínek)
                    </button>
                    
                    {project.storyBible?.characters?.length ? (
                        <button 
                            onClick={() => setStep('SCRIPT')} 
                            className="w-full bg-zinc-800 hover:bg-zinc-700 text-white font-bold py-4 rounded-xl border border-white/10 transition-all text-sm uppercase tracking-widest"
                        >
                            Ugrás a Forgatókönyvre (Már van Story Bible)
                        </button>
                    ) : null}
                </div>
            </div>
        )}

        {/* STEP 1: SCRIPTING */}
        {step === 'SCRIPT' && (
            <div className="h-full flex flex-col items-center justify-center p-8 space-y-12 animate-fade-in">
                <div className="text-center space-y-4 max-w-2xl">
                    <div className="inline-block p-4 bg-indigo-600/10 rounded-full mb-4">
                        <Wand2 className="w-12 h-12 text-indigo-500 animate-pulse" />
                    </div>
                    <h2 className="text-5xl font-black text-white italic tracking-tighter uppercase leading-none">
                        Vászonra álmodjuk a <span className="text-transparent bg-clip-text bg-gradient-to-r from-indigo-500 to-purple-500">történetedet?</span>
                    </h2>
                    <p className="text-zinc-400 text-lg">
                        Az AI elvégzi a rendezői munkát a <span className="text-white font-bold">Story Bible</span> adatai alapján: jelenetekre bontja a történetet, meghatározza a karaktereket, helyszíneket és kameraállásokat.
                    </p>
                </div>

                <div className="w-full max-w-xl space-y-6">
                    <button 
                        onClick={handleGenerateScript} 
                        disabled={isProcessing}
                        className="w-full bg-indigo-600 hover:bg-indigo-500 text-white font-black py-5 rounded-2xl shadow-xl shadow-indigo-500/20 flex items-center justify-center gap-3 transition-all active:scale-[0.98] disabled:opacity-50 text-xl uppercase italic"
                    >
                        {isProcessing ? <Loader2 className="animate-spin w-6 h-6" /> : <Play className="w-6 h-6" />}
                        {translate('movie.generate')}
                    </button>
                    <button 
                        onClick={() => setStep('ANALYZE')} 
                        className="w-full text-zinc-500 hover:text-white transition-colors text-xs font-bold uppercase tracking-widest"
                    >
                        &larr; Vissza az elemzéshez
                    </button>
                </div>

                {/* === NEW: Script Format Preview (Feature 7) === */}
                <div className="w-full max-w-xl space-y-3">
                    <div className="flex items-center gap-2 text-[10px] font-black text-zinc-500 uppercase tracking-[0.2em]">
                        <FileText className="w-3 h-3" /> Forgatókönyv Formátum (előnézet)
                    </div>
                    <div className="grid grid-cols-3 gap-3">
                        {SCRIPT_FORMATS.map(fmt => (
                            <button
                                key={fmt.id}
                                onClick={() => setScriptFormat(fmt.id)}
                                className={`p-4 rounded-2xl border text-left transition-all ${scriptFormat === fmt.id ? 'border-indigo-500 bg-indigo-500/10' : 'border-white/5 bg-zinc-900/30 hover:border-white/20'}`}
                            >
                                <div className="text-[11px] font-black text-white uppercase italic mb-1">{fmt.label}</div>
                                <div className="text-[9px] text-zinc-500 font-bold uppercase tracking-wider mb-2">{fmt.sub}</div>
                                <div className="text-[8px] text-zinc-600 leading-tight">{fmt.desc}</div>
                            </button>
                        ))}
                    </div>
                </div>

                {/* ══════════════════════════════════════════════════════════
                    Smart Feature 1: Jelenet Sablonok — 8 kattintható kártya a
                    SCRIPT lépésben. Kattintásra kitölti a jelenet leírás
                    textarea-t (customInstruction state). Dark theme, hover
                    indigo effekt, emoji + cím + 2-soros leírás.
                    ══════════════════════════════════════════════════════════ */}
                <div className="w-full max-w-3xl space-y-4">
                    <div className="flex items-center gap-2 text-[10px] font-black text-zinc-500 uppercase tracking-[0.2em]">
                        <Sparkles className="w-3 h-3 text-indigo-500" /> Jelenet Sablonok (kattints a kitöltéshez)
                    </div>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                        {SCENE_TEMPLATES.map(tpl => {
                            const active = customInstruction.trim() === tpl.content.trim();
                            return (
                                <button
                                    key={tpl.id}
                                    type="button"
                                    onClick={() => {
                                        setCustomInstruction(tpl.content);
                                        showToast(`Sablon betöltve: ${tpl.title}`, 'success');
                                    }}
                                    className={`group p-4 rounded-2xl border text-left transition-all duration-200 hover:scale-[1.03] active:scale-95 bg-black/30 hover:bg-indigo-500/20 hover:border-indigo-500/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${active ? 'border-indigo-500/60 bg-indigo-500/10' : 'border-white/5'}`}
                                    title={tpl.title}
                                >
                                    <div className="text-2xl mb-2 group-hover:scale-110 transition-transform duration-200">{tpl.emoji}</div>
                                    <div className="text-[11px] font-black text-white uppercase italic mb-1 leading-tight">{tpl.title}</div>
                                    <div className="text-[9px] text-zinc-500 font-bold leading-snug line-clamp-2 group-hover:text-indigo-300 transition-colors">{tpl.desc}</div>
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* ══════════════════════════════════════════════════════════
                    Smart Feature 1 (kiegészítés): Jelenet Leírás textarea.
                    Ide kerül a sablon tartalma (kattintás után), vagy a
                    felhasználó saját leírása. A handleGenerateScript ezt
                    beépíti a forgatókönyv-generáló promptba.
                    ══════════════════════════════════════════════════════════ */}
                <div className="w-full max-w-xl space-y-2">
                    <div className="flex items-center justify-between">
                        <label className="block text-[10px] font-black text-zinc-500 uppercase tracking-[0.2em]">
                            Jelenet Leírás (sablon alapján szerkeszthető)
                        </label>
                        {customInstruction && (
                            <button
                                onClick={() => setCustomInstruction('')}
                                className="text-[10px] font-black text-zinc-500 hover:text-red-400 uppercase tracking-widest transition-colors"
                            >
                                ✕ Törlés
                            </button>
                        )}
                    </div>
                    <textarea
                        value={customInstruction}
                        onChange={(e) => setCustomInstruction(e.target.value)}
                        placeholder="Válassz egy sablont fent, vagy írj saját jelenet leírást ide. Ez a tartalom bekerül a forgatókönyv generálás promptjába, hogy a rendező AI figyelembe vegye a kívánt irányt."
                        className="w-full h-32 bg-black/40 text-sm text-zinc-300 p-4 rounded-2xl outline-none border border-white/5 focus:border-indigo-500/50 resize-none custom-scrollbar leading-relaxed placeholder:text-zinc-600"
                    />
                    <div className="text-[9px] text-zinc-600 font-bold uppercase tracking-wider">
                        {customInstruction.trim() ? `${customInstruction.trim().length} karakter · bekerül a promptba` : 'Üres — az AI a Story Bible alapján szabadon generál'}
                    </div>
                </div>
            </div>
        )}

        {/* STEP 2: CONCEPT & MOOD */}
        {step === 'SETTINGS' && (
            <div className="h-full flex flex-col p-8 space-y-10 animate-slide-up overflow-y-auto custom-scrollbar">
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-12 max-w-7xl mx-auto w-full">
                    
                    {/* Visual Style Selector */}
                    <div className="lg:col-span-2 space-y-8">
                        <div className="flex items-center justify-between gap-3 flex-wrap">
                            <div className="flex items-center gap-3">
                                <Monitor className="w-6 h-6 text-indigo-500" />
                                <h2 className="text-2xl font-black text-white italic uppercase tracking-tight">Koncepció & Látvány</h2>
                            </div>
                            {/* === NEW: Auto-detect visual style button (Feature 5) === */}
                            <button
                                onClick={handleAutoDetectStyle}
                                disabled={autoStyleLoading || isProcessing}
                                className="flex items-center gap-2 px-4 py-2 bg-purple-600/20 hover:bg-purple-600/30 border border-purple-500/30 text-purple-300 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all disabled:opacity-50"
                            >
                                {autoStyleLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
                                Stílus Auto-Detekt
                            </button>
                        </div>

                        {/* === NEW: Auto-detected style result (Feature 5) === */}
                        {autoStyle && (() => {
                            const styleObj = VISUAL_STYLES.find(s => s.id === autoStyle);
                            if (!styleObj) return null;
                            return (
                                <div className="p-4 rounded-2xl border border-purple-500/30 bg-purple-500/10 flex items-center gap-4 animate-fade-in">
                                    <div className="text-3xl">{styleObj.emoji}</div>
                                    <div className="flex-1 min-w-0">
                                        <div className="text-[10px] font-black text-purple-400 uppercase tracking-widest">AI Stílus Javaslat</div>
                                        <div className="text-lg font-black text-white italic uppercase">{styleObj.label}</div>
                                        <div className="text-[10px] text-zinc-400 font-bold mt-1 line-clamp-2">{styleObj.prompt}</div>
                                    </div>
                                    <button
                                        onClick={() => setAutoStyle(null)}
                                        className="text-zinc-500 hover:text-white text-xs"
                                    >✕</button>
                                </div>
                            );
                        })()}

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {MOVIE_MOODS.map(m => (
                                <button 
                                    key={m.id} 
                                    onClick={() => { setActiveMood(m.id); setStyle(m.prompt); }}
                                    className={`group relative p-6 rounded-3xl border-2 transition-all text-left overflow-hidden ${activeMood === m.id ? 'border-indigo-500 bg-indigo-500/10' : 'border-white/5 bg-zinc-900/30 hover:border-white/20'}`}
                                >
                                    <div className="flex justify-between items-start mb-4">
                                        <div className="w-10 h-10 rounded-full flex items-center justify-center bg-white/5" style={{ color: m.color }}>
                                            <Camera className="w-5 h-5" />
                                        </div>
                                        {activeMood === m.id && <Check className="w-5 h-5 text-indigo-500" />}
                                    </div>
                                    <h3 className="font-black text-white text-lg uppercase italic mb-1">{m.label}</h3>
                                    <p className="text-[10px] text-zinc-500 font-bold uppercase tracking-widest line-clamp-1">{m.prompt}</p>
                                </button>
                            ))}
                        </div>

                        <div className="p-6 bg-black/40 rounded-3xl border border-white/5 space-y-4">
                            <label className="block text-[10px] font-black text-zinc-500 uppercase tracking-[0.2em]">Egyedi Rendezői Instrukció (Visual Prompt)</label>
                            <textarea 
                                value={style}
                                onChange={(e) => setStyle(e.target.value)}
                                className="w-full h-24 bg-transparent text-sm text-zinc-300 outline-none resize-none custom-scrollbar leading-relaxed"
                            />
                        </div>

                        {/* === NEW: Script Format Selector (Feature 7) === */}
                        <div className="p-6 bg-black/40 rounded-3xl border border-white/5 space-y-4">
                            <div className="flex items-center gap-2 text-[10px] font-black text-zinc-500 uppercase tracking-[0.2em]">
                                <FileText className="w-3 h-3" /> Forgatókönyv Formátum
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                {SCRIPT_FORMATS.map(fmt => (
                                    <button
                                        key={fmt.id}
                                        onClick={() => setScriptFormat(fmt.id)}
                                        className={`p-4 rounded-2xl border text-left transition-all ${scriptFormat === fmt.id ? 'border-indigo-500 bg-indigo-500/10' : 'border-white/5 bg-zinc-900/30 hover:border-white/20'}`}
                                    >
                                        <div className="text-[11px] font-black text-white uppercase italic mb-1">{fmt.label}</div>
                                        <div className="text-[9px] text-zinc-500 font-bold uppercase tracking-wider mb-2">{fmt.sub}</div>
                                        <div className="text-[8px] text-zinc-600 leading-tight">{fmt.desc}</div>
                                    </button>
                                ))}
                            </div>
                        </div>

                        {/* ══════════════════════════════════════════════════════════
                            Smart Feature 2: Felvétel Típus választó — 6 kattintható
                            gomb a SETTINGS lépésben. Csak vizuális státuszt állít
                            (shotType state); a tényleges generálásnál a
                            SHOT_TYPE_PROMPTS[id] leírás beépül a vizuális
                            promptba (generateOneScene). Aktív gomb = indigo
                            háttér, inaktív = szürke. Rács elrendezés:
                            grid-cols-2 md:grid-cols-3 gap-2.
                            ══════════════════════════════════════════════════════════ */}
                        <div className="p-6 bg-black/40 rounded-3xl border border-white/5 space-y-4">
                            <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2 text-[10px] font-black text-zinc-500 uppercase tracking-[0.2em]">
                                    <Camera className="w-3 h-3" /> Felvétel Típus
                                </div>
                                <span className="text-[10px] font-black text-indigo-400 bg-indigo-500/10 px-2 py-1 rounded">
                                    {SHOT_TYPES.find(s => s.id === shotType)?.label || '—'}
                                </span>
                            </div>
                            <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                                {SHOT_TYPES.map(shot => {
                                    const active = shotType === shot.id;
                                    return (
                                        <button
                                            key={shot.id}
                                            type="button"
                                            onClick={() => {
                                                setShotType(shot.id);
                                                showToast(`Felvétel típus: ${shot.label}`, 'success');
                                            }}
                                            className={`p-3 rounded-xl border text-left transition-all duration-200 hover:scale-[1.02] active:scale-95 flex items-start gap-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${active ? 'border-indigo-500 bg-indigo-500/20 text-white' : 'border-white/5 bg-zinc-900/30 text-zinc-300 hover:bg-zinc-800/40 hover:border-indigo-500/30'}`}
                                            title={shot.label}
                                        >
                                            <span className="text-xl leading-none mt-0.5">{shot.emoji}</span>
                                            <div className="flex-1 min-w-0">
                                                <div className="text-[10px] font-black uppercase italic leading-tight">{shot.label}</div>
                                                <div className={`text-[9px] font-bold leading-snug line-clamp-1 ${active ? 'text-indigo-200' : 'text-zinc-500'}`}>{shot.desc}</div>
                                            </div>
                                            {active && <Check className="w-3 h-3 text-indigo-300 flex-shrink-0 mt-1" />}
                                        </button>
                                    );
                                })}
                            </div>
                            <div className="text-[9px] text-zinc-600 font-bold uppercase tracking-wider pt-1">
                                A választott felvétel típus beépül a keyframe generálás promptjába.
                            </div>
                        </div>

                        {/* === NEW: Character List Panel (Feature 8) === */}
                        <div className="p-6 bg-black/40 rounded-3xl border border-white/5 space-y-4">
                            <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2 text-[10px] font-black text-zinc-500 uppercase tracking-[0.2em]">
                                    <User className="w-3 h-3" /> Karakter Lista
                                </div>
                                <span className="text-[10px] font-black text-indigo-400 bg-indigo-500/10 px-2 py-1 rounded">{characterList.length} karakter</span>
                            </div>
                            {characterList.length > 0 ? (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                    {characterList.map((char, idx) => (
                                        <div key={idx} className="flex items-center gap-3 p-3 bg-zinc-900/40 rounded-xl border border-white/5 hover:border-indigo-500/30 transition-colors">
                                            <div className="w-9 h-9 rounded-full bg-gradient-to-br from-indigo-500/30 to-purple-500/30 border border-indigo-500/30 flex items-center justify-center text-indigo-200 text-sm font-black flex-shrink-0">
                                                {char.name.charAt(0).toUpperCase()}
                                            </div>
                                            <div className="flex-1 min-w-0">
                                                <div className="text-sm font-bold text-white truncate">{char.name}</div>
                                                <div className="text-[9px] text-zinc-500 font-bold uppercase tracking-wider">
                                                    {char.count} jelenet · #{char.firstScene}→#{char.lastScene}
                                                </div>
                                            </div>
                                            <div className="flex gap-0.5 flex-shrink-0">
                                                {Array.from({ length: Math.min(char.count, 5) }).map((_, i) => (
                                                    <div key={i} className="w-1 h-4 bg-indigo-500/60 rounded-full"></div>
                                                ))}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <div className="text-center py-8 text-zinc-600 text-xs font-bold uppercase tracking-widest">
                                    A karakter lista a forgatókönyv generálása után jelenik meg.
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Format & Production Start */}
                    <div className="space-y-8">
                        <div className="bg-zinc-900/50 border border-white/5 p-8 rounded-[40px] space-y-8 shadow-2xl">
                            <div className="space-y-6">
                                <label className="flex items-center gap-2 text-[10px] font-black uppercase text-zinc-500 tracking-[0.2em]">
                                    <Maximize2 className="w-3 h-3" /> {translate('movie.aspectRatio')}
                                </label>
                                <div className="grid grid-cols-3 gap-3">
                                    {(['16:9', '9:16', '21:9'] as const).map(ratio => (
                                        <button 
                                            key={ratio} 
                                            onClick={() => setAspectRatio(ratio)}
                                            className={`aspect-square rounded-2xl border flex flex-col items-center justify-center gap-2 transition-all ${aspectRatio === ratio ? 'border-indigo-500 bg-indigo-500/20' : 'border-white/5 bg-black/20 hover:bg-black/40'}`}
                                        >
                                            <div className={`border-2 border-current rounded-sm ${ratio === '16:9' ? 'w-8 h-5' : ratio === '9:16' ? 'w-5 h-8' : 'w-10 h-4'}`}></div>
                                            <span className="text-[10px] font-black text-white">{ratio}</span>
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <button 
                                onClick={() => setStep('PRODUCTION')} 
                                className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-black py-5 rounded-2xl shadow-xl shadow-emerald-500/20 flex items-center justify-center gap-3 transition-all uppercase italic text-lg"
                            >
                                Forgatás Indítása <ArrowRight className="w-6 h-6" />
                            </button>
                        </div>

                        <div className="p-6 border border-white/5 rounded-3xl bg-zinc-900/20">
                             <div className="flex items-center gap-2 mb-4">
                                <Layers className="w-4 h-4 text-zinc-500" />
                                <h3 className="text-xs font-black text-zinc-400 uppercase tracking-widest">Technikai Adatok</h3>
                             </div>
                             <div className="space-y-3 text-[10px] font-bold uppercase text-zinc-600">
                                 <div className="flex justify-between"><span>Szolgáltató:</span> <span className="text-zinc-400">Google Veo</span></div>
                                 <div className="flex justify-between"><span>{translate('movie.resolution')}:</span> <span className="text-zinc-400">1080p (Enhanced)</span></div>
                                 <div className="flex justify-between"><span>{translate('movie.scene')}:</span> <span className="text-zinc-400">{scenes.length} db</span></div>
                                 {/* === NEW: Total runtime (Feature 1) === */}
                                 <div className="flex justify-between"><span>Összes futamidő:</span> <span className="text-emerald-400 flex items-center gap-1"><Clock className="w-3 h-3" /> {formatTime(totalDuration)}</span></div>
                                 {/* === NEW: Script format display === */}
                                 <div className="flex justify-between"><span>Formátum:</span> <span className="text-zinc-400">{SCRIPT_FORMATS.find(f => f.id === scriptFormat)?.label}</span></div>
                             </div>
                        </div>

                        {/* === NEW: Pacing Analysis Panel (Feature 4) === */}
                        <div className="p-6 border border-white/5 rounded-3xl bg-zinc-900/20 space-y-3">
                            <div className="flex items-center gap-2 text-[10px] font-black text-zinc-500 uppercase tracking-[0.2em]">
                                <Zap className="w-3 h-3" /> Tempó Elemzés
                            </div>
                            <button
                                onClick={handleAnalyzePacing}
                                disabled={pacingLoading || isProcessing || scenes.length === 0}
                                className="w-full bg-amber-600/20 hover:bg-amber-600/30 border border-amber-500/30 text-amber-300 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all disabled:opacity-50 flex items-center justify-center gap-2"
                            >
                                {pacingLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Zap className="w-3 h-3" />}
                                Tempó Elemzése
                            </button>
                            {/* === NEW: Pacing visual graph (Feature 4) === */}
                            {pacingResults && (
                                <div className="space-y-2 pt-2">
                                    <div className="flex items-center gap-2 text-[8px] font-black uppercase tracking-widest text-zinc-600">
                                        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-green-500"></span>Lassú</span>
                                        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-yellow-500"></span>Közepes</span>
                                        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-red-500"></span>Gyors</span>
                                    </div>
                                    {pacingResults.map((p, idx) => {
                                        const meta = PACING_META[p.level];
                                        return (
                                            <div key={idx} className="space-y-1">
                                                <div className="flex justify-between items-center text-[9px] font-black uppercase">
                                                    <span className="text-zinc-400">{translate('movie.scene')} #{p.sceneNumber}</span>
                                                    <span style={{ color: meta.color }}>{meta.label} · {p.score}</span>
                                                </div>
                                                <div className="h-2 rounded-full bg-black/40 overflow-hidden">
                                                    <div 
                                                        className="h-full rounded-full transition-all duration-500"
                                                        style={{ width: `${p.score}%`, backgroundColor: meta.color }}
                                                    ></div>
                                                </div>
                                                <div className="text-[8px] text-zinc-600 font-bold uppercase tracking-wider truncate">{p.reason}</div>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>

                        {/* === NEW: Storyboard Generation Panel (Feature 6) === */}
                        <div className="p-6 border border-white/5 rounded-3xl bg-zinc-900/20 space-y-3">
                            <div className="flex items-center gap-2 text-[10px] font-black text-zinc-500 uppercase tracking-[0.2em]">
                                <Film className="w-3 h-3" /> Storyboard
                            </div>
                            <button
                                onClick={handleGenerateStoryboard}
                                disabled={storyboardLoading || isProcessing || scenes.length === 0}
                                className="w-full bg-fuchsia-600/20 hover:bg-fuchsia-600/30 border border-fuchsia-500/30 text-fuchsia-300 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all disabled:opacity-50 flex items-center justify-center gap-2"
                            >
                                {storyboardLoading || isProcessing ? <Loader2 className="w-3 h-3 animate-spin" /> : <Film className="w-3 h-3" />}
                                Storyboard Generálása
                            </button>
                            <div className="flex justify-between text-[9px] text-zinc-600 font-bold uppercase tracking-wider">
                                <span>Képek kész:</span>
                                <span className="text-fuchsia-400">{scenes.filter(s => s.status === 'success').length} / {scenes.length}</span>
                            </div>
                            {scenes.length > 0 && (
                                <div className="h-1 bg-black/40 rounded-full overflow-hidden">
                                    <div 
                                        className="h-full bg-fuchsia-500/60 rounded-full transition-all duration-700"
                                        style={{ width: `${(scenes.filter(s => s.status === 'success').length / scenes.length) * 100}%` }}
                                    ></div>
                                </div>
                            )}
                        </div>
                    </div>
                </div>

                {/* === NEW: Enhanced Scene Timeline (Feature 1) === */}
                <div className="w-full max-w-7xl mx-auto pt-8 border-t border-white/5 space-y-6">
                    <div className="flex items-center justify-between flex-wrap gap-4">
                        <h3 className="text-sm font-black text-white uppercase italic tracking-widest flex items-center gap-2">
                            <Clock className="w-4 h-4 text-indigo-500" />
                            Jelenet Idővonal
                        </h3>
                        <div className="flex items-center gap-4 text-[10px] font-black uppercase tracking-widest">
                            <span className="text-zinc-500">{scenes.length} jelenet</span>
                            <span className="text-zinc-600">·</span>
                            <span className="text-emerald-400 flex items-center gap-1">
                                <Clock className="w-3 h-3" /> {formatTime(totalDuration)}
                            </span>
                        </div>
                    </div>

                    {/* === NEW: Proportional Timeline Bar (Feature 1) === */}
                    {scenes.length > 0 && (
                        <div className="flex h-12 rounded-2xl overflow-hidden border border-white/5 bg-black/40">
                            {scenes.map((s, idx) => {
                                const meta = sceneMeta[s.id] || { cameraMovement: 'static', musicMood: 'epic' };
                                const musicMood = MUSIC_MOODS.find(m => m.id === meta.musicMood) || MUSIC_MOODS[3];
                                const pacingColor = getPacingColor(s.id);
                                const isSelected = selectedSceneId === s.id;
                                return (
                                    <div
                                        key={s.id}
                                        onClick={() => setSelectedSceneId(isSelected ? null : s.id)}
                                        className="relative group cursor-pointer transition-all hover:brightness-150 border-r border-black/40 last:border-r-0 flex items-center justify-center"
                                        style={{
                                            flexGrow: s.duration || 5,
                                            flexBasis: 0,
                                            minWidth: '20px',
                                            backgroundColor: pacingColor ? `${pacingColor}30` : `${musicMood.color}20`,
                                        }}
                                        title={`${translate('movie.scene')} #${idx+1} · ${s.duration || 5}s · ${musicMood.label}`}
                                    >
                                        <span className="text-[10px] font-black text-white/70 group-hover:text-white">
                                            {musicMood.emoji}
                                        </span>
                                        {isSelected && (
                                            <div className="absolute inset-0 border-2 border-indigo-400 rounded-sm pointer-events-none"></div>
                                        )}
                                        <div className="absolute -top-6 left-1/2 -translate-x-1/2 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none whitespace-nowrap bg-black/90 text-white text-[8px] font-black uppercase tracking-wider px-2 py-1 rounded z-20">
                                            #{idx+1} · {s.duration || 5}s
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}

                    {/* === NEW: Enhanced Scene Cards with Camera + Music badges (Features 2, 3) === */}
                    <div className="flex gap-4 overflow-x-auto pb-4 custom-scrollbar">
                        {scenes.length === 0 ? (
                            <div className="w-full text-center py-12 text-zinc-600 text-xs font-bold uppercase tracking-widest">
                                A jelenetek a forgatókönyv generálása után jelennek meg.
                            </div>
                        ) : (
                            scenes.map((s, idx) => {
                                const meta = sceneMeta[s.id] || { cameraMovement: 'static', musicMood: 'epic' };
                                const cameraObj = CAMERA_MOVEMENTS.find(c => c.id === meta.cameraMovement) || CAMERA_MOVEMENTS[4];
                                const musicObj = MUSIC_MOODS.find(m => m.id === meta.musicMood) || MUSIC_MOODS[3];
                                const pacingColor = getPacingColor(s.id);
                                const startTime = getSceneStartTime(s.id);
                                const fmt = SCRIPT_FORMATS.find(f => f.id === scriptFormat);
                                const isSelected = selectedSceneId === s.id;
                                return (
                                    <div 
                                        key={s.id} 
                                        onClick={() => setSelectedSceneId(isSelected ? null : s.id)}
                                        className={`min-w-[280px] max-w-[280px] p-5 bg-zinc-900 rounded-3xl border space-y-4 cursor-pointer transition-all ${isSelected ? 'border-indigo-500 ring-2 ring-indigo-500/20' : 'border-white/5 hover:border-white/20'} ${fmt?.cardClass || ''}`}
                                    >
                                        <div className="flex justify-between items-center">
                                            <span 
                                                className="text-[10px] font-black text-indigo-500 bg-indigo-500/10 px-2 py-1 rounded"
                                                style={{ textTransform: fmt?.headingTransform || 'none' }}
                                            >
                                                {translate('movie.scene')} #{idx+1}
                                            </span>
                                            <span className="text-[10px] font-bold text-zinc-600 flex items-center gap-1">
                                                <Clock className="w-3 h-3" />
                                                {formatTime(startTime)}→{formatTime(startTime + (s.duration || 5))}
                                            </span>
                                        </div>

                                        {/* === NEW: Duration proportion bar (Feature 1) === */}
                                        <div className="space-y-1">
                                            <div className="h-1.5 bg-black/40 rounded-full overflow-hidden">
                                                <div 
                                                    className="h-full bg-indigo-500/60 rounded-full transition-all duration-500"
                                                    style={{ width: `${((s.duration || 5) / maxDuration) * 100}%` }}
                                                ></div>
                                            </div>
                                            <div className="flex justify-between text-[9px] font-black text-zinc-600 uppercase">
                                                <span>Időtartam</span>
                                                <span className="text-emerald-400">{s.duration || 5}s</span>
                                            </div>
                                        </div>

                                        <div className="space-y-3">
                                            <p className="text-xs text-zinc-300 leading-relaxed line-clamp-3">{s.description}</p>
                                            
                                            {/* === NEW: Camera Movement Badge (Feature 2) === */}
                                            <div className="flex items-center gap-2 flex-wrap">
                                                <div 
                                                    className="flex items-center gap-1 text-[9px] font-black uppercase bg-black/40 px-2 py-1 rounded"
                                                    title={cameraObj.hint}
                                                >
                                                    <span>{cameraObj.emoji}</span>
                                                    <span className="text-zinc-400">📹 {cameraObj.label}</span>
                                                </div>

                                                {/* === NEW: Music Mood Badge with emoji + color (Feature 3) === */}
                                                <div 
                                                    className="flex items-center gap-1 text-[9px] font-black uppercase px-2 py-1 rounded"
                                                    style={{ backgroundColor: `${musicObj.color}20`, color: musicObj.color }}
                                                    title={`Zene: ${musicObj.label}`}
                                                >
                                                    <span>{musicObj.emoji}</span>
                                                    <span>🎵 {musicObj.label}</span>
                                                </div>

                                                {/* === NEW: Pacing indicator badge (Feature 4) === */}
                                                {pacingColor && (() => {
                                                    const result = pacingResults?.find(p => p.sceneId === s.id);
                                                    if (!result) return null;
                                                    const pmeta = PACING_META[result.level];
                                                    return (
                                                        <div 
                                                            className="flex items-center gap-1 text-[9px] font-black uppercase px-2 py-1 rounded"
                                                            style={{ backgroundColor: `${pmeta.color}20`, color: pmeta.color }}
                                                            title={`Tempó: ${pmeta.label} (${result.score})`}
                                                        >
                                                            <Zap className="w-3 h-3" />
                                                            <span>{pmeta.label}</span>
                                                        </div>
                                                    );
                                                })()}
                                            </div>

                                            {/* Existing AI-generated camera/audio (smaller, kept) */}
                                            <div className="flex gap-2 flex-wrap">
                                                {s.camera && (
                                                    <span className="text-[9px] font-black text-zinc-600 uppercase bg-black/40 px-2 py-1 rounded" title="AI javaslat">AI 📹 {s.camera}</span>
                                                )}
                                                {s.audio && (
                                                    <span className="text-[9px] font-black text-zinc-600 uppercase bg-black/40 px-2 py-1 rounded" title="AI javaslat">AI 🔊 {s.audio}</span>
                                                )}
                                            </div>

                                            {/* Storyboard image preview when available */}
                                            {s.imageUrl && (
                                                <div className="rounded-xl overflow-hidden border border-white/10">
                                                    <img src={s.imageUrl} alt="Storyboard" className="w-full h-24 object-cover" />
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                );
                            })
                        )}
                    </div>

                    {/* === NEW: Scene Editor (Feature 2, 3 editable) === */}
                    {selectedScene && (
                        <div className="p-6 bg-zinc-900/80 border border-indigo-500/30 rounded-3xl space-y-4 animate-fade-in">
                            <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                    <Edit3 className="w-4 h-4 text-indigo-500" />
                                    <h4 className="text-sm font-black text-white uppercase italic tracking-widest">
                                        {translate('movie.scene')} #{scenes.findIndex(s => s.id === selectedScene.id) + 1} szerkesztése
                                    </h4>
                                </div>
                                <button 
                                    onClick={() => setSelectedSceneId(null)}
                                    className="text-zinc-500 hover:text-white text-xs font-bold uppercase tracking-widest"
                                >✕ Bezárás</button>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                {/* Description editor */}
                                <div className="space-y-2 md:col-span-2">
                                    <label className="text-[9px] font-black text-zinc-500 uppercase tracking-widest">Leírás</label>
                                    <textarea
                                        value={selectedScene.description}
                                        onChange={(e) => updateScene(selectedScene.id, { description: e.target.value })}
                                        className="w-full h-20 bg-black/40 text-sm text-zinc-300 p-3 rounded-xl outline-none border border-white/5 focus:border-indigo-500/50 resize-none custom-scrollbar"
                                    />
                                </div>

                                {/* === NEW: Camera Movement editor (Feature 2 editable) === */}
                                <div className="space-y-2">
                                    <label className="text-[9px] font-black text-zinc-500 uppercase tracking-widest">Kameramozgás</label>
                                    <select
                                        value={sceneMeta[selectedScene.id]?.cameraMovement || 'static'}
                                        onChange={(e) => updateSceneMeta(selectedScene.id, { cameraMovement: e.target.value })}
                                        className="w-full bg-black/40 text-sm text-zinc-300 p-2 rounded-xl outline-none border border-white/5 focus:border-indigo-500/50"
                                    >
                                        {CAMERA_MOVEMENTS.map(c => (
                                            <option key={c.id} value={c.id} className="bg-zinc-900">{c.emoji} {c.label} ({c.hint})</option>
                                        ))}
                                    </select>
                                </div>

                                {/* === NEW: Music Mood editor (Feature 3 editable) === */}
                                <div className="space-y-2">
                                    <label className="text-[9px] font-black text-zinc-500 uppercase tracking-widest">Zenei Hangulat</label>
                                    <select
                                        value={sceneMeta[selectedScene.id]?.musicMood || 'epic'}
                                        onChange={(e) => updateSceneMeta(selectedScene.id, { musicMood: e.target.value })}
                                        className="w-full bg-black/40 text-sm text-zinc-300 p-2 rounded-xl outline-none border border-white/5 focus:border-indigo-500/50"
                                    >
                                        {MUSIC_MOODS.map(m => (
                                            <option key={m.id} value={m.id} className="bg-zinc-900">{m.emoji} {m.label}</option>
                                        ))}
                                    </select>
                                </div>

                                {/* === NEW: Duration editor (Feature 1 editable) === */}
                                <div className="space-y-2">
                                    <label className="text-[9px] font-black text-zinc-500 uppercase tracking-widest">Időtartam (mp)</label>
                                    <input
                                        type="number"
                                        min={1}
                                        max={60}
                                        value={selectedScene.duration || 5}
                                        onChange={(e) => updateScene(selectedScene.id, { duration: Math.max(1, Math.min(60, parseInt(e.target.value) || 5)) })}
                                        className="w-full bg-black/40 text-sm text-zinc-300 p-2 rounded-xl outline-none border border-white/5 focus:border-indigo-500/50"
                                    />
                                </div>

                                {/* Visual style per scene (display only) */}
                                <div className="space-y-2">
                                    <label className="text-[9px] font-black text-zinc-500 uppercase tracking-widest">AI Stílus</label>
                                    <div className="px-3 py-2 bg-black/40 rounded-xl border border-white/5 text-sm text-zinc-400 flex items-center gap-2">
                                        {autoStyle ? (
                                            <>
                                                <span>{VISUAL_STYLES.find(s => s.id === autoStyle)?.emoji}</span>
                                                <span>{VISUAL_STYLES.find(s => s.id === autoStyle)?.label}</span>
                                            </>
                                        ) : 'Nincs detektálva'}
                                    </div>
                                </div>
                            </div>

                            {/* Quick action: generate keyframe */}
                            <div className="flex gap-2 pt-2 border-t border-white/5">
                                <button
                                    onClick={() => generateOneScene(selectedScene.id)}
                                    disabled={isProcessing}
                                    className="flex-1 bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/30 text-indigo-300 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all disabled:opacity-50 flex items-center justify-center gap-2"
                                >
                                    {isProcessing ? <Loader2 className="w-3 h-3 animate-spin" /> : <Film className="w-3 h-3" />}
                                    Keyframe generálása
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        )}

        {/* STEP 3: PRODUCTION & MONITORING */}
        {step === 'PRODUCTION' && (
            <div className="h-full flex flex-col animate-fade-in">
                
                {/* Main Viewport */}
                <div className="flex-1 p-8 flex items-center justify-center overflow-hidden">
                    <div className={`w-full max-w-5xl relative group rounded-[2.5rem] overflow-hidden border border-white/10 shadow-[0_0_100px_rgba(0,0,0,0.5)] bg-black ${getAspectRatioClass()}`}>
                        {scenes.find(s => s.status === 'loading' || s.status === 'success') ? (
                            <div className="w-full h-full">
                                {scenes.some(s => s.status === 'loading') ? (
                                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-6 bg-zinc-950">
                                        <div className="w-24 h-24 border-4 border-indigo-500/20 border-t-indigo-500 rounded-full animate-spin"></div>
                                        <div className="text-center">
                                            <h3 className="text-xl font-black text-white italic uppercase tracking-widest animate-pulse">{translate('movie.processing')}</h3>
                                            <p className="text-xs text-zinc-500 font-bold mt-2 uppercase tracking-[0.2em]">{translate('movie.scene')} {scenes.findIndex(s => s.status === 'loading') + 1} / {scenes.length}</p>
                                        </div>
                                    </div>
                                ) : (
                                    <img src={scenes.find(s => s.status === 'success')?.imageUrl || ''} className="w-full h-full object-cover" alt="Scene Keyframe" />
                                )}
                            </div>
                        ) : (
                            <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 text-zinc-700 bg-zinc-950/50">
                                <Clapperboard className="w-20 h-20 opacity-20" />
                                <p className="text-sm font-black uppercase tracking-[0.3em] opacity-30 italic">Ready for Production</p>
                            </div>
                        )}

                        {/* Monitor Overlay */}
                        <div className="absolute top-8 left-8 flex gap-4 pointer-events-none flex-wrap">
                            <div className="px-4 py-2 bg-black/60 backdrop-blur-md rounded-xl border border-white/10 flex items-center gap-3">
                                <div className="w-2 h-2 bg-red-600 rounded-full animate-pulse"></div>
                                <span className="text-[10px] font-black text-white uppercase tracking-widest">REC</span>
                            </div>
                            <div className="px-4 py-2 bg-black/60 backdrop-blur-md rounded-xl border border-white/10">
                                <span className="text-[10px] font-black text-zinc-400 uppercase tracking-widest">ISO 400 | F2.8 | 24 FPS</span>
                            </div>
                            {/* === NEW: Total runtime display in viewport === */}
                            <div className="px-4 py-2 bg-black/60 backdrop-blur-md rounded-xl border border-white/10 flex items-center gap-2">
                                <Clock className="w-3 h-3 text-emerald-400" />
                                <span className="text-[10px] font-black text-emerald-400 uppercase tracking-widest">{formatTime(totalDuration)}</span>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Timeline Strip */}
                <div className="h-56 bg-zinc-900/50 border-t border-white/5 p-6 flex flex-col gap-4">
                    <div className="flex justify-between items-center">
                        <div className="flex items-center gap-3">
                            <Layers className="w-4 h-4 text-indigo-500" />
                            <h3 className="text-xs font-black text-white uppercase italic tracking-widest">Produkciós Idővonal</h3>
                        </div>
                        <div className="flex gap-4">
                            <button onClick={() => setStep('SETTINGS')} className="px-4 py-2 text-zinc-500 hover:text-white text-[10px] font-black uppercase">Vissza</button>
                            <button 
                                onClick={startProduction}
                                disabled={isProcessing}
                                className="bg-indigo-600 hover:bg-indigo-500 text-white px-6 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest shadow-lg shadow-indigo-500/20 disabled:opacity-50"
                            >
                                {isProcessing ? 'Folyamatban...' : 'Összes Jelenet Forgatása'}
                            </button>
                            {scenes.some(s => s.status === 'success' && (s.imageUrl || s.videoUrl)) && (
                                <>
                                    <button
                                        onClick={() => exportMovie(scenes, 'StoryAlive_Film_Teljes.mp4')}
                                        disabled={isProcessing}
                                        title="A teljes film mentése MP4 formátumban"
                                        className="bg-emerald-600 hover:bg-emerald-500 text-white px-6 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest shadow-lg shadow-emerald-500/20 disabled:opacity-50 flex items-center gap-2"
                                    >
                                        <Download className="w-3 h-3" />
                                        Teljes film MP4
                                    </button>
                                    {movieChapterGroups.map((chapter, index) => (
                                        <button
                                            key={chapter.id}
                                            onClick={() => exportMovie(chapter.scenes, `StoryAlive_Film_${index + 1}_fejezet_${chapter.title}.mp4`)}
                                            disabled={isProcessing || !chapter.scenes.some(scene => scene.status === 'success' && (scene.imageUrl || scene.videoUrl))}
                                            title={`${chapter.title} exportálása MP4 formátumban`}
                                            className="bg-zinc-800 hover:bg-zinc-700 text-zinc-200 px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest disabled:opacity-50"
                                        >
                                            {chapter.title} MP4
                                        </button>
                                    ))}
                                </>
                            )}
                        </div>
                    </div>

                    <div className="flex gap-3 overflow-x-auto pb-2 custom-scrollbar flex-1" ref={timelineRef}>
                        {scenes.map((scene, idx) => {
                            const meta = sceneMeta[scene.id] || { cameraMovement: 'static', musicMood: 'epic' };
                            const musicObj = MUSIC_MOODS.find(m => m.id === meta.musicMood) || MUSIC_MOODS[3];
                            const cameraObj = CAMERA_MOVEMENTS.find(c => c.id === meta.cameraMovement) || CAMERA_MOVEMENTS[4];
                            return (
                                <div 
                                    key={scene.id} 
                                    onClick={() => !isProcessing && generateOneScene(scene.id)}
                                    className={`min-w-[180px] h-full rounded-2xl border relative overflow-hidden group cursor-pointer transition-all ${scene.status === 'loading' ? 'border-indigo-500 ring-2 ring-indigo-500/20' : scene.status === 'success' ? 'border-emerald-500/50' : 'border-white/5 bg-black/40 hover:border-white/20'}`}
                                >
                                    {scene.videoUrl?.startsWith('data:image/gif') ? (
                                        <img src={scene.videoUrl} className="w-full h-full object-cover opacity-60 group-hover:opacity-100 transition-opacity" alt="Animated scene preview" />
                                    ) : scene.videoUrl ? (
                                        <video src={scene.videoUrl} poster={scene.imageUrl || undefined} controls muted loop playsInline className="w-full h-full object-cover opacity-60 group-hover:opacity-100 transition-opacity" aria-label="Generated scene video" />
                                    ) : scene.imageUrl ? (
                                        <img src={scene.imageUrl} className="w-full h-full object-cover opacity-60 group-hover:opacity-100 transition-opacity" alt="Keyframe" />
                                    ) : (
                                        <div className="w-full h-full flex flex-col items-center justify-center gap-2">
                                            {scene.status === 'loading' ? (
                                                <Loader2 className="w-6 h-6 animate-spin text-indigo-500" />
                                            ) : scene.status === 'error' ? (
                                                <AlertTriangle className="w-6 h-6 text-red-500" />
                                            ) : (
                                                <div className="text-[10px] font-black text-zinc-700">#{idx+1}</div>
                                            )}
                                        </div>
                                    )}
                                    <div className="absolute bottom-0 left-0 right-0 p-2 bg-gradient-to-t from-black to-transparent">
                                        <p className="text-[8px] font-black text-white uppercase truncate">{scene.description}</p>
                                        {/* === NEW: Music + camera + duration badges on production cards === */}
                                        <div className="flex gap-1 mt-1 flex-wrap">
                                            <span 
                                                className="text-[7px] font-black uppercase px-1 py-0.5 rounded"
                                                style={{ backgroundColor: `${musicObj.color}40`, color: musicObj.color }}
                                                title={`Zene: ${musicObj.label}`}
                                            >
                                                {musicObj.emoji}
                                            </span>
                                            <span className="text-[7px] font-black uppercase bg-black/60 text-zinc-400 px-1 py-0.5 rounded" title={`Kamera: ${cameraObj.label}`}>
                                                {cameraObj.emoji}
                                            </span>
                                            <span className="text-[7px] font-black uppercase bg-black/60 text-emerald-400 px-1 py-0.5 rounded" title="Időtartam">
                                                {scene.duration || 5}s
                                            </span>
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            </div>
        )}
      </main>

      {/* Global Status Bar */}
      <footer className="bg-black border-t border-white/5 p-2 px-8 flex justify-between items-center text-[9px] font-black uppercase tracking-[0.2em] text-zinc-600 z-20">
          <div className="flex items-center gap-6">
              <div className="flex items-center gap-2">
                  <div className={`w-1.5 h-1.5 rounded-full ${isProcessing ? 'bg-indigo-500 animate-pulse' : 'bg-emerald-500'}`}></div>
                  <span>Rendszer: {isProcessing ? 'Rendering' : 'Standby'}</span>
              </div>
              <div className="h-3 w-[1px] bg-white/10"></div>
              <div className="flex items-center gap-2">
                  <Bot className="w-3 h-3 text-indigo-500" />
                  <span>AI: {providerSettings.videoProvider}</span>
              </div>
          </div>
          <div className="flex items-center gap-6">
              <div className="flex items-center gap-4">
                  <span className="text-zinc-400">{translate('movie.scene')}: {scenes.filter(s => s.status === 'success').length} / {scenes.length}</span>
                  <div className="w-32 h-1 bg-white/5 rounded-full overflow-hidden">
                      <div 
                        className="h-full bg-indigo-500 transition-all duration-1000" 
                        style={{ width: `${(scenes.filter(s => s.status === 'success').length / (scenes.length || 1)) * 100}%` }}
                      ></div>
                  </div>
              </div>
              <div className="flex items-center gap-3">
                  <button className="hover:text-indigo-400 transition-colors flex items-center gap-1"><Download className="w-3 h-3" /> Export</button>
                  <button className="hover:text-indigo-400 transition-colors flex items-center gap-1"><Share2 className="w-3 h-3" /> Share</button>
              </div>
          </div>
      </footer>
    </div>
  );
};

export default MovieMaker;
