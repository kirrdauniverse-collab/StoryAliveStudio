import { ModelCapability } from '../../types';

export const GOOGLE_MODELS: ModelCapability[] = [
    // --- GEMINI 3.8 SERIES (LEGÚJABB — cron-review #10 frissítés) ---
    // A Google API hibaüzenete szerint a gemini-2.0-flash elavult,
    // a legújabb: gemini-3.8-flash. Ezek a modellek váltották a 2.0-s sorozatot.
    { id: 'models/gemini-3.8-flash-exp', displayName: 'Gemini 3.8 Flash (Exp)', description: 'Legfrissebb kísérleti villámmodell.', isPro: false, isThinking: false, isFast: true, isImagen: false, isVeo: false, isTTS: false, contextWindow: 1048576, usageSnippet: '', bestFor: 'Gyors kreativitás', type: '📝', cost: '🆓', testTask: 'text', providerId: 'google' },
    { id: 'models/gemini-3.8-flash', displayName: 'Gemini 3.8 Flash (Stabil)', description: 'Stabil 3.8-as kiadás — a 2.0-flash utódja.', isPro: false, isThinking: false, isFast: true, isImagen: false, isVeo: false, isTTS: false, contextWindow: 1048576, usageSnippet: '', bestFor: 'Napi feladatok', type: '📝', cost: '🆓', testTask: 'text', providerId: 'google' },
    { id: 'models/gemini-3.8-flash-lite', displayName: 'Gemini 3.8 Flash-Lite', description: 'Extra takarékos kismodell.', isPro: false, isThinking: false, isFast: true, isImagen: false, isVeo: false, isTTS: false, contextWindow: 1048576, usageSnippet: '', bestFor: 'Szövegjavítás', type: '📝', cost: '🆓', testTask: 'text', providerId: 'google' },
    { id: 'models/gemini-2.5-pro', displayName: 'Gemini 2.5 Pro (Thinking)', description: 'Mély gondolkodású csúcsmodell.', isPro: true, isThinking: true, isFast: false, isImagen: false, isVeo: false, isTTS: false, contextWindow: 2097152, usageSnippet: '', bestFor: 'Összetett elemzés', type: '🧠', cost: '💰', testTask: 'text', providerId: 'google' },
    { id: 'models/gemini-3.8-flash-thinking', displayName: 'Gemini 3.8 Flash Thinking', description: 'Gyors, mégis logikus modell.', isPro: true, isThinking: true, isFast: true, isImagen: false, isVeo: false, isTTS: false, contextWindow: 1048576, usageSnippet: '', bestFor: 'Logikai feladványok', type: '🧠', cost: '💰', testTask: 'text', providerId: 'google' },

    // --- GEMINI 1.5 SERIES (LEGACY — még elérhető, de régebbi) ---
    { id: 'models/gemini-1.5-pro-latest', displayName: 'Gemini 1.5 Pro (Legújabb)', description: 'Szuper-intelligens író.', isPro: true, isThinking: false, isFast: false, isImagen: false, isVeo: false, isTTS: false, contextWindow: 2097152, usageSnippet: '', bestFor: 'Hosszú szövegek', type: '📝', cost: '💰', testTask: 'text', providerId: 'google' },
    { id: 'models/gemini-1.5-flash-latest', displayName: 'Gemini 1.5 Flash (Legújabb)', description: 'A leggyorsabb stabil modell.', isPro: false, isThinking: false, isFast: true, isImagen: false, isVeo: false, isTTS: false, contextWindow: 1048576, usageSnippet: '', bestFor: 'Általános chat', type: '📝', cost: '🆓', testTask: 'text', providerId: 'google' },

    // --- GEMMA SERIES (OPEN MODELS) ---
    { id: 'models/gemma-2-27b-it', displayName: 'Gemma 2 (27B) Instruct', description: 'Erős nyílt forrású modell.', isPro: true, isThinking: false, isFast: false, isImagen: false, isVeo: false, isTTS: false, contextWindow: 8192, usageSnippet: '', bestFor: 'Egyéni hosztolás', type: '📦', cost: '🆓', testTask: 'text', providerId: 'google' },
    { id: 'models/gemma-2-9b-it', displayName: 'Gemma 2 (9B) Instruct', description: 'Közepes méretű nyílt modell.', isPro: false, isThinking: false, isFast: true, isImagen: false, isVeo: false, isTTS: false, contextWindow: 8192, usageSnippet: '', bestFor: 'Alap csevegés', type: '📦', cost: '🆓', testTask: 'text', providerId: 'google' },
    { id: 'models/gemma-2-2b-it', displayName: 'Gemma 2 (2B) Instruct', description: 'Kicsi, hatékony nyílt modell.', isPro: false, isThinking: false, isFast: true, isImagen: false, isVeo: false, isTTS: false, contextWindow: 8192, usageSnippet: '', bestFor: 'Mobil futtatás', type: '📦', cost: '🆓', testTask: 'text', providerId: 'google' },

    // --- ROBOTICS & RESEARCH MODELS ---
    { id: 'models/gemini-robotics-er-1.5-preview', displayName: 'Robotics ER 1.5 Preview', description: 'Speciális robotikai kísérleti modell.', isPro: true, isThinking: false, isFast: false, isImagen: false, isVeo: false, isTTS: false, contextWindow: 128000, usageSnippet: '', bestFor: 'Robotics development', type: '🤖', cost: '💰', testTask: 'text', providerId: 'google' },
    { id: 'models/gemini-robotics-er-1.6-preview', displayName: 'Robotics ER 1.6 Preview', description: 'Legújabb robotikai kísérleti modell.', isPro: true, isThinking: false, isFast: false, isImagen: false, isVeo: false, isTTS: false, contextWindow: 256000, usageSnippet: '', bestFor: 'Advanced robotics research', type: '🤖', cost: '💰', testTask: 'text', providerId: 'google' },
    { id: 'models/gemini-1.5-flash-8b-exp-0827', displayName: 'Robotics Flash 8B (Exp)', description: 'Robotikai irányításra tesztelve.', isPro: false, isThinking: false, isFast: true, isImagen: false, isVeo: false, isTTS: false, contextWindow: 1048576, usageSnippet: '', bestFor: 'Robotics research', type: '🤖', cost: '🆓', testTask: 'text', providerId: 'google' },
    { id: 'models/med-gemini-l', displayName: 'Med-Gemini Large', description: 'Orvostudományi csúcsmodell.', isPro: true, isThinking: true, isFast: false, isImagen: false, isVeo: false, isTTS: false, contextWindow: 1048576, usageSnippet: '', bestFor: 'Orvosi elemzés', type: '🧪', cost: '💰', testTask: 'text', providerId: 'google' },
    { id: 'models/med-gemini-m', displayName: 'Med-Gemini Medium', description: 'Orvosi szakmodell.', isPro: true, isThinking: false, isFast: false, isImagen: false, isVeo: false, isTTS: false, contextWindow: 1048576, usageSnippet: '', bestFor: 'Kutatás', type: '🧪', cost: '💰', testTask: 'text', providerId: 'google' },
    { id: 'models/med-gemini-s', displayName: 'Med-Gemini Small', description: 'Gyors orvosi segéd.', isPro: false, isThinking: false, isFast: true, isImagen: false, isVeo: false, isTTS: false, contextWindow: 1048576, usageSnippet: '', bestFor: 'Gyors diagnózis', type: '🧪', cost: '🆓', testTask: 'text', providerId: 'google' },
    { id: 'models/aqa', displayName: 'Attributed Q&A', description: 'Forrásmegjelöléses válaszadó.', isPro: true, isThinking: true, isFast: false, isImagen: false, isVeo: false, isTTS: false, contextWindow: 32768, usageSnippet: '', bestFor: 'Tényalapú válaszok', type: '🔍', cost: '💰', testTask: 'text', providerId: 'google' },

    // --- SPECIALIZED & LEGACY ---
    { id: 'models/gemini-1.0-pro', displayName: 'Gemini 1.0 Pro (Legacy)', description: 'Megbízható régi motoros.', isPro: false, isThinking: false, isFast: true, isImagen: false, isVeo: false, isTTS: false, contextWindow: 32768, usageSnippet: '', bestFor: 'Szövegalkotás', type: '📝', cost: '🆓', testTask: 'text', providerId: 'google' },
    { id: 'models/gemini-1.0-pro-vision', displayName: 'Gemini 1.0 Vision (Legacy)', description: 'Klasszikus multimodális.', isPro: false, isThinking: false, isFast: true, isImagen: false, isVeo: false, isTTS: false, contextWindow: 16384, usageSnippet: '', bestFor: 'Képelemzés', type: '👁️', cost: '🆓', testTask: 'vision', providerId: 'google' },

    // --- MEDIA & DATA (cron-review #10 frissítés: imagen-4, veo-3.0) ---
    // isTTS: true CSAK a valódi hangszintézis modellekre vonatkozik — ezeket a
    // szöveges fallback lánc (aiFallback.ts: !m.isTTS szűrő) kizárja a text-
    // only feladatokból (helyesen). A szöveges chat modelleken isTTS: false.
    { id: 'models/gemini-3.1-flash-tts-preview', displayName: 'Gemini TTS (Legújabb)', description: 'Természetes hangú felolvasó.', isPro: false, isThinking: false, isFast: false, isImagen: false, isVeo: false, isTTS: true, contextWindow: 0, usageSnippet: '', bestFor: 'Hangoskönyv', type: '🔊', cost: '🆓', testTask: 'audio', providerId: 'google' },
    { id: 'models/gemini-3.8-flash-image', displayName: 'Gemini 3.8 Flash Image', description: 'Beépített képgenerátor (legújabb).', isPro: false, isThinking: false, isFast: false, isImagen: true, isVeo: false, isTTS: false, contextWindow: 0, usageSnippet: '', bestFor: 'Borítóképek', type: '🎨', cost: '🆓', testTask: 'image', providerId: 'google' },
    { id: 'models/imagen-4.0-generate-001', displayName: 'Imagen 4 (Stabil)', description: 'Pro képgeneráló modell — az imagen-3 utódja.', isPro: true, isThinking: false, isFast: false, isImagen: true, isVeo: false, isTTS: false, contextWindow: 0, usageSnippet: '', bestFor: 'Művészet', type: '🎨', cost: '💰', testTask: 'image', providerId: 'google' },
    { id: 'models/veo-3.0-generate-001', displayName: 'VEO 3.0 (Video)', description: 'Gyors videógenerálás — a veo-3.1 utódja.', isPro: true, isThinking: false, isFast: true, isImagen: false, isVeo: true, isTTS: false, contextWindow: 0, usageSnippet: '', bestFor: 'Animáció', type: '🎥', cost: '💰', testTask: 'video', providerId: 'google' },
    { id: 'models/text-embedding-004', displayName: 'Text Embedding v4', description: 'Vektorizált kereséshez.', isPro: false, isThinking: false, isFast: true, isImagen: false, isVeo: false, isTTS: false, contextWindow: 2048, usageSnippet: '', bestFor: 'RAG / Keresés', type: '🔢', cost: '🆓', testTask: 'text', providerId: 'google' },
];

