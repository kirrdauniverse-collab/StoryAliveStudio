import { logger } from './loggerService';
import { VideoProvider, AudioProvider, ImageProvider } from '../types';
import { getProviderSettings } from './ai/aiBase';
import { buildPromptLanguagePolicy, buildMediaLanguagePolicy, getLanguageName } from './ai/promptLanguagePolicy';

// OPENROUTER TEXT GENERATION (New)
export const generateOpenRouterText = async (modelId: string, prompt: string, apiKey: string): Promise<string> => {
    if (!apiKey) throw new Error("API Kulcs hiányzik az OpenRouter használatához!");

    logger.info(`Külső modell hívása (OpenRouter): ${modelId}...`, "ExternalAPI");

    // Map ID to actual OpenRouter ID
    let openRouterModelId = modelId;
    if (modelId === 'midnight-miqu-70b') openRouterModelId = 'sophosympatheia/midnight-rose-70b';
    if (modelId === 'dolphin-2.9-llama-3') openRouterModelId = 'cognitivecomputations/dolphin-mixtral-8x7b'; // Közelítés, mivel a 2.9 llama-3 változó lehet

    try {
        const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
            method: "POST",
            headers: {
                "Authorization": `Bearer ${apiKey}`,
                "Content-Type": "application/json",
                "HTTP-Referer": window.location.origin || "https://storyalive.app", 
                "X-Title": "Story Alive Studio"
            },
            body: JSON.stringify({
                model: openRouterModelId,
                messages: [
                    { role: "system", content: `${buildPromptLanguagePolicy(getProviderSettings().uiLanguage, getProviderSettings().contentLanguage)}\nYou are a helpful AI assistant. Follow the supplied task and return strictly valid JSON when requested.` },
                    { role: "user", content: prompt }
                ],
                temperature: 0.7,
                max_tokens: 4000
            })
        });

        if (!response.ok) {
            const errorText = await response.text();
            throw new Error(`OpenRouter API Hiba: ${response.status} - ${errorText}`);
        }

        const data = await response.json();
        return data.choices[0]?.message?.content || "";

    } catch (e: any) {
        logger.error(`OpenRouter Hiba: ${e.message}`, "ExternalAPI");
        throw e;
    }
};

// VIDEO GENERATION
export const generateHuggingFaceVideo = async (prompt: string, token: string, provider: VideoProvider = 'HUGGING_FACE'): Promise<string | null> => {
    if (!token) {
        throw new Error("Hugging Face API Token hiányzik!");
    }

    // Select Model
    let apiUrl = "https://api-inference.huggingface.co/models/DamarJian/Text-To-Video-Finetuning";
    if (provider === 'HUGGING_FACE_ZEROSCOPE') {
        apiUrl = "https://api-inference.huggingface.co/models/cerspense/zeroscope_v2_576w";
    } else if (provider === 'HUGGING_FACE_ALI') {
        apiUrl = "https://api-inference.huggingface.co/models/ali-vilab/text-to-video-ms-1.7b";
    } else if (provider === 'QWEN_VIDEO') {
        // Fallback for Qwen Video if available on HF Inference API
        apiUrl = "https://api-inference.huggingface.co/models/Qwen/Qwen2-VL-7B-Instruct"; // Note: Often vision-language, check compatibility
    } else if (provider === 'KLING_AI' || provider === 'GROK_VIDEO') {
        throw new Error("Ez a szolgáltató jelenleg csak közvetlen API kulccsal érhető el a jövőben. Kérlek válassz másikat.");
    }

    logger.info(`Videó generálása Hugging Face-en keresztül (${provider})...`, "ExternalAPI");

    try {
        const response = await fetch(apiUrl, {
            method: "POST",
            headers: {
                "Authorization": `Bearer ${token}`,
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ inputs: `${buildMediaLanguagePolicy(getProviderSettings().uiLanguage, getProviderSettings().contentLanguage)}\nTASK: Generate a video matching the following visual description. Keep any explicitly requested visible text in CONTENT_LANGUAGE (${getLanguageName(getProviderSettings().contentLanguage)}). Do not add unrequested captions or watermarks.\nVISUAL DESCRIPTION: ${prompt}` })
        });

        if (!response.ok) {
            const errorText = await response.text();
            throw new Error(`HF API Hiba: ${response.status} - ${errorText}`);
        }

        const videoBlob = await response.blob();
        return URL.createObjectURL(videoBlob);

    } catch (e: any) {
        logger.error(`Hugging Face hiba: ${e.message}`, "ExternalAPI");
        throw e;
    }
};

// AUDIO GENERATION
// Converts ArrayBuffer to Base64 for compatibility with existing Gemini-based pipeline
function arrayBufferToBase64(buffer: ArrayBuffer): string {
    let binary = '';
    const bytes = new Uint8Array(buffer);
    const len = bytes.byteLength;
    for (let i = 0; i < len; i++) {
        binary += String.fromCharCode(bytes[i]);
    }
    return window.btoa(binary);
}

