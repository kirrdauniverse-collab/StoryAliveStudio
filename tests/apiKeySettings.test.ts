import { describe, expect, test } from 'bun:test';

// Egyszerű localStorage-stub a kulcsmentés/törlés tesztjéhez.
const store = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
  setItem: (k: string, v: string) => { store.set(k, String(v)); },
  removeItem: (k: string) => { store.delete(k); },
};

import { saveApiKey, deleteApiKey, getRawApiKey } from '../services/ai/aiBase';

describe('API kulcs megadás a Beállításokban (2026-12-15)', () => {
  test('mentett kulcs visszaolvasható, törlés után nincs meg', () => {
    saveApiKey('mistral', '  teszt-kulcs-1234  ');
    expect(getRawApiKey('mistral')).toBe('teszt-kulcs-1234');
    deleteApiKey('mistral');
    expect(getRawApiKey('mistral')).toBeNull();
  });

  test('törlés a régi provider_settings mezőt is üríti', () => {
    store.set('provider_settings', JSON.stringify({ mistralApiKey: 'regi-kulcs', uiLanguage: 'hu' }));
    expect(getRawApiKey('mistral')).toBe('regi-kulcs');
    deleteApiKey('mistral');
    expect(getRawApiKey('mistral')).toBeNull();
    const settings = JSON.parse(store.get('provider_settings') || '{}');
    expect(settings.uiLanguage).toBe('hu');
    expect('mistralApiKey' in settings).toBe(false);
  });
});

describe('Kulcsbeadó modal rétegsorrendje (2026-12-15)', () => {
  test('a kulcsbeadó és almodalok portalban nyílnak a modellkezelő elé', async () => {
    const src = await Bun.file(new URL('../components/ModelManager.tsx', import.meta.url)).text();
    // A modellkezelő fő ablaka portal; portal nélkül a kulcsbeadó a szülő
    // stacking contextjébe zárva mögé kerül, hiába a nagy z-index.
    expect(src).toContain('{configuringProvider && createPortal((');
    expect(src).toContain('{addingCustomProvider && createPortal((');
    expect(src).toContain('{confirmBlacklist && createPortal((');
    expect(src.match(/\), document\.body\)\}/g)?.length).toBe(4);
    // Regresszió 2026-12-15: Sanyi pull után újra a modellkezelő mögött
    // látta a kulcsbeadót. A rétegsorrend ezért nem Tailwind-osztályra
    // (z-[1000000000], cache-elt CSS-ben hiányozhat), hanem inline
    // maximális z-indexre épül, ami a fő ablak z-[999999]-ét biztosan veri.
    expect(src.match(/style=\{\{ zIndex: 2147483647 \}\}/g)?.length).toBe(2);
    expect(src).toContain('style={{ zIndex: 2147483646 }}');
    expect(src).not.toContain('z-[1000000000]');
  });
});
