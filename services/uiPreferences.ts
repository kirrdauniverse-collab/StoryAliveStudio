/**
 * services/uiPreferences.ts
 *
 * 4. javítási kör (5. rész): egységes UI-megjelenés beállítások.
 *
 * MIÉRT: a világos/sötét mód és a színtémák már léteztek, de a felhasználó
 * nem tudta állítani az UI betűméretét és a rácsok/listák sűrűségét, és ezek
 * nem voltak következetesen tárolva. Ez a modul egyetlen helyen kezeli:
 *   - fontSize : 'small' | 'normal' | 'large'
 *   - density  : 'comfortable' | 'compact'
 *
 * A beállítások localStorage-ban tárolódnak (`storyalive_ui_preferences`),
 * és a `<html>` gyökérre `data-ui-font` / `data-ui-density` attribútumként
 * kerülnek, amelyekre az index.css reagál (betűméret-skála, térköz-skála).
 *
 * A modul szándékosan nem importál Reactet és nem függ a DOM-tól a
 * betöltés/mentés során — így egyszerűen tesztelhető.
 */

export type UiFontSize = 'small' | 'normal' | 'large';
export type UiDensity = 'comfortable' | 'compact';

export interface UiPreferences {
    fontSize: UiFontSize;
    density: UiDensity;
}

export const UI_PREFERENCES_STORAGE_KEY = 'storyalive_ui_preferences';

export const DEFAULT_UI_PREFERENCES: UiPreferences = {
    fontSize: 'normal',
    density: 'comfortable'
};

const FONT_SIZES: readonly UiFontSize[] = ['small', 'normal', 'large'];
const DENSITIES: readonly UiDensity[] = ['comfortable', 'compact'];

/** A betűméret-skála pixelben (a <html> gyökér font-size-a). */
export const UI_FONT_SIZE_PX: Record<UiFontSize, number> = {
    small: 14,
    normal: 16,
    large: 18
};

/** Bármilyen (részleges / hibás) bemenetből érvényes beállítást készít. */
export const normalizeUiPreferences = (input?: Partial<UiPreferences> | null): UiPreferences => {
    const fontSize = input?.fontSize;
    const density = input?.density;
    return {
        fontSize: FONT_SIZES.includes(fontSize as UiFontSize) ? (fontSize as UiFontSize) : DEFAULT_UI_PREFERENCES.fontSize,
        density: DENSITIES.includes(density as UiDensity) ? (density as UiDensity) : DEFAULT_UI_PREFERENCES.density
    };
};

/** A localStorage-ból betöltött (vagy alapértelmezett) beállítások. */
export const loadUiPreferences = (): UiPreferences => {
    try {
        const raw = localStorage.getItem(UI_PREFERENCES_STORAGE_KEY);
        if (!raw) return { ...DEFAULT_UI_PREFERENCES };
        const parsed = JSON.parse(raw) as Partial<UiPreferences>;
        return normalizeUiPreferences(parsed);
    } catch {
        return { ...DEFAULT_UI_PREFERENCES };
    }
};

/** A beállítások mentése localStorage-ba (normalizálva). */
export const saveUiPreferences = (prefs: Partial<UiPreferences>): UiPreferences => {
    const normalized = normalizeUiPreferences(prefs);
    try {
        localStorage.setItem(UI_PREFERENCES_STORAGE_KEY, JSON.stringify(normalized));
    } catch {
        // A localStorage tiltható (privát mód) — a felület ettől még működik.
    }
    return normalized;
};

/** A DOM-attribútumok, amelyeket a CSS használ. */
export const uiPreferencesToDataAttributes = (prefs: Partial<UiPreferences>): Record<string, string> => {
    const normalized = normalizeUiPreferences(prefs);
    return {
        'data-ui-font': normalized.fontSize,
        'data-ui-density': normalized.density
    };
};

/**
 * A beállítások alkalmazása a <html> gyökérre. Böngészőn kívül (teszt/SSR)
 * biztonságosan no-op.
 */
export const applyUiPreferences = (prefs: Partial<UiPreferences>): UiPreferences => {
    const normalized = normalizeUiPreferences(prefs);
    if (typeof document === 'undefined' || !document?.documentElement) {
        return normalized;
    }
    const root = document.documentElement;
    root.dataset.uiFont = normalized.fontSize;
    root.dataset.uiDensity = normalized.density;
    root.style.setProperty('--ui-font-size', `${UI_FONT_SIZE_PX[normalized.fontSize]}px`);
    return normalized;
};
