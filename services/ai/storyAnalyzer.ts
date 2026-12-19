import { getAiClient, runWithFallback, extractJson, getProviderSettings, callLocalLLM, getRawApiKey, getAvailableModels, inferProviderFromModelId, PROVIDER_BASE_URLS, stripProviderPrefix } from './aiBase';
import { StoryBible, MovieScene } from '../../types';
import { logger } from '../loggerService';
import { getPuter } from './puterLoader';
import { callPollinations } from './aiConstants';
import { raceWithTimeout, extractPuterText, normalizePuterError } from './aiUtils';
import { createEmptyResponseError } from './providerError';
import { readAssistantParts, requireFinalContent, isLocalEndpointUrl } from './responseFinish';
import { getCustomProviderBaseUrl } from './customProviders';
// Task C1 (2026-11-06): ha már van gyorsítótárazott történet-vázlat a tartalomhoz
// (a nagy munkák "Vázlat-kontextus" funkciója), a teljes elemzés is ezt kapja
// kontextusként — a kismodellek így konzisztensebb Story Bible-t készítenek.
import { getCachedOutline, hashContent } from './aiOutline';

/**
 * Provider-agnosztikus szöveges AI hívás — ugyanolyan logika mint a generateComplexContent
 * többi ágánál. JSON kimenethez is használható (parseJson=true esetén extractJson fut rajta).
 */
