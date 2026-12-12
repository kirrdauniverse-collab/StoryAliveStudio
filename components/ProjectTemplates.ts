import { BookConfiguration, PublicationType } from '../types';

export interface ProjectTemplate {
    id: PublicationType;
    name: string;
    description: string;
    /** Kategória a sablonválasztó UI-ban */
    category: 'book' | 'calendar' | 'newspaper' | 'screenplay' | 'web' | 'document' | 'special';
    /** Emoji ikon a sablonválasztóban */
    icon: string;
    /** Hosszabb leírás, ami elmagyarázza a sablon funkcióit */
    details?: string;
    config: Partial<BookConfiguration>;
}

export const PROJECT_TEMPLATES: ProjectTemplate[] = [
    // ═══════════════════════════════════════════════════════════════════════
    // KÖNYVEK
    // ═══════════════════════════════════════════════════════════════════════
    {
        id: 'BOOK',
        name: 'Klasszikus Könyv',
        description: 'Alapértelmezett regény formátum A/5 méretben, tükörmargókkal.',
        category: 'book',
        icon: '📚',
        details: 'Hagyományos regény formátum: A/5 méret, Times New Roman 12pt, 1.15 sorköz, 20mm margók, tükörmargózás 8mm kötési margóval, 3mm kifutó. Segédvonalak és oldalszámok bekapcsolva, szóelválasztás kikapcsolva. Éjjeli műszak (meleg színek) bekapcsolva az olvasási kényelem érdekében. K1 könyv-csomag: minden fejezet új oldalon kezdődik (fejezetújrakezdés), és a fejezet nyitó bekezdése díszítő initiáléval (nagy kezdőbetű) indul — mindkettő kapcsolható a Beállítások → Elrendezés fülön.',
        config: {
            publicationType: 'BOOK',
            format: 'softcover',
            size: 'a5',
            fontFamily: 'Times New Roman',
            fontSize: 12,
            marginTopMm: 20,
            marginBottomMm: 20,
            marginLeftMm: 20,
            marginRightMm: 20,
            gutterMm: 8,
            bleedMm: 3,
            coverBleedMm: 3,
            mirrorMargins: true,
            showGuides: true,
            lineSpacing: 1.15,
            hyphenation: false,
            smartBreaks: true,
            showPageNumbers: true,
            pageNumberStyle: 'arabic',
            indentFirstLine: false,
            chapterNewPage: true,
            dropCaps: true,
            blankFirstPage: false,
            paperColor: '#ffffff',
            nightShift: true,
        }
    },
    {
        id: 'POETRY',
        name: 'Verseskötet',
        description: 'Közpézett, szellős elrendezés verseknek, oldalközi címekkel.',
        category: 'book',
        icon: '✒️',
        details: 'Verseskötet formátum: A/5 méret, Garamond serif 11pt, 1.4 sorköz (szellős), 25mm margók. Középre zárt szöveg, oldalszámok a lap alján, vékony vonallal elválasztva. Minden vers új oldalon kezdődik (pageBreakStrictness: 100).',
        config: {
            publicationType: 'POETRY',
            format: 'hardcover',
            size: 'a5',
            fontFamily: 'Garamond, serif',
            fontSize: 11,
            lineSpacing: 1.4,
            marginsMm: 25,
            marginTopMm: 25,
            marginBottomMm: 25,
            marginLeftMm: 30,
            marginRightMm: 30,
            mirrorMargins: true,
            showGuides: false,
            showPageNumbers: true,
            pageNumberStyle: 'roman',
            pageBreakStrictness: 100,
            paperColor: '#fffef7',
            nightShift: false,
        }
    },
    {
        id: 'RECIPE',
        name: 'Receptkönyv',
        description: 'Recepteknek optimalizált elrendezés, hozzávaló listákkal és lépésekkel.',
        category: 'book',
        icon: '🍳',
        details: 'Receptkönyv formátum: A/4 méret (nagyobb konyhai használathoz), Arial 12pt, 1.2 sorköz, 18mm margók. Kéthasábos elrendezés (hozzávalók bal, leírás jobb), fejléc a recept nevével, oldalszámok. Helyettesítő sablon a recept strukturálásához.',
        config: {
            publicationType: 'RECIPE',
            format: 'hardcover',
            size: 'a4',
            fontFamily: 'Arial, sans-serif',
            fontSize: 12,
            lineSpacing: 1.2,
            marginsMm: 18,
            columns: 2,
            columnGapMm: 8,
            showGuides: true,
            showPageNumbers: true,
            pageNumberStyle: 'arabic',
            pageBreakStrictness: 80,
            paperColor: '#fffef0',
            nightShift: false,
        }
    },

    // ═══════════════════════════════════════════════════════════════════════
    // NAPTÁRAK — többféle elrendezés
    // ═══════════════════════════════════════════════════════════════════════
    {
        id: 'CALENDAR_PORTRAIT',
        name: 'Naptár — Klasszikus Álló',
        description: 'Havi naptár táblázatos elrendezésben, névnapokkal és jeles napokkal.',
        category: 'calendar',
        icon: '📅',
        details: 'Klasszikus álló A/4 naptár: 12 hónap, mindegyik egy oldalon. Heti rács 7 nap + hét szám oszlop, magyar névnapok, magyar ünnepek és jeles napok (március 15., augusztus 20., október 23., stb.), hétvége kiemelve. Akcentusszín: indigó. Hétfőre kezdődik a hét.',
        config: {
            publicationType: 'CALENDAR_PORTRAIT',
            format: 'calendar',
            size: 'a4',
            calendarPages: 12,
            calendarYear: new Date().getFullYear() + 1,
            calendarLayout: 'classic',
            calendarWeekStart: 1,
            includeNameDays: true,
            includeEvents: true,
            calendarShowWeekNumbers: true,
            calendarShowHolidays: true,
            calendarShowMoonPhases: false,
            calendarAccentColor: '#4f46e5',
            calendarWeekendColor: '#e11d48',
            marginsMm: 10,
            showPageNumbers: false,
        }
    },
    {
        id: 'CALENDAR_LANDSCAPE',
        name: 'Naptár — Modern Fekvő',
        description: 'Fekvő A/4-es havi naptár, nagy cellákkal, fotó-barát elrendezés.',
        category: 'calendar',
        icon: '🗓️',
        details: 'Modern fekvő A/4 naptár: 12 hónap, mindegyik egy oldalon. Nagyobb cellák (könnyebb írás), magyar névnapok, ünnepek és jeles napok, hét számok. Modern minimalista stílus: vékony vonalak, sok fehér tér, akcentusszín: türkiz. Hétfőre kezdődik a hét.',
        config: {
            publicationType: 'CALENDAR_LANDSCAPE',
            format: 'calendar',
            size: 'custom',
            customWidthMm: 297,
            customHeightMm: 210,
            calendarPages: 12,
            calendarYear: new Date().getFullYear() + 1,
            calendarLayout: 'modern',
            calendarWeekStart: 1,
            includeNameDays: true,
            includeEvents: true,
            calendarShowWeekNumbers: true,
            calendarShowHolidays: true,
            calendarShowMoonPhases: false,
            calendarAccentColor: '#0d9488',
            calendarWeekendColor: '#dc2626',
            marginsMm: 12,
            showPageNumbers: false,
        }
    },
    {
        id: 'CALENDAR_SQUARE',
        name: 'Naptár — Négyzetes Fotós',
        description: 'Négyzetes naptár képeknek — hónap képe fent, naptár rács lent.',
        category: 'calendar',
        icon: '🖼️',
        details: 'Négyzetes (210x210mm) fotós naptár: 12 hónap. Az oldal felső 60%-ában nagy képterület (a felhasználó saját fotóval helyettesítheti), alsó 40%-ában a naptár rács. Magyar névnapok és ünnepek. Hét számok bekapcsolva. Akcentusszín: rózsaszín. Holdfázisok kikapcsolva (de bekapcsolható).',
        config: {
            publicationType: 'CALENDAR_SQUARE',
            format: 'calendar',
            size: 'calendar_sq',
            calendarPages: 12,
            calendarYear: new Date().getFullYear() + 1,
            calendarLayout: 'photo',
            calendarWeekStart: 1,
            includeNameDays: true,
            includeEvents: true,
            calendarShowWeekNumbers: true,
            calendarShowHolidays: true,
            calendarShowMoonPhases: false,
            calendarAccentColor: '#ec4899',
            calendarWeekendColor: '#dc2626',
            marginsMm: 8,
            showPageNumbers: false,
        }
    },
    {
        id: 'CALENDAR_DESK',
        name: 'Asztali Naptár (Heti)',
        description: 'Heti bontású asztali naptár — egy oldal = egy hét, nagy íróterülettel.',
        category: 'calendar',
        icon: '🗒️',
        details: 'Asztali naptár heti bontásban: 52 hét, mindegyik egy oldalon. Minden oldalon 7 nagy cella (egy-egy napra), a hét szám és dátum fejléccel. Magyar névnapok, ünnepek. Nagy íróterület a találkozók feljegyzéséhez. Álló A/4, akcentusszín: narancssárga.',
        config: {
            publicationType: 'CALENDAR_DESK',
            format: 'calendar',
            size: 'a4',
            calendarPages: 12,
            calendarYear: new Date().getFullYear() + 1,
            calendarLayout: 'minimal',
            calendarWeekStart: 1,
            includeNameDays: true,
            includeEvents: false,
            calendarShowWeekNumbers: true,
            calendarShowHolidays: true,
            calendarAccentColor: '#ea580c',
            calendarWeekendColor: '#dc2626',
            marginsMm: 8,
            showPageNumbers: true,
            pageNumberStyle: 'arabic',
        }
    },
    {
        id: 'CALENDAR_WALL',
        name: 'Fali Naptár (Éves)',
        description: 'Éves áttekintő naptár — mind a 12 hónap egy oldalon.',
        category: 'calendar',
        icon: '📆',
        details: 'Éves fali naptár: mind a 12 hónap egyetlen A/3 oldalon, 3x4 rácsban. Kompakt elrendezés, csak a dátumok és a jeles napok (ünnepnapok piros kiemeléssel). Magyar névnapok nem jelennek meg (túl sok lenne), csak az ünnepek. Akcentusszín: sötétkék.',
        config: {
            publicationType: 'CALENDAR_WALL',
            format: 'calendar',
            size: 'a3',
            calendarPages: 1,
            calendarYear: new Date().getFullYear() + 1,
            calendarLayout: 'minimal',
            calendarWeekStart: 1,
            includeNameDays: false,
            includeEvents: true,
            calendarShowWeekNumbers: false,
            calendarShowHolidays: true,
            calendarAccentColor: '#1e3a8a',
            calendarWeekendColor: '#dc2626',
            marginsMm: 8,
            showPageNumbers: false,
        }
    },
    {
        id: 'CALENDAR_PLANNER',
        name: 'Tervező Naptár (Művészeti)',
        description: 'Művészien díszített naptár — gótikus betűk, keretek, dekoráció.',
        category: 'calendar',
        icon: '✨',
        details: 'Művészien díszített naptár: 12 hónap, mindegyik egy oldalon. Gótikus/meditációs stílusú tipográfia, dekoratív keretek, akcentusszín: bordó. Magyar névnapok és ünnepek. Hét számok. Holdfázisok bekapcsolva (kísérleti). Éjszakai mód (sepia) bekapcsolva.',
        config: {
            publicationType: 'CALENDAR_PLANNER',
            format: 'calendar',
            size: 'a4',
            calendarPages: 12,
            calendarYear: new Date().getFullYear() + 1,
            calendarLayout: 'artistic',
            calendarWeekStart: 1,
            includeNameDays: true,
            includeEvents: true,
            calendarShowWeekNumbers: true,
            calendarShowHolidays: true,
            calendarShowMoonPhases: true,
            calendarAccentColor: '#9d174d',
            calendarWeekendColor: '#b91c1c',
            marginsMm: 12,
            showPageNumbers: false,
            nightShift: true,
        }
    },

    // ═══════════════════════════════════════════════════════════════════════
    // ÚJSÁGOK / MAGAZINOK — többféle elrendezés
    // ═══════════════════════════════════════════════════════════════════════
    {
        id: 'NEWSPAPER',
        name: 'Újság — Mozaik Elrendezés',
        description: 'Magazin-stílusú mozaik elrendezés: eltérő méretű cikkblokkok, keretek és háttérszínek.',
        category: 'newspaper',
        icon: '📰',
        details: 'Klasszikus magazin mozaik elrendezés: A/3 méret, 3 hasáb, eltérő méretű cikkblokkok (1-3 hasáb szélesek). Minden cikknek saját színe, kerete, "kicker" felirata (pl. "Belföld", "Tech", "Sport"). Címlapon nagy főcikk, alatta kisebb cikkek. Fejléc: "MAI HÍRLAP", lábléc: oldalszám.',
        config: {
            publicationType: 'NEWSPAPER',
            newspaperLayout: 'mosaic',
            size: 'a3',
            marginsMm: 10,
            hyphenation: true,
            fontSize: 10,
            fontFamily: 'Times New Roman',
            headerText: 'MAI HÍRLAP',
            footerText: '[OLDALSZÁM]',
            smartBreaks: true,
            pageBreakStrictness: 40,
            newspaperArticleCount: 6,
            newspaperImageCount: 3,
            newspaperAccentColor: '#1e40af',
        }
    },
    {
        id: 'NEWSPAPER_CLASSIC',
        name: 'Újság — Klasszikus (Szalagcím)',
        description: 'Hagyományos újság szalagcímmel, hasábos szöveggel, keresztrejtvény-helylyel.',
        category: 'newspaper',
        icon: '🗞️',
        details: 'Hagyományos napilap stílus: A/3 méret, 4 hasáb, klasszikus serif tipográfia. Felső szalagcím nagy betűkkel (mantissa felett dátum és ár). 4 hasábos cikkek, szalagcím, aláhúzások. Hagyományos fekete-fehér megjelenés, akcentusszín: fekete. Oldalszám az alsó sarokban.',
        config: {
            publicationType: 'NEWSPAPER_CLASSIC',
            newspaperLayout: 'classic',
            size: 'a3',
            marginsMm: 12,
            hyphenation: true,
            fontSize: 9,
            fontFamily: 'Times New Roman',
            headerText: 'NAPILAP',
            footerText: '[OLDALSZÁM]',
            smartBreaks: true,
            pageBreakStrictness: 60,
            newspaperArticleCount: 5,
            newspaperImageCount: 2,
            newspaperAccentColor: '#000000',
        }
    },
    {
        id: 'NEWSPAPER_MAGAZINE',
        name: 'Magazin (Fénykép-dús)',
        description: 'Modern magazin elrendezés nagy fotókkal, képek a szöveg mögött.',
        category: 'newspaper',
        icon: '📸',
        details: 'Modern magazin stílus: A/4 méret, 2 hasáb, nagy fotókkal. Képek a cikkek mögött (vízjelként, 10% átlátszósággal). Modern sans-serif tipográfia (Inter). Akcentusszín: türkiz. Cikkek között vékony elválasztó vonalak. Oldalszám kerekített dobozban.',
        config: {
            publicationType: 'NEWSPAPER_MAGAZINE',
            newspaperLayout: 'magazine',
            size: 'a4',
            marginsMm: 15,
            hyphenation: false,
            fontSize: 11,
            fontFamily: 'Inter, sans-serif',
            headerText: 'MAGAZIN',
            footerText: '[OLDALSZÁM]',
            smartBreaks: true,
            pageBreakStrictness: 50,
            newspaperArticleCount: 4,
            newspaperImageCount: 5,
            newspaperAccentColor: '#0d9488',
        }
    },
    {
        id: 'NEWSPAPER_TABLOID',
        name: 'Tabloid (Szenzációs)',
        description: 'Tabloid stílusú újság — nagy szalagcím, szenzációs fotók, vörös kiemelések.',
        category: 'newspaper',
        icon: '🚨',
        details: 'Tabloid újság stílus: A/3 méret, 3 hasáb, hatalmas szalagcím (48pt-os félkövér). Vörös kiemelőszínek a szenzációs cikkekhez. Cikkek idézetekkel ("SOKK!"). Címoldalon nagy fotó. Akcentusszín: vörös. Sans-serif tipográfia (Arial Black).',
        config: {
            publicationType: 'NEWSPAPER_TABLOID',
            newspaperLayout: 'tabloid',
            size: 'a3',
            marginsMm: 10,
            hyphenation: true,
            fontSize: 11,
            fontFamily: 'Arial Black, sans-serif',
            headerText: 'SZENZÁCIÓ!',
            footerText: '[OLDALSZÁM]',
            smartBreaks: true,
            pageBreakStrictness: 30,
            newspaperArticleCount: 5,
            newspaperImageCount: 4,
            newspaperAccentColor: '#dc2626',
        }
    },

    // ═══════════════════════════════════════════════════════════════════════
    // FORGATÓKÖNYVEK
    // ═══════════════════════════════════════════════════════════════════════
    {
        id: 'SCREENPLAY',
        name: 'Forgatókönyv (Hollywoodi)',
        description: 'Szigorú Hollywoodi szabvány: Courier, 12pt, speciális behúzások.',
        category: 'screenplay',
        icon: '🎬',
        details: 'Hollywoodi szabvány szerinti forgatókönyv: A/4 méret, Courier 12pt (az amerikai filmipar szabványa). Speciális behúzások: jelenetfejléc (bal szélen), karakter neve (középen), párbeszéd (középen), akció (teljes szélességben). 1.5 inch bal margó (kötéshez), 1 inch jobb margó, 1 inch alsó/felső margó. Oldalszámok a jobb felső sarokban.',
        config: {
            publicationType: 'SCREENPLAY',
            size: 'a4',
            fontFamily: 'Courier, monospace',
            fontSize: 12,
            marginLeftMm: 38, // ~1.5 inch
            marginRightMm: 25, // ~1 inch
            marginTopMm: 25,
            marginBottomMm: 25,
            lineSpacing: 1.0,
            smartBreaks: false,
            indentDialogues: true,
            showPageNumbers: true,
            pageNumberStyle: 'arabic',
            paperColor: '#ffffff',
            nightShift: false,
        }
    },

    // ═══════════════════════════════════════════════════════════════════════
    // WEB / BLOG
    // ═══════════════════════════════════════════════════════════════════════
    {
        id: 'BLOG',
        name: 'Blog Bejegyzés',
        description: 'Modern, szellős elrendezés nagy képekkel és tiszta tipográfiával.',
        category: 'web',
        icon: '✍️',
        details: 'Modern blogbejegyzés formátum: A/4 méret, Inter sans-serif 14pt, 1.6 sorköz (nagyon szellős), 20mm margók. Középre zárt szövegtörzs (max 800px szélesség). Cím nagy félkövérrel, dátum és szerző a cím alatt. Oldalszámok kikapcsolva. Akcentusszín: indigó.',
        config: {
            publicationType: 'BLOG',
            size: 'a4',
            fontFamily: 'Inter, sans-serif',
            fontSize: 14,
            lineSpacing: 1.6,
            marginsMm: 20,
            headerText: 'BEJEGYZÉS',
            footerText: '',
            showPageNumbers: false,
            paperColor: '#ffffff',
            nightShift: false,
        }
    },

    // ═══════════════════════════════════════════════════════════════════════
    // DOKUMENTUMOK
    // ═══════════════════════════════════════════════════════════════════════
    {
        id: 'CV_RESUME',
        name: 'Önéletrajz / CV',
        description: 'Szabványos, professzionális elrendezés álláskereséshez.',
        category: 'document',
        icon: '👔',
        details: 'Professzionális önéletrajz formátum: A/4 méret, Arial sans-serif 11pt, 1.15 sorköz, 15mm margók. Bal oldalon 1 hasáb (tapasztalat), jobb oldalon szűkebb hasáb (készségek, nyelvek). Cím nagy félkövér, alatta vékony elválasztó vonal. Oldalszámok a láblécben.',
        config: {
            publicationType: 'CV_RESUME',
            size: 'a4',
            fontFamily: 'Arial, sans-serif',
            fontSize: 11,
            lineSpacing: 1.15,
            columns: 2,
            columnGapMm: 8,
            marginsMm: 15,
            headerText: 'ÖNÉLETRAJZ',
            footerText: '[OLDALSZÁM]',
            showPageNumbers: false,
            paperColor: '#ffffff',
            nightShift: false,
        }
    },
    {
        id: 'SYNOPSIS',
        name: 'Kiadói Szinopszis',
        description: 'Irodalmi ügynökségek által elvárt tömör szakmai összefoglaló.',
        category: 'document',
        icon: '📑',
        details: 'Kiadói szinopszis formátum: A/4 méret, Times New Roman 12pt, 1.5 sorköz (sűrű, mint egy üzleti dokumentum), 25mm margók minden oldalon. Címoldal a könyv címével, szerzőjével, szinopszis hosszával (szószám). Oldalszámok a jobb felső sarokban. Maximum 2 oldal.',
        config: {
            publicationType: 'SYNOPSIS',
            size: 'a4',
            fontFamily: 'Times New Roman',
            fontSize: 12,
            lineSpacing: 1.5,
            marginsMm: 25,
            showPageNumbers: true,
            pageNumberStyle: 'arabic',
            paperColor: '#ffffff',
            nightShift: false,
        }
    },
    {
        id: 'PHOTO_BOOK',
        name: 'Fotókönyv',
        description: 'Nagy képekkel dolgozó album — egy kép = egy oldal.',
        category: 'special',
        icon: '📷',
        details: 'Fotókönyv formátum: egyedi 250x250mm négyzetes méret (kifejezetten fotóknak). Minden oldalon egy nagy fotó, alatta rövid leírás. Minimalista stílus: fekete háttér a fotók kiemeléséhez. Oldalszámok kikapcsolva. Akcentusszín: fehér.',
        config: {
            publicationType: 'PHOTO_BOOK',
            format: 'hardcover',
            size: 'custom',
            customWidthMm: 250,
            customHeightMm: 250,
            fontFamily: 'Inter, sans-serif',
            fontSize: 10,
            lineSpacing: 1.3,
            marginsMm: 10,
            showPageNumbers: false,
            paperColor: '#000000',
            nightShift: false,
        }
    },
];

/**
 * Visszaadja az összes elérhető sablon kategóriák szerint csoportosítva.
 */
export function getTemplatesByCategory(): Record<string, ProjectTemplate[]> {
    const grouped: Record<string, ProjectTemplate[]> = {};
    for (const template of PROJECT_TEMPLATES) {
        if (!grouped[template.category]) {
            grouped[template.category] = [];
        }
        grouped[template.category].push(template);
    }
    return grouped;
}

export const getTemplateById = (id: PublicationType): ProjectTemplate => {
    return PROJECT_TEMPLATES.find(t => t.id === id) || PROJECT_TEMPLATES[0];
};