export const OPENAI_MODELS: ModelCapability[] = [
    { id: 'gpt-4o', displayName: 'GPT-4o (Csúcsmodell)', description: 'Legokosabb OpenAI modell.', isPro: true, isThinking: false, isFast: true, isImagen: false, isVeo: false, isTTS: false, contextWindow: 128000, usageSnippet: '', bestFor: 'Minden', type: '📝', cost: '💰', testTask: 'text', providerId: 'openai' },
    { id: 'gpt-4o-mini', displayName: 'GPT-4o Mini', description: 'Gyors és olcsó kismodell.', isPro: false, isThinking: false, isFast: true, isImagen: false, isVeo: false, isTTS: false, contextWindow: 128000, usageSnippet: '', bestFor: 'Gyors chat', type: '📝', cost: '🆓', testTask: 'text', providerId: 'openai' },
    { id: 'o1-preview', displayName: 'OpenAI o1 Reasoning', description: 'Gondolkodó logikai modell.', isPro: true, isThinking: true, isFast: false, isImagen: false, isVeo: false, isTTS: false, contextWindow: 128000, usageSnippet: '', bestFor: 'Mély logika', type: '🧠', cost: '💰', testTask: 'text', providerId: 'openai' },
    { id: 'o3-mini-preview', displayName: 'OpenAI o3 Mini', description: 'Legújabb villámgyors gondolkodó.', isPro: true, isThinking: true, isFast: true, isImagen: false, isVeo: false, isTTS: false, contextWindow: 128000, usageSnippet: '', bestFor: 'Programozás', type: '🧠', cost: '💰', testTask: 'text', providerId: 'openai' },
    { id: 'dall-e-3', displayName: 'DALL-E 3', description: 'Képgenerálás OpenAI-val.', isPro: true, isThinking: false, isFast: false, isImagen: true, isVeo: false, isTTS: false, contextWindow: 0, usageSnippet: '', bestFor: 'Illusztráció', type: '🎨', cost: '💰', testTask: 'image', providerId: 'openai' },
];

