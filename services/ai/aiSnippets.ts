// --- AI SNIPPETS ---
const BASE_IMPORT = `import { GoogleGenAI } from "@google/genai";\nconst ai = new GoogleGenAI({ apiKey: process.env.API_KEY });`;

export const getTextGenSnippet = (modelName: string, contentLanguage: string = 'Hungarian') => {
  return `${BASE_IMPORT}

// Modell: '${modelName}'
// SDK megjegyzés: A 'models/' előtag NEM szükséges a névben.

const response = await ai.models.generateContent({
  model: '${modelName}',
  contents: 'Write a short essay about the future of artificial intelligence. Write the essay in the application's selected content language.',
  config: {
    temperature: 0.7, // Kreativitás (0.0 - 2.0)
    topK: 40,
    topP: 0.95,
  }
});
console.log(response.text);`;
};

export const getCodeGenSnippet = (modelName: string, isThinking: boolean, contentLanguage: string = 'Hungarian') => {
  if (isThinking) {
    return `${BASE_IMPORT}

// Modell: '${modelName}' (Thinking/Reasoning mód)
// SDK megjegyzés: A 'models/' előtag NEM szükséges.

const response = await ai.models.generateContent({
  model: '${modelName}',
  contents: 'Write a Python script that analyzes and visualizes financial market data.',
  config: {
    // Kódoláshoz kritikus: Thinking budget beállítása
    thinkingConfig: {
      thinkingBudget: 2048 // Tokenek száma a logikai levezetéshez
    },
    maxOutputTokens: 8192 // Elegendő hely a kódnak
  }
});
console.log(response.text);`;
  }
  return `${BASE_IMPORT}

// Modell: '${modelName}'
// SDK megjegyzés: A 'models/' előtag NEM szükséges.

const response = await ai.models.generateContent({
  model: '${modelName}',
  contents: 'Write a React component that displays a countdown timer.',
  config: {
    temperature: 0.2, // Kódnál alacsonyabb hőmérséklet javasolt a pontosságért
  }
});
console.log(response.text);`;
};

export const getImageGenSnippet = (modelName: string, isImagen: boolean, contentLanguage: string = 'Hungarian') => {
  if (isImagen) {
    return `${BASE_IMPORT}

// Modell: '${modelName}' (Imagen széria)
// Funkció: generateImages (NEM generateContent!)
// SDK megjegyzés: A 'models/' előtag NEM szükséges.

const response = await ai.models.generateImages({
  model: '${modelName}',
  prompt: 'A futuristic city skyline with neon lights, rendered in an oil-painting style.',
  config: {
    numberOfImages: 1,
    aspectRatio: '16:9',
    outputMimeType: 'image/jpeg'
  }
});
// A válasz base64 kódolt képet tartalmaz
const base64Image = response.generatedImages[0].image.imageBytes;
console.log('Kép legenerálva, méret:', base64Image.length);`;
  }
  return `${BASE_IMPORT}

// Modell: '${modelName}'
// Funkció: generateContent (Image configgal)
// SDK megjegyzés: A 'models/' előtag NEM szükséges.

const response = await ai.models.generateContent({
  model: '${modelName}',
  contents: { parts: [{ text: 'Create an illustration of a cat wearing a space suit.' }] },
  config: {
    // Gemini specifikus kép konfiguráció
    imageConfig: {
      aspectRatio: '1:1',
      imageSize: '1024x1024'
    }
  }
});
// Kép kinyerése a válaszból
// Figyelem: A válasz szerkezete eltérhet az Imagentől!
console.log(response);`;
};

export const getVideoGenSnippet = (modelName: string, contentLanguage: string = 'Hungarian') => {
  return `${BASE_IMPORT}

// Modell: '${modelName}' (Veo széria)
// Funkció: generateVideos
// SDK megjegyzés: A 'models/' előtag NEM szükséges.
// Fontos: Ez egy aszinkron, hosszan futó folyamat (Polling szükséges).

// 1. Generálás indítása
let operation = await ai.models.generateVideos({
  model: '${modelName}',
  prompt: 'A cinematic drone shot of a waterfall at sunset, with detailed natural scenery.',
  config: {
    numberOfVideos: 1,
    resolution: '720p', // Jelenleg 720p vagy 1080p támogatott
    aspectRatio: '16:9'
  }
});
console.log('Generálás elindítva, várakozás...');

// 2. Várakozás (Polling loop)
while (!operation.done) {
  // 5 másodperces szünetek a lekérdezések között
  await new Promise(resolve => setTimeout(resolve, 5000));
  // Státusz frissítése
  operation = await ai.operations.getVideosOperation({operation});
  console.log('Státusz ellenőrzése...');
}

// 3. Eredmény lekérése
// A videó URI egy rövid ideig érvényes letöltő link
const videoUri = operation.response?.generatedVideos?.[0]?.video?.uri;
console.log('Videó elérhető itt:', videoUri);`;
};

export const getAudioGenSnippet = (modelName: string, contentLanguage: string = 'Hungarian') => {
  return `${BASE_IMPORT}

// Modell: '${modelName}'
// Funkció: generateContent (Speech Configgal)
// SDK megjegyzés: A 'models/' előtag NEM szükséges.

const response = await ai.models.generateContent({
  model: '${modelName}',
  contents: { parts: [{ text: 'Generate spoken audio for this sentence in ${contentLanguage}: Hello! This is synthesized speech from the Google Gemini model.' }] },
  config: {
    // Fontos: Meg kell adni, hogy AUDIO legyen a válasz módja
    responseModalities: ['AUDIO'], speechConfig: {
        voiceConfig: {
          // Választható hangok: 'Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr'
          prebuiltVoiceConfig: { voiceName: 'Kore' },
        },
    },
  },
});
// A válasz base64 kódolt PCM audio adatot tartalmaz
const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
console.log('Hangadat hossza:', base64Audio?.length);`;
};
