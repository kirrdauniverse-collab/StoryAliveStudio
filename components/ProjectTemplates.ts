import { BookConfiguration, PublicationType } from '../types';

/**
 * Egy projekt-sablon leírása.
 *
 * 4. javítási kör (4. rész): egységes szerkezet.
 *  - description : rövid, egy soros összefoglaló (a listában ez látszik),
 *  - purpose     : mi a sablon CÉLJA, kinek/mire való,
 *  - exampleFill : konkrét kitöltési példa (mit írjon a felhasználó),
 *  - details     : opcionális, hosszabb technikai/elrendezési magyarázat.
 *
 * Minden sablon ugyanazt a négy mezőt használja, hogy a felület és a
 * dokumentáció egységes legyen.
 */
export interface ProjectTemplate {
    id: PublicationType;
    name: string;
    description: string;
    /** Mi a sablon célja — kinek és mire ajánlott. */
    purpose: string;
    /** Konkrét kitöltési példa (mit írjon a felhasználó az első oldalra). */
    exampleFill: string;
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
    // KÖNYVEK — regény, vers, recept, családtörténet
    // ═══════════════════════════════════════════════════════════════════════
    {
        id: 'BOOK',
        name: 'Könyv — Klasszikus regény',
        description: 'Alapértelmezett regényformátum A/5 méretben, tükörmargókkal.',
        purpose: 'Regényekhez, novellákhoz és általános szépirodalmi kézirathoz.',
        exampleFill: '1. fejezet — „A hajnali vonat”. A peronon még hűvös volt a levegő, amikor Anna megérkezett.',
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
        name: 'Könyv — Verseskötet',
        description: 'Közpézett, szellős elrendezés verseknek, oldalközi címekkel.',
        purpose: 'Verseskötetekhez, ciklusokhoz és szabadversekhez.',
        exampleFill: '„Esti fény” — A lámpa alatt megpihen a ház, / s a csendben halkan kopog az eső.',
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
        name: 'Könyv — Receptkönyv',
        description: 'Recepteknek optimalizált elrendezés, hozzávaló listákkal és lépésekkel.',
        purpose: 'Családi receptek, szakácskönyvek és gasztro-nyomatok összegyűjtésére.',
        exampleFill: 'Gulyásleves — Hozzávalók: 500 g marhalábszár, 2 fej hagyma, 3 szem burgonya. Lépések: 1. A húst kockára vágjuk…',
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
    {
        id: 'FAMILY_CHRONICLE',
        name: 'Könyv — Családi Krónika',
        description: 'Generációkon átívelő családtörténet archív felépítéssel.',
        purpose: 'Családi emlékek, felmenők, anekdoták és fotók rendszerezett megőrzésére.',
        exampleFill: 'Kovács Béla (1932–2009) — Nagyapa, aki a háború után asztalosként alapította a műhelyt. Emlék: „Mindig azt mondta, a jó bútor többet él, mint az ember.”',
        category: 'book',
        icon: '🌳',
        details: 'Családi krónika: A/5 méret, Garamond 11.5pt, 1.35 sorköz, 22mm margók, tükörmargó. Generációnként új fejezet, képaláírásokhoz elegendő hely, olvasható iniciálé. Csendes, archív jellegű tördelés — hosszú távú megőrzéshez.',
        config: {
            publicationType: 'FAMILY_CHRONICLE',
            format: 'hardcover',
            size: 'a5',
            fontFamily: 'Garamond, serif',
            fontSize: 11.5,
            lineSpacing: 1.35,
            marginsMm: 22,
            mirrorMargins: true,
            gutterMm: 6,
            bleedMm: 0,
            showGuides: false,
            showPageNumbers: true,
            pageNumberStyle: 'arabic',
            indentFirstLine: true,
            chapterNewPage: true,
            dropCaps: false,
            hyphenation: false,
            paperColor: '#fffef8',
            nightShift: true,
        }
    },

    // ═══════════════════════════════════════════════════════════════════════
    // NAPTÁRAK — többféle elrendezés
    // ═══════════════════════════════════════════════════════════════════════
    {
        id: 'CALENDAR_PORTRAIT',
        name: 'Naptár — Klasszikus álló',
        description: 'Havi naptár táblázatos elrendezésben, névnapokkal és jeles napokkal.',
        purpose: 'Mindennapi használatra, falra vagy asztalra, magyar névnapokkal.',
        exampleFill: 'Július 14. (kedd) — Névnap: Örs, Stella. Megjegyzés: fogorvos 10:00.',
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
        name: 'Naptár — Modern fekvő',
        description: 'Fekvő A/4-es havi naptár, nagy cellákkal, fotó-barát elrendezés.',
        purpose: 'Modern otthonokhoz, irodákhoz, ahol nagyobb írófelület kell.',
        exampleFill: 'Október 9. (péntek) — Megjegyzés: csapatmegbeszélés 14:00, este színház.',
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
        name: 'Naptár — Négyzetes fotós',
        description: 'Négyzetes naptár képeknek — hónap képe fent, naptár rács lent.',
        purpose: 'Saját fotókkal készülő ajándék- vagy dekorációs naptárhoz.',
        exampleFill: 'Május — Fotó helye: a kert tavaszi virágzása. Megjegyzés: anyák napja 3-án.',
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
        name: 'Naptár — Asztali heti',
        description: 'Heti bontású asztali naptár — egy oldal = egy hét, nagy íróterülettel.',
        purpose: 'Találkozók, határidők napi szintű kézi vezetésére az íróasztalon.',
        exampleFill: '23. hét — Hétfő: ajánlat elküldése. Kedd: ügyfélhívás 11:00. Szerda: szabadnap.',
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
        name: 'Naptár — Éves fali',
        description: 'Éves áttekintő naptár — mind a 12 hónap egy oldalon.',
        purpose: 'Éves tervezéshez, áttekintéshez, irodai vagy otthoni falra.',
        exampleFill: 'Március — 15.: nemzeti ünnep. Megjegyzés: tavaszi szünet 16–20.',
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
        name: 'Naptár — Művészi tervező',
        description: 'Művészien díszített naptár — gótikus betűk, keretek, dekoráció.',
        purpose: 'Ajándékba szánt, dekoratív naptárakhoz, kreatív tervezéshez.',
        exampleFill: 'December — 24.: szenteste. Megjegyzés: adventi koszorú, családi vacsora 18:00.',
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
    {
        id: 'CALENDAR_HABIT',
        name: 'Naptár — Szokáskövető',
        description: 'Havi rács szokáskövető pipálható napokkal és heti célokkal.',
        purpose: 'Napi szokások (mozgás, olvasás, vízivás) vizuális követésére.',
        exampleFill: 'Szokás: 20 perc séta — hétfő ✓ kedd ✓ szerda ✓ csütörtök ✗ péntek ✓. Heti cél: 5/7 nap.',
        category: 'calendar',
        icon: '✅',
        details: 'Szokáskövető naptár: 12 hónap, mindegyik egy oldalon. A naptárrács napjai mellett 3 szokás-sáv jelölő négyzetekkel (kipipálható). Heti cél és összesítő sor a hónap alján. Visszafogott, zöld kiemelés — könnyen átlátható haladás. Magyar ünnepek megjelennek, névnapok nem.',
        config: {
            publicationType: 'CALENDAR_HABIT',
            format: 'calendar',
            size: 'a4',
            calendarPages: 12,
            calendarYear: new Date().getFullYear() + 1,
            calendarLayout: 'minimal',
            calendarWeekStart: 1,
            includeNameDays: false,
            includeEvents: false,
            calendarShowWeekNumbers: false,
            calendarShowHolidays: true,
            calendarShowMoonPhases: false,
            calendarAccentColor: '#059669',
            calendarWeekendColor: '#dc2626',
            marginsMm: 12,
            showPageNumbers: false,
        }
    },

    // ═══════════════════════════════════════════════════════════════════════
    // ÚJSÁGOK / MAGAZINOK — többféle elrendezés
    // ═══════════════════════════════════════════════════════════════════════
    {
        id: 'NEWSPAPER',
        name: 'Újság — Mozaik',
        description: 'Magazin-stílusú mozaik elrendezés: eltérő méretű cikkblokkok, keretek és háttérszínek.',
        purpose: 'Változatos, lendületes lapszámokhoz, sok rövid cikkel.',
        exampleFill: 'BELFÖLD — „Új kerékpárút nyílt a városban”. A városháza kedden adta át…',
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
        name: 'Újság — Klasszikus szalagcím',
        description: 'Hagyományos újság szalagcímmel, hasábos szöveggel, keresztrejtvény-helylyel.',
        purpose: 'Komoly, hagyományos napilap-hangulathoz, hivatalos közleményekhez.',
        exampleFill: 'SZALAGCÍM — „Megnyílt a felújított városháza”. A felújítás nyolc hónapig tartott…',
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
        name: 'Magazin — Fotódús',
        description: 'Modern magazin elrendezés nagy fotókkal, képek a szöveg mögött.',
        purpose: 'Életmód-, divat- és fotóközpontú lapszámokhoz.',
        exampleFill: '„A lassulás művészete” — Nyitó kép a hegyi ösvényről, alatta 3 bekezdés…',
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
        name: 'Újság — Tabloid',
        description: 'Tabloid stílusú újság — nagy szalagcím, szenzációs fotók, vörös kiemelések.',
        purpose: 'Bulvár- vagy szórakoztató hangulatú, figyelemfelkeltő lapokhoz.',
        exampleFill: 'SOKK! — „Ezt senki nem látta jönni!” Nagy fotó, alatta rövid, feszített cikk.',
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
    {
        id: 'NEWSPAPER_NEWSLETTER',
        name: 'Újság — Hírlevél',
        description: 'Céges vagy közösségi hírlevél tiszta magazin-elrendezéssel.',
        purpose: 'Havi hírlevelek, egyesületi tájékoztatók nyomtatott változatához.',
        exampleFill: 'Kedves Olvasóink! Ebben a hónapban három új programmal és egy közösségi nap összefoglalójával jelentkezünk.',
        category: 'newspaper',
        icon: '📬',
        details: 'Hírlevél-elrendezés: A/4 méret, 2 hasáb, letisztult magazin-stílus. Rövid, olvasható cikkblokkok, kiemelt főhír, kisebb hírek, láblécben elérhetőségek helye. Visszafogott kék kiemelés, sans-serif tipográfia. Oldalszám a laptörzs alján.',
        config: {
            publicationType: 'NEWSPAPER_NEWSLETTER',
            newspaperLayout: 'magazine',
            size: 'a4',
            marginsMm: 14,
            hyphenation: false,
            fontSize: 11,
            fontFamily: 'Inter, sans-serif',
            headerText: 'HÍRLEVÉL',
            footerText: '[OLDALSZÁM]',
            smartBreaks: true,
            pageBreakStrictness: 50,
            newspaperArticleCount: 4,
            newspaperImageCount: 3,
            newspaperAccentColor: '#2563eb',
        }
    },

    // ═══════════════════════════════════════════════════════════════════════
    // FORGATÓKÖNYVEK — film és színház
    // ═══════════════════════════════════════════════════════════════════════
    {
        id: 'SCREENPLAY',
        name: 'Forgatókönyv — Hollywoodi',
        description: 'Szigorú Hollywoodi szabvány: Courier, 12pt, speciális behúzások.',
        purpose: 'Filmforgatókönyvek iparági szabványú kéziratához.',
        exampleFill: 'INT. KÁVÉZÓ — NAPPAL. Anna belép, körbenéz, majd a sarokasztalhoz indul.\nANNA\n(suttogva)\nNem kellett volna eljönnöd.',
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
    {
        id: 'STAGE_PLAY',
        name: 'Forgatókönyv — Színdarab',
        description: 'Színházi szövegkönyv jelenetekkel, szereplőkkel és színpadi utasításokkal.',
        purpose: 'Színdarabok, dramatizált jelenetek formázott kéziratához és próbákhoz.',
        exampleFill: 'ELSŐ FELVONÁS · 1. jelenet\nNappali. ANNA (30) az ablaknál áll.\nANNA\nA vonat késett. Még mindig késik.',
        category: 'screenplay',
        icon: '🎭',
        details: 'Színházi szövegkönyv: A/4 méret, Courier 12pt, 1.1 sorköz, 30mm bal margó. Szereplőnevek nagybetűvel, középre igazítva; a színpadi utasítások dőlt stílusban, teljes szélességben. Felvonás- és jelenetfejlécek kiemelve. Oldalszámok a jobb felső sarokban.',
        config: {
            publicationType: 'STAGE_PLAY',
            size: 'a4',
            fontFamily: 'Courier, monospace',
            fontSize: 12,
            marginLeftMm: 30,
            marginRightMm: 25,
            marginTopMm: 25,
            marginBottomMm: 25,
            lineSpacing: 1.1,
            smartBreaks: false,
            indentDialogues: true,
            showPageNumbers: true,
            pageNumberStyle: 'arabic',
            paperColor: '#ffffff',
            nightShift: false,
        }
    },

    // ═══════════════════════════════════════════════════════════════════════
    // WEB / BLOG — blogbejegyzés, e-mail hírlevél
    // ═══════════════════════════════════════════════════════════════════════
    {
        id: 'BLOG',
        name: 'Web — Blogbejegyzés',
        description: 'Modern, szellős elrendezés nagy képekkel és tiszta tipográfiával.',
        purpose: 'Blogbejegyzések, cikkek nyomtatható vagy PDF-változatához.',
        exampleFill: 'Így terveztem újra a reggeli rutinom — Bevezető: egy hónapja minden reggel…',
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
    {
        id: 'EMAIL_NEWSLETTER',
        name: 'Web — E-mail hírlevél',
        description: 'Rövid, szellős hírlevél-szöveg e-mailes kiküldéshez.',
        purpose: 'Ügyfél- vagy közösségi e-mail hírlevelek szerkesztésére és nyomtatására.',
        exampleFill: 'Tárgy: Őszi újdonságok\nKedves Feliratkozó!\nEbben a hónapban két új szolgáltatást indítunk…',
        category: 'web',
        icon: '✉️',
        details: 'E-mail hírlevél formátum: A/4 méret, Inter 13pt, 1.55 sorköz, 22mm margók. Rövid bekezdések, jól áttekinthető alcímek, kiemelt call-to-action hely. Oldalszámok kikapcsolva, világos háttér. Könnyen másolható szöveg a levelezőrendszerbe.',
        config: {
            publicationType: 'EMAIL_NEWSLETTER',
            size: 'a4',
            fontFamily: 'Inter, sans-serif',
            fontSize: 13,
            lineSpacing: 1.55,
            marginsMm: 22,
            headerText: 'HÍRLEVÉL',
            footerText: '',
            showPageNumbers: false,
            paperColor: '#ffffff',
            nightShift: false,
        }
    },

    // ═══════════════════════════════════════════════════════════════════════
    // DOKUMENTUMOK — önéletrajz, szinopszis, jegyzőkönyv
    // ═══════════════════════════════════════════════════════════════════════
    {
        id: 'CV_RESUME',
        name: 'Dokumentum — Önéletrajz',
        description: 'Szabványos, professzionális elrendezés álláskereséshez.',
        purpose: 'Álláskereséshez, pályázatokhoz, szakmai bemutatkozáshoz.',
        exampleFill: 'Kovács Anna — Frontend fejlesztő · Budapest · kovacs.anna@example.com\nSzakmai profil: 5+ év tapasztalat…',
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
        name: 'Dokumentum — Kiadói szinopszis',
        description: 'Irodalmi ügynökségek által elvárt tömör szakmai összefoglaló.',
        purpose: 'Kiadói beküldéshez, irodalmi ügynökségi bemutatkozáshoz.',
        exampleFill: 'A Könyv Címe — Írta: Szerző Neve · kb. 500 szó\nNyitó helyzet: Egy kisvárosi könyvtáros…',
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
        id: 'MEETING_MINUTES',
        name: 'Dokumentum — Jegyzőkönyv',
        description: 'Értekezleti jegyzőkönyv napirendi pontokkal és feladatlistával.',
        purpose: 'Megbeszélések, döntések és felelősök pontos dokumentálására.',
        exampleFill: 'Napirend: 1. Projektstátusz — Felelős: Kovács Anna, határidő: 2026. január 15.\nDöntés: a következő szakasz jóváhagyva.',
        category: 'document',
        icon: '🗂️',
        details: 'Jegyzőkönyv formátum: A/4 méret, Arial 11pt, 1.2 sorköz, 20mm margók. Fejléc: értekezlet címe, dátuma, résztvevők. Napirendi pontok számozva, döntések és feladatok felelőssel/határidővel. Oldalszám a láblécben, semleges, hivatalos megjelenés.',
        config: {
            publicationType: 'MEETING_MINUTES',
            size: 'a4',
            fontFamily: 'Arial, sans-serif',
            fontSize: 11,
            lineSpacing: 1.2,
            marginsMm: 20,
            headerText: 'JEGYZŐKÖNYV',
            footerText: '[OLDALSZÁM]',
            showPageNumbers: true,
            pageNumberStyle: 'arabic',
            paperColor: '#ffffff',
            nightShift: false,
        }
    },

    // ═══════════════════════════════════════════════════════════════════════
    // KÜLÖNLEGES — fotókönyv, úti napló
    // ═══════════════════════════════════════════════════════════════════════
    {
        id: 'PHOTO_BOOK',
        name: 'Különleges — Fotókönyv',
        description: 'Nagy képekkel dolgozó album — egy kép = egy oldal.',
        purpose: 'Fotóalbumokhoz, utazási vagy esemény-emlékalbumokhoz.',
        exampleFill: 'Kép: naplemente a tenger felett. Képaláírás: „Utolsó este Santorinin, 2026. július.”',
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
    {
        id: 'TRAVEL_JOURNAL',
        name: 'Különleges — Úti napló',
        description: 'Úti napló naponta, helyszín- és hangulatblokkokkal, fotóhelyekkel.',
        purpose: 'Utazások élményeinek menet közbeni naplózására, utólagos emlékkönyvvé alakítására.',
        exampleFill: '2026. június 3., Róma — Reggel a Pantheon árnyékában sétáltunk. Hangulat: nyugodt, napsütéses.',
        category: 'special',
        icon: '🧭',
        details: 'Úti napló formátum: A/5 méret, Garamond 11pt, 1.5 sorköz, 20mm margók, meleg krém háttér. Naponta új szakasz dátumsorral, helyszín- és hangulatblokkal, fotóhely-jelöléssel. Fejezetenként új oldal, utazási emlékkönyvhöz ideális.',
        config: {
            publicationType: 'TRAVEL_JOURNAL',
            format: 'softcover',
            size: 'a5',
            fontFamily: 'Garamond, serif',
            fontSize: 11,
            lineSpacing: 1.5,
            marginsMm: 20,
            showPageNumbers: true,
            pageNumberStyle: 'arabic',
            chapterNewPage: true,
            paperColor: '#fffdf5',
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
