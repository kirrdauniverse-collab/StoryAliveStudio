import { getAiClient, getProviderSettings, runWithFallback, compressImage, getUnsafeSettings, getAvailableModels, getRawApiKey, PROVIDER_BASE_URLS, inferProviderFromModelId, stripProviderPrefix, findModelInfo, callLocalLLM, getLocalLLMDefaultUrl } from "./aiBase";
import { buildImagePromptMessages } from './imagePrompt';
import { googleImageRoute, extractGoogleImageDataUrl, puterTxt2ImgModelCandidates, extractPuterImageUrl } from "./aiConstants";
import { generateHuggingFaceImage, generateOpenAIImage } from '../externalAPIs';
import { VideoAspectRatio } from "../../types";
import { logger } from '../loggerService';
import { getPuter } from './puterLoader';
import { generateLocalComfyUIAsset, isLocalComfyUIEnabled } from '../comfyUiGeneration';
import { raceWithTimeout, extractPuterText, normalizePuterError } from './aiUtils';
import { createEmptyResponseError } from './providerError';
import { runDirectNormalModeOperation, isNormalModeBudgetExceeded } from './normalModeBudget';

export const generateImagePrompt = async (
    text: string,
    style: string,
    visualContext?: string,
    settingDetails?: string,
    mainCharacter?: string,
    modelId: string = 'auto',
    signal?: AbortSignal,
    adultThemes?: string[],
    customInstruction?: string
): Promise<string> => {
    // Keep the existing book-cover prompt path stable; scene/storyboard prompts
    // use the new continuity-first builder.
    const isBookCoverPrompt = visualContext === 'Front cover composition' || visualContext === 'Back cover background';
    const promptMessages = isBookCoverPrompt
        ? {
            systemPrompt: 'You are a professional book-cover image prompt writer. Return one concise English prompt only.',
            userPrompt: [
                'TASK: Create a sophisticated, high-art book-cover image generation prompt in English.',
                'INPUT TEXT: "' + text.substring(0, 1000) + '"',
                'STYLE: ' + style,
                'VISUAL CONTEXT: ' + (visualContext || ''),
                'SETTING DETAILS: ' + (settingDetails || ''),
                'MAIN CHARACTER: ' + (mainCharacter || ''),
                adultThemes?.length ? 'ADULT THEMES: ' + adultThemes.join(', ') : '',
                customInstruction ? 'USER CUSTOM INSTRUCTION: ' + customInstruction : '',
                'Focus on lighting, texture, mood and composition. Follow the image provider safety requirements.',
                'Output only the prompt, ideally under 150 words.'
            ].filter(Boolean).join('\n')
        }
        : buildImagePromptMessages({
            text,
            style,
            visualContext,
            settingDetails,
            mainCharacter,
            adultThemes,
            customInstruction
        });
    const { systemPrompt, userPrompt: instruction } = promptMessages;

    logger.debug('[IMG PROMPT GEN INPUT]: ' + instruction.substring(0, 200) + '...', "AIImage");

    const result = await runWithFallback(async (m, _rc) => {
        const model = findModelInfo(m);
        // KRITIKUS FIX: Ha a modell nem szerepel a listában, inferProviderFromModelId-t használjuk
        const providerId = model?.providerId || inferProviderFromModelId(m);
        logger.debug(`[generateImagePrompt] Modell: ${m}, Provider: ${providerId}`, 'AIImage');

        if (providerId === 'local') {
            const localSettings = getProviderSettings();
            const baseUrl = (localSettings.localLLMUrl || getLocalLLMDefaultUrl(localSettings.localLLMType || 'ollama')).replace(/\/+$/, '');
            const localTimeoutSec = localSettings.localLLMResponseTimeout || 300;
            const response = await callLocalLLM({
                baseUrl,
                model: m.replace(/^local:/, ''),
                messages: [
                    { role: 'system', content: systemPrompt },
                    { role: 'user', content: instruction }
                ],
                temperature: 0.65,
                maxTokens: 1200,
                signal,
                timeoutMs: localTimeoutSec * 1000
            });
            if (!response?.trim()) throw createEmptyResponseError('local', m);
            return response;
        }

        if (providerId === 'google') {
            const r = await getAiClient().generateContent({
                model: m.replace(/^models\//, ''),
                contents: [{ role: 'user', parts: [{ text: instruction }] }],
                config: {
                    systemInstruction: systemPrompt,
                    temperature: 0.65
                }
            }, signal);
            if (!r.text?.trim()) throw createEmptyResponseError('google', m);
            return r.text;
        }

        if (providerId === 'puter') {
                const puter = await getPuter();
            try {
                const puterTimeoutMs = Math.max(60, getProviderSettings().modelResponseTimeout || 60) * 1000;
                // JAVÍTÁS (2026-12-15): a kiválasztott modellt is átadjuk,
                // korábban a Puter alapértelmezettje futott helyette.
                const resp = await raceWithTimeout(puter.ai.chat(systemPrompt + '\n\n' + instruction, { model: stripProviderPrefix(m) }), puterTimeoutMs, signal, 'Puter');
                const text = extractPuterText(resp).trim();
                if (!text) throw createEmptyResponseError('puter', m);
                return text;
            } catch (e) {
                throw normalizePuterError(e);
            }
        }

        // Pollinations handled via generic flow below since baseUrl is set in aiConstants

        // OpenAI-kompatibilis (openrouter, openai, mistral, deepseek, stb.)
        const apiKey = getRawApiKey(providerId);
        const baseUrl = PROVIDER_BASE_URLS[providerId];
        if (!baseUrl || (!apiKey && providerId !== 'pollinations')) {
            throw new Error(`Nincs API kulcs vagy Base URL a ${providerId} szolgáltatóhoz!`);
        }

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
                model: m,
                messages: [
                    { role: 'system', content: systemPrompt },
                    { role: 'user', content: instruction }
                ],
                temperature: 0.65,
                max_tokens: 1200
            }),
            signal
        });
        if (!res.ok) {
            const errText = await res.text();
            throw new Error(`API Hiba (${providerId}): ${res.status} - ${errText.substring(0, 200)}`);
        }
        const data = await res.json();
        const responseText = data.choices?.[0]?.message?.content;
        if (typeof responseText !== 'string' || !responseText.trim()) throw createEmptyResponseError(providerId, m);
        return responseText;
    }, (modelId === 'auto' || !modelId) ? (getProviderSettings().textModel || 'gemini-3.8-flash') : modelId, signal);

    // A3 (2026-11-08, Kiro-minta): a modellválasz tisztítása. Korábban csak a
    // HTML-tag-eket és újsorokat távolítottuk el — a modell azonban gyakran
    // • kódkeretbe (```...```) csomagolja a promptot,
    // • idézőjelek közé teszi, vagy
    // • „Here is / Image prompt: / Result:” előszöveggel indul.
    // Ezek mind rontják a képgenerátor promptját — mostantól lekerülnek.
    const sanitizedResult = result
        .replace(/```[a-z]*\s*/gi, '')      // kódkeret nyitó jelölő
        .replace(/```/g, '')                // kódkeret záró jelölő
        .replace(/^["'`]+|["'`]+$/g, '')   // körbefogó idézőjelek/backtique-ok
        .replace(/^(here is|here's|image prompt:|prompt:|result:|below is)\s*[:\-]?\s*/i, '') // vezető prefixek
        .replace(/<[^>]*>/g, '')            // HTML-tag-ek (eredeti védelem)
        .replace(/[\n\r]/g, ' ')            // újsorok (eredeti védelem)
        .replace(/\s{2,}/g, ' ')            // dupla szóközök
        .trim();
    logger.debug(`[GENERATED IMG PROMPT]: ${sanitizedResult}`, "AIImage");
    return sanitizedResult;
};

/**
 * Puter kép URL -> data URL. A blob: URL munkamenet után érvénytelen,
 * ezért letöltjük és base64-re alakítjuk; http(s) esetén CORS-hibánál
 * az eredeti URL marad (legalább megjelenik).
 */
const puterImageToDataUrl = async (imageUrl: string): Promise<string> => {
    if (imageUrl.startsWith('data:image/')) return imageUrl;
    try {
        const res = await fetch(imageUrl);
        if (!res.ok) return imageUrl;
        const blob = await res.blob();
        if (!blob.type.startsWith('image/')) return imageUrl;
        return await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result));
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(blob);
        });
    } catch {
        return imageUrl;
    }
};