export const MISTRAL_MODELS: ModelCapability[] = [
    { id: 'mistral-large-latest', displayName: 'Mistral Large 2', description: 'Mély európai modell.', isPro: true, isThinking: false, isFast: false, isImagen: false, isVeo: false, isTTS: false, contextWindow: 128000, usageSnippet: '', bestFor: 'Stílus', type: '📝', cost: '💰', testTask: 'text', providerId: 'mistral' },
    { id: 'mistral-small-latest', displayName: 'Mistral Small', description: 'Hatékony kismodell.', isPro: false, isThinking: false, isFast: true, isImagen: false, isVeo: false, isTTS: false, contextWindow: 32000, usageSnippet: '', bestFor: 'Javítás', type: '📝', cost: '🆓', testTask: 'text', providerId: 'mistral' },
    { id: 'codestral-latest', displayName: 'Codestral', description: 'Kódolásra mestermű.', isPro: true, isThinking: false, isFast: true, isImagen: false, isVeo: false, isTTS: false, contextWindow: 32000, usageSnippet: '', bestFor: 'Kódolás', type: '💻', cost: '💰', testTask: 'code', providerId: 'mistral' },
    { id: 'pixtral-large-latest', displayName: 'Pixtral Large', description: 'Vizuális elemző.', isPro: true, isThinking: false, isFast: false, isImagen: false, isVeo: false, isTTS: false, contextWindow: 128000, usageSnippet: '', bestFor: 'Kép leírás', type: '🖼️', cost: '💰', testTask: 'vision', providerId: 'mistral' },
];

