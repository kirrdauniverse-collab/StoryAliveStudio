/**
 * services/i18n/types.ts
 *
 * Közös típusdefiníciók az i18n rendszerhez.
 * Minden nyelvi csomag (hu.ts, en.ts, de.ts, fr.ts) ezt a típust használja.
 */

/**
 * Egy fordítási szótár — kulcs (pl. 'nav.editor') és a hozzá tartozó lefordított szöveg.
 */
export type TranslationDictionary = Record<string, string>;

/**
 * Egy nyelv metaadatai — a beállítások modulban a nyelvválasztó használja.
 */
export interface LanguageInfo {
    /** A nyelv kódja, pl. 'hu', 'en', 'de', 'fr' */
    code: string;
    /** A nyelv neve saját nyelvén, pl. 'Magyar', 'English', 'Deutsch', 'Français' */
    nativeName: string;
    /** A nyelv angol neve, pl. 'Hungarian', 'English', 'German', 'French' */
    englishName: string;
    /** A nyelv zászlaja — emoji formátumban */
    flag: string;
    /** Maga a szótár */
    translations: TranslationDictionary;
}
