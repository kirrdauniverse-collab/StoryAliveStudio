// Re-exporting from modular services for cleaner architecture using ESM syntax
export * from './ai/aiBase.ts';
export * from './ai/aiText.ts';
export * from './ai/aiImage.ts';
export * from './ai/aiMedia.ts';
export * from './ai/storyAnalyzer.ts';

import { generateSpeech } from './ai/aiMedia.ts';
import { SAMPLE_RATE, getAiClient, getProviderSettings, runWithFallback, extractJson } from './ai/aiBase.ts';
import { buildPromptLanguagePolicy, getLanguageName } from './ai/promptLanguagePolicy.ts';
import { generateImage } from './ai/aiImage.ts';

/**
 * Modern speech generation wrapper
 */
export const generateSmartSpeech = async (text: string, voiceName: string): Promise<string> => {
    return generateSpeech(text, voiceName);
};

/**
 * Re-exporting generateImage as generateIllustration for backward compatibility
 */
export const generateIllustration = generateImage;

/**
 * Adds WAV header to raw PCM audio data for browser playback
 */
export const addWavHeader = (base64Audio: string): string => {
    const audioData = Uint8Array.from(atob(base64Audio), c => c.charCodeAt(0));
    const numChannels = 1;
    const sampleRate = SAMPLE_RATE;
    const bitsPerSample = 16;
    const byteRate = sampleRate * numChannels * (bitsPerSample / 8);
    const blockAlign = numChannels * (bitsPerSample / 8);
    const dataSize = audioData.length;
    const buffer = new ArrayBuffer(44 + dataSize);
    const view = new DataView(buffer);
    
    const writeString = (offset: number, string: string) => { 
        for (let i = 0; i < string.length; i++) view.setUint8(offset + i, string.charCodeAt(i)); 
    };

    writeString(0, 'RIFF'); 
    view.setUint32(4, 36 + dataSize, true); 
    writeString(8, 'WAVE'); 
    writeString(12, 'fmt ');
    view.setUint32(16, 16, true); 
    view.setUint16(20, 1, true); 
    view.setUint16(22, numChannels, true); 
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, byteRate, true); 
    view.setUint16(32, blockAlign, true); 
    view.setUint16(34, bitsPerSample, true);
    writeString(36, 'data'); 
    view.setUint32(40, dataSize, true);
    
    const wavData = new Uint8Array(buffer); 
    wavData.set(audioData, 44);
    return URL.createObjectURL(new Blob([wavData], { type: 'audio/wav' }));
};

/**
 * Generates tabletop game rules and assets based on story content
 */
export const generateTabletopRules = async (content: string, genre: any, customInstruction?: string) => {
    const ai = getAiClient();
    const settings = getProviderSettings();
    const languagePolicy = buildPromptLanguagePolicy(settings.uiLanguage, settings.contentLanguage);
    const contentLanguage = getLanguageName(settings.contentLanguage);
    const customText = customInstruction ? `\nUSER REQUEST (may be written in any language): ${customInstruction}` : "";
    return await runWithFallback(async (m: string) => {
        const r = await ai.generateContent({ 
            model: m, 
            contents: [{ role: 'user', parts: [{ text: `${languagePolicy}\nTASK: Generate complete tabletop game rules and supporting assets in valid JSON. All player-facing rules, descriptions, names and text must be in the detected source language of SOURCE STORY. Use selected CONTENT_LANGUAGE (${contentLanguage}) only when no reliable source language can be determined. Keep JSON keys and enum values exactly as required by the application.\nGENRE: ${genre}\nSOURCE STORY:\n\"\"\"${content.substring(0, 2000)}\"\"\"${customText}` }] }], 
            config: { 
                temperature: 0.8,
                responseMimeType: 'application/json' 
            } 
        });
        return extractJson(r.text || "{}");
    });
};