export const DEEPSEEK_MODELS: ModelCapability[] = [
    { id: 'deepseek-chat', displayName: 'DeepSeek Chat V3', description: 'Erős, stabil és olcsó.', isPro: false, isThinking: false, isFast: true, isImagen: false, isVeo: false, isTTS: false, contextWindow: 64000, usageSnippet: '', bestFor: 'Általános', type: '📝', cost: '🆓', testTask: 'text', providerId: 'deepseek' },
    { id: 'deepseek-reasoner', displayName: 'DeepSeek R1', description: 'Gondolkodó kínai óriás.', isPro: true, isThinking: true, isFast: false, isImagen: false, isVeo: false, isTTS: false, contextWindow: 64000, usageSnippet: '', bestFor: 'Logika', type: '🧠', cost: '💰', testTask: 'text', providerId: 'deepseek' },
];

export const PUTER_MODELS: ModelCapability[] = [
    { id: 'gpt-4o', displayName: 'GPT-4o (Puter)', description: 'OpenAI csúcsmodell (Puter fiókkal).', isPro: true, isThinking: false, isFast: true, isImagen: false, isVeo: false, isTTS: false, contextWindow: 128000, usageSnippet: '', bestFor: 'Minden', type: '📝', cost: '🆓', testTask: 'text', providerId: 'puter' },
    { id: 'gpt-4o-mini', displayName: 'GPT-4o Mini (Puter)', description: 'Gyors, takarékos OpenAI modell.', isPro: false, isThinking: false, isFast: true, isImagen: false, isVeo: false, isTTS: false, contextWindow: 128000, usageSnippet: '', bestFor: 'Gyors válasz', type: '📝', cost: '🆓', testTask: 'text', providerId: 'puter' },
    { id: 'claude-3-5-sonnet', displayName: 'Claude 3.5 Sonnet (Puter)', description: 'Az Anthropic legintelligensebb író/kódoló modellje.', isPro: true, isThinking: false, isFast: true, isImagen: false, isVeo: false, isTTS: false, contextWindow: 200000, usageSnippet: '', bestFor: 'Kreativitás', type: '📝', cost: '🆓', testTask: 'text', providerId: 'puter' },
    { id: 'meta-llama/Llama-3.3-70B-Instruct', displayName: 'Llama 3.3 70B (Puter)', description: 'Meta nyílt forrású nagy modellje.', isPro: true, isThinking: false, isFast: false, isImagen: false, isVeo: false, isTTS: false, contextWindow: 128000, usageSnippet: '', bestFor: 'Elemzés', type: '📝', cost: '🆓', testTask: 'text', providerId: 'puter' },
    { id: 'mistral-large-latest', displayName: 'Mistral Large (Puter)', description: 'Mistral legerősebb modellje.', isPro: true, isThinking: false, isFast: false, isImagen: false, isVeo: false, isTTS: false, contextWindow: 128000, usageSnippet: '', bestFor: 'Stílus', type: '📝', cost: '🆓', testTask: 'text', providerId: 'puter' },
];

