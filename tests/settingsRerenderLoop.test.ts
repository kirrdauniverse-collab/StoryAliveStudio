import { describe, expect, test } from 'bun:test';

// Egyszerű localStorage-stub (a logger és az aiBase is használja).
const store = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
  setItem: (k: string, v: string) => { store.set(k, String(v)); },
  removeItem: (k: string) => { store.delete(k); },
};

import { logger } from '../services/loggerService';
import { saveApiKey, getRawApiKey } from '../services/ai/aiBase';

// JAVÍTÁS (2026-12-15): Beállítások → Külső Eszközök „Too many re-renders”.
// A maskedKeyHint render közben hívta a getRawApiKey-t 14 szolgáltatóra,
// az minden olvasáskor naplózott, a logger értesítette a feliratkozott
// SettingsModule-t (setLogs), az újrarenderelt és újra naplózott. A régi
// dedup csak az utolsó üzenetet jegyezte 100 ms-ra, a 14 különböző üzenet
// körbe-körbe megkerülte.
describe('Beállítások re-render hurok (2026-12-15)', () => {
  test('váltakozó naplóüzenetek nem értesítik korlátlanul a feliratkozót', () => {
    logger.setEnabled(true);
    logger.clear();
    let notifications = 0;
    const unsubscribe = logger.subscribe(() => { notifications++; });
    const afterSubscribe = notifications;

    // 14 szolgáltató üzenete, 20 körben — mint a render-hurokban.
    const providers = ['google', 'mistral', 'openrouter', 'pollinations', 'openai', 'deepseek', 'huggingface', 'grok', 'together', 'qwen', 'glm', 'kimi', 'ernie', 'puter'];
    for (let round = 0; round < 20; round++) {
      for (const p of providers) {
        logger.info(`[AIBase] Kulcs használatban: ${p} (Forrás: localStorage, Kód: …teszt)`, 'AIBase');
      }
    }
    unsubscribe();

    // Csak az első kör 14 üzenete rögzülhet; a többi dedupolt.
    expect(notifications - afterSubscribe).toBe(providers.length);
  });

  test('getRawApiKey ismételt olvasása szolgáltatónként egyszer naplóz', () => {
    logger.setEnabled(true);
    // Egyedi utolsó 4 karakter, hogy más tesztek bejegyzéseivel ne ütközzön.
    saveApiKey('mistral', 'hurok-teszt-kulcs-9876');
    saveApiKey('deepseek', 'hurok-teszt-kulcs-5432');

    for (let i = 0; i < 50; i++) {
      expect(getRawApiKey('mistral')).toBe('hurok-teszt-kulcs-9876');
      expect(getRawApiKey('deepseek')).toBe('hurok-teszt-kulcs-5432');
    }

    const entries = logger.getLogs().filter(l => l.message.includes('Kulcs használatban'));
    expect(entries.filter(l => l.message.includes('…9876')).length).toBe(1);
    expect(entries.filter(l => l.message.includes('…5432')).length).toBe(1);
  });
});
