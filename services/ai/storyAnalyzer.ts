import { getAiClient, getProviderSettings, runWithFallback, extractJson } from './aiBase';
import { StoryBible, MovieScene } from '../../types';
import { logger } from '../loggerService';
// Task C1 (2026-11-06): ha már van gyorsítótárazott történet-vázlat a tartalomhoz
// (a nagy munkák "Vázlat-kontextus" funkciója), a teljes elemzés is ezt kapja
// kontextusként — a kismodellek így konzisztensebb Story Bible-t készítenek.
import { getCachedOutline, hashContent } from './aiOutline';
import { buildPromptLanguagePolicy, buildMediaLanguagePolicy, getLanguageName } from './promptLanguagePolicy';

/**
 * Analyzes the text and extracts characters, locations, and plot points to build a StoryBible.
 */
export const analyzeStoryForBible = async (text: string, currentBible?: StoryBible, customInstruction?: string): Promise<StoryBible> => {
    const ai = getAiClient();
    const settings = getProviderSettings();
    const uiLang = settings.uiLanguage || 'hu';
    const contentLang = settings.contentLanguage || 'hu';
    const uiLangName = getLanguageName(uiLang);
    const contentLangName = getLanguageName(contentLang);
    const languagePolicy = buildPromptLanguagePolicy(uiLang, contentLang);
    const existingData = currentBible ? `EXISTING STORY BIBLE DATA (extend it; do not duplicate established entries): ${JSON.stringify(currentBible)}` : '';
    const cachedOutline = getCachedOutline('content:' + hashContent(text), text);
    const outlineContext = cachedOutline
        ? `\nKNOWN STORY OUTLINE (reference context; preserve source-language values):\\n${[
              cachedOutline.logline ? 'WORK: ' + cachedOutline.logline : '',
              cachedOutline.theme ? 'THEME: ' + cachedOutline.theme : '',
              cachedOutline.characters.length ? 'CHARACTERS: ' + cachedOutline.characters.join(' | ') : '',
              cachedOutline.plotPoints.length ? 'PLOT: ' + cachedOutline.plotPoints.join(' | ') : ''
          ].filter(Boolean).join('\n')}\\n`
        : '';
    const prompt = `
${languagePolicy}
TASK: Analyze the supplied story and extract its characters, locations and key plot points.
Return one valid JSON object matching exactly this structure:
{
  "characters": [{ "id": "uuid", "name": "character name", "description": "short description", "type": "bio|tech|other", "importance": "major|minor|extra", "visualDescription": "detailed visual appearance for image generation" }],
  "locations": [{ "id": "uuid", "name": "location name", "description": "description", "visualDescription": "visual appearance, lighting and atmosphere", "timeOfDay": "day|night", "weather": "weather" }],
  "plotPoints": [{ "id": "uuid", "description": "event description", "status": "happened|planned" }],
  "notes": "optional continuity notes"
}
All names, descriptions, visual descriptions, plot points and notes must be in the detected source language of SOURCE STORY. Use selected CONTENT LANGUAGE (${contentLangName}) only if no source language can be determined. Do not translate source material. Keep schema keys and enum values exactly as shown.
Do not invent characters, locations or events. If information is not present, omit it or return an empty array.
${outlineContext}${existingData}
${customInstruction ? `USER REQUEST: ${customInstruction}` : ''}
SOURCE STORY:
"""${text.substring(0, 15000)}"""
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
    const settings = getProviderSettings();
    const uiLang = settings.uiLanguage || 'hu';
    const contentLang = settings.contentLanguage || 'hu';
    const uiLangName = getLanguageName(uiLang);
    const contentLangName = getLanguageName(contentLang);
    const languagePolicy = buildMediaLanguagePolicy(uiLang, contentLang);
    const bibleContext = `
CHARACTERS:
${bible.characters.map(c => `- ${c.name}: ${c.visualDescription || c.description}`).join('\\n')}

LOCATIONS:
${bible.locations.map(l => `- ${l.name}: ${l.visualDescription || l.description}`).join('\\n')}
`;
    const prompt = `
${languagePolicy}
TASK: Create a professional movie screenplay scene list based on the source story and the supplied Story Bible.
Use only established characters and locations. Preserve the existing plot, chronology and continuity.
MOOD: ${mood}
STYLE: ${style}
Return only a valid JSON array with objects shaped as:
[
  {
    "sceneNumber": 1,
    "title": "scene title in CONTENT_LANGUAGE",
    "description": "detailed scene description in CONTENT_LANGUAGE",
    "characters": ["character names exactly as established"],
    "location": "established location name",
    "mood": "scene mood in CONTENT_LANGUAGE",
    "camera": "camera movement or angle",
    "audio": "sound effects and music cues",
    "duration": 5
  }
]
All titles, descriptions, dialogue and other story-derived fields must be in the detected source language of SOURCE STORY. Use selected CONTENT LANGUAGE (${contentLangName}) only if no source language can be determined. Keep camera and audio production terminology clear and concise. Any explanations or UI-facing notes must be in UI_LANGUAGE (${uiLangName}). Do not add characters, locations or plot events that contradict the source.
STORY BIBLE EXTRACT:
${bibleContext}
SOURCE STORY:
"""${text.substring(0, 10000)}"""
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
