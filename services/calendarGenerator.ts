import { BookConfiguration } from '../types';

// ─── SABLON-KONTÉNER (Task T3, 2026-11-08) ──────────────────────────────────
// A ContentSanitizer és az EditorLayoutEngine a .story-template-container
// osztályú elemeket VÉDETT blokkként kezeli: a belsejükben lévő DIV-ek,
// CSS-grid rácsok és inline stílusok érintetlenek maradnak, a tördelőmotor
// pedig a konténert egyetlen (oszthatatlan) oldalegységként tolja tovább a
// page-break-after stílus alapján. Így válnak használhatóvá a naptár/újság/
// forgatókönyv sablonok (korábban a fertőtlenítő szétrombolta a rácsokat).
const TEMPLATE_CLASS = 'story-template-container';

/** A konfigurációból kiszámolja a papír tartalomterületét pixelben (96 dpi). */
const getContentAreaPx = (config: BookConfiguration): { w: number; h: number } => {
    const MM_TO_PX = 96 / 25.4;
    let pw = 210, ph = 297;
    if (config.size === 'custom') {
        pw = config.customWidthMm || 210;
        ph = config.customHeightMm || 297;
    } else if (config.size === 'calendar_sq') { pw = 210; ph = 210; }
    else if (config.size === 'a3') { pw = 297; ph = 420; }
    else if (config.size === 'a5') { pw = 148; ph = 210; }
    else if (config.size === 'b3') { pw = 353; ph = 500; }
    else if (config.size === 'b4') { pw = 250; ph = 353; }
    else if (config.size === 'b5') { pw = 176; ph = 250; }
    const m = config.marginsMm ?? config.marginTopMm ?? 10;
    const w = Math.round((pw - 2 * m) * MM_TO_PX);
    const h = Math.round((ph - 2 * m) * MM_TO_PX);
    return { w, h };
};

export const generateTemplateContent = (config: BookConfiguration): string => {
    switch (config.publicationType) {
        case 'CALENDAR_PORTRAIT':
            return generateCalendarHtml(config, false);
        case 'CALENDAR_LANDSCAPE':
            return generateCalendarHtml(config, true);
        case 'CALENDAR_SQUARE':
            return generateCalendarSquareHtml(config);
        case 'CALENDAR_DESK':
            return generateCalendarDeskHtml(config);
        case 'CALENDAR_WALL':
            return generateCalendarWallHtml(config);
        case 'CALENDAR_PLANNER':
            return generateCalendarPlannerHtml(config);
        case 'CALENDAR_HABIT':
            return generateCalendarHabitHtml(config);
        case 'NEWSPAPER':
            return generateNewspaperMosaicHtml(config);
        case 'NEWSPAPER_CLASSIC':
            return generateNewspaperClassicHtml(config);
        case 'NEWSPAPER_MAGAZINE':
            return generateNewspaperMagazineHtml(config);
        case 'NEWSPAPER_TABLOID':
            return generateNewspaperTabloidHtml(config);
        case 'NEWSPAPER_NEWSLETTER':
            return generateNewspaperMagazineHtml(config);
        case 'SCREENPLAY':
        case 'STAGE_PLAY':
            return generateScreenplayHtml(config);
        case 'BLOG':
            return `<h1>Bejegyzés Címe</h1>
            <p class="author">Szerző neve · ${new Date().toLocaleDateString('hu-HU', { year: 'numeric', month: 'long', day: 'numeric' })}</p>
            <p><i>Rövid bevezető mondatsor — mutasd be, miről szól a bejegyzés, és miért érdemes továbbolvasni.</i></p>
            <h2>Első alcím</h2>
            <p>Írd ide az első fejezet gondolatait. A blog-sablon szellős, 1.6-os sorközzel és modern tipográfiával jeleníti meg a szöveget — a hosszú bekezdéseket érdemes 3-5 mondat után alcímmel tagolni.</p>
            <h2>Második alcím</h2>
            <p>Folytasd itt a tartalmat. Képeket a szöveg végén lévő „Kép beszúrása” gombbal illeszthetsz be, a méretüket a képeszközökkel igazíthatod a szöveghez.</p>
            <h2>Zárszó</h2>
            <p>Zárd le a gondolatmenetet egy összegzéssel vagy kérdéssel, ami válaszra ösztönöz.</p>`;
        case 'CV_RESUME':
            return `<h1 style="text-align: center;">Kovács Anna</h1>
            <p style="text-align: center;" class="author">Frontend fejlesztő · Budapest · kovacs.anna@example.com · +36 30 123 4567</p>
            <h2>Szakmai profil</h2>
            <p>5+ év tapasztalattal rendelkező frontend fejlesztő, aki a felhasználói élményre és a teljesítményre összpontosít. Csapatvezetői gyakorlat agile környezetben.</p>
            <h2>Munkatapasztalat</h2>
            <p><b>Senior Frontend Fejlesztő</b> — TechCég Kft. (2022–)</p>
            <ul><li>Webalkalmazás újratervezése React és TypeScript alapokon</li><li>CD-folyamatok automatizálása, kiadási idő 40%-kal csökkentve</li></ul>
            <p><b>Frontend Fejlesztő</b> — WebStúdió Bt. (2019–2022)</p>
            <ul><li>Több mint 20 vállalati weboldal megvalósítása</li></ul>
            <h2>Készségek</h2>
            <p>JavaScript / TypeScript · React · Vue · CSS-architektúra · CI/CD · Angol (C1) · Német (B2)</p>
            <h2>Végzettség</h2>
            <p>Programtervező informatikus — ELTE (2015–2019)</p>`;
        case 'SYNOPSIS':
            return `<h1 style="text-align: center;">A Könyv Címe</h1>
            <p style="text-align: center;" class="author">Írta: Szerző Neve · Szinopszis · kb. 500 szó</p>
            <h2>Nyitó helyzet</h2>
            <p>Egy-három mondatban mutasd be a főhőst, a világát és azt a vágyát vagy problémát, amely a történetet elindítja.</p>
            <h2>A cselekmény íve</h2>
            <p>Folytasd a jelen időben, harmadik személyben. Egy jól megírt szinopszis végig a ok-okozati láncolatra épül: miért történik minden, nem csak az, hogy mi. Emeld ki a fordulópontokat és a növekvő tétet.</p>
            <h2>Csúcspont és feloldás</h2>
            <p>Zárd le a fő konfliktus megoldásával, és egy mondatban foglald össze, mit tanul vagy mivé válik a főhős. Végül: milyen műfaj, milyen olvasónak, miért ez a könyv most?</p>`;
        case 'FAMILY_CHRONICLE':
            return `<h1>Családi Krónika</h1>
            <p class="author">Összeállította: Szerző Neve · Kezdődik: 1900-as évek eleje</p>
            <h2>Első generáció — a gyökerek</h2>
            <p><b>Nagyapa, Kovács Béla (1932–2009)</b> — Asztalosmester, aki a háború után alapította a családi műhelyt. Emlék: „A jó bútor többet él, mint az ember.”</p>
            <p>Írd ide a felmenők nevét, születési/helyszín adatait, foglalkozását és egy jellegzetes történetet. Ha van fénykép, illeszd be és adj neki képaláírást.</p>
            <h2>Második generáció — a hétköznapok</h2>
            <p>Gyermekkor, iskola, lakóhely, ünnepek és családi szokások. A krónika akkor lesz hiteles, ha konkrét nevek, évszámok és helyszínek szerepelnek benne.</p>
            <h2>Örökség és üzenet</h2>
            <p>Mit szeretnél, hogy a következő generáció megőrizzen? Fogalmazd meg egy rövid zárszóban, és sorold fel a családi emlékhelyeket.</p>`;
        case 'EMAIL_NEWSLETTER':
            return `<h1>Tárgy: Őszi újdonságok</h1>
            <p class="author">Kedves Feliratkozó!</p>
            <p>Ebben a hónapban két új szolgáltatást indítunk, és egy közösségi eseményre is szeretettel várunk. Az alábbiakban röviden összefoglaltuk, mi történt nálunk.</p>
            <h2>Újdonság 1 — amit érdemes kipróbálni</h2>
            <p>Írd ide 2–3 mondatban a legfontosabb változást, és azt, hogy az olvasónak miért jó.</p>
            <h2>Újdonság 2 — közösségi program</h2>
            <p>Dátum, helyszín, jelentkezés módja. Egy rövid, cselekvésre ösztönző bekezdés.</p>
            <p><b>Köszönjük, hogy velünk tartasz!</b> — Üdvözlettel: a csapat</p>`;
        case 'MEETING_MINUTES':
            return `<h1>Jegyzőkönyv</h1>
            <p class="author">Értekezlet: projektstátusz · Dátum: ${new Date().toLocaleDateString('hu-HU')} · Helyszín: iroda / online</p>
            <h2>Résztvevők</h2>
            <ul><li>Kovács Anna — projektvezető</li><li>Nagy Péter — fejlesztő</li><li>Szabó Eszter — design</li></ul>
            <h2>Napirend</h2>
            <ol><li>Projektstátusz áttekintése</li><li>Nyitott kérdések</li><li>Következő lépések</li></ol>
            <h2>Döntések és feladatok</h2>
            <p><b>Döntés:</b> a következő szakasz jóváhagyva. <b>Feladat:</b> a specifikáció véglegesítése — Felelős: Kovács Anna, határidő: 2026. január 15.</p>
            <h2>Következő értekezlet</h2>
            <p>Időpont: 2026. január 22. 10:00 · Napirend: az előző feladatok ellenőrzése.</p>`;
        case 'TRAVEL_JOURNAL':
            return `<h1>Úti Napló</h1>
            <p class="author">2026. június 3. · Róma, Olaszország</p>
            <h2>Reggel — Pantheon és kávé</h2>
            <p>A Pantheon árnyékában sétáltunk, majd egy kis téren kávéztunk. Hangulat: nyugodt, napsütéses. Fotóhely: a kupola belülről.</p>
            <h2>Délután — a Trastevere utcái</h2>
            <p>Keskeny utcák, virágzó ablakok, helyi piac. Amit érdemes megjegyezni: a legjobb fagylalt a folyó túloldalán volt.</p>
            <h2>Este — vacsora és benyomások</h2>
            <p>Mit vittünk haza emlékként? Mi volt a nap legszebb pillanata? Írd le 2–3 mondatban, mielőtt elfelejted.</p>`;
        default:
            return `<h1>Új Fejezet</h1><p>Kezdj el írni ide...</p>`;
    }
};