export const GROK_MODELS: ModelCapability[] = [
    { id: 'grok-2-1212', displayName: 'xAI Grok 2', description: 'A legújabb Grok modell.', isPro: true, isThinking: false, isFast: true, isImagen: false, isVeo: false, isTTS: false, contextWindow: 128000, usageSnippet: '', bestFor: 'Kreativitás', type: '📝', cost: '💰', testTask: 'text', providerId: 'grok' },
    { id: 'grok-beta', displayName: 'Grok Beta', description: 'Kísérleti Grok funkciók.', isPro: true, isThinking: false, isFast: true, isImagen: false, isVeo: false, isTTS: false, contextWindow: 128000, usageSnippet: '', bestFor: 'Tesztelés', type: '🧪', cost: '💰', testTask: 'text', providerId: 'grok' },
];

export const POLLINATIONS_MODELS: ModelCapability[] = [
    // M14 (2026-11-13, élőben mérve): a Pollinations Classic API ingyenes
    // (anonymous) szintjén már CSAK az "openai-fast" (GPT-OSS 20B, aliasok:
    // openai, gpt-oss, gpt-oss-20b, ovh-reasoning) érhető el; a korábbi
    // "mistral" és "llama" nevek 404/403-at adnak ("isn't on the Classic
    // API" / "Missing Turnstile token") — a két halott bejegyzést töröltük,
    // az 'openai' leírását a valósághoz igazítottuk.
    { id: 'openai', displayName: 'GPT-OSS 20B (Pollinations)', description: 'Ingyenes gyors modell (openai-fast, GPT-OSS 20B reasoning) Pollinations-en — API kulcs nélkül.', isPro: false, isThinking: true, isFast: true, isImagen: false, isVeo: false, isTTS: false, contextWindow: 8000, usageSnippet: '', bestFor: 'Gyors feladatok', type: '📝', cost: '🆓', testTask: 'text', providerId: 'pollinations' },
    // ─── FLUX képgenerálás (F1, 2026-11-08) ────────────────────────────────────
    // A Pollinations névtelen (ingyenes) szintjének MÉRT TÉNYEI (curl, 2026-11-08):
    //   • model=flux, model=turbo — minden modellnév ugyanarra a sana backendre
    //     map-el; a kép HTTP 200-val jön, de a kért modell névtelenül nem fut.
    //   • A 402 „Payment Required” NEM modell-függő: IP-nként 1 kép / 45 mp a
    //     korlát (a 402 törzse tartalmazza a „Retry after Ns” várakozási időt,
    //     amit a szerverproxy ki is vár).
    //   • Regisztrált pollen tokennel (enter.pollinations.ai) a valódi kért
    //     modell (FLUX / Turbo) és magasabb limit fut.
    { id: 'flux', displayName: 'FLUX (Pollinations)', description: 'Ingyenes képgenerálás. API kulcs nélkül is működik (az ingyenes szint a sana modellt szolgálja ki, ~1 kép / 45 mp); pollen tokennel a valódi FLUX modell fut.', isPro: false, isThinking: false, isFast: true, isImagen: true, isVeo: false, isTTS: false, contextWindow: 0, usageSnippet: '', bestFor: 'Illusztrációk, borítók', type: '🖼️', cost: '🆓', testTask: 'image', providerId: 'pollinations' },
    { id: 'pollinations-image', displayName: 'Pollinations Kép (FLUX)', description: 'Gyors ingyenes képgenerálás — a FLUX modellre irányít (kompatibilitási alias).', isPro: false, isThinking: false, isFast: true, isImagen: true, isVeo: false, isTTS: false, contextWindow: 0, usageSnippet: '', bestFor: 'Gyors illusztrációk', type: '🖼️', cost: '🆓', testTask: 'image', providerId: 'pollinations' },
    { id: 'turbo', displayName: 'Turbo (Pollinations)', description: 'Gyors Turbo képek. Névtelenül ugyanúgy a sana backendet kapod, mint a FLUX-nál (a modellnév elveszik); pollen tokennel a valódi Turbo fut.', isPro: false, isThinking: false, isFast: true, isImagen: true, isVeo: false, isTTS: false, contextWindow: 0, usageSnippet: '', bestFor: 'Gyors vázlatok', type: '⚡', cost: '🆓', testTask: 'image', providerId: 'pollinations' }
];