export async function callAIWithModel(modelId: string, prompt: string, signal?: AbortSignal, jsonMode?: boolean): Promise<string> {
    const model = getAvailableModels().find(m => m.id === modelId);
    const providerId = model?.providerId || inferProviderFromModelId(modelId);

    if (providerId === 'google') {
        const r = await getAiClient().generateContent({
            model: modelId.replace(/^models\//, ''),
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            config: {
                temperature: 0.3,
                ...(jsonMode ? { responseMimeType: 'application/json' } : {})
            }
        });
        return r.text || '';
    }

    if (providerId === 'puter') {
            const puter = await getPuter();
        try {
            const puterTimeoutMs = Math.max(60, getProviderSettings().modelResponseTimeout || 60) * 1000;
            const resp = await raceWithTimeout(
                puter.ai.chat(prompt, { model: stripProviderPrefix(modelId) }),
                puterTimeoutMs,
                signal,
                'Puter'
            );
            const text = extractPuterText(resp).trim();
            if (!text) throw createEmptyResponseError('puter', modelId);
            return text;
        } catch (e) {
            throw normalizePuterError(e);
        }
    }

    if (providerId === 'pollinations') {
        const polliKey = getRawApiKey('pollinations');
        const result = await callPollinations({
            model: stripProviderPrefix(modelId),
            messages: [{ role: 'user', content: prompt }],
            temperature: 0.3,
            apiKey: polliKey,
            signal,
        });
        if (!result.ok) throw new Error(`Pollinations API hiba (${result.status}): ${(result.errorText || '').substring(0, 150)}`);
        return result.text || '';
    }

    if (providerId === 'local') {
        const settings = getProviderSettings();
        if (!settings.localLLMEnabled || !settings.localLLMUrl) {
            throw new Error('A helyi modell nincs engedélyezve, vagy hiányzik a helyi végpont a Beállításokban.');
        }
        return callLocalLLM({
            baseUrl: settings.localLLMUrl,
            model: modelId.replace(/^local:/, ''),
            messages: [{ role: 'user', content: prompt }],
            temperature: 0.3,
            maxTokens: 4096,
            signal,
        });
    }

    // OpenAI-kompatibilis ágak (openrouter, openai, mistral, deepseek, grok, together, custom-*)
    let baseUrl = PROVIDER_BASE_URLS[providerId];
    if (!baseUrl) {
        const customBase = getCustomProviderBaseUrl(providerId);
        if (customBase) {
            baseUrl = customBase;
        } else if (modelId.includes('/')) {
            baseUrl = PROVIDER_BASE_URLS['openrouter'];
        } else {
            throw new Error(`ISMERETLEN SZOLGÁLTATÓ: "${modelId}" provider-e nem határozható meg.`);
        }
    }
    const apiKey = getRawApiKey(providerId);
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`;
    if (providerId === 'openrouter') {
        headers['HTTP-Referer'] = 'https://storyalive.app';
        headers['X-Title'] = 'Story Alive Studio';
    }
    const res = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
            model: stripProviderPrefix(modelId),
            messages: [{ role: 'user', content: prompt }],
            temperature: 0.3,
            max_tokens: 4096,
            ...(jsonMode && providerId !== 'local' && !isLocalEndpointUrl(baseUrl) ? { response_format: { type: 'json_object' } } : {})
        }),
        signal
    });
    if (!res.ok) {
        const errText = await res.text();
        throw new Error(`API hiba (${providerId}/${stripProviderPrefix(modelId)}): ${res.status} - ${errText.substring(0, 200)}`);
    }
    const data = await res.json();
    // 4. kör (2. rész): reasoning soha nem végső válasz.
    return requireFinalContent(readAssistantParts(data.choices?.[0]), providerId, modelId);
}

/**
 * Analyzes the text and extracts characters, locations, and plot points to build a StoryBible.
 */
export const analyzeStoryForBible = async (text: string, currentBible?: StoryBible, customInstruction?: string, signal?: AbortSignal): Promise<StoryBible> => {
    const ai = getAiClient();
    const existingData = currentBible ? `Már létező adatok (ne ismételd, csak bővítsd): ${JSON.stringify(currentBible)}` : '';

    // Task C1: gyorsítótárazott vázlat (ha van) kontextusként — NINCS extra hívás,
    // csak az már meglévő vázlatot adjuk oda (a vázlat a batch-munkák során készül).
    const cachedOutline = getCachedOutline('content:' + hashContent(text), text);
    const outlineContext = cachedOutline
        ? `\nISMERT VÁZLAT A MŰRŐL (kontextus — ehhez igazítsd az elemzést!):\n${[
              cachedOutline.logline ? 'MŰ: ' + cachedOutline.logline : '',
              cachedOutline.theme ? 'TÉMA: ' + cachedOutline.theme : '',
              cachedOutline.characters.length ? 'KARAKTEREK: ' + cachedOutline.characters.join(' | ') : '',
              cachedOutline.plotPoints.length ? 'CSELEKMÉNY: ' + cachedOutline.plotPoints.join(' | ') : ''
          ].filter(Boolean).join('\n')}\n`
        : '';

    const prompt = `Elemezd a következő történetet és nyerd ki belőle a karaktereket, helyszíneket és főbb cselekménypontokat.
JSON formátumban válaszolj, amely pontosan megfelel a következő struktúrának:
{
  "characters": [{ "id": "uuid", "name": "Név", "description": "Rövid leírás", "type": "bio"|"tech"|"other", "importance": "major"|"minor"|"extra", "visualDescription": "Részletes vizuális megjelenés (haj, arc, ruha, kor - képgeneráláshoz)" }],
  "locations": [{ "id": "uuid", "name": "Név", "description": "Leírás", "visualDescription": "Vizuális megjelenés (fények, stílus, atmoszféra)", "timeOfDay": "Nappal/Éjszaka", "weather": "Időjárás" }],
  "plotPoints": [{ "id": "uuid", "description": "Esemény", "status": "happened"|"planned" }]
}

${outlineContext}${existingData}
${customInstruction ? `Különleges instrukció: ${customInstruction}` : ''}

TÖRTÉNET:
${text.substring(0, 15000)} // Limitáljuk a hosszt a biztonság kedvéért
`;

    const settings = getProviderSettings();
    return await runWithFallback(async (modelId: string) => {
        logger.info(`StoryBible generálása indul (${modelId})...`, "StoryAnalyzer");
        const rawText = await callAIWithModel(modelId, prompt, signal, true);
        
        const extractedArr = extractJson(rawText || "{}");
        // Az extractJson mindig tömböt ad vissza. Ha egy objektumot kaptunk,
        // az első elem a maga az objektum. Ha üres, üres objektummal dolgozunk.
        const extracted: any = Array.isArray(extractedArr) && extractedArr.length > 0
            ? extractedArr[0]
            : {};
        
        // Biztosítjuk, hogy a JSON jó struktúrájú legyen
        const bible: StoryBible = {
            characters: Array.isArray(extracted.characters) ? extracted.characters.map((c: any) => ({ ...c, id: c.id || Date.now().toString() + Math.random() })) : [],
            locations: Array.isArray(extracted.locations) ? extracted.locations.map((l: any) => ({ ...l, id: l.id || Date.now().toString() + Math.random() })) : [],
            plotPoints: Array.isArray(extracted.plotPoints) ? extracted.plotPoints.map((p: any) => ({ ...p, id: p.id || Date.now().toString() + Math.random() })) : [],
            notes: extracted.notes || currentBible?.notes || ''
        };
        
        return bible;
    }, settings.textModel || settings.activeModelId || 'auto', signal);
};

/**
 * Generates a detailed screenplay based on the text and the extracted StoryBible.
 */
export const generateMovieScriptFromBible = async (text: string, bible: StoryBible, mood: string, style: string, signal?: AbortSignal): Promise<MovieScene[]> => {
    const settings = getProviderSettings();
    
    const bibleContext = `
KARAKTEREK:
${bible.characters.map(c => `- ${c.name}: ${c.visualDescription || c.description}`).join('\n')}

HELYSZÍNEK:
${bible.locations.map(l => `- ${l.name}: ${l.visualDescription || l.description}`).join('\n')}
`;

    const prompt = `Készíts egy profi film forgatókönyvet (jelenetlistát) a következő történetből.
Használd a megadott karaktereket és helyszíneket; tartsd meg a fejezetcímeket és a jelenetek fejezethez tartozását.
A szövegben lévő [[VIDEO: ...]] jelölések vizuális/kamera instrukciók: a megfelelő jelenetben értelmezd és alkalmazd őket, de ne kezeld őket történetbeli párbeszédként. A [[AUDIO: ...]] jelölés felolvasási instrukció, ne kerüljön a jelenet párbeszédébe.

Hangulat: ${mood}
Stílus: ${style}

JSON formátumban válaszolj:
[
  {
    "sceneNumber": 1,
    "title": "Jelenet címe",
    "chapterId": "chapter-1",
    "chapterTitle": "Forrásfejezet címe",
    "description": "A jelenet részletes leírása (mi történik)",
    "visualPrompt": "Rövid, konkrét angol nyelvű képkocka-forgatókönyv és vizuális instrukciók",
    "characters": ["Karakter 1", "Karakter 2"],
    "location": "Helyszín neve",
    "mood": "Jelenet hangulata (pl. Feszült, Romantikus, Akció)",
    "camera": "Kamera mozgás/szög (pl. Close-up, Panning, Drone shot)",
    "audio": "Hangeffektek és zene (pl. Esőcseppek, Drámai vonósok)",
    "duration": 5
  }
]

TÖRTÉNET BIBLE KIVONAT:
${bibleContext}

TÖRTÉNET:
${text.substring(0, 10000)}
`;

    return await runWithFallback(async (modelId: string) => {
        logger.info(`Forgatókönyv generálása Bible alapján (${modelId})...`, "StoryAnalyzer");
        const rawText = await callAIWithModel(modelId, prompt, signal, true);
        
        const extracted = extractJson(rawText || "[]");
        if (!Array.isArray(extracted)) throw new Error("Nem megfelelő JSON formátum (tömböt vártam).");
        
        return extracted.map((scene: any, idx: number) => {
            const chapterTitle = typeof scene.chapterTitle === 'string' ? scene.chapterTitle.trim() : '';
            const chapterId = typeof scene.chapterId === 'string' && scene.chapterId.trim()
                ? scene.chapterId.trim()
                : chapterTitle
                    ? `chapter-${chapterTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
                    : undefined;
            return {
            id: `scene-${Date.now()}-${idx}`,
            sceneNumber: scene.sceneNumber || idx + 1,
            title: scene.title || `Jelenet ${idx + 1}`,
            chapterId,
            chapterTitle: chapterTitle || undefined,
            description: scene.description || '',
            visualPrompt: typeof scene.visualPrompt === 'string' ? scene.visualPrompt : undefined,
            characters: Array.isArray(scene.characters) ? scene.characters : [],
            location: scene.location || '',
            mood: scene.mood || mood,
            camera: scene.camera || 'Cinematic shot',
            audio: scene.audio || 'Ambient sounds',
            duration: scene.duration || 5,
            status: 'pending'
            };
        });
    }, settings.textModel || settings.activeModelId || 'auto', signal);
};

