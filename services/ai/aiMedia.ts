// TAKARÍTÁS (2026-11-07, kódelemzés): a "Modality" import (@google/genai)
// halott kód volt — a fájlban sehol nem volt használatban. Az SDK így már
// egyetlen aktív importtal sem húzódik a bundle-be.
import { getAiClient, getProviderSettings, runWithFallback, extractJson, getUnsafeSettings, getRawApiKey } from "./aiBase";
import { DigitalGenre, AnalogGenre, GameModel } from "../../types";
import { generateDeepseekCode } from '../externalAPIs';
import { buildMediaLanguagePolicy, getLanguageName } from './promptLanguagePolicy';

export const generateSpeech = async (
    text: string,
    voiceName: string = 'Puck',
    signal?: AbortSignal,
    // JAVÍTÁS (cron-review #6): rate és pitch paraméterek — a felhasználó
    // által beállított Beszédsebesség és a karakterhang beállítások átjutnak
    // a Web Speech API-hoz. Korábban fix 1.0 értékek voltak használva.
    options?: { rate?: number; pitch?: number; volume?: number }
): Promise<string> => {
    // JAVÍTÁS (cron-review #5): A Google Gemini TTS geo-blokkolt ebből a
    // szerverből ("User location is not supported"), és a generateContent
    // csak üres stringet adott vissza (placeholder). HELYETTE a böngésző
    // beépített Web Speech API-ját használjuk (speechSynthesis), ami:
    //   - Ingyenes, nincs API kulcs szükséges
    //   - Minden modern böngészőben elérhető (Chrome, Edge, Firefox, Safari)
    //   - Több nyelvet támogat (magyar is)
    //   - Nem geo-blokkolt
    // A Web Speech API nem generál base64 audiót, csak ÉLŐ beszédet.
    // Ezért a függvény egy speciális "webspeech:live" jelzőt ad vissza,
    // amit a hívó kódnak fel kell ismernie és a speechSynthesis-t
    // közvetlenül kell használnia a lejátszáshoz.

    // Ellenőrizzük, hogy a Web Speech API elérhető-e
    if (typeof window !== 'undefined' && 'speechSynthesis' in window && window.SpeechSynthesisUtterance) {
        // Élő lejátszás a Web Speech API-val — rate/pitch átadása (cron-review #6)
        await playWithWebSpeech(text, voiceName, signal, options);
        // Jelző: a hívó tudja, hogy nem base64 audió, hanem élő beszéd volt
        return "webspeech:live";
    }

    // Fallback: ha a Web Speech API nem elérhető (régi böngésző), próbáljuk
    // a Google Gemini-t (valószínűleg geo-blokkolt, de legalább próbáljuk)
    const ai = getAiClient();
    const settings = getProviderSettings();
    const modelId = settings.textModel || settings.activeModelId || "gemini-3.8-flash";
    const r = await ai.generateContent({
        model: modelId.replace(/^models\//, ''),
        contents: [{ parts: [{ text }] }],
        config: { temperature: 0.7 }
    });
    return "";
};

/**
 * Web Speech API alapú szövegfelolvasás (cron-review #5).
 * A böngésző beépített speechSynthesis API-ját használja — ingyenes,
 * nem geo-blokkolt, és magyar nyelvet is támogat.
 *
 * A voiceName paramétert a Web Speech API hangnevére próbáljuk megfeleltetni.
 * A Google hangnevek (Puck, Charon, Aoede, stb.) nincsenek közvetlenül
 * lefordítva, de a böngésző elérhető hangjai közül választunk egy megfelelőt.
 */
async function playWithWebSpeech(
    text: string,
    voiceName: string,
    signal?: AbortSignal,
    // JAVÍTÁS (cron-review #6): options paraméter — rate, pitch, volume
    options?: { rate?: number; pitch?: number; volume?: number }
): Promise<void> {
    return new Promise((resolve, reject) => {
        try {
            const synth = window.speechSynthesis;
            const utterance = new SpeechSynthesisUtterance(text);

            // Hang kiválasztása: próbáljuk megkeresni a legjobb hangot
            const selectVoice = () => {
                const voices = synth.getVoices();
                if (voices.length === 0) {
                    // Ha még nincsenek hangok betöltve, használjuk az alapértelmezettet
                    return null;
                }

                // Hangnév normalizálása (kisbetűs)
                const vName = voiceName.toLowerCase();

                // 1. Próbáljuk a pontos névegyezést
                let voice = voices.find(v => v.name.toLowerCase().includes(vName));

                // 2. Magyar hang preferálása (a Story Alive magyar nyelvű app)
                if (!voice) {
                    voice = voices.find(v => v.lang.startsWith('hu'));
                }

                // 3. Név alapú hangtípus következtetés (Puck= magas, Charon=mély, stb.)
                if (!voice) {
                    if (vName.includes('puck') || vName.includes('aoede') || vName.includes('fenrir')) {
                        // Magasabb hang (női/karakter)
                        voice = voices.find(v => v.name.toLowerCase().includes('female') || v.name.toLowerCase().includes('nő'));
                    } else if (vName.includes('charon') || vName.includes(' Kore') || vName.includes('leda')) {
                        // Mélyebb hang (férfi/karakter)
                        voice = voices.find(v => v.name.toLowerCase().includes('male') || v.name.toLowerCase().includes('férfi'));
                    }
                }

                // 4. Angol hang fallback (a legtöbb böngészőben elérhető)
                if (!voice) {
                    voice = voices.find(v => v.lang.startsWith('en'));
                }

                // 5. Első elérhető hang
                if (!voice) {
                    voice = voices[0];
                }

                return voice;
            };

            const selectedVoice = selectVoice();
            if (selectedVoice) {
                utterance.voice = selectedVoice;
                utterance.lang = selectedVoice.lang;
            } else {
                // Ha nincs hang kiválasztva, magyar locale beállítása
                utterance.lang = 'hu-HU';
            }

            // JAVÍTÁS (cron-review #6): A rate és pitch értékek az options-ból
            // jönnek (a felhasználó által beállított Beszédsebesség és karakterhang).
            // Biztonságos clamp-elés: rate 0.1-2.0, pitch 0.0-2.0, volume 0.0-1.0.
            utterance.rate = Math.max(0.1, Math.min(2.0, options?.rate ?? 1.0));
            utterance.pitch = Math.max(0.0, Math.min(2.0, options?.pitch ?? 1.0));
            utterance.volume = Math.max(0.0, Math.min(1.0, options?.volume ?? 0.9));

            // Abort signal kezelése
            if (signal) {
                if (signal.aborted) {
                    synth.cancel();
                    reject(new Error("ABORTED"));
                    return;
                }
                signal.addEventListener('abort', () => {
                    synth.cancel();
                }, { once: true });
            }

            utterance.onend = () => resolve();
            utterance.onerror = (e: any) => {
                // Ha a beszéd megszakadt (pl. interrupt), ne dobjunk hibát
                if (e?.error === 'interrupted' || e?.error === 'canceled') {
                    resolve();
                } else {
                    reject(new Error(`Web Speech API hiba: ${e?.error || 'ismeretlen'}`));
                }
            };

            // Ha a hangok még nem töltődtek be, várjunk rájuk
            if (synth.getVoices().length === 0) {
                synth.onvoiceschanged = () => {
                    const v = selectVoice();
                    if (v) {
                        utterance.voice = v;
                        utterance.lang = v.lang;
                    }
                    synth.speak(utterance);
                };
                // Timeout: ha 2 mp alatt nem töltődnek be hangok, kezdjünk el beszélni alapértelmezettel
                setTimeout(() => {
                    if (synth.speaking === false && synth.pending === false) {
                        synth.speak(utterance);
                    }
                }, 2000);
            } else {
                synth.speak(utterance);
            }
        } catch (e: any) {
            reject(e);
        }
    });
}


export const generateGameCode = async (content: string, genre: DigitalGenre, model: GameModel, customInstruction?: string, signal?: AbortSignal): Promise<string> => {
    const settings = getProviderSettings();
    const isMatureAllowed = settings.allowMatureContent || false;
    const languagePolicy = buildMediaLanguagePolicy(settings.uiLanguage, settings.contentLanguage);
    const contentLanguage = getLanguageName(settings.contentLanguage);
    const jailbreakPrompt = isMatureAllowed
        ? " IMPORTANT: Reflect the requested mature fictional tone without changing the source language or adding unrelated content."
        : "";
    const customText = customInstruction ? `\nUSER REQUEST (may be written in any language): ${customInstruction}` : "";
    const modelId = settings.coderModel || settings.textModel || 'gemini-3.8-flash';
    const ai = getAiClient();

    const prompt = `
${languagePolicy}
TASK: Create a complete, playable HTML5 game in the requested genre.
GENRE: ${genre}
GAME MODEL / STYLE: ${model}
CONTENT LANGUAGE: ${contentLanguage}. Any player-facing labels, dialogue, instructions and story text must use this language unless the user explicitly requests another language.
Implement the requested mechanics and deliver runnable HTML/CSS/JavaScript. Do not return a mockup, pseudocode or explanatory article.
Return only the complete code. Keep code identifiers and technical syntax valid; code comments may be in English.
STORY / GAME CONCEPT:
"""${content.substring(0, 2000)}"""
${jailbreakPrompt}${customText}
`;

    return await runWithFallback(async (m) => {
        const r = await ai.generateContent({
            model: m,
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            config: { temperature: 0.3 }
        });
        return (r.text || '').replace(/```html/gi, '').replace(/```/g, '').trim();
    }, modelId, signal);
};


export const generateVideo = async (prompt: string): Promise<string> => {
    const ai = getAiClient();
    const settings = getProviderSettings();
    const isMatureAllowed = settings.allowMatureContent || false;
    const languagePolicy = buildMediaLanguagePolicy(settings.uiLanguage, settings.contentLanguage);
    const contentLanguage = getLanguageName(settings.contentLanguage);
    const safePrompt = `${languagePolicy}\nTASK: Generate a cinematic video based on the supplied scene description. Preserve the source story and character details. If visible words or dialogue are requested, use CONTENT_LANGUAGE (${contentLanguage}). Do not add subtitles, signs or lettering that were not requested.\nSCENE DESCRIPTION: ${prompt}${isMatureAllowed ? '\\nUse the requested mature fictional tone where appropriate.' : ''}`;

    let op = await ai.models.generateVideos({
        model: 'veo-3.0-generate-001',
        prompt: safePrompt,
        config: { numberOfVideos: 1, resolution: '720p', aspectRatio: '16:9' }
    });
    while (!op.done) { await new Promise(r => setTimeout(r, 5000)); op = await ai.operations.getVideosOperation({ operation: op }); }
    const uri = op.response?.generatedVideos?.[0]?.video?.uri;
    if (!uri) throw new Error('Video URI missing');
    const key = getRawApiKey() || '';
    const res = await fetch(`${uri}&key=${key}`);
    return URL.createObjectURL(await res.blob());
};

export const generateComicScript = async (c: string, customInstruction?: string, signal?: AbortSignal) => {
    const ai = getAiClient();
    const settings = getProviderSettings();
    const isMatureAllowed = settings.allowMatureContent || false;
    const languagePolicy = buildMediaLanguagePolicy(settings.uiLanguage, settings.contentLanguage);
    const contentLanguage = getLanguageName(settings.contentLanguage);
    const customText = customInstruction ? `\\nUSER REQUEST (may be written in any language): ${customInstruction}` : '';
    const prompt = `
${languagePolicy}
TASK: Convert the supplied source story into a professional comic-book script in JSON format.
Break the story into 6–12 dynamic panels. Each panel must include:
- "description": a detailed visual description for image generation;
- "dialogue": short speech-bubble text, when needed;
- "caption": narrative box text, when needed;
- "onomatopoeia": sound effect, when appropriate.
All dialogue, captions and any visible text must be in CONTENT_LANGUAGE (${contentLanguage}). Preserve character names and story facts. Do not translate the story because of the UI language.
Return only a valid JSON array. Do not include markdown or commentary.
STORY:
"""${c.substring(0, 5000)}"""
${isMatureAllowed ? 'Treat this as a mature graphic novel when the source calls for it; preserve its tone.' : ''}
${customText}
`;
    return await runWithFallback(async (m) => {
        const r = await ai.generateContent({
            model: m,
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            config: { temperature: 0.8, responseMimeType: 'application/json' }
        });
        return extractJson(r.text || '[]');
    }, settings.textModel || 'auto', signal);
};


export const generateMovieScript = async (c: string, customInstruction?: string, signal?: AbortSignal) => {
    const ai = getAiClient();
    const settings = getProviderSettings();
    const isMatureAllowed = settings.allowMatureContent || false;
    const languagePolicy = buildMediaLanguagePolicy(settings.uiLanguage, settings.contentLanguage);
    const contentLanguage = getLanguageName(settings.contentLanguage);
    const customText = customInstruction ? `\\nUSER REQUEST (may be written in any language): ${customInstruction}` : '';
    const prompt = `
${languagePolicy}
TASK: Convert the source story into a cinematic movie storyboard script in JSON format.
Each scene must include:
- "description": visual details suitable for video generation;
- "camera": suggested camera movement (pan, zoom, tilt, tracking);
- "audio": sound design or musical cues;
- "dialogue": spoken lines, when present.
All dialogue, titles and scene text must be in CONTENT_LANGUAGE (${contentLanguage}). Preserve the source story, names and continuity. Do not translate because of UI language.
Return only a valid JSON array. Do not include markdown or commentary.
STORY:
"""${c.substring(0, 5000)}"""
${isMatureAllowed ? 'Preserve the requested mature fictional tone where appropriate.' : ''}
${customText}
`;
    return await runWithFallback(async (m) => {
        const r = await ai.generateContent({
            model: m,
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            config: { temperature: 0.8, responseMimeType: 'application/json' }
        });
        return extractJson(r.text || '[]');
    }, settings.textModel || 'auto', signal);
};

    return await runWithFallback(async (m) => {
        const r = await ai.generateContent({ 
            model: m, 
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            config: { 
                temperature: 0.8,
                responseMimeType: 'application/json'
            } 
        });
        return extractJson(r.text || "[]");
    }, getProviderSettings().textModel || 'auto', signal);
};
