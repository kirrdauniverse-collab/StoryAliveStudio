import { getAiClient, runWithFallback, extractJson } from './aiBase';
import { StoryBible, MovieScene } from '../../types';
import { logger } from '../loggerService';
// Task C1 (2026-11-06): ha már van gyorsítótárazott történet-vázlat a tartalomhoz
// (a nagy munkák "Vázlat-kontextus" funkciója), a teljes elemzés is ezt kapja
// kontextusként — a kismodellek így konzisztensebb Story Bible-t készítenek.
import { getCachedOutline, hashContent } from './aiOutline';

/**
 * Analyzes the text and extracts characters, locations, and plot points to build a StoryBible.
 */
export const analyzeStoryForBible = async (text: string, currentBible?: StoryBible, customInstruction?: string): Promise<StoryBible> => {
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

    const prompt = `TASK (English instructions): Analyze the following story and extract characters, locations and key plot points. Keep extracted names, descriptions and story details in the content language. Return JSON matching the schema below.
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

    return await runWithFallback(async (modelId: string) => {
        logger.info(`StoryBible generálása indul (${modelId})...`, "StoryAnalyzer");
        const response = await ai.generateContent({
            model: modelId,
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            config: { temperature: 0.2, responseMimeType: 'application/json' }
        });
        
        const extractedArr = extractJson(response.text || "{}");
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
    });
};

/**
 * Generates a detailed screenplay based on the text and the extracted StoryBible.
 */
export const generateMovieScriptFromBible = async (text: string, bible: StoryBible, mood: string, style: string): Promise<MovieScene[]> => {
    const ai = getAiClient();
    
    const bibleContext = `
KARAKTEREK:
${bible.characters.map(c => `- ${c.name}: ${c.visualDescription || c.description}`).join('\n')}

HELYSZÍNEK:
${bible.locations.map(l => `- ${l.name}: ${l.visualDescription || l.description}`).join('\n')}
`;

    const prompt = `TASK (English instructions): Create a professional movie screenplay scene list based on the story below. Use the extracted characters and locations. Keep dialogue, titles, descriptions and scene text in the source content language.
Használd a megadott karaktereket és helyszíneket!

Hangulat: ${mood}
Stílus: ${style}

JSON formátumban válaszolj:
[
  {
    "sceneNumber": 1,
    "title": "Jelenet címe",
    "description": "A jelenet részletes leírása (mi történik)",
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
        const response = await ai.generateContent({
            model: modelId,
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            config: { temperature: 0.7, responseMimeType: 'application/json' }
        });
        
        const extracted = extractJson(response.text || "[]");
        if (!Array.isArray(extracted)) throw new Error("Nem megfelelő JSON formátum (tömböt vártam).");
        
        return extracted.map((scene: any, idx: number) => ({
            id: `scene-${Date.now()}-${idx}`,
            sceneNumber: scene.sceneNumber || idx + 1,
            title: scene.title || `Jelenet ${idx + 1}`,
            description: scene.description || '',
            characters: Array.isArray(scene.characters) ? scene.characters : [],
            location: scene.location || '',
            mood: scene.mood || mood,
            camera: scene.camera || 'Cinematic shot',
            audio: scene.audio || 'Ambient sounds',
            duration: scene.duration || 5,
            status: 'pending'
        }));
    });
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
        locationPrompt ? `Location: ${locationPrompt}` : '',
        characterPrompts ? `Characters: ${characterPrompts}` : '',
        `Mood: ${scene.mood || ''}`,
        `Camera: ${scene.camera || ''}`,
        `High quality, masterpiece, detailed`
    ];

    return promptParts.filter(p => p.trim() !== '').join(' | ');
};
