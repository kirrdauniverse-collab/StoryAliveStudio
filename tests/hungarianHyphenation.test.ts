// ═══════════════════════════════════════════════════════════════════
// M12 (2026-11-13): MAGYAR SZÓTAGOLÓ SZÓELVÁLASZTÓ TESZTEK
// A components/editor/hungarianHyphenation.ts algoritmusát ellenőrzi:
// AkH 12. (174–179. szabály) szerinti szótagolás, digráf/trigráf-védelem,
// kétértelmű/kettőzendő esetek kihagyása, csúszka-minimumok.
// (jsdom-globálok nem kellenek — a hyphenationPointsForWord tisztán
// string-alapú; a DOM-függő applyForcedHyphenation/normalizeWordGlueNbsp
// böngészős verifikációval ellenőrzött.)
// ═══════════════════════════════════════════════════════════════════

import { describe, test, expect } from 'bun:test';
import { hyphenationPointsForWord, hyphenationLimitsForLevel } from '../components/editor/hungarianHyphenation';

const join = (word: string, points: number[]): string => {
    let out = '';
    let prev = 0;
    for (const p of points) { out += word.slice(prev, p) + '-'; prev = p; }
    return out + word.slice(prev);
};

const hyph = (word: string, limits = { minWord: 5, minBefore: 2, minAfter: 2 }): string =>
    join(word, hyphenationPointsForWord(word, limits));

describe('M12 magyar szóelválasztó: AkH 175/a — egyetlen mássalhangzó az új szótag elejére', () => {
    test('takarás → ta-ka-rás', () => expect(hyph('takarás')).toBe('ta-ka-rás'));
    test('keretek → ke-re-tek', () => expect(hyph('keretek')).toBe('ke-re-tek'));
    test('család → csa-lád (a szókezdő cs digráf érintetlen)', () => expect(hyph('család')).toBe('csa-lád'));
});

describe('M12 magyar szóelválasztó: AkH 175/b — a határ az utolsó egység előtt', () => {
    test('alkalom → al-ka-lom', () => expect(hyph('alkalom')).toBe('al-ka-lom'));
    test('asztal → asz-tal (sz sosem válik ketté)', () => expect(hyph('asztal')).toBe('asz-tal'));
    test('pásztor → pász-tor', () => expect(hyph('pásztor')).toBe('pász-tor'));
    test('küzdelem → küz-de-lem', () => expect(hyph('küzdelem')).toBe('küz-de-lem'));
    test('Kecskemét → Kecs-ke-mét', () => expect(hyph('Kecskemét')).toBe('Kecs-ke-mét'));
    test('köznyelv → köz-nyelv (ny az új szótag elejére kerül)', () => expect(hyph('köznyelv')).toBe('köz-nyelv'));
    // Az utolsó-egység szabály gyakran a szótári hasítást adja:
    test('titokban → ti-tok-ban (összetételi határ természetesen adódik)', () => expect(hyph('titokban')).toBe('ti-tok-ban'));
    test('szabadság → sza-bad-ság', () => expect(hyph('szabadság')).toBe('sza-bad-ság'));
});

describe('M12 magyar szóelválasztó: szomszédos magánhangzók és szóvégi fürtök', () => {
    test('ideál → ide-ál (az "i-de" a minBefore=2 miatt kiesik)', () => expect(hyph('ideál')).toBe('ide-ál'));
    test('kert → kert (az 1 karakteres szóvég nem maradhat)', () => expect(hyph('kert')).toBe('kert'));
});

describe('M12 magyar szóelválasztó: AkH 177 kétértelmű/kettőzendő esetek KIHAGYÁSA', () => {
    // Két magánhangzó közötti önálló digráf: rövid (vá-szon) vagy hosszú
    // (hosz-szú, kettőzendő) — szótár nélkül nem eldönthető → NINCS pont.
    test('hosszú → nincs pont (hosz-szú kettőzendő)', () => expect(hyph('hosszú')).toBe('hosszú'));
    test('vászon → nincs pont (vá-szon vs hosz-szú kétértelmű)', () => expect(hyph('vászon')).toBe('vászon'));
    test('legyen → nincs pont (le-gyen kétértelmű)', () => expect(hyph('legyen')).toBe('legyen'));
    test('búcsú → nincs pont (bú-csú kétértelmű)', () => expect(hyph('búcsú')).toBe('búcsú'));
    // Kettőzött mássalhangzó/digráf: kettőzve írandó (koc-cintanak, hosz-szú,
    // meg-gy) — lágy kötőjellel nem ábrázolható → NINCS pont ott.
    test('rosszabb → nincs pont (ssz kettőzendő)', () => expect(hyph('rosszabb')).toBe('rosszabb'));
    test('meggyes → nincs pont (ggy kettőzendő)', () => expect(hyph('meggyes')).toBe('meggyes'));
    test('koccintanak → koccin-ta-nak (a cc pont kihagyva, a szabályos pontok maradnak)', () => expect(hyph('koccintanak')).toBe('koccin-ta-nak'));
});

describe('M12 magyar szóelválasztó: hosszú szó, digráf-védelem végig', () => {
    test('megszentségteleníthetetlenségeitekért', () => {
        expect(hyph('megszentségteleníthetetlenségeitekért'))
            .toBe('meg-szent-ség-te-le-nít-he-tet-len-sé-ge-i-te-kért');
    });
});

describe('M12 magyar szóelválasztó: mentesített szavak (explicit kötőjel, szám)', () => {
    test('adatcsomag-ként → nem bántjuk (a kötőjel már törési pont)', () => expect(hyph('adatcsomag-ként')).toBe('adatcsomag-ként'));
    test('Neo-Kyoto → nem bántjuk', () => expect(hyph('Neo-Kyoto')).toBe('Neo-Kyoto'));
    test('2026ban → számot tartalmazó szót nem választunk el', () => expect(hyph('2026ban')).toBe('2026ban'));
});

describe('M12 magyar szóelválasztó: csúszka-minimumok (hyphenationForce sávok)', () => {
    test('sávok: enyhe/közepes/erős limit-értékek', () => {
        expect(hyphenationLimitsForLevel(10)).toEqual({ minWord: 7, minBefore: 3, minAfter: 3 });
        expect(hyphenationLimitsForLevel(50)).toEqual({ minWord: 6, minBefore: 3, minAfter: 2 });
        expect(hyphenationLimitsForLevel(100)).toEqual({ minWord: 5, minBefore: 2, minAfter: 2 });
    });
    test('asztal (6 betű): enyhe sávban (minWord 7) kihagy', () => {
        expect(hyphenationPointsForWord('asztal', hyphenationLimitsForLevel(10)).length).toBe(0);
    });
    test('asztal (6 betű): közepes sávban (minWord 6) asz-tal', () => {
        expect(hyph('asztal', hyphenationLimitsForLevel(50))).toBe('asz-tal');
    });
    test('azonos (6 betű): közepes és erős sávban is azo-nos', () => {
        expect(hyph('azonos', hyphenationLimitsForLevel(50))).toBe('azo-nos');
        expect(hyph('azonos', hyphenationLimitsForLevel(100))).toBe('azo-nos');
        // 5 betűs szó: közepes sávban (minWord 6) teljesen kihagy, erősben nem
        expect(hyphenationPointsForWord('terem', hyphenationLimitsForLevel(50)).length).toBe(0);
        expect(hyph('terem', hyphenationLimitsForLevel(100))).toBe('te-rem');
    });
});