/**
 * Builds a comprehensive visual prompt for image generation models, 
 * using the global style and character/location references from the StoryBible.
 */
export const generateVisualPrompt = (scene: MovieScene, bible: StoryBible, globalStyle: string): string => {
    // Keresd meg a karakterek vizuális leírását
    const characterPrompts = (scene.characters || []).map(charName => {
        const char = bible.characters.find(c => c.name.toLowerCase() === charName.toLowerCase());
        return char && char.visualDescription ? `${char.name} (${char.visualDescription})` : charName;
    }).filter(Boolean).join(', ');

    // Keresd meg a helyszín vizuális leírását
    let locationPrompt = scene.location || '';
    if (scene.location) {
        const loc = bible.locations.find(l => l.name.toLowerCase() === scene.location?.toLowerCase());
        if (loc && loc.visualDescription) {
            locationPrompt = `${loc.name}, ${loc.visualDescription}, ${loc.weather || ''}, ${loc.timeOfDay || ''}`;
        }
    }

    // Összeállítjuk a stabil, konzisztens képgeneráló promptot
    const promptParts = [
        `Cinematic film still`,
        globalStyle,
        `Scene description: ${scene.description}`,
        scene.visualPrompt ? `Visual direction: ${scene.visualPrompt}` : '',
        locationPrompt ? `Location: ${locationPrompt}` : '',
        characterPrompts ? `Characters: ${characterPrompts}` : '',
        `Mood: ${scene.mood || ''}`,
        `Camera: ${scene.camera || ''}`,
        `High quality, masterpiece, detailed`
    ];

    return promptParts.filter(p => p.trim() !== '').join(' | ');
};

/**
 * Story Bible összevonás adatmegőrzéssel (2026-12-19): a javaslatból hiányzó
 * meglévő bejegyzések megmaradnak, az új bejegyzések hozzáadódnak, a
 * névegyezésű bejegyzések meglévő adata nem íródik felül automatikusan,
 * a notes mező minden esetben megőrződik.
 */
export const mergeStoryBiblePreserving = (current: StoryBible | undefined, proposed: StoryBible): StoryBible => {
    const mergeList = <T extends { name?: string; description: string }>(existing: T[] = [], incoming: T[] = []): T[] => {
        const result = [...existing];
        for (const item of incoming) {
            const key = (item.name || item.description || '').trim().toLowerCase();
            const found = result.some(e => ((e.name || e.description || '').trim().toLowerCase()) === key);
            if (!found) result.push(item);
        }
        return result;
    };
    return {
        characters: mergeList(current?.characters, proposed.characters),
        locations: mergeList(current?.locations, proposed.locations),
        plotPoints: mergeList(current?.plotPoints, proposed.plotPoints),
        notes: current?.notes || proposed.notes || '',
    };
};