// --- MAGYAR NÉVNAPOK ---
// Kulcs: "M-D" (hónap-nap) -> a nap névnapjai
const NAMEDAYS: Record<string, string> = {
    '1-1': 'Fruzsina', '1-2': 'Ábel', '1-3': 'Benjámin', '1-4': 'Titusz, Levente', '1-5': 'Simon',
    '1-6': 'Bótor', '1-7': 'Attila, Ramóna', '1-8': 'Gyöngyvér', '1-9': 'Marcell', '1-10': 'Melánia',
    '1-11': 'Ágota', '1-12': 'Erneszt', '1-13': 'Veronika', '1-14': 'Bódog', '1-15': 'Lóránt, Loránd',
    '1-16': 'Gusztáv', '1-17': 'Antal, Antónia', '1-18': 'Piroska', '1-19': 'Sára, Mária', '1-20': 'Fábián, Sebestyén',
    '1-21': 'Ágnes', '1-22': 'Vince, Artúr', '1-23': 'Zelma, Rajmund', '1-24': 'Timót', '1-25': 'Pál',
    '1-26': 'Vanda, Paula', '1-27': 'Angelika', '1-28': 'Károly, Karola', '1-29': 'Adél', '1-30': 'Martina, Gerda',
    '1-31': 'Marcella',
    '2-1': 'Ignác', '2-2': 'Karolina, Aida', '2-3': 'Balázs', '2-4': 'Ráhel, Csenge', '2-5': 'Ágota, Ingrid',
    '2-6': 'Dóra, Dorina', '2-7': 'Tódor, Rómeó', '2-8': 'Aranka', '2-9': 'Abigél, Alex', '2-10': 'Elvira',
    '2-11': 'Bertold, Marietta', '2-12': 'Lídia, Lívia', '2-13': 'Ella, Linda', '2-14': 'Bálint, Valentin', '2-15': 'Georgina, Kolos',
    '2-16': 'Julianna, Lilla', '2-17': 'Donát', '2-18': 'Bernadett', '2-19': 'Zsuzsanna', '2-20': 'Aladár, Álmos',
    '2-21': 'Eleonóra', '2-22': 'Gerzson', '2-23': 'Alfréd', '2-24': 'Mátyás', '2-25': 'Géza',
    '2-26': 'Edina', '2-27': 'Ákos, Bátor', '2-28': 'Elemér, Oszvald', '2-29': 'Eleonóra',
    '3-1': 'Albin', '3-2': 'Lujza', '3-3': 'Kornélia', '3-4': 'Kázmér', '3-5': 'Adorján',
    '3-6': 'Leonóra, Inez', '3-7': 'Tamás', '3-8': 'Zoltán, Áron', '3-9': 'Franciska, Fanni', '3-10': 'Ildikó',
    '3-11': 'Szilárd', '3-12': 'Gergely', '3-13': 'Krisztián, Ajtony', '3-14': 'Matild', '3-15': 'Krisztina',
    '3-16': 'Henrietta', '3-17': 'Gertrúd, Patrik', '3-18': 'Sándor, Ede', '3-19': 'József, Bánk', '3-20': 'Klaudia',
    '3-21': 'Benedek', '3-22': 'Beáta, Izolda', '3-23': 'Emőke', '3-24': 'Gábor, Karina', '3-25': 'Irén, Irisz',
    '3-26': 'Emánuel', '3-27': 'Hajnalka', '3-28': 'Gedeon, Johanna', '3-29': 'Auguszta', '3-30': 'Zalán',
    '3-31': 'Árpád',
    '4-1': 'Hugó', '4-2': 'Áron', '4-3': 'Richárd, Indira', '4-4': 'Izidor', '4-5': 'Vince, Teodóra',
    '4-6': 'Vilmos, Bíborka', '4-7': 'Herman, János', '4-8': 'Dénes', '4-9': 'Erhard', '4-10': 'Zsolt',
    '4-11': 'Leó, Szaniszló', '4-12': 'Gyula', '4-13': 'Ida', '4-14': 'Tibor', '4-15': 'Anasztázia, Tas',
    '4-16': 'Csongor', '4-17': 'Rudolf', '4-18': 'Andrea, Ilma', '4-19': 'Emma', '4-20': 'Tivadar',
    '4-21': 'Konrád', '4-22': 'Csilla, Noémi', '4-23': 'Béla', '4-24': 'György', '4-25': 'Márk',
    '4-26': 'Ervin', '4-27': 'Zita', '4-28': 'Valéria', '4-29': 'Péter', '4-30': 'Katalin',
    '5-1': 'Fülöp, Jakab', '5-2': 'Zsigmond', '5-3': 'Irma, Tímea', '5-4': 'Mónika', '5-5': 'Györgyi',
    '5-6': 'Ivett, Frida', '5-7': 'Gizella', '5-8': 'Mihály', '5-9': 'Gergő', '5-10': 'Ármin, Pálma',
    '5-11': 'Ferenc', '5-12': 'Pongrác', '5-13': 'Imola, Szervác', '5-14': 'Bonifác', '5-15': 'Zsófia, Szonja',
    '5-16': 'Botond, Mózes', '5-17': 'Paszkál', '5-18': 'Erik, Alexandra', '5-19': 'Ivó, Milán', '5-20': 'Bernát, Felícia',
    '5-21': 'Konstantin', '5-22': 'Júlia, Rita', '5-23': 'Dezső', '5-24': 'Eszter, Eliza', '5-25': 'Orbán',
    '5-26': 'Fülöp, Evelin', '5-27': 'Hella', '5-28': 'Emil, Csanád', '5-29': 'Magdolna', '5-30': 'Janka, Zsanett',
    '5-31': 'Angéla, Petronella',
    '6-1': 'Tünde', '6-2': 'Kármen, Anita', '6-3': 'Klaudia, Cecília', '6-4': 'Bulcsú', '6-5': 'Fatime, Fábián',
    '6-6': 'Norbert, Cintia', '6-7': 'Róbert', '6-8': 'Medárd', '6-9': 'Félix', '6-10': 'Margit, Gréta',
    '6-11': 'Barnabás', '6-12': 'Villő', '6-13': 'Antal, Anett', '6-14': 'Vazul', '6-15': 'Jolán, Vid',
    '6-16': 'Jusztin', '6-17': 'Laura, Alida', '6-18': 'Arnold, Levente', '6-19': 'Gyárfás', '6-20': 'Rafaël',
    '6-21': 'Alajos, Leila', '6-22': 'Paulina', '6-23': 'Zoltán', '6-24': 'Iván', '6-25': 'Vilmos',
    '6-26': 'János, Pál', '6-27': 'László', '6-28': 'Levente, Irén', '6-29': 'Péter, Pál', '6-30': 'Pál',
    '7-1': 'Tihamér, Annamária', '7-2': 'Ottó', '7-3': 'Kornél, Soma', '7-4': 'Ulrik', '7-5': 'Emese, Sarolta',
    '7-6': 'Csaba', '7-7': 'Apollónia, Vilibald', '7-8': 'Ellák', '7-9': 'Lukrécia', '7-10': 'Amália',
    '7-11': 'Nóra, Lili', '7-12': 'Izabella, Dalma', '7-13': 'Jenő', '7-14': 'Örs, Stella', '7-15': 'Henrik, Roland',
    '7-16': 'Valter', '7-17': 'Endre, Elek', '7-18': 'Frigyes', '7-19': 'Emília', '7-20': 'Illés',
    '7-21': 'Dániel, Lőrinc', '7-22': 'Magdolna', '7-23': 'Lenke', '7-24': 'Kinga, Kincső', '7-25': 'Kristóf, Jakab',
    '7-26': 'Anna, Anikó', '7-27': 'Olga, Liliána', '7-28': 'Szabolcs', '7-29': 'Márta, Flóra', '7-30': 'Judit, Xénia',
    '7-31': 'Oszkár',
    '8-1': 'Boglárka', '8-2': 'Lehel', '8-3': 'Hermina', '8-4': 'Domonkos, Dominika', '8-5': 'Krisztina',
    '8-6': 'Berta, Bettina', '8-7': 'Ibolya', '8-8': 'László', '8-9': 'Emőd', '8-10': 'Lőrinc',
    '8-11': 'Zsuzsanna, Tiborc', '8-12': 'Klára', '8-13': 'Ipoly', '8-14': 'Marcell', '8-15': 'Mária',
    '8-16': 'Ábrahám', '8-17': 'Jácint', '8-18': 'Ilona', '8-19': 'Huba', '8-20': 'István',
    '8-21': 'Sámuel, Hajna', '8-22': 'Menyhért, Mirjam', '8-23': 'Bence', '8-24': 'Bertalan', '8-25': 'Lajos, Patrícia',
    '8-26': 'Izsó', '8-27': 'Gáspár', '8-28': 'Ágoston', '8-29': 'Beatrix, Erna', '8-30': 'Rózsa',
    '8-31': 'Bella, Erika',
    '9-1': 'Egon, Egyed', '9-2': 'Rebeka, Dorina', '9-3': 'Hilda', '9-4': 'Rozália', '9-5': 'Viktor, Lőrinc',
    '9-6': 'Zakariás', '9-7': 'Regina', '9-8': 'Mária, Adrienn', '9-9': 'Ádám', '9-10': 'Nikolett, Hunor',
    '9-11': 'Teodóra', '9-12': 'Mária', '9-13': 'Kornél', '9-14': 'Szeréna, Roxána', '9-15': 'Enikő, Melitta',
    '9-16': 'Edit', '9-17': 'Zsófia', '9-18': 'Diána', '9-19': 'Vilhelmina', '9-20': 'Friderika',
    '9-21': 'Máté, Jónás', '9-22': 'Móric', '9-23': 'Tekla', '9-24': 'Gellért, Mercédesz', '9-25': 'Kende, Eufrozina',
    '9-26': 'Jusztina', '9-27': 'Adalbert', '9-28': 'Vencel', '9-29': 'Mihály', '9-30': 'Jeromos',
    '10-1': 'Malvin', '10-2': 'Petra', '10-3': 'Helga', '10-4': 'Ferenc', '10-5': 'Aurél',
    '10-6': 'Brúnó, Renáta', '10-7': 'Amália', '10-8': 'Koppány', '10-9': 'Dénes', '10-10': 'Gedeon',
    '10-11': 'Brigitta', '10-12': 'Miksa', '10-13': 'Kálmán, Ede', '10-14': 'Helén', '10-15': 'Teréz',
    '10-16': 'Gál', '10-17': 'Hedvig', '10-18': 'Lukács', '10-19': 'Nándor', '10-20': 'Vendel, Irén',
    '10-21': 'Orsolya', '10-22': 'Előd', '10-23': 'Gyöngyi', '10-24': 'Salamon', '10-25': 'Bianka, Blanka',
    '10-26': 'Dömötör', '10-27': 'Szabina', '10-28': 'Simon, Szimonetta', '10-29': 'Narcissza', '10-30': 'Almira',
    '10-31': 'Farkas',
    '11-1': 'Marianna', '11-2': 'Achilles', '11-3': 'Győző', '11-4': 'Károly', '11-5': 'Imre',
    '11-6': 'Lénárd', '11-7': 'Rezső', '11-8': 'Zsombor', '11-9': 'Tivadar', '11-10': 'Réka',
    '11-11': 'Márton, Márta', '11-12': 'Jónás, Renátó', '11-13': 'Szilvia', '11-14': 'Aliz', '11-15': 'Albert, Lipót',
    '11-16': 'Ödön', '11-17': 'Gergő, Hortenzia', '11-18': 'Jenő', '11-19': 'Erzsébet', '11-20': 'Jolán',
    '11-21': 'Olivér', '11-22': 'Cecília', '11-23': 'Kelemen, Klementina', '11-24': 'Emma', '11-25': 'Katalin',
    '11-26': 'Virág', '11-27': 'Virgil', '11-28': 'Stefánia', '11-29': 'Taksony', '11-30': 'András, Andor',
    '12-1': 'Elza', '12-2': 'Melinda, Vivien', '12-3': 'Ferenc, Olívia', '12-4': 'Borbála, Barbara', '12-5': 'Vilma',
    '12-6': 'Miklós', '12-7': 'Ambrus', '12-8': 'Mária', '12-9': 'Natália', '12-10': 'Judit',
    '12-11': 'Árpád', '12-12': 'Gabriella', '12-13': 'Luca, Otília', '12-14': 'Szilárda', '12-15': 'Valér',
    '12-16': 'Etelka, Aletta', '12-17': 'Lázár, Olimpia', '12-18': 'Auguszta', '12-19': 'Viola', '12-20': 'Teofil',
    '12-21': 'Tamás', '12-22': 'Zéno', '12-23': 'Viktória', '12-24': 'Ádám, Éva', '12-25': 'Eugénia',
    '12-26': 'István', '12-27': 'János', '12-28': 'Kamilla', '12-29': 'Tamara', '12-30': 'Dávid',
    '12-31': 'Szilveszter'
};

// --- MAGYAR ÜNNEPEK ÉS JELES NAPOK ---
// Kulcs: "M-D" (hónap-nap) -> az ünnep / jeles nap neve
// Magyar állami ünnepek, egyházi ünnepek és kulturális emléknapok.
const HOLIDAYS: Record<string, string> = {
    // Január
    '1-1': 'Újév',
    '1-2': 'Újév másnapja',
    '1-6': 'Vízkereszt (Háromkirályok)',
    '1-22': 'A magyar kultúra napja',
    // Február
    '2-1': 'A köztársaság napja (1946)',
    '2-25': 'A kommunista diktatúrák áldozatainak emléknapja',
    // Március
    '3-8': 'Nemzetközi nőnap',
    '3-15': 'Nemzeti ünnep (1848-as forradalom)',
    '3-25': 'Gyümölcsoltó Boldogasszony',
    // Április
    '4-1': 'Poéták napja (József Attila)',
    '4-11': 'A költészet napja',
    '4-22': 'Föld napja',
    '4-24': 'A magyar dráma napja',
    // Május
    '5-1': 'A munka ünnepe',
    '5-3': 'Sajtószabadság napja',
    '5-5': 'Ökumenikus vértanúk emléknapja',
    '5-9': 'Európa napja',
    '5-21': 'Honvédő erők napja',
    '5-26': 'A honfoglalás emléknapja',
    '5-31': 'Világtalálkozó nap (Passau, 1686)',
    // Június
    '6-1': 'Gyermeknap',
    '6-4': 'Nemzeti Összetartozás Napja (Trianon, 1920)',
    '6-5': 'Környezetvédelmi világnap',
    '6-8': 'Az óceánok napja',
    // Augusztus
    '8-20': 'Szent István ünnepe / Az államalapítás ünnepe',
    // Szeptember
    '9-1': 'Tanév kezdete',
    '9-29': 'Szent Mihály napja (Mihály nap)',
    // Október
    '10-6': 'Aradi vértanúk emléknapja',
    '10-23': 'Nemzeti ünnep (1956-os forradalom)',
    '10-31': 'Reformáció napja',
    // November
    '11-1': 'Mindenszentek',
    '11-2': 'Halottak napja',
    '11-13': 'A józanság napja',
    '11-19': 'A magyar vízilabda napja',
    '11-25': 'A nők elleni erőszak megszüntetésének napja',
    // December
    '12-1': 'AIDS világnapja',
    '12-5': 'Az önkéntesek napja',
    '12-6': 'Mikulás (Szent Miklós)',
    '12-10': 'Emberi jogok napja',
    '12-13': 'Szent Lúcia napja',
    '12-24': 'Szenteste',
    '12-25': 'Karácsony',
    '12-26': 'Karácsony másnapja',
    '12-31': 'Szilveszter'
};