// ─── TOGETHER AI statikus modellek (2026-11-01) ────────────────────────────────
// Together AI (api.together.xyz) OpenAI-kompatibilis végpontot kínál. Ezek a
// statikus modellek biztosítják, hogy a felhasználó lásson választható modelleket
// azonnal (mielőtt a dinamikus /models lista betölt). A dinamikus lista is
// betöltődik, ha van API kulcs (OPENAI_COMPATIBLE_PROVIDERS tartalmazza 'together'-t).
export const TOGETHER_MODELS: ModelCapability[] = [
    { id: 'meta-llama/Llama-3.3-70B-Instruct-Turbo', displayName: 'Llama 3.3 70B Turbo', description: 'Meta Llama 3.3 70B — Together AI Turbo (gyors, olcsó).', isPro: true, isThinking: false, isFast: true, isImagen: false, isVeo: false, isTTS: false, contextWindow: 128000, usageSnippet: '', bestFor: 'Általános szöveg', type: '📝', cost: '💰', testTask: 'text', providerId: 'together' },
    { id: 'meta-llama/Meta-Llama-3.1-405B-Instruct-Turbo', displayName: 'Llama 3.1 405B Turbo', description: 'Meta Llama 3.1 405B — csúcsmodell, Together AI Turbo.', isPro: true, isThinking: false, isFast: false, isImagen: false, isVeo: false, isTTS: false, contextWindow: 128000, usageSnippet: '', bestFor: 'Mély tartalom', type: '🧠', cost: '💰', testTask: 'text', providerId: 'together' },
    { id: 'Qwen/Qwen2.5-72B-Instruct-Turbo', displayName: 'Qwen 2.5 72B Turbo', description: 'Alibaba Qwen 2.5 72B — Together AI Turbo.', isPro: true, isThinking: false, isFast: true, isImagen: false, isVeo: false, isTTS: false, contextWindow: 32000, usageSnippet: '', bestFor: 'Többnyelvű', type: '📝', cost: '💰', testTask: 'text', providerId: 'together' },
    { id: 'Qwen/Qwen2.5-Coder-32B-Instruct', displayName: 'Qwen 2.5 Coder 32B', description: 'Qwen 2.5 Coder — kódolásra optimalizált.', isPro: true, isThinking: false, isFast: true, isImagen: false, isVeo: false, isTTS: false, contextWindow: 32000, usageSnippet: '', bestFor: 'Kódolás', type: '💻', cost: '💰', testTask: 'code', providerId: 'together' },
    { id: 'deepseek-ai/DeepSeek-V3', displayName: 'DeepSeek V3 (Together)', description: 'DeepSeek V3 — Together AI elérésben.', isPro: true, isThinking: false, isFast: true, isImagen: false, isVeo: false, isTTS: false, contextWindow: 64000, usageSnippet: '', bestFor: 'Logika', type: '📝', cost: '💰', testTask: 'text', providerId: 'together' },
    { id: 'meta-llama/Meta-Llama-3.1-8B-Instruct-Turbo', displayName: 'Llama 3.1 8B Turbo', description: 'Meta Llama 3.1 8B — kismodell, Together AI Turbo (nagyon gyors, olcsó).', isPro: false, isThinking: false, isFast: true, isImagen: false, isVeo: false, isTTS: false, contextWindow: 128000, usageSnippet: '', bestFor: 'Gyors feladatok', type: '📝', cost: '💰', testTask: 'text', providerId: 'together' }
];

export const ALL_STATIC_MODELS: ModelCapability[] = [
    ...GOOGLE_MODELS,
    ...OPENAI_MODELS,
    ...MISTRAL_MODELS,
    ...DEEPSEEK_MODELS,
    ...GROK_MODELS,
    ...PUTER_MODELS,
    ...POLLINATIONS_MODELS,
    ...TOGETHER_MODELS
];