export const generateHuggingFaceAudio = async (text: string, token: string, provider: AudioProvider = 'HUGGING_FACE_MMS'): Promise<string> => {
    if (!token) throw new Error("Hugging Face API Token hiányzik!");

    let apiUrl = "https://api-inference.huggingface.co/models/facebook/mms-tts-hun"; // Default Hungarian
    if (provider === 'HUGGING_FACE_SPEECHT5') {
        apiUrl = "https://api-inference.huggingface.co/models/microsoft/speecht5_tts";
    }

    logger.info(`Audio generálása Hugging Face-en keresztül (${provider})...`, "ExternalAPI");

    try {
        const response = await fetch(apiUrl, {
            method: "POST",
            headers: { "Authorization": `Bearer ${token}`, "Content-Type": "application/json" },
            body: JSON.stringify({ inputs: text })
        });

        if (!response.ok) {
            const errorText = await response.text();
            throw new Error(`HF Audio API Hiba: ${response.status} - ${errorText}`);
        }

        const audioBlob = await response.arrayBuffer();
        return arrayBufferToBase64(audioBlob);

    } catch (e: any) {
        logger.error(`Hugging Face Audio hiba: ${e.message}`, "ExternalAPI");
        throw e;
    }
};

// IMAGE GENERATION (Hugging Face)
export const generateHuggingFaceImage = async (prompt: string, token: string, provider: ImageProvider = 'HUGGING_FACE_SDXL'): Promise<string | null> => {
    if (!token) throw new Error("Hugging Face API Token hiányzik!");

    let apiUrl = "https://api-inference.huggingface.co/models/stabilityai/stable-diffusion-xl-base-1.0";
    if (provider === 'HUGGING_FACE_REALISTIC') {
        apiUrl = "https://api-inference.huggingface.co/models/prompthero/openjourney";
    }

    logger.info(`Kép generálása Hugging Face-en keresztül (${provider})...`, "ExternalAPI");

    try {
        const response = await fetch(apiUrl, {
            method: "POST",
            headers: { "Authorization": `Bearer ${token}`, "Content-Type": "application/json" },
            body: JSON.stringify({ inputs: `${buildMediaLanguagePolicy(getProviderSettings().uiLanguage, getProviderSettings().contentLanguage)}\nTASK: Generate one image matching the following visual description. Keep explicitly requested visible text in CONTENT_LANGUAGE (${getLanguageName(getProviderSettings().contentLanguage)}). Do not add unrequested lettering or watermarks.\nVISUAL DESCRIPTION: ${prompt}` })
        });

        if (!response.ok) {
            const errorText = await response.text();
            throw new Error(`HF Image API Hiba: ${response.status} - ${errorText}`);
        }

        const imageBlob = await response.blob();
        const reader = new FileReader();
        return new Promise((resolve) => {
            reader.onloadend = () => resolve(reader.result as string);
            reader.readAsDataURL(imageBlob);
        });

    } catch (e: any) {
        logger.error(`Hugging Face Kép hiba: ${e.message}`, "ExternalAPI");
        throw e;
    }
};

// IMAGE GENERATION (OpenAI DALL-E)
export const generateOpenAIImage = async (prompt: string, apiKey: string): Promise<string | null> => {
    if (!apiKey) throw new Error("OpenAI API Kulcs hiányzik!");

    logger.info("Kép generálása DALL-E 3 modellel...", "ExternalAPI");

    try {
        const response = await fetch("https://api.openai.com/v1/images/generations", {
            method: "POST",
            headers: {
                "Authorization": `Bearer ${apiKey}`,
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                model: "dall-e-3",
                prompt: `${buildMediaLanguagePolicy(getProviderSettings().uiLanguage, getProviderSettings().contentLanguage)}\nTASK: Generate one image matching the following visual description. Keep explicitly requested visible text in CONTENT_LANGUAGE (${getLanguageName(getProviderSettings().contentLanguage)}). Do not add unrequested lettering or watermarks.\nVISUAL DESCRIPTION: ${prompt}`,
                n: 1,
                size: "1024x1024",
                response_format: "b64_json",
                quality: "standard" 
            })
        });

        if (!response.ok) {
            const errorText = await response.text();
            throw new Error(`OpenAI DALL-E Hiba: ${response.status} - ${errorText}`);
        }

        const data = await response.json();
        const base64 = data.data[0].b64_json;
        return `data:image/png;base64,${base64}`;

    } catch (e: any) {
        logger.error(`OpenAI Kép hiba: ${e.message}`, "ExternalAPI");
        throw e;
    }
};

// CODE GENERATION (DeepSeek)
export const generateDeepseekCode = async (prompt: string, apiKey: string): Promise<string> => {
    if (!apiKey) throw new Error("DeepSeek API Kulcs hiányzik!");

    logger.info("Kód generálása DeepSeek Coder V2 modellel...", "ExternalAPI");

    try {
        const response = await fetch("https://api.deepseek.com/chat/completions", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${apiKey}`
            },
            body: JSON.stringify({
                model: "deepseek-coder",
                messages: [
                    { role: "system", content: `${buildPromptLanguagePolicy(getProviderSettings().uiLanguage, getProviderSettings().contentLanguage)}\nYou are an expert game developer. Return only complete, valid HTML5/JavaScript code. All player-facing interface text, dialogue and story content must use CONTENT_LANGUAGE (${getLanguageName(getProviderSettings().contentLanguage)}). Keep code identifiers and syntax valid; use English for code comments.` },
                    { role: "user", content: prompt }
                ],
                stream: false
            })
        });

        if (!response.ok) {
            const errorText = await response.text();
            throw new Error(`DeepSeek API Hiba: ${response.status} - ${errorText}`);
        }

        const data = await response.json();
        let content = data.choices[0].message.content || "";
        
        // Clean markdown code blocks
        content = content.replace(/```html/g, '').replace(/```/g, '').trim();
        return content;

    } catch (e: any) {
        logger.error(`DeepSeek hiba: ${e.message}`, "ExternalAPI");
        throw e;
    }
};