const MONTHS = [
    'Január', 'Február', 'Március', 'Április', 'Május', 'Június',
    'Július', 'Augusztus', 'Szeptember', 'Október', 'November', 'December'
];

// Hét napjainak rövidítései — kétféle kezdettel
const WEEKDAYS_MONDAY_FIRST = ['H', 'K', 'Sze', 'Cs', 'P', 'Szo', 'V'];
const WEEKDAYS_SUNDAY_FIRST = ['V', 'H', 'K', 'Sze', 'Cs', 'P', 'Szo'];

// Hét napjainak teljes nevei — kétféle kezdettel
const WEEKDAYS_FULL_MONDAY = ['Hétfő', 'Kedd', 'Szerda', 'Csütörtök', 'Péntek', 'Szombat', 'Vasárnap'];
const WEEKDAYS_FULL_SUNDAY = ['Vasárnap', 'Hétfő', 'Kedd', 'Szerda', 'Csütörtök', 'Péntek', 'Szombat'];

/** Régebbi alias a hétfő-kezdű rövidítésekre — visszafelé kompatibilitás */
const WEEKDAYS = WEEKDAYS_MONDAY_FIRST;

/** ISO 8601 hét szám számítása */
const isoWeekNumber = (date: Date): number => {
    const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    const dayNum = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    return Math.ceil((((d.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
};

/**
 * Egyszerűsített holdfázis-számítás.
 * Nem asztronómiai pontosságú — kb. ±1 nap eltérés lehet.
 * Ismert újhold: 2000-01-06 18:14 UTC; szinodikus hónap: 29.53059 nap.
 */
const getMoonPhase = (date: Date): { name: string; icon: string; emoji: string } => {
    const knownNewMoon = Date.UTC(2000, 0, 6, 18, 14);
    const synodicMonth = 29.530588853;
    const diffDays = (date.getTime() - knownNewMoon) / 86400000;
    let phase = (diffDays % synodicMonth) / synodicMonth;
    if (phase < 0) phase += 1;

    if (phase < 0.03 || phase > 0.97) return { name: 'Újhold', icon: '●', emoji: '🌑' };
    if (phase < 0.22) return { name: 'Holdtorony (növő)', icon: '☽', emoji: '🌒' };
    if (phase < 0.28) return { name: 'Első negyed', icon: '◐', emoji: '🌓' };
    if (phase < 0.47) return { name: 'Telőhold (növő)', icon: '◑', emoji: '🌔' };
    if (phase < 0.53) return { name: 'Telihold', icon: '○', emoji: '🌕' };
    if (phase < 0.72) return { name: 'Fogyó hold', icon: '◑', emoji: '🌖' };
    if (phase < 0.78) return { name: 'Utolsó negyed', icon: '◐', emoji: '🌗' };
    return { name: 'Holdtorony (fogyó)', icon: '☾', emoji: '🌘' };
};

/** Visszaadja a hét napjainak rövidítéseit a weekStart alapján */
const getWeekdayHeaders = (weekStart: 0 | 1 = 1): string[] => {
    return weekStart === 0 ? WEEKDAYS_SUNDAY_FIRST : WEEKDAYS_MONDAY_FIRST;
};

/** A hét napjának teljes neve a JS getDay() értékéből (0 = vasárnap) */
const getWeekdayFull = (dow: number, weekStart: 0 | 1 = 1): string => {
    if (weekStart === 0) return WEEKDAYS_FULL_SUNDAY[dow] || WEEKDAYS_FULL_SUNDAY[0];
    // hétfő-kezdés: a WEEKDAYS_FULL_MONDAY tömb hétfővel kezdődik
    const idx = dow === 0 ? 6 : dow - 1;
    return WEEKDAYS_FULL_MONDAY[idx] || WEEKDAYS_FULL_MONDAY[0];
};

/**
 * Hónap első napjának pozíciója a rácsban (0-indexelt = üres cellák száma a 1. nap előtt).
 * @param year   Év
 * @param month  Hónap (0-indexelt)
 * @param weekStart  0 = vasárnap, 1 = hétfő
 */
const getFirstDayOffset = (year: number, month: number, weekStart: 0 | 1 = 1): number => {
    const jsDay = new Date(year, month, 1).getDay(); // 0 = Vasárnap
    if (weekStart === 0) return jsDay;                // vasárnap a 0. pozíció
    return jsDay === 0 ? 6 : jsDay - 1;               // hétfő a 0. pozíció
};

/** Hozzáadja a hex színhez egy alfa-csatornát (00-FF) — inline CSS-hez */
const withAlpha = (hex: string, alphaPct: number): string => {
    const clean = hex.replace('#', '');
    if (clean.length !== 6) return hex; // ha nem standard hex, visszaadjuk változatlanul
    const alphaHex = Math.round((alphaPct / 100) * 255).toString(16).padStart(2, '0');
    return `#${clean}${alphaHex}`;
};

// =====================================================================
// 1. KLASSZIKUS NAPTÁR (CALENDAR_PORTRAIT / CALENDAR_LANDSCAPE)
// =====================================================================
const generateCalendarHtml = (config: BookConfiguration, landscape: boolean): string => {
    const year = config.calendarYear || new Date().getFullYear();
    const showNameDays = config.includeNameDays === true;
    const showEvents = config.includeEvents === true;
    const weekStart: 0 | 1 = config.calendarWeekStart ?? 1;
    const showWeekNumbers = config.calendarShowWeekNumbers !== false; // alapból true
    const showHolidays = config.calendarShowHolidays === true;
    const showMoonPhases = config.calendarShowMoonPhases === true;
    const accentColor = config.calendarAccentColor || '#4f46e5';
    const weekendColor = config.calendarWeekendColor || '#e11d48';

    const weekdayHeaders = getWeekdayHeaders(weekStart);
    let html = '';

    for (let m = 0; m < 12; m++) {
        const date = new Date(year, m, 1);
        const monthName = MONTHS[m];
        const isCurrent = m === new Date().getMonth() && year === new Date().getFullYear();

        // T3: minden hónap EGY védett konténerbe kerül — a tördelő a
        // page-break-after alapján pontosan oldaltörést tesz a hónapok közé.
        html += `<div class="${TEMPLATE_CLASS}" style="page-break-after: always;">`;

        html += `<div style="text-align: center; padding: 14px 0 8px 0;">
            <h1 style="margin: 0; font-size: ${landscape ? '30px' : '26px'}; font-weight: 900; letter-spacing: 2px; color: ${accentColor};">${year}.</h1>
            <div style="font-size: ${landscape ? '26px' : '20px'}; font-weight: 800; text-transform: uppercase; letter-spacing: 4px; color: #1e293b;">${monthName}</div>
            ${isCurrent ? `<div style="font-size: 10px; font-weight: bold; color: ${weekendColor}; margin-top: 2px;">★ EZ A HÓNAP ★</div>` : ''}
        </div>`;

        // Grid: hét szám oszlop (ha kell) + 7 nap
        const gridCols = showWeekNumbers ? 'repeat(8, 1fr)' : 'repeat(7, 1fr)';
        html += `<div style="display: grid; grid-template-columns: ${gridCols}; border-top: 1px solid #cbd5e1; border-left: 1px solid #cbd5e1; background: #ffffff;">`;

        if (showWeekNumbers) {
            html += `<div style="padding: 8px 4px; border-right: 1px solid #cbd5e1; border-bottom: 1px solid #cbd5e1; background: ${withAlpha(accentColor, 10)}; font-weight: 900; text-align: center; font-size: 10px; color: ${accentColor};">Hét</div>`;
        }
        weekdayHeaders.forEach((d, i) => {
            const isWeekendHeader = weekStart === 0 ? (i === 0 || i === 6) : (i === 5 || i === 6);
            html += `<div style="padding: 8px 4px; border-right: 1px solid #cbd5e1; border-bottom: 1px solid #cbd5e1; background: ${withAlpha(accentColor, 10)}; font-weight: bold; text-align: center; font-size: 11px; color: ${isWeekendHeader ? weekendColor : accentColor};">${d}</div>`;
        });

        const startDay = getFirstDayOffset(year, m, weekStart);
        const firstWeek = isoWeekNumber(date);
        const daysInMonth = new Date(year, m + 1, 0).getDate();

        // Üres cellák a hónap elején
        if (showWeekNumbers) {
            html += `<div style="padding: 6px 4px; border-right: 1px solid #e2e8f0; border-bottom: 1px solid #e2e8f0; background: #f8fafc; font-size: 9px; font-weight: bold; text-align: center; color: #94a3b8;">${firstWeek}</div>`;
        }
        for (let i = 0; i < startDay; i++) {
            html += `<div style="padding: 6px; border-right: 1px solid #e2e8f0; border-bottom: 1px solid #e2e8f0; background: #fdfbf7;"></div>`;
        }

        // Napok
        for (let d = 1; d <= daysInMonth; d++) {
            const currentDate = new Date(year, m, d);
            const dow = currentDate.getDay();
            const isWeekend = dow === 0 || dow === 6;
            const dateStr = `${year}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
            const events = showEvents ? (config.discoveredEvents || []).filter((e: any) => e && e.date === dateStr) : [];
            const nameDays = showNameDays ? (NAMEDAYS[`${m + 1}-${d}`] || '') : '';
            const holiday = showHolidays ? (HOLIDAYS[`${m + 1}-${d}`] || '') : '';
            const moon = showMoonPhases ? getMoonPhase(currentDate) : null;
            const isToday = d === new Date().getDate() && m === new Date().getMonth() && year === new Date().getFullYear();
            const weekNumCell = showWeekNumbers ? isoWeekNumber(currentDate) : 0;
            const prevWeekNum = showWeekNumbers && d > 1 ? isoWeekNumber(new Date(year, m, d - 1)) : weekNumCell;

            if (showWeekNumbers && weekNumCell !== prevWeekNum) {
                html += `<div style="padding: 6px 4px; border-right: 1px solid #e2e8f0; border-bottom: 1px solid #e2e8f0; background: #f8fafc; font-size: 9px; font-weight: bold; text-align: center; color: #94a3b8;">${weekNumCell}</div>`;
            }

            const cellBg = isToday
                ? withAlpha(accentColor, 12)
                : (holiday ? '#fef2f2' : (isWeekend ? '#fff1f2' : '#ffffff'));
            const dayColor = holiday ? weekendColor : (isWeekend ? weekendColor : '#334155');

            html += `
                <div style="min-height: ${landscape ? '72px' : '88px'}; padding: 4px 6px; border-right: 1px solid #e2e8f0; border-bottom: 1px solid #e2e8f0; background: ${cellBg}; ${isToday ? `outline: 2px solid ${accentColor}; outline-offset: -2px;` : ''} position: relative;">
                    <div style="display: flex; justify-content: space-between; align-items: baseline;">
                        <span style="font-weight: 900; font-size: ${landscape ? '15px' : '14px'}; color: ${dayColor};">${d}</span>
                        ${moon ? `<span title="${moon.name}" style="font-size: 11px;">${moon.emoji}</span>` : ''}
                    </div>
                    ${holiday ? `<div style="font-size: 8px; color: ${weekendColor}; font-weight: 700; margin-top: 1px; line-height: 1.2;">${holiday}</div>` : ''}
                    ${nameDays ? `<div style="font-size: 8px; color: ${accentColor}; font-weight: 600; margin-top: ${holiday ? '1px' : '0'}; line-height: 1.2;">${nameDays}</div>` : ''}
                    ${events.length > 0 ? `<div style="font-size: 8px; margin-top: 3px; line-height: 1.25;">${events.map((e: any) => `<div style="background: ${withAlpha(accentColor, 10)}; padding: 2px 3px; border-radius: 3px; margin-bottom: 2px; border-left: 2px solid ${accentColor}; overflow: hidden; white-space: nowrap; text-overflow: ellipsis;"><b>${e.title || ''}</b></div>`).join('')}</div>` : ''}
                </div>
            `;
        }

        html += `</div>`;
        html += `</div>`; // ${TEMPLATE_CLASS} zárás (hónap konténer)
    }

    return html;
};
// =====================================================================
// SZOKÁSKÖVETŐ NAPTÁR (CALENDAR_HABIT)
// — Havi rács, minden nap mellett 3 kipipálható szokás-sáv
// =====================================================================
const generateCalendarHabitHtml = (config: BookConfiguration): string => {
    const year = config.calendarYear || new Date().getFullYear();
    const weekStart: 0 | 1 = config.calendarWeekStart ?? 1;
    const showHolidays = config.calendarShowHolidays !== false;
    const accentColor = config.calendarAccentColor || '#059669';
    const weekendColor = config.calendarWeekendColor || '#dc2626';
    const weekdayHeaders = getWeekdayHeaders(weekStart);
    const habitLabels = (config as any).habitLabels as string[] | undefined;
    const habits = (habitLabels && habitLabels.length ? habitLabels : ['Mozgás', 'Olvasás', 'Vízivás']).slice(0, 3);

    let html = '';
    for (let m = 0; m < 12; m++) {
        const date = new Date(year, m, 1);
        const monthName = MONTHS[m];
        const isCurrent = m === new Date().getMonth() && year === new Date().getFullYear();
        const startDay = getFirstDayOffset(year, m, weekStart);
        const daysInMonth = new Date(year, m + 1, 0).getDate();

        html += `<div class="${TEMPLATE_CLASS}" style="page-break-after: always;">`;
        html += `<div style="text-align: center; padding: 14px 0 8px 0;">
            <h1 style="margin: 0; font-size: 26px; font-weight: 900; letter-spacing: 2px; color: ${accentColor};">${year}.</h1>
            <div style="font-size: 20px; font-weight: 800; text-transform: uppercase; letter-spacing: 4px; color: #1e293b;">${monthName}</div>
            ${isCurrent ? `<div style="font-size: 10px; font-weight: bold; color: ${weekendColor}; margin-top: 2px;">★ EZ A HÓNAP ★</div>` : ''}
        </div>`;

        // Jelmagyarázat (3 szokás)
        html += `<div style="display: flex; gap: 14px; justify-content: center; flex-wrap: wrap; margin-bottom: 10px;">`;
        habits.forEach((label, i) => {
            html += `<span style="display: inline-flex; align-items: center; gap: 6px; font-size: 11px; font-weight: 700; color: #334155;">
                <span style="display: inline-block; width: 10px; height: 10px; border-radius: 3px; background: ${withAlpha(accentColor, 25 + i * 20)}; border: 1px solid ${accentColor};"></span>${label}</span>`;
        });
        html += `</div>`;

        html += `<div style="display: grid; grid-template-columns: repeat(7, 1fr); border-top: 1px solid #cbd5e1; border-left: 1px solid #cbd5e1; background: #ffffff;">`;
        weekdayHeaders.forEach((d, i) => {
            const isWeekendHeader = weekStart === 0 ? (i === 0 || i === 6) : (i === 5 || i === 6);
            html += `<div style="padding: 8px 4px; border-right: 1px solid #cbd5e1; border-bottom: 1px solid #cbd5e1; background: ${withAlpha(accentColor, 10)}; font-weight: bold; text-align: center; font-size: 11px; color: ${isWeekendHeader ? weekendColor : accentColor};">${d}</div>`;
        });

        for (let i = 0; i < startDay; i++) {
            html += `<div style="min-height: 84px; padding: 6px; border-right: 1px solid #e2e8f0; border-bottom: 1px solid #e2e8f0; background: #fdfbf7;"></div>`;
        }

        for (let d = 1; d <= daysInMonth; d++) {
            const currentDate = new Date(year, m, d);
            const dow = currentDate.getDay();
            const isWeekend = dow === 0 || dow === 6;
            const holiday = showHolidays ? (HOLIDAYS[`${m + 1}-${d}`] || '') : '';
            const isToday = d === new Date().getDate() && m === new Date().getMonth() && year === new Date().getFullYear();
            const cellBg = isToday ? withAlpha(accentColor, 12) : (holiday ? '#fef2f2' : (isWeekend ? '#fff7f7' : '#ffffff'));
            const dayColor = holiday ? weekendColor : (isWeekend ? weekendColor : '#334155');
            const squares = habits.map((_, hi) => `<span style="display: inline-block; width: 13px; height: 13px; margin: 1px; border-radius: 3px; border: 1px solid ${accentColor}; background: ${withAlpha(accentColor, 8 + hi * 8)};"></span>`).join('');

            html += `
                <div style="min-height: 84px; padding: 5px 6px; border-right: 1px solid #e2e8f0; border-bottom: 1px solid #e2e8f0; background: ${cellBg}; ${isToday ? `outline: 2px solid ${accentColor}; outline-offset: -2px;` : ''}">
                    <div style="font-weight: 900; font-size: 14px; color: ${dayColor};">${d}</div>
                    ${holiday ? `<div style="font-size: 8px; color: ${weekendColor}; font-weight: 700; line-height: 1.2; margin-bottom: 3px;">${holiday}</div>` : ''}
                    <div style="display: flex; flex-wrap: wrap; margin-top: 4px;">${squares}</div>
                </div>
            `;
        }

        // Üres cellák a hónap végén (teljes rács)
        const trailing = (7 - ((startDay + daysInMonth) % 7)) % 7;
        for (let i = 0; i < trailing; i++) {
            html += `<div style="min-height: 84px; padding: 6px; border-right: 1px solid #e2e8f0; border-bottom: 1px solid #e2e8f0; background: #fdfbf7;"></div>`;
        }

        html += `</div>`;

        // Heti cél / összesítő sor
        html += `<div style="margin-top: 12px; padding: 10px 12px; border: 1px dashed ${accentColor}; border-radius: 10px; background: ${withAlpha(accentColor, 6)}; font-size: 11px; color: #334155;">
            <b style="color: ${accentColor};">Havi cél:</b> a szokások teljesítése — pipáld ki a megtett napokat. &nbsp;·&nbsp; <b style="color: ${accentColor};">Összesítés:</b> ____ / ${daysInMonth} nap
        </div>`;

        html += `</div>`;
    }
    return html;
};

const generateCalendarSquareHtml = (config: BookConfiguration): string => {
    const year = config.calendarYear || new Date().getFullYear();
    const showNameDays = config.includeNameDays !== false;
    const showEvents = config.includeEvents === true;
    const weekStart: 0 | 1 = config.calendarWeekStart ?? 1;
    const showWeekNumbers = config.calendarShowWeekNumbers !== false;
    const showHolidays = config.calendarShowHolidays !== false;
    const showMoonPhases = config.calendarShowMoonPhases === true;
    const accentColor = config.calendarAccentColor || '#4f46e5';
    const weekendColor = config.calendarWeekendColor || '#e11d48';
    const weekdayHeaders = getWeekdayHeaders(weekStart);
    const headerImage = config.calendarHeaderImage;
    // T3: explicit tartalomterület-magasság — a flex 60/40 osztás valódi
    // oldalarányokat adjon (a contentEl magassága auto, a height:100% magától
    // összeesne).
    const area = getContentAreaPx(config);

    let html = '';

    for (let m = 0; m < 12; m++) {
        const monthName = MONTHS[m];
        const isCurrent = m === new Date().getMonth() && year === new Date().getFullYear();
        const startDay = getFirstDayOffset(year, m, weekStart);
        const daysInMonth = new Date(year, m + 1, 0).getDate();
        const firstWeek = isoWeekNumber(new Date(year, m, 1));

        html += `<div class="${TEMPLATE_CLASS}" style="display: flex; flex-direction: column; height: ${area.h}px; page-break-after: always;">`;

        // --- Kép / placeholder (felső 60%) ---
        const photoBg = headerImage
            ? `url('${headerImage}') center/cover`
            : `linear-gradient(135deg, ${withAlpha(accentColor, 18)} 0%, #f3e8ff 100%)`;
        html += `<div style="flex: 0 0 60%; background: ${photoBg}; border-radius: 14px; margin: 8px; display: flex; align-items: center; justify-content: center; min-height: 320px; border: 2px dashed ${accentColor}; position: relative; overflow: hidden;">
            ${!headerImage ? `<div style="text-align: center; color: ${accentColor}; font-family: Georgia, serif;">
                <div style="font-size: 36px; margin-bottom: 8px;">📷</div>
                <div style="font-size: 14px; letter-spacing: 4px; font-weight: 700; text-transform: uppercase;">Ide Kerül a Fotó</div>
                <div style="font-size: 10px; margin-top: 6px; color: #64748b; letter-spacing: 2px;">${monthName.toLowerCase()} · ${year}</div>
            </div>` : ''}
            <div style="position: absolute; bottom: 12px; left: 12px; right: 12px; display: flex; justify-content: space-between; align-items: end;">
                <div>
                    <div style="font-size: 11px; letter-spacing: 4px; text-transform: uppercase; color: #ffffff; text-shadow: 0 2px 8px rgba(0,0,0,0.7); font-weight: 700; font-family: Georgia, serif;">${year}</div>
                    <div style="font-size: 30px; font-weight: 900; text-transform: uppercase; letter-spacing: 6px; color: #ffffff; text-shadow: 0 2px 12px rgba(0,0,0,0.8); font-family: Georgia, serif;">${monthName}</div>
                </div>
                ${isCurrent ? `<div style="background: ${accentColor}; color: white; font-size: 9px; padding: 4px 10px; border-radius: 12px; font-weight: 800; letter-spacing: 2px;">EZ A HÓNAP</div>` : ''}
            </div>
        </div>`;

        // --- Naptár rács (alsó 40%) ---
        const gridCols = showWeekNumbers ? 'repeat(8, 1fr)' : 'repeat(7, 1fr)';
        html += `<div style="flex: 0 0 40%; padding: 0 8px 8px 8px;">
            <div style="display: grid; grid-template-columns: ${gridCols}; border-top: 1px solid #cbd5e1; border-left: 1px solid #cbd5e1; background: #ffffff; border-radius: 0 0 10px 10px; overflow: hidden;">`;

        if (showWeekNumbers) {
            html += `<div style="padding: 4px 2px; border-right: 1px solid #cbd5e1; border-bottom: 1px solid #cbd5e1; background: ${withAlpha(accentColor, 10)}; font-weight: 900; text-align: center; font-size: 9px; color: ${accentColor};">Ht</div>`;
        }
        weekdayHeaders.forEach((d, i) => {
            const isWeekendHeader = weekStart === 0 ? (i === 0 || i === 6) : (i === 5 || i === 6);
            html += `<div style="padding: 4px 2px; border-right: 1px solid #cbd5e1; border-bottom: 1px solid #cbd5e1; background: ${withAlpha(accentColor, 10)}; font-weight: bold; text-align: center; font-size: 10px; color: ${isWeekendHeader ? weekendColor : accentColor};">${d}</div>`;
        });

        if (showWeekNumbers) {
            html += `<div style="padding: 3px 2px; border-right: 1px solid #e2e8f0; border-bottom: 1px solid #e2e8f0; background: #f8fafc; font-size: 8px; font-weight: bold; text-align: center; color: #94a3b8;">${firstWeek}</div>`;
        }
        for (let i = 0; i < startDay; i++) {
            html += `<div style="padding: 3px; border-right: 1px solid #e2e8f0; border-bottom: 1px solid #e2e8f0; background: #fdfbf7;"></div>`;
        }

        for (let d = 1; d <= daysInMonth; d++) {
            const currentDate = new Date(year, m, d);
            const dow = currentDate.getDay();
            const isWeekend = dow === 0 || dow === 6;
            const nameDays = showNameDays ? (NAMEDAYS[`${m + 1}-${d}`] || '') : '';
            const holiday = showHolidays ? (HOLIDAYS[`${m + 1}-${d}`] || '') : '';
            const moon = showMoonPhases ? getMoonPhase(currentDate) : null;
            const isToday = d === new Date().getDate() && m === new Date().getMonth() && year === new Date().getFullYear();
            const weekNumCell = showWeekNumbers ? isoWeekNumber(currentDate) : 0;
            const prevWeekNum = showWeekNumbers && d > 1 ? isoWeekNumber(new Date(year, m, d - 1)) : weekNumCell;
            const dateStr = `${year}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
            const events = showEvents ? (config.discoveredEvents || []).filter((e: any) => e && e.date === dateStr) : [];

            if (showWeekNumbers && weekNumCell !== prevWeekNum) {
                html += `<div style="padding: 3px 2px; border-right: 1px solid #e2e8f0; border-bottom: 1px solid #e2e8f0; background: #f8fafc; font-size: 8px; font-weight: bold; text-align: center; color: #94a3b8;">${weekNumCell}</div>`;
            }

            const cellBg = isToday
                ? withAlpha(accentColor, 15)
                : (holiday ? '#fef2f2' : (isWeekend ? '#fff1f2' : '#ffffff'));
            const dayColor = holiday ? weekendColor : (isWeekend ? weekendColor : '#334155');

            html += `
                <div style="min-height: 36px; padding: 2px 3px; border-right: 1px solid #e2e8f0; border-bottom: 1px solid #e2e8f0; background: ${cellBg}; ${isToday ? `outline: 2px solid ${accentColor}; outline-offset: -2px;` : ''} position: relative;">
                    <div style="display: flex; justify-content: space-between; align-items: baseline;">
                        <span style="font-weight: 900; font-size: 11px; color: ${dayColor};">${d}</span>
                        ${moon ? `<span style="font-size: 8px;" title="${moon.name}">${moon.emoji}</span>` : ''}
                    </div>
                    ${holiday ? `<div style="font-size: 6px; color: ${weekendColor}; font-weight: 700; line-height: 1.1; margin-top: 1px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${holiday}</div>` : ''}
                    ${nameDays && !holiday ? `<div style="font-size: 6px; color: ${accentColor}; font-weight: 600; line-height: 1.1; margin-top: 1px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${nameDays}</div>` : ''}
                    ${events && events.length > 0 ? `<div style="font-size: 5px; color: ${accentColor}; margin-top: 1px; line-height: 1.1; overflow: hidden; white-space: nowrap; text-overflow: ellipsis;">● ${events[0].title || ''}</div>` : ''}
                </div>
            `;
        }

        html += `</div></div></div>`;
    }

    return html;
};

// =====================================================================
// 3. ASZTALI HETI NAPTÁR (CALENDAR_DESK)
// — Egy oldal = egy hét; 7 nagy cella függőlegesen elrendezve
// =====================================================================
const generateCalendarDeskHtml = (config: BookConfiguration): string => {
    const year = config.calendarYear || new Date().getFullYear();
    const showNameDays = config.includeNameDays !== false;
    const showHolidays = config.calendarShowHolidays !== false;
    const showMoonPhases = config.calendarShowMoonPhases === true;
    const accentColor = config.calendarAccentColor || '#4f46e5';
    const weekendColor = config.calendarWeekendColor || '#e11d48';
    const weekStart: 0 | 1 = config.calendarWeekStart ?? 1;

    // Megkeressük a year év első hetének kezdetét a weekStart alapján
    const yearStart = new Date(year, 0, 1);
    const yearEnd = new Date(year + 1, 0, 1);
    const firstDow = yearStart.getDay(); // 0 = vasárnap
    const backOffset = weekStart === 0 ? firstDow : (firstDow === 0 ? 6 : firstDow - 1);
    const cursorStart = new Date(yearStart);
    cursorStart.setDate(yearStart.getDate() - backOffset);

    let html = '';
    const cursor = new Date(cursorStart);
    let weekIndex = 0;
    // T3: explicit tartalomterület-magasság a heti lapokhoz
    const area = getContentAreaPx(config);

    // Addig megyünk, amíg az év vége előtti hétre nem érünk
    while (cursor.getTime() < yearEnd.getTime()) {
        weekIndex++;

        // A hét 7 napja
        const weekDates: Date[] = [];
        for (let i = 0; i < 7; i++) {
            const d = new Date(cursor);
            d.setDate(cursor.getDate() + i);
            weekDates.push(d);
        }

        // Fejléc hónapneve: a hét első évben lévő napjának hónapja
        const firstInYear = weekDates.find(d => d.getFullYear() === year) || weekDates[0];
        const monthLabel = MONTHS[firstInYear.getMonth()];
        const weekNumber = isoWeekNumber(cursor);

        html += `<div class="${TEMPLATE_CLASS}" style="display: flex; flex-direction: column; height: ${area.h}px; padding: 14px; page-break-after: always;">`;

        // --- Fejléc ---
        html += `<div style="display: flex; justify-content: space-between; align-items: baseline; border-bottom: 3px solid ${accentColor}; padding-bottom: 10px; margin-bottom: 14px;">
            <div>
                <div style="font-size: 11px; font-weight: 700; letter-spacing: 4px; color: ${accentColor}; text-transform: uppercase;">${year}</div>
                <h2 style="margin: 2px 0 0 0; font-size: 30px; font-weight: 900; letter-spacing: 2px; color: #1e293b; text-transform: uppercase; font-family: Georgia, serif;">${monthLabel}</h2>
            </div>
            <div style="text-align: right;">
                <div style="font-size: 9px; font-weight: 700; letter-spacing: 2px; color: #64748b; text-transform: uppercase;">Hét</div>
                <div style="font-size: 36px; font-weight: 900; color: ${accentColor}; line-height: 1;">${weekNumber}</div>
            </div>
        </div>`;

        // --- 7 nagy cella függőlegesen ---
        html += `<div style="display: flex; flex-direction: column; gap: 6px; flex: 1;">`;
        weekDates.forEach((d) => {
            const dow = d.getDay();
            const isWeekend = dow === 0 || dow === 6;
            const isInYear = d.getFullYear() === year;
            const dayNum = d.getDate();
            const monthNum = d.getMonth() + 1;
            const nameDay = showNameDays && isInYear ? (NAMEDAYS[`${monthNum}-${dayNum}`] || '') : '';
            const holiday = showHolidays && isInYear ? (HOLIDAYS[`${monthNum}-${dayNum}`] || '') : '';
            const moon = showMoonPhases ? getMoonPhase(d) : null;
            const weekdayLabel = getWeekdayFull(dow, weekStart);
            const isToday = isInYear
                && d.getDate() === new Date().getDate()
                && d.getMonth() === new Date().getMonth()
                && d.getFullYear() === new Date().getFullYear();

            const dayColor = holiday ? weekendColor : (isWeekend ? weekendColor : accentColor);
            const cardBg = isToday
                ? withAlpha(accentColor, 10)
                : (holiday ? '#fef2f2' : (isWeekend ? '#fff1f2' : '#ffffff'));
            const cardBorder = isToday ? accentColor : (holiday ? weekendColor : '#e2e8f0');

            html += `
                <div style="display: grid; grid-template-columns: 96px 1fr; gap: 12px; border: 1px solid ${cardBorder}; border-radius: 10px; padding: 10px 14px; background: ${cardBg}; ${isToday ? `box-shadow: 0 0 0 2px ${accentColor};` : ''} min-height: 72px;">
                    <div style="text-align: center; border-right: 1px dashed ${cardBorder}; padding-right: 10px;">
                        <div style="font-size: 9px; font-weight: 800; letter-spacing: 2px; color: ${dayColor}; text-transform: uppercase;">${weekdayLabel}</div>
                        <div style="font-size: 34px; font-weight: 900; color: ${dayColor}; line-height: 1; font-family: Georgia, serif;">${isInYear ? dayNum : '–'}</div>
                        ${moon ? `<div style="font-size: 14px; margin-top: 2px;" title="${moon.name}">${moon.emoji}</div>` : '<div style="height: 16px;"></div>'}
                    </div>
                    <div style="display: flex; flex-direction: column; gap: 3px; min-width: 0;">
                        ${holiday ? `<div style="font-size: 11px; font-weight: 800; color: ${weekendColor};">★ ${holiday}</div>` : ''}
                        ${nameDay ? `<div style="font-size: 10px; color: ${accentColor}; font-weight: 600;">Névnap: ${nameDay}</div>` : ''}
                        ${(!holiday && !nameDay && isInYear) ? `<div style="font-size: 9px; color: #94a3b8; font-style: italic;">— nincs jeles esemény —</div>` : ''}
                        <div contenteditable="true" data-placeholder="Írj ide találkozókat, jegyzeteket…" style="font-size: 11px; color: #334155; min-height: 28px; padding: 5px 8px; border-radius: 6px; background: rgba(255,255,255,0.5); border: 1px dashed #cbd5e1; flex: 1; line-height: 1.4;"></div>
                    </div>
                </div>
            `;
        });
        html += `</div></div>`;

        cursor.setDate(cursor.getDate() + 7);
    }

    return html;
};

// =====================================================================
// 4. ÉVES FALI NAPTÁR (CALENDAR_WALL)
// — Mind a 12 hónap egy oldalon, 3x4 rácsban
// =====================================================================
const generateCalendarWallHtml = (config: BookConfiguration): string => {
    const year = config.calendarYear || new Date().getFullYear();
    const showHolidays = config.calendarShowHolidays !== false;
    const showMoonPhases = config.calendarShowMoonPhases === true;
    const accentColor = config.calendarAccentColor || '#4f46e5';
    const weekendColor = config.calendarWeekendColor || '#e11d48';
    const weekStart: 0 | 1 = config.calendarWeekStart ?? 1;
    const weekdayHeaders = getWeekdayHeaders(weekStart);

    let html = `<div class="${TEMPLATE_CLASS}" style="padding: 16px; page-break-after: always;">`;

    // --- Év címe ---
    html += `<div style="text-align: center; margin-bottom: 12px;">
        <div style="font-size: 10px; font-weight: 700; letter-spacing: 6px; color: #64748b; text-transform: uppercase;">Éves fali naptár</div>
        <h1 style="margin: 2px 0; font-size: 40px; font-weight: 900; letter-spacing: 4px; color: ${accentColor}; font-family: Georgia, serif;">${year}</h1>
    </div>`;

    // --- 3x4 rács ---
    html += `<div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px;">`;

    for (let m = 0; m < 12; m++) {
        const monthName = MONTHS[m];
        const startDay = getFirstDayOffset(year, m, weekStart);
        const daysInMonth = new Date(year, m + 1, 0).getDate();
        const isCurrent = m === new Date().getMonth() && year === new Date().getFullYear();
        const monthShort = monthName.substring(0, 3).toUpperCase();

        html += `<div style="border: 1px solid #cbd5e1; border-radius: 6px; overflow: hidden; background: #ffffff; ${isCurrent ? `box-shadow: 0 0 0 2px ${accentColor};` : ''}">`;

        // Hónap fejléce
        html += `<div style="background: ${accentColor}; color: white; padding: 5px 6px; font-size: 12px; font-weight: 800; text-transform: uppercase; letter-spacing: 2px; text-align: center; font-family: Georgia, serif;">${monthName}</div>`;

        // Hét napjai (apró fejléc)
        html += `<div style="display: grid; grid-template-columns: repeat(7, 1fr); background: ${withAlpha(accentColor, 10)};">`;
        weekdayHeaders.forEach((d, i) => {
            const isWeekendHeader = weekStart === 0 ? (i === 0 || i === 6) : (i === 5 || i === 6);
            html += `<div style="padding: 2px 0; text-align: center; font-size: 7px; font-weight: 800; color: ${isWeekendHeader ? weekendColor : accentColor};">${d}</div>`;
        });
        html += `</div>`;

        // Napok rácsa
        html += `<div style="display: grid; grid-template-columns: repeat(7, 1fr); background: #ffffff;">`;
        for (let i = 0; i < startDay; i++) {
            html += `<div style="padding: 2px; min-height: 14px; border-right: 1px solid #f1f5f9; border-bottom: 1px solid #f1f5f9; background: #fdfbf7;"></div>`;
        }
        for (let d = 1; d <= daysInMonth; d++) {
            const currentDate = new Date(year, m, d);
            const dow = currentDate.getDay();
            const isWeekend = dow === 0 || dow === 6;
            const holiday = showHolidays ? (HOLIDAYS[`${m + 1}-${d}`] || '') : '';
            const moon = showMoonPhases ? getMoonPhase(currentDate) : null;
            const dayColor = holiday ? weekendColor : (isWeekend ? weekendColor : '#334155');
            const cellBg = holiday ? '#fef2f2' : (isWeekend ? '#fff1f2' : '#ffffff');

            const titleAttr = holiday ? ` title="${holiday}"` : '';
            html += `<div${titleAttr} style="padding: 1px 2px; min-height: 14px; border-right: 1px solid #f1f5f9; border-bottom: 1px solid #f1f5f9; background: ${cellBg}; position: relative; cursor: ${holiday ? 'help' : 'default'};">
                <span style="font-size: 8px; font-weight: ${holiday ? '900' : '600'}; color: ${dayColor};">${d}</span>
                ${holiday ? `<span style="position: absolute; top: 0; right: 1px; font-size: 5px; color: ${weekendColor};" title="${holiday}">●</span>` : ''}
                ${moon ? `<span style="position: absolute; bottom: 0; right: 1px; font-size: 5px;" title="${moon.name}">${moon.icon}</span>` : ''}
            </div>`;
        }
        html += `</div></div>`;
    }

    html += `</div>`;

    // --- Jelmagyarázat ---
    html += `<div style="margin-top: 12px; padding: 8px 14px; background: ${withAlpha(accentColor, 5)}; border-radius: 8px; display: flex; gap: 20px; font-size: 9px; color: #475569; align-items: center; flex-wrap: wrap;">
        <span style="font-weight: 800; color: ${accentColor}; letter-spacing: 2px; text-transform: uppercase;">Jelmagyarázat:</span>
        ${showHolidays ? `<span><span style="color: ${weekendColor}; font-weight: 900;">●</span> Állami ünnep / jeles nap</span>` : ''}
        <span><span style="background: #fff1f2; padding: 0 4px; color: ${weekendColor}; font-weight: 700;">Vasárnap</span> Hétvége</span>
        ${showMoonPhases ? `<span><span style="color: #475569;">${'🌑'}</span> Holdfázis</span>` : ''}
    </div>`;

    html += `</div>`;

    return html;
};

// =====================================================================
// 5. MŰVÉSZI STÍLUSÚ NAPTÁR (CALENDAR_PLANNER)
// — Dekoratív keretek, serif tipográfia, holdfázisokkal
// =====================================================================
const generateCalendarPlannerHtml = (config: BookConfiguration): string => {
    const year = config.calendarYear || new Date().getFullYear();
    const showNameDays = config.includeNameDays !== false;
    const weekStart: 0 | 1 = config.calendarWeekStart ?? 1;
    const showWeekNumbers = config.calendarShowWeekNumbers !== false;
    const showHolidays = config.calendarShowHolidays !== false;
    const showMoonPhases = config.calendarShowMoonPhases === true;
    // Művészeti stílusnál mélyebb lila / arany színeket használunk alapértelmezetten
    const accentColor = config.calendarAccentColor || '#7c3aed';
    const weekendColor = config.calendarWeekendColor || '#b91c1c';
    const weekdayHeaders = getWeekdayHeaders(weekStart);

    let html = '';

    for (let m = 0; m < 12; m++) {
        const monthName = MONTHS[m];
        const isCurrent = m === new Date().getMonth() && year === new Date().getFullYear();
        const startDay = getFirstDayOffset(year, m, weekStart);
        const daysInMonth = new Date(year, m + 1, 0).getDate();
        const firstWeek = isoWeekNumber(new Date(year, m, 1));

        html += `<div class="${TEMPLATE_CLASS}" style="page-break-after: always; padding: 24px; min-height: 600px;">
            <div style="border: 3px double ${accentColor}; padding: 16px; position: relative; min-height: 540px; background: #fdfbf7;">
                <div style="position: absolute; top: 6px; left: 6px; right: 6px; bottom: 6px; border: 1px solid ${accentColor}; pointer-events: none;"></div>
                <div style="position: absolute; top: 14px; left: 14px; right: 14px; bottom: 14px; border: 1px dashed ${withAlpha(accentColor, 50)}; pointer-events: none;"></div>

                <!-- Hónap címe -->
                <div style="text-align: center; padding: 28px 0 18px 0; position: relative; font-family: 'Georgia', 'Garamond', serif;">
                    <div style="font-size: 10px; letter-spacing: 8px; text-transform: uppercase; color: ${accentColor}; font-style: italic;">Anno Domini</div>
                    <div style="font-size: 48px; font-weight: 900; color: ${accentColor}; letter-spacing: 4px; margin: 4px 0; line-height: 1;">${year}</div>
                    <div style="font-size: 36px; font-weight: 700; color: #1e293b; letter-spacing: 6px; text-transform: uppercase; margin-top: 6px;">${monthName}</div>
                    ${isCurrent ? `<div style="margin-top: 8px; font-size: 11px; color: ${weekendColor}; font-style: italic; letter-spacing: 2px;">~ Jelen Hónap ~</div>` : ''}
                    <div style="margin-top: 12px; font-size: 10px; color: ${accentColor}; letter-spacing: 4px;">✦  ❦  ✦</div>
                </div>

                <!-- Naptár rács -->
                <div style="margin: 0 12px;">
        `;

        const gridCols = showWeekNumbers ? 'repeat(8, 1fr)' : 'repeat(7, 1fr)';
        html += `<div style="display: grid; grid-template-columns: ${gridCols}; border-top: 1px solid ${accentColor}; border-left: 1px solid ${accentColor}; background: #fdfbf7;">`;

        if (showWeekNumbers) {
            html += `<div style="padding: 6px 2px; border-right: 1px solid ${accentColor}; border-bottom: 1px solid ${accentColor}; background: ${withAlpha(accentColor, 10)}; font-weight: 900; text-align: center; font-size: 9px; color: ${accentColor}; font-family: 'Georgia', serif;">Hét</div>`;
        }
        weekdayHeaders.forEach((d, i) => {
            const isWeekendHeader = weekStart === 0 ? (i === 0 || i === 6) : (i === 5 || i === 6);
            html += `<div style="padding: 6px 2px; border-right: 1px solid ${accentColor}; border-bottom: 1px solid ${accentColor}; background: ${withAlpha(accentColor, 10)}; font-weight: bold; text-align: center; font-size: 10px; color: ${isWeekendHeader ? weekendColor : accentColor}; font-family: 'Georgia', serif;">${d}</div>`;
        });

        if (showWeekNumbers) {
            html += `<div style="padding: 4px 2px; border-right: 1px solid ${withAlpha(accentColor, 50)}; border-bottom: 1px solid ${withAlpha(accentColor, 50)}; background: #fdfbf7; font-size: 8px; font-weight: bold; text-align: center; color: #94a3b8; font-family: 'Georgia', serif;">${firstWeek}</div>`;
        }
        for (let i = 0; i < startDay; i++) {
            html += `<div style="padding: 4px; border-right: 1px solid ${withAlpha(accentColor, 50)}; border-bottom: 1px solid ${withAlpha(accentColor, 50)}; background: #fdfbf7;"></div>`;
        }

        for (let d = 1; d <= daysInMonth; d++) {
            const currentDate = new Date(year, m, d);
            const dow = currentDate.getDay();
            const isWeekend = dow === 0 || dow === 6;
            const nameDays = showNameDays ? (NAMEDAYS[`${m + 1}-${d}`] || '') : '';
            const holiday = showHolidays ? (HOLIDAYS[`${m + 1}-${d}`] || '') : '';
            const moon = showMoonPhases ? getMoonPhase(currentDate) : null;
            const isToday = d === new Date().getDate() && m === new Date().getMonth() && year === new Date().getFullYear();
            const weekNumCell = showWeekNumbers ? isoWeekNumber(currentDate) : 0;
            const prevWeekNum = showWeekNumbers && d > 1 ? isoWeekNumber(new Date(year, m, d - 1)) : weekNumCell;

            if (showWeekNumbers && weekNumCell !== prevWeekNum) {
                html += `<div style="padding: 4px 2px; border-right: 1px solid ${withAlpha(accentColor, 50)}; border-bottom: 1px solid ${withAlpha(accentColor, 50)}; background: #fdfbf7; font-size: 8px; font-weight: bold; text-align: center; color: #94a3b8; font-family: 'Georgia', serif;">${weekNumCell}</div>`;
            }

            const cellBg = isToday
                ? withAlpha(accentColor, 15)
                : (holiday ? '#fef2f2' : (isWeekend ? '#fff1f2' : '#fdfbf7'));
            const dayColor = holiday ? weekendColor : (isWeekend ? weekendColor : '#1e293b');

            html += `
                <div style="min-height: 58px; padding: 3px 4px; border-right: 1px solid ${withAlpha(accentColor, 50)}; border-bottom: 1px solid ${withAlpha(accentColor, 50)}; background: ${cellBg}; ${isToday ? `outline: 2px solid ${accentColor}; outline-offset: -2px;` : ''} position: relative; font-family: 'Georgia', 'Garamond', serif;">
                    <div style="display: flex; justify-content: space-between; align-items: baseline;">
                        <span style="font-weight: 900; font-size: 13px; color: ${dayColor};">${d}</span>
                        ${moon ? `<span style="font-size: 10px;" title="${moon.name}">${moon.emoji}</span>` : ''}
                    </div>
                    ${holiday ? `<div style="font-size: 7px; color: ${weekendColor}; font-weight: 700; margin-top: 1px; line-height: 1.15; font-style: italic;">${holiday}</div>` : ''}
                    ${nameDays ? `<div style="font-size: 7px; color: ${accentColor}; font-weight: 600; margin-top: 1px; line-height: 1.15;">${nameDays}</div>` : ''}
                </div>
            `;
        }

        html += `</div></div>`;

        // --- Dekoratív lábléc ---
        html += `
                    <div style="text-align: center; margin-top: 18px; font-family: 'Georgia', serif; color: ${accentColor}; font-size: 11px; letter-spacing: 4px;">✦  ❦  ✦  ❦  ✦</div>
                    <div style="text-align: center; margin-top: 4px; font-family: 'Georgia', serif; color: #94a3b8; font-size: 8px; font-style: italic; letter-spacing: 2px;">„${monthName} hónap — ${year}”</div>
                </div>
            </div>
        `;
    }

    return html;
};

// --- ÚJSÁG: MOZAIK / MAGAZIN ELRENDElÉS ---
// Különböző méretű cikkblokkok, amelyek eltérő számú rácsoszlopot foglalnak el,
// eltérő háttérszínekkel, keretekkel és tipográfiai arculattal.
const generateNewspaperMosaicHtml = (config: BookConfiguration): string => {
    const today = new Date();
    const dateStr = today.toLocaleDateString('hu-HU', { year: 'numeric', month: 'long', day: 'numeric' });

    const article = (kicker: string, kickerColor: string, title: string, text: string, span: number, bg: string, border: string, rows = 1) => `
        <div style="grid-column: span ${span}; ${rows > 1 ? `grid-row: span ${rows};` : ''} background: ${bg}; border: 1px solid ${border}; border-radius: 10px; padding: 12px; display: flex; flex-direction: column; gap: 6px; box-shadow: 0 1px 3px rgba(0,0,0,0.06);">
            <div style="font-size: 9px; font-weight: 900; text-transform: uppercase; letter-spacing: 1px; color: ${kickerColor};">${kicker}</div>
            <div style="font-size: ${span >= 3 ? '24px' : '16px'}; font-weight: 900; line-height: 1.15; color: #0f172a;">${title}</div>
            <div style="font-size: 11px; line-height: 1.5; color: #334155;">${text}</div>
        </div>`;

    const imageBlock = (label: string, span: number, h = 110, bg = '#e2e8f0') => `
        <div style="grid-column: span ${span}; height: ${h}px; background: ${bg}; border-radius: 10px; display: flex; align-items: center; justify-content: center; border: 1px dashed #cbd5e1; color: #94a3b8; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 1px;">📷 ${label}</div>`;

    return `
        <!-- Újság: NEWSPAPER MOZAIK — védett sablonkonténerben -->
        <div class="${TEMPLATE_CLASS}" style="font-family: Georgia, 'Times New Roman', serif; page-break-after: always;">

        <!-- Lapterv (fejléc) -->
        <div style="text-align: center; border-bottom: 4px double #0f172a; padding-bottom: 6px; margin-bottom: 14px;">
            <div style="font-size: 11px; font-weight: 700; letter-spacing: 6px; color: #64748b;">${dateStr.toUpperCase()}</div>
            <h1 style="margin: 4px 0; font-size: 44px; font-weight: 900; letter-spacing: 2px; color: #0f172a;">${config.headerText || 'MAI HÍRLAP'}</h1>
            <div style="font-size: 10px; font-style: italic; color: #475569;">A független szerkesztőség napilapja — Mozaik kiadás</div>
        </div>

        <!-- Vezető cikk (2 oszlopos) -->
        <div style="display: grid; grid-template-columns: 2fr 1fr; gap: 12px; margin-bottom: 14px;">
            <div style="background: #0f172a; color: #f8fafc; border-radius: 12px; padding: 16px; display: flex; flex-direction: column; justify-content: space-between;">
                <div style="font-size: 10px; font-weight: 900; letter-spacing: 2px; color: #fbbf24; text-transform: uppercase;">Fő hír</div>
                <h2 style="margin: 8px 0; font-size: 30px; font-weight: 900; line-height: 1.1;">AZ AI MÁR A SZERKESZTŐSÉG VEZÉRIZLŐPULTJÁNÁL ÜL</h2>
                <p style="font-size: 12px; line-height: 1.5; color: #cbd5e1; margin: 0;">Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat.</p>
                <div style="font-size: 10px; font-weight: 700; color: #fbbf24; margin-top: 6px;">Tovább a 3. oldalon →</div>
            </div>
            ${imageBlock('FŐKÉP', 1, 160, '#dbeafe')}
        </div>

        <!-- MOZAIK 1: vegyes blokkok -->
        <h3 style="font-size: 13px; font-weight: 900; letter-spacing: 2px; color: #0f172a; border-bottom: 2px solid #0f172a; padding-bottom: 3px; margin: 0 0 10px 0;">■ MOZAIK — GAZDASÁG ÉS TECHNOLÓGIA</h3>
        <div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 14px;">
            ${article('Tech', '#2563eb', 'Új kvantumszámítógép érkezett a laborba', 'Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore.', 2, '#eff6ff', '#bfdbfe')}
            ${article('Gazdaság', '#059669', 'Rekordot döntött a tőzsde', 'Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia.', 1, '#ecfdf5', '#a7f3d0')}
            ${article('Időjárás', '#d97706', 'Napos hétvége várható', 'Ut enim ad minim veniam, quis nostrud exercitation ullamco.', 1, '#fffbeb', '#fde68a')}
            ${article('Kultúra', '#7c3aed', 'Könyvfesztivál a főtéren', 'Sed do eiusmod tempor incididunt ut labore et dolore magna.', 2, '#f5f3ff', '#ddd6fe')}
            ${imageBlock('INFORMIKUS', 1, 90, '#fee2e2')}
            ${article('Sport', '#dc2626', 'A válogatott győzelemmel kezdett', 'Consectetur adipiscing elit, sed do eiusmod tempor incididunt.', 1, '#fef2f2', '#fecaca')}
        </div>

        <!-- MOZAIK 2: magazin-kiemelés -->
        <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 12px; margin-bottom: 14px;">
            <div style="grid-column: span 1; grid-row: span 2; background: #111827; border-radius: 12px; padding: 14px; color: #f9fafb; display: flex; flex-direction: column; justify-content: space-between;">
                <div style="font-size: 9px; font-weight: 900; letter-spacing: 2px; color: #34d399; text-transform: uppercase;">Elemzés</div>
                <div>
                    <h4 style="margin: 0 0 6px 0; font-size: 22px; font-weight: 900; line-height: 1.15;">A HELYI KÖZÖSSÉGEK ÚJRAÉLÉSE</h4>
                    <p style="font-size: 11px; line-height: 1.5; color: #9ca3af; margin: 0;">Mélyinterjú három településsel, ahol a lakosság visszaköltözött a belvárosba.</p>
                </div>
                <div style="font-size: 10px; color: #34d399; font-weight: 700;">Olvass tovább →</div>
            </div>
            ${article('Vélemény', '#b45309', 'Miért fontos a helyi sajtó?', 'A helyi hírek formálják a közösséget — és fordítva.', 1, '#fef3c7', '#fcd34d')}
            ${imageBlock('PORTRÉ', 1, 100, '#fce7f3')}
            ${article('Interjú', '#0369a1', '"A jövő a fenntartható városoké"', 'Beszélgetés a városi tervezővel az élhető lakhatásról.', 2, '#f0f9ff', '#bae6fd')}
            ${article('Gasztro', '#be185d', 'A hét legjobb kávézói', 'Tíz hely, ahova érdemes betérni a hétvégén.', 1, '#fdf2f8', '#fbcfe8')}
        </div>

        <!-- Idézet kiemelés -->
        <div style="background: #f8fafc; border-left: 6px solid #4f46e5; padding: 12px 16px; margin-bottom: 14px; border-radius: 0 10px 10px 0;">
            <div style="font-size: 16px; font-style: italic; font-weight: 700; color: #1e293b;">„A hír az, amit valaki el akar titkolni — minden más reklám."</div>
            <div style="font-size: 10px; font-weight: 700; color: #4f46e5; margin-top: 4px; text-transform: uppercase; letter-spacing: 1px;">— Szerkesztői gondolat</div>
        </div>

        <!-- Rövid hírek több hasábban -->
        <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; border-top: 3px solid #0f172a; padding-top: 10px;">
            ${[
            ['HuggingFace', 'Újabb 500 modell érkezett a hétvégén a közösségi hubra.'],
            ['Gemini', 'A Flash modellek már gyorsabbak a gondolatnál.'],
            ['Puter.js', 'Sikeres bejelentkezés minden platformon.'],
            ['Árak', 'A papír ára csökkent, a könyvek olcsóbbak lesznek.'],
            ['Könyvtár', 'A városi könyvtár éjjel-nappal nyitva tart.'],
            ['Oktatás', 'Új digitális tanmenet indul a középiskolákban.']
        ].map(([title, body]) => `
                <div style="border-bottom: 1px solid #e2e8f0; padding-bottom: 6px;">
                    <div style="font-size: 10px; font-weight: 900; color: #0f172a; text-transform: uppercase;">${title}</div>
                    <div style="font-size: 10px; color: #475569; line-height: 1.4;">${body}</div>
                </div>
            `).join('')}
        </div>

        <!-- Apróhirdetések -->
        <div style="margin-top: 14px; border: 2px solid #0f172a; padding: 10px; display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; background: #fdfbf7;">
            ${['ELADÓ: antik könyvszekrény, 40 000 Ft', 'KERESÜNK: junior szerkesztő, belváros', 'SZOLGÁLAT: könyvkötés, borítótervezés', 'CSERE: régi papírkötések új kiadásokra'].map(a => `
                <div style="font-size: 9px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; color: #334155;">${a}</div>
            `).join('')}
        </div>

        <div style="text-align: center; margin-top: 12px; font-size: 9px; letter-spacing: 3px; color: #94a3b8; border-top: 1px solid #e2e8f0; padding-top: 6px;">${config.footerText || '[OLDALSZÁM]'} · ${dateStr}</div>
        </div>
    `;
};

// --- NEWSPAPER CLASSIC (hagyományos napilap, 4 hasáb, serif) ---
const generateNewspaperClassicHtml = (config: BookConfiguration): string => {
    const today = new Date();
    const dateStr = today.toLocaleDateString('hu-HU', { year: 'numeric', month: 'long', day: 'numeric' });
    const accent = config.newspaperAccentColor || '#000000';
    const title = config.headerText || 'NAPLAP';
    const pageLabel = config.footerText || '— 1. oldal —';
    const year = today.getFullYear();

    // Szakaszcikk: szalagcím + alcím + szöveg, aláhúzott alszakaszokkal
    const article = (kicker: string, sub: string, body: string) => `
        <div style="margin-bottom: 12px; break-inside: avoid;">
            <div style="font-size: 10px; font-weight: 900; text-transform: uppercase; letter-spacing: 1px; color: ${accent}; border-bottom: 1px solid ${accent}; padding-bottom: 2px; margin-bottom: 4px;">${kicker}</div>
            <h3 style="margin: 0 0 3px 0; font-size: 17px; font-weight: 700; line-height: 1.2; color: #111;">${sub}</h3>
            <div style="font-size: 10.5px; line-height: 1.55; text-align: justify; color: #1a1a1a;">${body}</div>
        </div>`;

    // Aláhúzott alszakasz-fejléc
    const subHead = (label: string) => `
        <div style="text-transform: uppercase; font-size: 10px; font-weight: 700; letter-spacing: 1px; border-bottom: 1px solid #111; margin: 8px 0; padding-bottom: 2px; color: #111;">${label}</div>`;

    // Idézet (kiemelés)
    const pullQuote = (quote: string, source: string) => `
        <div style="margin: 12px 0; padding: 8px 0; border-top: 2px solid ${accent}; border-bottom: 2px solid ${accent}; text-align: center; break-inside: avoid;">
            <div style="font-size: 14px; font-style: italic; font-weight: 600; color: #111; line-height: 1.3;">„${quote}"</div>
            <div style="font-size: 9px; font-weight: 700; letter-spacing: 1px; text-transform: uppercase; color: ${accent}; margin-top: 4px;">— ${source}</div>
        </div>`;

    return `
        <!-- Újság: NEWSPAPER_CLASSIC (A/3, 4 hasáb) — védett sablonkonténerben -->
        <div class="${TEMPLATE_CLASS}" style="font-family: 'Times New Roman', Times, serif; color: #111; background: #fdfcf8; padding: 24px 28px; border: 1px solid #d4d4d4; page-break-after: always;">

        <!-- Fejléc: dátum | szalagcím | 200 Ft -->
        <div style="display: flex; align-items: flex-end; justify-content: space-between; border-bottom: 3px double ${accent}; padding-bottom: 8px; margin-bottom: 6px;">
            <div style="font-size: 10px; font-style: italic; color: #444; min-width: 160px;">${dateStr}</div>
            <h1 style="margin: 0; font-size: 42px; font-weight: 900; letter-spacing: 4px; text-align: center; color: ${accent};">${title}</h1>
            <div style="font-size: 10px; font-weight: 700; color: #444; min-width: 160px; text-align: right;">Ára: 200 Ft</div>
        </div>
        <div style="text-align: center; font-size: 9px; letter-spacing: 6px; text-transform: uppercase; color: #555; border-bottom: 1px solid #bbb; padding-bottom: 6px; margin-bottom: 14px;">A FÜGGETLEN NAPILAP — ${year}. ÉVFOLYAM</div>

        <!-- Fő szalagcím (címlap-fehér) -->
        <h2 style="margin: 0 0 12px 0; font-size: 30px; font-weight: 900; line-height: 1.1; text-align: center; color: #111; border-top: 1px solid ${accent}; border-bottom: 1px solid ${accent}; padding: 8px 0;">MÉG EGY NAP, ÉS MEGVÁLTOZIK A VILÁG</h2>

        <!-- 4 hasáb -->
        <div style="column-count: 4; column-gap: 18px; column-rule: 1px solid #ccc;">

            ${article('BELVÁROS', 'Megnyílt a történelmi könyvtár új szárnya', 'A város főterén álló, több mint százéves épület hétfőn újra megnyitotta kapuit. A felújítás során eredeti freskókat tártak fel, és a belső tér most már korszerű olvasótermekkel várja a látogatókat. A polcokon mintegy nyolcvanezer kötet kapott helyet, közülük több ritkaság is.')}

            ${subHead('Kiemelés')}

            ${article('GAZDASÁG', 'Csökken a papír ára, olcsóbbak a könyvek', 'A nyomdaipar több éves stagnálás után végre kedvező árakat kínál. A fűtési szezon kezdetével a papírgyárak ismét bővítik kapacitásaikat, így a könyvkiadás élénkülése várható a következő negyedévben.')}

            ${pullQuote('Az igazi hír az, amit valaki el akar titkolni — minden más csak hirdetés.', 'a főszerkesztő')}

            ${article('KULTÚRA', 'Fesztivál a város főterén', 'Három napon át tart a könyv- és sajtótörténeti fesztivál. Programok, vetítések, beszélgetések várják az érdeklődőket, a belépés mindenki számára ingyenes.')}

            ${subHead('Sport')}

            ${article('SPORT', 'A válogatott győzelemmel kezdett', 'A hazai csapat 2–1-re nyert a nyitómeccsen. A szurkolók még órákig a főtéren ünnepeltek, és az edző szerint a csapat formája ígéretes a folytatásra.')}

            ${article('IDŐJÁRÁS', 'Napos hétvége, enyhe éjszakák', 'A meteorológusok szerint az elkövetkező napokban sem csapadék, sem szélsőséges hőmérséklet nem várható. A naplemente 20:14-kor.')}

            ${subHead('Apróhirdetés')}

            ${article('HÍREK', 'Eladó antik könyvszekrény', 'Szekrény tölgyfából, réz fogantyúkkal, jó állapotban. Ára: 40 000 Ft. Érdeklődni a szerkesztőségben lehet munkanapokon 10 és 16 óra között.')}

            ${article('OKTATÁS', 'Új digitális tanmenet', 'A középiskolákban szeptembertől kötelező digitális tanmenetet vezetnek be a humán tárgyakban. A tankönyvek kiegészítő anyagai online elérhetők.')}

            ${article('KÜLFÖLD', 'Béketalálkozó a szomszédos országok között', 'A diplomáciai tárgyalások harmadik napján megállapodás született a kulturális csereprogram folytatásáról.')}

            ${pullQuote('Aki olvas, az sosem egyedül van.', 'egy régi szerkesztői mondás')}

            ${article('VELEMÉNY', 'Miért fontos a helyi sajtó?', 'A helyi hírek formálják a közösséget — és fordítva. Aki nem ismeri a saját környezetét, az nem is tud felelős döntéseket hozni a jövőjéről.')}

        </div>

        <!-- Oldalszám az alsó sarokban -->
        <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 14px; border-top: 2px solid ${accent}; padding-top: 6px;">
            <div style="font-size: 9px; font-style: italic; color: #555;">${pageLabel}</div>
            <div style="font-size: 9px; letter-spacing: 4px; color: ${accent}; font-weight: 700;">${dateStr}</div>
        </div>
        </div>
    `;
};

// --- NEWSPAPER MAGAZINE (modern magazin, 2 hasáb, Inter, türkiz) ---
const generateNewspaperMagazineHtml = (config: BookConfiguration): string => {
    const today = new Date();
    const dateStr = today.toLocaleDateString('hu-HU', { year: 'numeric', month: 'long', day: 'numeric' });
    const accent = config.newspaperAccentColor || '#14b8a6';
    const title = config.headerText || 'MAGAZIN';
    const pageLabel = config.footerText || '1. OLDAL';

    // Képhely (egységes placeholder stílus)
    const photo = (label: string, h = 200) =>
        `<div style="background: #e5e7eb; height: ${h}px; display: flex; align-items: center; justify-content: center; color: #94a3b8; font-weight: bold; border-radius: 8px; font-size: 11px; letter-spacing: 1px;">${label}</div>`;

    // Vízjel a háttérben (ha be van állítva)
    const watermark = config.newspaperBackgroundImage
        ? `<div style="position: absolute; inset: 0; background-image: url('${config.newspaperBackgroundImage}'); background-size: cover; background-position: center; opacity: 0.1; pointer-events: none; border-radius: 4px;"></div>`
        : '';

    // Magazin cikk: kicker + cím + szöveg, alatta vékony elválasztó
    const article = (kicker: string, head: string, body: string) => `
        <div style="margin-bottom: 16px; padding-bottom: 12px; border-bottom: 1px solid #e2e8f0; break-inside: avoid;">
            <div style="font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 2px; color: ${accent}; margin-bottom: 4px;">${kicker}</div>
            <h3 style="margin: 0 0 6px 0; font-size: 19px; font-weight: 800; line-height: 1.2; color: #0f172a;">${head}</h3>
            <p style="margin: 0; font-size: 11px; line-height: 1.65; color: #334155;">${body}</p>
        </div>`;

    return `
        <!-- Újság: NEWSPAPER_MAGAZINE (A/4, 2 hasáb) — védett sablonkonténerben -->
        <div class="${TEMPLATE_CLASS}" style="position: relative; font-family: 'Inter', 'Helvetica Neue', Arial, sans-serif; background: #ffffff; padding: 32px 36px; color: #0f172a; overflow: hidden; page-break-after: always;">
            ${watermark}
            <div style="position: relative; z-index: 1;">

            <!-- Fejléc -->
            <div style="display: flex; justify-content: space-between; align-items: baseline; border-bottom: 1px solid #e2e8f0; padding-bottom: 10px; margin-bottom: 24px;">
                <div style="font-size: 10px; font-weight: 700; letter-spacing: 3px; text-transform: uppercase; color: #64748b;">${dateStr}</div>
                <h1 style="margin: 0; font-size: 28px; font-weight: 800; letter-spacing: 8px; text-transform: uppercase; color: ${accent};">${title}</h1>
                <div style="font-size: 10px; font-weight: 700; letter-spacing: 2px; text-transform: uppercase; color: #64748b;">№ 1</div>
            </div>

            <!-- Címlap: nagy fotó + főcím -->
            <div style="margin-bottom: 24px;">
                <div style="margin-bottom: 12px;">${photo('IDE KERÜL A FOTÓ', 360)}</div>
                <div style="font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 3px; color: ${accent}; margin-bottom: 6px;">Főtéma</div>
                <h2 style="margin: 0 0 8px 0; font-size: 36px; font-weight: 800; line-height: 1.1; color: #0f172a;">A LASSÚ ÉLET MŰVÉSZETE</h2>
                <p style="margin: 0; font-size: 13px; line-height: 1.6; color: #475569; max-width: 75%;">Egyre többen választják a tudatos lassulást. Beszélgettünk három családdal, akik lemondtak a rohanásról, és a mély jelenlétet választották helyette — a reggeli kávé tompa fényénél.</p>
            </div>

            <!-- 2 hasáb -->
            <div style="column-count: 2; column-gap: 28px;">

                ${article('Interjú', '„A csend a luxus új formája"', 'A belsőépítésszel a tér és a figyelem kapcsolatáról beszélgettünk. Szerinte a minimalizmus nem lemondás, hanem fókusz: ami nem kerül a szobába, az helyet ad a fontosnak.')}

                ${article('Utazás', 'Egy hét Limnos szigetén', 'A görög sziget alig ismert sarkaiban kőből rakott házak, mély kékségű öböl és lassú napok várnak az utazóra, aki le tud tenni a telefonjáról.')}

                ${article('Gasztronómia', 'A fermentáció reneszánsza', 'A savanyítás ősi technikája visszatér a modern konyhákba: kimchi, kombucha és miso a főváros legújabb bisztróiban.')}

                <div style="margin-bottom: 16px;">${photo('TÁJLAP', 140)}</div>

                ${article('Design', 'A fenntartható bútor diadala', 'Újra divatosak az újrahasznosított anyagok és a kézműves technikák a bútortervezésben — a fenntarthatóság már nem kínosság, hanem esztétika.')}

                ${article('Wellness', 'Miért jó a hideg zuhany?', 'A tudomány szerint a reggeli hideg érintés javítja a keringést és a figyelmet, ráadásul a hangulatot is kimutathatóan emeli.')}

                ${article('Kultúra', 'Könyvfesztivál ősszel', 'A város főterén szeptember utolsó hétvégéjén könyv- és nyomdaünnep várja az érdeklődőket — belépés ingyenes, a programok magyar és angol nyelvűek.')}

            </div>

            <!-- Oldalszám kerekített dobozban -->
            <div style="display: flex; justify-content: center; margin-top: 28px;">
                <div style="background: ${accent}; color: #ffffff; padding: 6px 16px; border-radius: 999px; font-size: 11px; font-weight: 700; letter-spacing: 2px;">${pageLabel} · ${dateStr}</div>
            </div>

            </div>
        </div>
    `;
};

// --- NEWSPAPER TABLOID (szenzációs, 3 hasáb, Arial Black, vörös) ---
const generateNewspaperTabloidHtml = (config: BookConfiguration): string => {
    const today = new Date();
    const dateStr = today.toLocaleDateString('hu-HU', { year: 'numeric', month: 'long', day: 'numeric' });
    const accent = config.newspaperAccentColor || '#dc2626';
    const title = config.headerText || 'SZENZÁCIÓ!';
    const pageLabel = config.footerText || '1. OLDAL';

    // Képhely (egységes placeholder stílus)
    const photo = (label: string, h = 200) =>
        `<div style="background: #e5e7eb; height: ${h}px; display: flex; align-items: center; justify-content: center; color: #94a3b8; font-weight: bold; font-size: 12px; letter-spacing: 1px;">${label}</div>`;

    // Szenzációs cikk: vörös badge + hatalmas szalagcím + szöveg
    const sensation = (badge: string, head: string, body: string) => `
        <div style="margin-bottom: 12px; padding: 12px; background: #fff5f5; border-left: 6px solid ${accent}; border-radius: 4px; break-inside: avoid;">
            <div style="display: inline-block; background: ${accent}; color: #ffffff; padding: 3px 8px; font-size: 10px; font-weight: 900; letter-spacing: 1px; border-radius: 2px; margin-bottom: 6px;">${badge}</div>
            <h3 style="margin: 0 0 4px 0; font-size: 21px; font-weight: 900; line-height: 1.1; color: #1a1a1a; text-transform: uppercase;">${head}</h3>
            <p style="margin: 0; font-size: 11px; line-height: 1.5; color: #1f2937;">${body}</p>
        </div>`;

    return `
        <!-- Újság: NEWSPAPER_TABLOID (A/3, 3 hasáb) — védett sablonkonténerben -->
        <div class="${TEMPLATE_CLASS}" style="font-family: 'Arial Black', 'Arial Bold', Arial, sans-serif; background: #ffffff; padding: 20px 24px; color: #1a1a1a; page-break-after: always;">

        <!-- Fejléc: dupla vörös szegély -->
        <div style="display: flex; justify-content: space-between; align-items: center; border-top: 6px solid ${accent}; border-bottom: 6px solid ${accent}; padding: 8px 0;">
            <div style="font-size: 11px; font-weight: 900; color: #555555; letter-spacing: 1px;">${dateStr}</div>
            <div style="font-size: 11px; font-weight: 900; color: ${accent}; letter-spacing: 2px;">ÁRA: 290 Ft</div>
        </div>

        <!-- Hatalmas szalagcím (48pt+) -->
        <h1 style="margin: 14px 0 4px 0; font-size: 64px; font-weight: 900; line-height: 1; text-align: center; color: ${accent}; letter-spacing: -1px;">${title}</h1>
        <div style="text-align: center; font-size: 14px; font-weight: 900; color: #1a1a1a; letter-spacing: 2px; margin-bottom: 12px;">MINDENKI TUDNI AKARJA, HOGY MI TÖRTÉNT!</div>

        <!-- Címoldali nagy fotó -->
        <div style="margin-bottom: 14px;">${photo('IDE KERÜL A FŐ FOTÓ', 280)}</div>

        <!-- 3 hasáb: 6 szenzációs cikk -->
        <div style="column-count: 3; column-gap: 16px;">

            ${sensation('SOKK!', 'Meglepetés a könyvesboltban', 'A vásárlók hitetlenkedve álltak a polcok előtt: a legújabb bestseller árát a felére csökkentették! „Ezt látni kellett" — mondta egy szemtanú, aki aznap reggel még a hidegtől is reszketett.')}

            ${sensation('BOTRÁNY!', 'Kiderült: a főszerkesztő is AI-t használ', 'Aki évek óta keményen bírálta a technológiát, most saját maga került a középpontba. A szerkesztőségben senki sem akart nyilatkozni, de a pletykák már nem állhatók.')}

            ${sensation('EXKLUZÍV!', 'Csillagászati felfedezés', 'A csillagászok egy új bolygót azonosítottak, amelyen talán élet is lehet. A hír világszerte megdöbbentette a szakembereket és az amatőröket egyaránt.')}

            ${sensation('DRÁMA!', 'A városi maraton megállíthatatlan', 'Több ezren indultak el a hajnali órákban, és a végén mindenki célba ért. A rendezők is meglepődtek: soha nem volt még ilyen mértékű induló.')}

            ${sensation('REJTELY!', 'Ki írta a névtelen levelet?', 'A szerkesztőségben egy évtizedes titok oldódhat meg — hamarosan kiderül, ki áll a rejtélyes sorok mögött, amelyek évek óta érkeznek.')}

            ${sensation('SZUPERHÍR!', 'Ingyenes a belépés a fesztiválra', 'Csak ma és holnap, mindenki számára nyitva áll a programsorozat a főtéren — és a hideg étel is bőségesen várja az érkezőket.')}

        </div>

        <!-- Vörös idézet kiemelés (teljes szélesség) -->
        <div style="margin-top: 14px; background: ${accent}; color: #ffffff; padding: 14px; text-align: center;">
            <div style="font-size: 22px; font-weight: 900; letter-spacing: 1px;">„EZT MINDENKINEK LÁTNIA KELL!"</div>
            <div style="font-size: 11px; font-weight: 700; letter-spacing: 2px; margin-top: 4px;">— EGY TANÚ VALLOMÁSA</div>
        </div>

        <!-- Oldalszám -->
        <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 14px; border-top: 4px solid ${accent}; padding-top: 8px;">
            <div style="font-size: 12px; font-weight: 900; color: ${accent}; letter-spacing: 2px;">${pageLabel}</div>
            <div style="font-size: 11px; font-weight: 900; color: #555555;">${dateStr}</div>
        </div>
        </div>
    `;
};

// --- FORGATÓKÖNYV (SCREENPLAY) — Hollywoodi szabvány, osztály-alapú stílusokkal ---
// T3: a P elemek inline stílusait a ContentSanitizer eltávolítaná, ezért a
// forgatókönyv bekezdések CSS-OSZTÁLYOKAT kapnak (screenplay-*), amelyek
// (1) túlélik a fertőtlenítést, (2) az index.css-ből kapják a végleges
// formázást, (3) hosszú forgatókönyvnél természetesen tördelődnek oldalakra
// (nincs egy nagy oszthatatlan konténer — minden bekezdés önálló blokk).
const generateScreenplayHtml = (config: BookConfiguration): string => {
    return `
        <p class="screenplay-title">A FORGATÓKÖNYV CÍME</p>
        <p class="screenplay-author">Írta: Szerző Neve</p>
        <p class="screenplay-page">1.</p>
        <p class="screenplay-scene"><b>FADE IN:</b></p>
        <p class="screenplay-scene"><b>EXT. UTCASOR - ÉJJEL</b></p>
        <p>Szakadó eső. Egy alak áll a lámpafényben. Kezében egy tablettel.</p>
        <p class="screenplay-character"><b>NARRÁTOR (O.S.)</b></p>
        <p class="screenplay-dialogue">A történet nem ott kezdődött, ahol gondolnánk.</p>
        <p>Az alak elindul a sötétbe.</p>
        <p class="screenplay-transition"><b>FADE OUT.</b></p>
    `;
};
