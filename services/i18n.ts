/**
 * services/i18n.ts — az i18n rendszer magja (moduláris verzió)
 *
 * Ez a fájl a nyelvi csomagokat külön fájlokból tölti be, így:
 *  - Könnyen hozzáadhatsz új nyelveket (csak hozz létre egy új .ts fájlt a services/i18n/ mappában)
 *  - A SettingsModule UI-ban csak azokat a nyelveket lehet kiválasztani, amikhez van szótár
 *  - A fordítások nem terhelik a fő i18n.ts fájlt
 *
 * Új nyelv hozzáadása:
 *  1. Hozz létre egy új fájlt: services/i18n/<nyelvkód>.ts (pl. es.ts a spanyolhoz)
 *  2. Másold a hu.ts tartalmát és fordítsd le a szövegeket
 *  3. Regisztráld a nyelvet az alábbi LANGUAGES tömbben
 *  4. A SettingsModule UI automatikusan megjeleníti az új nyelvet a választóban
 */

import type { LanguageInfo } from './i18n/types';
import { hu } from './i18n/hu';
import { en } from './i18n/en';
import { de } from './i18n/de';
import { fr } from './i18n/fr';

/**
 * Az összes elérhető nyelv listája.
 * Új nyelv hozzáadásakor ide kell tenni egy új bejegyzést.
 * A SettingsModule UI ezt a listát használja a nyelvválasztó feltöltésére.
 */
export const LANGUAGES: LanguageInfo[] = [
    {
        code: 'hu',
        nativeName: 'Magyar',
        englishName: 'Hungarian',
        flag: '🇭🇺',
        translations: hu,
    },
    {
        code: 'en',
        nativeName: 'English',
        englishName: 'English',
        flag: '🇬🇧',
        translations: en,
    },
    {
        code: 'de',
        nativeName: 'Deutsch',
        englishName: 'German',
        flag: '🇩🇪',
        translations: de,
    },
    {
        code: 'fr',
        nativeName: 'Français',
        englishName: 'French',
        flag: '🇫🇷',
        translations: fr,
    },
];

/**
 * A nyelvkódok típusa — a TypeScript számára, hogy típusbiztos legyen.
 * Új nyelv hozzáadásakor ezt is bővíteni kell.
 */
export type Language = 'hu' | 'en' | 'de' | 'fr';

/** Az alapértelmezett nyelv (ha nincs mentett beállítás, vagy ismeretlen nyelv jön). */
export const DEFAULT_LANGUAGE: Language = 'hu';

let currentLanguage: Language = DEFAULT_LANGUAGE;

/**
 * Az összes elérhető nyelv kódjainak lekérdezése.
 * A SettingsModule ezt használja a nyelvválasztó feltöltéséhez.
 */
export function getAvailableLanguages(): LanguageInfo[] {
    return LANGUAGES;
}

/**
 * Egy adott nyelvkódhoz tartozó LanguageInfo lekérdezése.
 * @param code A nyelv kódja (pl. 'hu', 'en', 'de', 'fr')
 * @returns A LanguageInfo, vagy undefined ha a nyelv nem elérhető
 */
export function getLanguageInfo(code: string): LanguageInfo | undefined {
    return LANGUAGES.find(lang => lang.code === code);
}

/**
 * Ellenőrzi, hogy egy nyelvkód elérhető-e (van hozzá szótár).
 * @param code A nyelv kódja
 * @returns true ha a nyelv elérhető
 */
export function isLanguageAvailable(code: string): boolean {
    return LANGUAGES.some(lang => lang.code === code);
}

/**
 * Beállítja az aktuális nyelvet.
 * Ha a megadott nyelv nem elérhető, az alapértelmezett nyelvre vált.
 *
 * @param lang A nyelv kódja (pl. 'hu', 'en', 'de', 'fr')
 */
export function setLanguage(lang: string): void {
    if (isLanguageAvailable(lang)) {
        currentLanguage = lang as Language;
    } else {
        currentLanguage = DEFAULT_LANGUAGE;
    }
}

/**
 * Visszaadja az aktuális nyelvet.
 */
export function getCurrentLang(): Language {
    return currentLanguage;
}

/**
 * Lefordít egy kulcsot az aktuális nyelvre.
 *
 * A fordítás sorrendje:
 *  1. Az aktuális nyelv szótárában keresi a kulcsot
 *  2. Ha nem találja, az alapértelmezett nyelvben (hu) keresi
 *  3. Ha ott sincs, visszaadja magát a kulcsot (debug célra)
 *
 * @param key A fordítási kulcs, pl. 'nav.editor'
 * @returns A lefordított szöveg
 */
export function t(key: string): string {
    // 1. Aktuális nyelv
    const langInfo = getLanguageInfo(currentLanguage);
    if (langInfo && langInfo.translations[key]) {
        return langInfo.translations[key];
    }
    // 2. Alapértelmezett nyelv (magyar)
    const defaultLangInfo = getLanguageInfo(DEFAULT_LANGUAGE);
    if (defaultLangInfo && defaultLangInfo.translations[key]) {
        return defaultLangInfo.translations[key];
    }
    // 3. Ha sehol sincs, visszaadjuk a kulcsot
    return key;
}

/**
 * React hook a fordítások használatához.
 *
 * Használat:
 *   const t = useTranslation();
 *   <button>{t('nav.editor')}</button>
 *
 * Megjegyzés: Ez a hook nem okoz re-render-t nyelvváltáskor.
 * A nyelvváltás az App.tsx-ben egy state frissítéssel történik,
 * ami automatikusan re-render-eli az egész app-ot.
 */
export function useTranslation(): (key: string) => string {
    return t;
}