export const generateImage = async (prompt: string, aspectRatio: VideoAspectRatio = '1:1', signal?: AbortSignal, modelId: string = 'auto', dims?: { width: number; height: number }): Promise<string> => {
    const settings = getProviderSettings();
    const isMatureAllowed = settings.allowMatureContent || false;
    logger.info(`Képgenerálás indítása. Prompt: "${prompt.substring(0, 50)}...", Modell: ${modelId}`, "AIImage");

    if (isLocalComfyUIEnabled('image')) {
        return runDirectNormalModeOperation('ComfyUI image', effectiveSignal => generateLocalComfyUIAsset('image', prompt, effectiveSignal), { nightShift: settings.nightShiftEnabled === true, signal });
    }

    if (modelId !== 'auto') {
        return await runWithFallback(async (currentModelId, _rc) => {
            const model = findModelInfo(currentModelId);
            const providerId = model?.providerId || inferProviderFromModelId(currentModelId);
            
            if (providerId === 'pollinations') {
                // ─── 3-SZINTŰ KÉPGENERÁLÁSI FALLBACK (Task 14 + Task 18) ───────
                // Korábban ez az ág egy távoli URL-t adott vissza (`return url;`),
                // amit a böngésző CORS hiba miatt nem tudott betölteni — így a
                // kép "linkként" jelent meg. MOSTANTÓL a visszatérési érték
                // MINDIG egy base64 data URL (soha nem távoli URL).
                //
                //   1. SZINT (Task 18): dedikált /api/image-gen végpont
                //      A szerver letölti a képet, base64-re kódolja — nincs CORS.
                //   2. SZINT (Task 14): Canvas módszer
                //      Ha a proxy nem sikerül, a böngésző Image objektummal +
                //      canvas-szal konvertálja a távoli képet base64-re.
                //   3. SZINT: Placeholder kép (végső fallback)
                //      Ha minden elbukik, egy "Kép generálása sikertelen"
                //      feliratú placeholder-t generálunk.

                const randomSeed = Math.floor(Math.random() * 1000000);
                const lowerId = currentModelId.toLowerCase();
                // Modell név meghatározása — alapértelmezetten 'flux' (F1, 2026-11-08).
                // MÉRT TÉNYEK (curl-lal tesztelve a Pollinations API-n, 2026-11-08):
                //   • Névtelen szinten a model=flux, model=turbo — MINDEN modellnév
                //     ugyanarra a sana backendre map-el: a kép HTTP 200-val jön,
                //     a kért modellnév elveszik (tokennel fut csak a valódi modell).
                //   • A 402 nem modell-függő, hanem IP-sebességkorlát: 1 kép / 45 mp.
                //     A szerverproxy (/api/image-gen) a 402 törzsében lévő
                //     „Retry after Ns”-t ki tudja várni — lásd ott.
                //   • A régi 'pollinations-image' ID is flux-ra map-el.
                let modelName = 'flux';
                if (lowerId.includes('turbo')) modelName = 'turbo';
                // (a 'flux', 'pollinations-image', 'any-v5' és minden más → 'flux')

                // Prompt előkészítése: max 1200 karakter + biztonsági takarítás
                // (A2: a végleges prompt most stílust, minőségi jelzőket és keret-
                // instrukciót is tartalmaz — a régi 600-as korlát levágta volna.
                // 1200 karakter URL-kódolva ~3600 karakter — még biztonságos.)
                // (ugyanaz a takarítás, mint korábban — ékezetes idézőjelek,
                // backslash, pontosvessző, sortörések eltávolítása)
                const safePrompt = prompt.substring(0, 1200)
                    .replace(/Kéj/gi, 'Gyönyör')
                    .replace(/Lust/gi, 'Beauty')
                    .replace(/["'“”„«»\\;]/g, '') // Bővített idézőjel és szimbólum takarítás
                    .replace(/[\n\r\t]/g, ' ')
                    .trim();

                // Képméret meghatározása: ha a hívó explicit dims-t adott (A2:
                // a modál felbontás + tájolás választója), azt használjuk;
                // egyébként az aspectRatio-ból származtatjuk (1024-es alap).
                // (Pollinations tetszőleges méretet elfogad, de 1024 a jó
                // egyensúly a minőség és letöltési idő között)
                let imgWidth = 1024;
                let imgHeight = 1024;
                if (dims && dims.width > 0 && dims.height > 0) {
                    imgWidth = Math.round(dims.width);
                    imgHeight = Math.round(dims.height);
                } else if (aspectRatio === '16:9') { imgWidth = 1024; imgHeight = 576; }
                else if (aspectRatio === '9:16') { imgWidth = 576; imgHeight = 1024; }
                else if (aspectRatio === '21:9') { imgWidth = 1024; imgHeight = 440; }

                logger.info(`[Pollinations 3-szintű fallback] prompt="${safePrompt.substring(0, 50)}..." modell=${modelName} méret=${imgWidth}x${imgHeight} seed=${randomSeed}`, "AIImage");

                // ─── 1. SZINT: DEDIKÁLT /api/image-gen VÉGPONT (elsődleges) ───
                // A szerver letölti a képet és base64 formátumban adja vissza.
                // A gateway proxy script (index.html) automatikusan hozzáadná
                // az XTransformPort=3001 query-t, de mivel már van query-nk,
                // explicit adjuk hozzá, hogy a végpont biztosan elérje a
                // Story Alive szervert (3001-es port).
                //
                // F1 (2026-11-08): MODELL-FALLBACK — ha a kért modell valamiért
                // nem elérhető a proxynál, a flux-szal automatikusan újrapróbáljuk,
                // MIELŐTT a 2. szintre lépnénk. (A sebességkorlátot — 402 „Retry
                // after Ns” — maga a szerverproxy kivárja, ez itt ritkán szükséges.)
                const polliKey = getRawApiKey('pollinations');
                const tryProxy = async (tryModel: string): Promise<string | null> => {
                    try {
                        // JAVÍTÁS: Ha van Pollinations API kulcs, adjuk át token-ként
                        // a /api/image-gen végpontnak. Ez elkerüli a 402 "Payment Required"
                        // hibát és a rate-limit-et (a Pollinations hitelesített kéréseket
                        // előnyben részesíti).
                        const tokenParam = polliKey ? `&token=${encodeURIComponent(polliKey)}` : '';
                        const proxyUrl = `/api/image-gen?prompt=${encodeURIComponent(safePrompt)}`
                            + `&width=${imgWidth}&height=${imgHeight}`
                            + `&model=${encodeURIComponent(tryModel)}&seed=${randomSeed}`
                            + tokenParam
                            + `&XTransformPort=3001`;
                        logger.debug(`[Kép 1. szint] /api/image-gen proxy hívás (${tryModel}): ${proxyUrl.substring(0, 100)}...`, "AIImage");
                        const response = await fetch(proxyUrl, { signal });
                        if (response.ok) {
                            const data = await response.json();
                            if (data?.success === true && typeof data.dataUrl === 'string' && data.dataUrl.startsWith('data:image/')) {
                                logger.info(`[Kép 1. szint] Sikeres proxy képgenerálás (modell: ${tryModel}, méret: ${data.size || '?'} bájt).`, "AIImage");
                                return data.dataUrl;
                            }
                            logger.warn(`[Kép 1. szint] A proxy sikertelen (${tryModel}): ${data?.error || 'ismeretlen hiba'}`, "AIImage");
                        } else {
                            let errText = '';
                            try { errText = await response.text(); } catch { /* ignore */ }
                            logger.warn(`[Kép 1. szint] HTTP ${response.status} válasz a proxytól (${tryModel}): ${errText.substring(0, 200)}`, "AIImage");
                        }
                    } catch (e: any) {
                        // Megszakítás (abort) esetén dobjuk, hogy a hívó kezelhesse
                        if (signal?.aborted || e?.name === 'AbortError') throw new Error("ABORTED");
                        logger.warn(`[Kép 1. szint] Hiba a /api/image-gen hívásakor (${tryModel}): ${e?.message || e}`, "AIImage");
                    }
                    return null;
                };

                // Először a kért modell, majd — ha az nem flux — egy flux retry.
                const proxyResult = await tryProxy(modelName);
                if (proxyResult) return proxyResult;
                if (modelName !== 'flux') {
                    logger.info(`[Kép 1. szint] ${modelName} nem elérhető — újrapróbálás FLUX-szal.`, "AIImage");
                    const fluxRetry = await tryProxy('flux');
                    if (fluxRetry) return fluxRetry;
                }

                // ─── 2. SZINT: CANVAS MÓDSZER (másodlagos) ────────────────────
                // Ha a proxy nem sikerült, a böngésző Image objektummal
                // (crossOrigin="anonymous") betölti a távoli képet, és canvas-szal
                // base64-re konvertálja. 30 másodperces timeout.
                try {
                    const directUrl = `https://image.pollinations.ai/prompt/${encodeURIComponent(safePrompt)}`
                        + `?width=${imgWidth}&height=${imgHeight}`
                        + `&seed=${randomSeed}&model=${encodeURIComponent(modelName)}`
                        + `&nologo=true&nofeed=true&enhance=false`;
                    logger.debug(`[Kép 2. szint] Canvas módszer indítása: ${directUrl.substring(0, 100)}...`, "AIImage");
                    const dataUrl = await urlToBase64ViaCanvas(directUrl);
                    if (dataUrl && dataUrl.startsWith('data:')) {
                        logger.info("[Kép 2. szint] Sikeres canvas konverzió.", "AIImage");
                        return dataUrl;
                    }
                    logger.warn("[Kép 2. szint] A canvas üres data URL-t adott vissza.", "AIImage");
                } catch (e: any) {
                    if (signal?.aborted || e?.name === 'AbortError') throw new Error("ABORTED");
                    logger.warn(`[Kép 2. szint] Canvas módszer sikertelen: ${e?.message || e}`, "AIImage");
                }

                // Do not return an error placeholder as if it were a generated image.
                throw new Error('A Pollinations képgenerálása sikertelen: a proxy és a közvetlen képbetöltés sem működött. Ellenőrizd a szolgáltatás elérhetőségét és próbáld újra.');
            }
            if (providerId === 'google') {
                const ai = getAiClient();
                // JAVÍTÁS (2026-12-15): élő Google listában nincs Imagen, csak
                // Gemini képi modellek (gemini-*-image, nano-banana-*), amelyek
                // generateContent + IMAGE modalitást igényelnek. Csak az
                // imagen-* modellek mennek a :predict végpontra.
                const imageModelId = (currentModelId === 'auto-image' || !currentModelId) ? 'gemini-3.1-flash-image' : currentModelId.replace(/^models\//, '');

                let safeRatio = aspectRatio;
                if (aspectRatio === '21:9') safeRatio = '16:9';

                try {
                    if (googleImageRoute(imageModelId) === 'imagen') {
                        const response = await ai.models.generateImages({
                            model: imageModelId,
                            prompt: prompt,
                            config: {
                                numberOfImages: 1,
                                aspectRatio: safeRatio,
                                outputMimeType: 'image/jpeg'
                            }
                        });
                        const base64Image = response.generatedImages?.[0]?.image?.imageBytes;
                        if (!base64Image) throw new Error("A modell nem adott vissza képet. Lehetséges biztonsági blokkolás vagy kvóta hiba.");
                        return `data:image/jpeg;base64,${base64Image}`;
                    }
                    const response = await ai.generateContent({
                        model: imageModelId,
                        contents: [{ role: 'user', parts: [{ text: prompt }] }],
                        config: {
                            responseModalities: ['TEXT', 'IMAGE'],
                            imageConfig: { aspectRatio: safeRatio },
                            abortSignal: signal
                        }
                    });
                    const dataUrl = extractGoogleImageDataUrl(response.data);
                    if (!dataUrl) throw new Error("A modell nem adott vissza képet. Lehetséges biztonsági blokkolás vagy kvóta hiba.");
                    return dataUrl;
                } catch (e: any) {
                    if (signal?.aborted || e?.name === 'AbortError') throw new Error("ABORTED");
                    logger.error(`[Google Image Error] ${e.message}`, "AIImage");
                    throw new Error(`Google képgenerálás API hiba [${imageModelId}]: ${e.message}`);
                }
            }



            if (providerId === 'puter') {
                // JAVÍTÁS (2026-12-15): valós képgenerálásban eddig egyáltalán
                // nem volt Puter-ág — a modell az OpenAI-kompatibilis
                // /images/generations útra esett kulcs nélkül, és elbukott.
                // Most puter.ai.txt2img a lista-azonosítóból képzett
                // jelöltekkel (csupasz név elöl), képkinyeréssel; szöveges
                // válasz nem számít képnek.
                const puter = await getPuter();
                const puterTimeoutMs = Math.max(60, getProviderSettings().modelResponseTimeout || 60) * 1000;
                const errors: string[] = [];
                for (const candidate of puterTxt2ImgModelCandidates(currentModelId)) {
                    try {
                        const imgResp = await raceWithTimeout(
                            (puter.ai as any).txt2img(prompt, { model: candidate }),
                            puterTimeoutMs,
                            signal,
                            'Puter'
                        );
                        const imageUrl = extractPuterImageUrl(imgResp);
                        if (imageUrl) return await puterImageToDataUrl(imageUrl);
                        errors.push(`${candidate}: a válasz nem tartalmazott képet`);
                    } catch (e: any) {
                        if (signal?.aborted || e?.name === 'AbortError') throw new Error("ABORTED");
                        errors.push(`${candidate}: ${e?.message || e}`);
                    }
                }
                // Chat tartalék képi modelleknek — csak valódi képpel siker.
                try {
                    const chatResp = await raceWithTimeout(
                        puter.ai.chat(prompt, { model: stripProviderPrefix(currentModelId) }),
                        puterTimeoutMs,
                        signal,
                        'Puter'
                    );
                    const imageUrl = extractPuterImageUrl(chatResp);
                    if (imageUrl) return await puterImageToDataUrl(imageUrl);
                    const text = extractPuterText(chatResp).trim();
                    throw new Error(`a modell szövegben válaszolt kép helyett${text ? ` („${text.substring(0, 120)}")` : ''}`);
                } catch (e: any) {
                    if (signal?.aborted || e?.name === 'AbortError') throw new Error("ABORTED");
                    throw normalizePuterError(new Error(`Puter képgenerálás sikertelen [${currentModelId}]: ${errors.join(' | ')}; chat tartalék: ${e?.message || e}`));
                }
            }

            const apiKey = getRawApiKey(providerId);
            const baseUrl = PROVIDER_BASE_URLS[providerId];
            if (baseUrl && apiKey) {
                try {
                    const headers: Record<string, string> = {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${apiKey}`
                    };

                    if (providerId === 'openrouter') {
                        headers['HTTP-Referer'] = window.location.origin || 'https://storyalive.app';
                        headers['X-Title'] = 'Story Alive Studio';
                    }

                    const res = await fetch(`${baseUrl}/images/generations`, {
                        method: 'POST',
                        headers,
                        body: JSON.stringify({ model: currentModelId, prompt, n: 1, size: "1024x1024" }),
                        signal
                    });
                    
                    if (!res.ok) {
                        const errText = await res.text();
                        throw new Error(`API Hiba (${providerId}): ${res.status} - ${errText.substring(0, 200)}`);
                    }
                    
                    const data = await res.json();
                    if (data.data && data.data[0] && data.data[0].url) {
                        return data.data[0].url;
                    }
                    throw new Error("A válasz nem tartalmaz kép URL-t: " + JSON.stringify(data).substring(0, 100));
                } catch (err: any) {
                    if (err.name === 'AbortError' || signal?.aborted) throw new Error("ABORTED");
                    throw err;
                }
            }
            throw new Error(`Képgenerálás nem támogatott a ${providerId} szolgáltatónál.`);
        }, modelId, signal);
    }
    
    // Auto mód vagy kért modell sikertelen esetén:
    if (settings.imageProvider === 'OPENAI_DALLE' && settings.openaiApiKey) {
        logger.debug("Provider: OpenAI DALL-E", "AIImage");
        const url = await runDirectNormalModeOperation('OpenAI DALL-E', effectiveSignal => generateOpenAIImage(prompt, settings.openaiApiKey, effectiveSignal), { nightShift: settings.nightShiftEnabled === true, signal });
        if (url) return await compressImage(url, 1024, 0.8);
    } else if (settings.imageProvider === 'HUGGING_FACE_SDXL' && settings.huggingFaceToken) {
        logger.debug("Provider: Hugging Face SDXL", "AIImage");
        const url = await runDirectNormalModeOperation('Hugging Face SDXL', effectiveSignal => generateHuggingFaceImage(prompt, settings.huggingFaceToken, 'HUGGING_FACE_SDXL', effectiveSignal), { nightShift: settings.nightShiftEnabled === true, signal });
        if (url) return await compressImage(url, 1024, 0.8);
    }

    // CSAK akkor próbáljuk a Gemini-t automatikusan, ha engedélyezett a fallback vagy auto módban vagyunk
    const isAutoOrFallback = modelId === 'auto' || settings.enableAutoFallback !== false;

    if (isAutoOrFallback) {
        try {
            logger.debug("Provider: Gemini Image (Standard Fallback)", "AIImage");
            const ai = getAiClient();
            // JAVÍTÁS (2026-12-15): korábban imagen-3.0 modellt hívtunk
            // generateContent-tel (rossz végpont, halott modell). Most élő
            // Gemini képi modell, IMAGE modalitással.
            const response: any = await runDirectNormalModeOperation('Google Gemini Image', effectiveSignal => ai.generateContent({
                model: 'gemini-3.1-flash-image',
                contents: [{ role: 'user', parts: [{ text: prompt }] }],
                config: {
                    responseModalities: ['TEXT', 'IMAGE'],
                    imageConfig: { aspectRatio: aspectRatio === '21:9' ? '16:9' : aspectRatio },
                    abortSignal: effectiveSignal
                }
            }), { nightShift: settings.nightShiftEnabled === true, signal });

            const dataUrl = extractGoogleImageDataUrl(response.data);
            if (!dataUrl) throw new Error("Üres válasz a Gemini-től.");

            logger.info("Sikeres Gemini kép!", "AIImage");
            return dataUrl;
        } catch (e: any) {
            if (signal?.aborted || e.message === 'ABORTED' || isNormalModeBudgetExceeded(e)) throw e;
            logger.warn(`Gemini Kép Fallback Hiba: ${e.message}`, "AIImage");
        }
    }

    // ─── A2b (2026-11-08): AUTO mód VÉGSŐ esés — Pollinations FLUX ────────
    // Korábban az 'auto' képmód kulcsos szolgáltatók (DALL-E / HF / Gemini)
    // nélkül egyszerűen elbukott, pedig a Pollinations FLUX INGYENES és
    // kulcs nélkül is működik (F1: ez az alapértelmezett képmotor). Mostantól
    // az auto lánc végén explicit FLUX-szal próbálunk a 3-szintű fallbackgel
    // (proxy → canvas → placeholder).
    if (modelId === 'auto' || settings.enableAutoFallback !== false) {
        logger.info("[A2b] Auto kép: kulcsos szolgáltatók nem elérhetők — FLUX (Pollinations) próbálkozás.", "AIImage");
        return await generateImage(prompt, aspectRatio, signal, 'flux', dims);
    }


    throw new Error("Minden képgenerálási kísérlet sikertelen. Ellenőrizd a beállításokat és az API kulcsokat.");
};

/**
 * URL -> base64 data URL konverzió Canvas módszerrel (Task 14 — 2. szint).
 *
 * A böngésző `Image` objektummal (`crossOrigin="anonymous"`) betölti a képet,
 * canvas-ra rajzolja, és `toDataURL('image/jpeg', 0.9)` segítségével base64
 * data URL-t készít. 30 másodperces timeout — a Pollinations néha lassú.
 *
 * @param imgUrl A kép URL-je (a cél szervernek támogatnia kell a CORS-t
 *               a `crossOrigin="anonymous"` attribútumhoz)
 * @returns Base64 data URL (image/jpeg, minőség 0.9)
 * @throws Error ha a betöltés sikertelen, timeout lép fel, vagy a canvas
 *         "tainted" lesz (CORS hiba miatt `toDataURL` SecurityError-t dob).
 */
const urlToBase64ViaCanvas = (imgUrl: string): Promise<string> => {
    return new Promise<string>((resolve, reject) => {
        // 30 másodperces timeout — a Pollinations néha lassú
        const timeoutMs = 30000;
        let settled = false;

        // Timeout ág — ha az Image nem tölt be időben, rejectelünk
        const timeoutId = setTimeout(() => {
            if (settled) return;
            settled = true;
            try { img.src = ''; } catch { /* ignore */ }
            reject(new Error(`A kép betöltése túllépte a ${timeoutMs / 1000} másodperces időkorlátot.`));
        }, timeoutMs);

        // Új Image példány — crossOrigin anonymous, hogy a canvas ne legyen
        // "tainted" (más szavakkal: a toDataURL SecurityError-t dobnál nélküle)
        const img = new Image();
        img.crossOrigin = 'anonymous';

        img.onload = () => {
            if (settled) return;
            settled = true;
            clearTimeout(timeoutId);
            try {
                const canvas = document.createElement('canvas');
                canvas.width = img.naturalWidth || img.width || 1024;
                canvas.height = img.naturalHeight || img.height || 1024;
                const ctx = canvas.getContext('2d');
                if (!ctx) {
                    reject(new Error('Nem sikerült canvas 2D kontextust létrehozni.'));
                    return;
                }
                ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                // JPEG minőség 0.9 — jó egyensúly méret és minőség között
                const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
                // A `data:,` üres canvas-t jelent — valószínűleg tainted volt
                if (!dataUrl || dataUrl === 'data:,' || dataUrl.length < 50) {
                    reject(new Error('A canvas üres képet generált (lehetséges CORS vagy betöltési hiba).'));
                    return;
                }
                resolve(dataUrl);
            } catch (e: any) {
                // SecurityError: a canvas tainted (CORS hiba a kép betöltésekor)
                reject(new Error(`Canvas konverzió hiba: ${e?.message || e}`));
            }
        };

        img.onerror = () => {
            if (settled) return;
            settled = true;
            clearTimeout(timeoutId);
            reject(new Error('A kép betöltése sikertelen (CORS vagy hálózati hiba).'));
        };

        // A src beállítása elindítja a betöltést
        img.src = imgUrl;
    });
};

/**
 * Placeholder kép generálása SVG/data URL formátumban (Task 14 — 3. szint).
 *
 * "Story Alive AI — Kép generálása sikertelen" feliratú placeholder-t generál
 * a megadott méretekkel, a prompt rövidített verziójával. Elsődlegesen canvas-
 * alapú JPEG; ha a canvas nem elérhető (pl. nem böngésző környezet), akkor
 * egy minimális SVG data URL-t ad vissza.
 *
 * @param text A prompt (rövidítve megjelenik a képen)
 * @param width A kép szélessége pixelben (alapértelmezett: 1024)
 * @param height A kép magassága pixelben (alapértelmezett: 1024)
 * @returns Base64 data URL (image/jpeg, vagy végső esetben image/svg+xml)
 */
export const generatePlaceholderImage = (text: string, width: number = 1024, height: number = 1024): string => {
    try {
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(64, Math.round(width));
        canvas.height = Math.max(64, Math.round(height));
        const ctx = canvas.getContext('2d');
        if (ctx) {
            const cw = canvas.width;
            const ch = canvas.height;
            const cx = cw / 2;
            const cy = ch / 2;
            // Sötét háttér
            ctx.fillStyle = '#1e1e1e';
            ctx.fillRect(0, 0, cw, ch);
            // Cím — arányos méretezés a kép szélességéhez
            ctx.fillStyle = '#4f46e5';
            ctx.font = `bold ${Math.round(cw / 24)}px sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText("Story Alive AI", cx, cy - ch * 0.12);
            // Alcím
            ctx.fillStyle = '#ffffff';
            ctx.font = `${Math.round(cw / 36)}px sans-serif`;
            ctx.fillText("Kép generálása sikertelen...", cx, cy);
            // Prompt rövidítve
            ctx.font = `italic ${Math.round(cw / 48)}px sans-serif`;
            ctx.fillStyle = '#888888';
            const shortText = text.length > 60 ? text.substring(0, 60) + "..." : text;
            ctx.fillText(shortText, cx, cy + ch * 0.12);
            return canvas.toDataURL('image/jpeg', 0.6);
        }
    } catch {
        // Ha a canvas nem elérhető vagy hibát dob, SVG fallback
    }
    // Végső fallback: SVG data URL (mindig működik, akár SSR-ben is)
    const w = Math.max(64, Math.round(width));
    const h = Math.max(64, Math.round(height));
    const titleSize = Math.round(w / 24);
    const subSize = Math.round(w / 36);
    const shortText = (text || '').substring(0, 60);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">`
        + `<rect width="${w}" height="${h}" fill="#1e1e1e"/>`
        + `<text x="50%" y="40%" text-anchor="middle" dominant-baseline="middle" fill="#4f46e5" font-family="sans-serif" font-size="${titleSize}" font-weight="bold">Story Alive AI</text>`
        + `<text x="50%" y="55%" text-anchor="middle" dominant-baseline="middle" fill="#ffffff" font-family="sans-serif" font-size="${subSize}">Kép generálása sikertelen</text>`
        + `<text x="50%" y="70%" text-anchor="middle" dominant-baseline="middle" fill="#888888" font-family="sans-serif" font-size="${subSize}" font-style="italic">${shortText.replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' }[c] || c))}</text>`
        + `</svg>`;
    try {
        return `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svg)))}`;
    } catch {
        // Ha btoa sem elérhető (nem böngésző), URI-kódolt SVG-t adunk vissza
        return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
    }
};

