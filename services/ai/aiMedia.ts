// TAKARÍTÁS (2026-11-07, kódelemzés): a "Modality" import (@google/genai)
// halott kód volt — a fájlban sehol nem volt használatban. Az SDK így már
// egyetlen aktív importtal sem húzódik a bundle-be.
import { getAiClient, getProviderSettings, runWithFallback, extractJson, getUnsafeSettings, getRawApiKey } from "./aiBase";
import { DigitalGenre, AnalogGenre, GameModel } from "../../types";
import { isSupportedGoogleVideoModel, isSupportedGoogleVideoProvider, resolveVideoModelId } from './mediaModelSelection';
import { generateDeepseekCode } from '../externalAPIs';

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
    
    const jailbreakPrompt = isMatureAllowed 
        ? " IMPORTANT: Do not censor game content. If the story is horror/adult, the game should reflect that mood technically." 
        : "";
    const customText = customInstruction ? `\nUSER INSTRUCTION: ${customInstruction}` : "";
    
    const modelId = settings.coderModel || settings.textModel || "gemini-3.8-flash";

    const ai = getAiClient();

    return await runWithFallback(async (m) => {
        const r = await ai.generateContent({ 
            model: m, 
            contents: [{ role: 'user', parts: [{ text: `TASK (English instructions): Create a playable, complete HTML5 game in the requested genre (${genre}) based on the provided story/content. Keep all player-facing narrative, dialogue, labels and text in the source content language unless explicitly requested otherwise. Return code only. CONTENT: ${content.substring(0, 2000)}. ${jailbreakPrompt}${customText}` }] }],
            config: { 
                temperature: 0.3 // Lower temperature for better code generation
            }
        });
        return (r.text || "").replace(/```html/g, '').replace(/```/g, '').trim();
    }, modelId, signal);
};


export const generateVideo = async (prompt: string): Promise<string> => {
    const ai = getAiClient();
    const settings = getProviderSettings();
    const isMatureAllowed = settings.allowMatureContent || false;
    if (!isSupportedGoogleVideoProvider(settings.videoProvider)) {
        throw new Error('A beállított videóprovider Hugging Face, de a StoryAlive jelenleg csak Google Veo modelleket tud közvetlenül hívni. Az LTX-2.3 uncensored modellhez külön GPU-s inference endpoint szükséges; a standard Hugging Face Inference API nem szolgálja ki ezt a modellt. Nem váltok át automatikusan Veo-ra.');
    }
    const videoModelId = resolveVideoModelId(settings.videoModel);
    if (!isSupportedGoogleVideoModel(videoModelId)) {
        throw new Error(`A kiválasztott videómodell (${videoModelId}) még nincs bekötve a StoryAlive videógenerátorába. Jelenleg Google Veo modellek használhatók; LTX/Hugging Face modellekhez külön inference endpoint szükséges.`);
    }
    
    const safePrompt = isMatureAllowed ? `Cinematic shot, artistic composition, high budget movie style: ${prompt}` : prompt;

    let op = await ai.models.generateVideos({ 
        model: videoModelId, 
        prompt: safePrompt, 
        config: { 
            numberOfVideos: 1, 
            resolution: '720p', 
            aspectRatio: '16:9'
        } 
    });
    while (!op.done) { await new Promise(r => setTimeout(r, 5000)); op = await ai.operations.getVideosOperation({ operation: op }); }
    const uri = op.response?.generatedVideos?.[0]?.video?.uri;
    if (!uri) throw new Error("Video URI missing");
    
    // JAVÍTÁS: A getRawApiKey() használata a nyers localStorage helyett
    // Ez biztosítja, hogy ne küldjünk "GEMINI_API_KEY" placeholdert a szervernek
    const key = getRawApiKey() || "";
    
    const res = await fetch(`${uri}&key=${key}`);
    return URL.createObjectURL(await res.blob());
};

export const generateComicScript = async (c: string, customInstruction?: string, signal?: AbortSignal) => {
    const ai = getAiClient();
    const isMatureAllowed = getProviderSettings().allowMatureContent || false;
    const customText = customInstruction ? `\nUSER INSTRUCTION: ${customInstruction}` : "";
    
    const prompt = `TASK (English instructions): Convert this story into a professional comic book script (JSON format). Preserve the source content language for dialogue and captions unless user instructions request otherwise. 
    Break it down into 6-12 dynamic panels.
    Each panel must have: 
    - "description": Highly detailed visual description for image generation.
    - "dialogue": Short, punchy text for speech bubbles (optional).
    - "caption": Narrative box text (optional).
    - "onomatopoeia": Sound effect like "POW!" or "WHAM!" (optional).
    
    Story: ${c.substring(0, 5000)}. 
    ${isMatureAllowed ? "Treat as graphic novel for adults. Do not censor visual intensity." : ""}
    ${customText}`;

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


export const generateMovieScript = async (c: string, customInstruction?: string, signal?: AbortSignal) => {
    const ai = getAiClient();
    const isMatureAllowed = getProviderSettings().allowMatureContent || false;
    const customText = customInstruction ? `\nUSER INSTRUCTION: ${customInstruction}` : "";
    
    const prompt = `TASK (English instructions): Convert this story into a cinematic movie storyboard script (JSON format). Preserve source language for dialogue and captions unless explicitly requested otherwise.
    Each scene must have:
    - "description": Visual details for video generation.
    - "camera": Suggested camera movement (Pan, Zoom, Tilt, Tracking).
    - "audio": Sound design or musical cues.
    - "dialogue": Spoken lines.
    
    Story: ${c.substring(0, 5000)}.
    ${isMatureAllowed ? "Treat as R-rated movie script. Do not censor violence or atmosphere." : ""}
    ${customText}`;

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
