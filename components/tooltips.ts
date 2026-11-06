// ============================================================
// tooltips.ts — Központi tooltip leírások minden modulhoz
// ------------------------------------------------------------
// Magyar nyelvű, egyértelmű leírások minden gombhoz, ikonhoz,
// és interaktív elemhez az alkalmazásban. Egyetlen forrásból
// karbantartható, így a tooltip-ek konzisztensek maradnak.
// ============================================================

export const TOOLTIPS = {
    // ─── TextEditorToolbar ─────────────────────────────────────────
    editor: {
        // Szövegformázás
        bold: 'Félkövér (Ctrl+B)',
        italic: 'Dőlt (Ctrl+I)',
        underline: 'Aláhúzott (Ctrl+U)',
        strikethrough: 'Áthúzott',
        subscript: 'Alsó index',
        superscript: 'Felső index',
        // Címsorok
        h1: 'Főcím (1. szintű címsor)',
        h2: 'Fejezetcím (2. szintű címsor)',
        h3: 'Alcím (3. szintű címsor)',
        h4: 'Kisebb alcím (4. szintű címsor)',
        // Igazítás
        alignLeft: 'Balra igazítás',
        alignCenter: 'Középre igazítás',
        alignRight: 'Jobbra igazítás',
        alignJustify: 'Sorkizárt',
        // Listák
        bulletList: 'Felsorolás (pontozott lista)',
        numberedList: 'Számozott lista',
        // Szín és kiemelés
        textColor: 'Szövegszín kiválasztása',
        highlight: 'Szöveg kiemelése (háttérszín)',
        palette: 'Színezés és színpaletta — képfeltöltés alapú vagy egérrel színezés',
        // Beszúrás
        insertImage: 'Kép beillesztése a kurzor helyére',
        insertTable: 'Táblázat beillesztése',
        insertLink: 'Hivatkozás beillesztése',
        insertInstruction: 'AI utasítás jelölése a kijelölt szövegen',
        // Keresés és csere
        search: 'Keresés és csere a szövegben',
        // Előzmények
        undo: 'Visszavonás (Ctrl+Z)',
        redo: 'Újra (Ctrl+Y)',
        snapshot: 'Mentési pont készítése — később visszatöltheted',
        restoreSnapshot: 'Visszaállítás mentési pontra',
        // Tartalomjegyzék
        toc: 'Tartalomjegyzék generálása — intelligens fejezetkereséssel',
        // Beállítások
        settings: 'Lap és margó beállítások — papírméret, margók, kifutó',
        // Egyéb
        clearContent: 'Teljes tartalom törlése',
        export: 'Mentés és exportálás — PDF, EPUB, Word, RTF formátumok',
        import: 'Fájl importálása — .story, .docx, .txt, .rtf',
    },

    // ─── AIGenerator ───────────────────────────────────────────────
    ai: {
        // Módok
        modeStory: 'Történet generálása — új szöveg írása a megadott utasítás alapján',
        modeTranslation: 'Fordítás — szöveg lefordítása másik nyelvre',
        modeAnalysis: 'Elemzés — a szöveg stilisztikai, szerkezeti vizsgálata',
        modeBible: 'Story Bible — szereplők, helyszínek, cselekmény kigyűjtése',
        // AI műveletek (a szerkesztőben)
        aiFix: 'Hibajavítás — helyesírás, nyelvtan, tipográfia javítása',
        aiExpand: 'Bővítés — a kijelölt szöveg kibontása, részletezése',
        aiContinue: 'Folytatás — a szöveg természetes folytatása',
        aiProofread: 'Lektorálás — stilisztikai és szerkezeti javítások javaslata',
        aiFormat: 'Formázás — bekezdések, címsorok, margók automatikus beállítása',
        // Gombok
        generate: 'Generálás indítása — az AI feldolgozza az utasítást',
        abort: 'Generálás megszakítása',
        acceptAll: 'Minden javaslat elfogadása',
        rejectAll: 'Minden javaslat elvetése',
        clearWork: 'Félbeszakadt munka törlése',
        // Kép
        generateImagePrompt: 'AI generál egy képleírást a szöveg alapján',
        generateImage: 'Illusztráció generálása a leírás alapján',
        uploadImage: 'Kép feltöltése fájlból',
        removeImage: 'Kép eltávolítása',
    },

    // ─── BookBinder ────────────────────────────────────────────────
    bookbinder: {
        // Fülek
        tabCover: 'Borító tervező — előlap, hátlap, gerinc szerkesztése',
        tabInterior: 'Belív beállítások — papírméret, margók, betűtípus, fejléc/lábléc',
        tabPreview: 'Belív előnézet — tördelt oldalak vizualizálása',
        // Borító
        coverFront: 'Előlap szerkesztése — cím, szerző, borítókép',
        coverBack: 'Hátlap szerkesztése — fülszöveg, borítókép',
        coverUnfolded: 'Kiterített borító — hátlap + gerinc + előlap együtt',
        coverGenerateImage: 'Borítókép generálása AI segítségével',
        coverUploadImage: 'Borítókép feltöltése fájlból',
        coverAutoPrompt: 'AI generál egy képleírást a tartalom alapján',
        coverSpineColor: 'Gerinc színe',
        coverSpineText: 'Gerinc szövege — általában a könyv címe',
        coverSpineStyle: 'Gerinc szövegének formázása — irány, nyújtás, betűköz',
        // Borító export
        coverExportBmpUnfolded: 'Kiterített borító mentése BMP formátumban (hátlap+gerinc+előlap)',
        coverExportJpgUnfolded: 'Kiterített borító mentése JPG formátumban (hátlap+gerinc+előlap)',
        coverExportBmpFront: 'Csak előlap mentése BMP formátumban',
        coverExportJpgFront: 'Csak előlap mentése JPG formátumban',
        coverExportBmpBack: 'Csak hátlap mentése BMP formátumban',
        coverExportJpgBack: 'Csak hátlap mentése JPG formátumban',
        coverExportBmpSpine: 'Csak gerinc mentése BMP formátumban',
        coverExportJpgSpine: 'Csak gerinc mentése JPG formátumban',
        // Belív
        interiorPaperSize: 'Papírméret kiválasztása — A4, A5, 5x8, 6x9, egyedi',
        interiorMargins: 'Margók beállítása — felső, alsó, bal, jobb (mm)',
        interiorGutter: 'Hátsó margó (gutter) — a kötés számára',
        interiorBleed: 'Kifutó — a nyomdai vágás tűrése (mm)',
        interiorMirrorMargins: 'Tükörmargók — páros/páratlan oldalakon váltakozó margók',
        interiorHyphenation: 'Szóelválasztás — automatikus kötőjelezés sor végén',
        interiorFontFamily: 'Betűtípus a belívhez',
        interiorFontSize: 'Betűméret (pt)',
        interiorLineSpacing: 'Sorköz — sortávolság szorzója',
        interiorHeader: 'Fejléc szövege — [CÍM] és [OLDALSZÁM] helyettesítők használhatók',
        interiorFooter: 'Lábléc szövege — [CÍM] és [OLDALSZÁM] helyettesítők használhatók',
        interiorPageNumbers: 'Oldalszámok megjelenítése',
        interiorStartPageNumber: 'Kezdő oldalszám',
        // Előnézet
        previewGenerate: 'Új előnézet generálása — a tartalom tördelése',
        previewPrintExport: 'Nyomdai PDF mentés — pixel-pontos a belívvel',
        previewPaperColor: 'Papírszín kiválasztása',
    },

    // ─── TextEditor színező ────────────────────────────────────────
    colorize: {
        simple: 'Egyszerű színezés — egy szín a karaktereknek, egy a háttérnek',
        image: 'Kép alapján színezés — egy feltöltött kép színeiből színezi a szöveget',
        paint: 'Egérrel színezés — kattints vagy húzd az egeret a karaktereken',
        paintMode: 'Színező mód bekapcsolása — az egérrel festesz',
        leftClickColor: 'Bal egérgomb színe — karakter színe',
        rightClickColor: 'Jobb egérgomb színe — háttérszín',
        applyBackground: 'Háttérszín engedélyezése a színezésnél',
        charColor: 'Karakter szín módosítása',
        bgColor: 'Háttérszín módosítása',
        apply: 'Színezés alkalmazása a kijelölt szövegre',
    },

    // ─── App.tsx navigáció ─────────────────────────────────────────
    navigation: {
        editor: 'Szövegszerkesztő — írás, formázás, AI segédek',
        ai: 'AI Generátor — történet, fordítás, elemzés, story bible',
        book: 'Könyvkötő — borító, belív, előnézet, nyomdai mentés',
        comic: 'Képregény készítő — panelek, buborékok, illusztrációk',
        audiobook: 'Hangoskönyv készítő — szövegből audió',
        movie: 'Filmkészítő — videó generálása a szövegből',
        game: 'Játék készítő — interaktív történet',
        settings: 'Beállítások — API kulcsok, modellek, megjelenés',
    },

    // ─── Settings ──────────────────────────────────────────────────
    settings: {
        apiKey: 'API kulcs — a szolgáltatótól kapott hozzáférési kód',
        model: 'AI modell kiválasztása — különböző képességek és árak',
        videoProvider: 'Videó generáló szolgáltató',
        audioProvider: 'Hang generáló szolgáltató (TTS)',
        imageProvider: 'Kép generáló szolgáltató',
        enableAutoFallback: 'Automatikus visszaesés — ha egy modell nem elérhető, próbáljon másikat',
        allowMatureContent: 'Felnőtt tartalom engedélyezése',
        autoBackup: 'Automatikus biztonsági mentés',
        autoBackupInterval: 'Biztonsági mentés időköze (percben)',
        apiCallFrequency: 'API hívások gyakorisága (másodpercben)',
        textGenerationDelay: 'Szöveg generálás késleltetése (másodpercben)',
        imageGenerationDelay: 'Kép generálás késleltetése (másodpercben)',
        maxConcurrentThreads: 'Egyidejű szálak száma (párhuzamos műveletek)',
        useStrictJsonSchema: 'Szigorú JSON séma — pontosabb válaszok',
    },

    // ─── Globális ──────────────────────────────────────────────────
    global: {
        close: 'Bezárás',
        save: 'Mentés',
        cancel: 'Mégse',
        delete: 'Törlés',
        confirm: 'Megerősítés',
        apply: 'Alkalmaz',
        reset: 'Visszaállítás',
        refresh: 'Frissítés',
        loading: 'Folyamatban...',
        success: 'Sikeres!',
        error: 'Hiba történt',
    },
} as const;

// Segédfüggvény: biztonságos tooltip lekérés
export function getTooltip(path: string): string {
    const parts = path.split('.');
    let result: any = TOOLTIPS;
    for (const part of parts) {
        if (result && typeof result === 'object' && part in result) {
            result = result[part];
        } else {
            return path; // fallback: visszaadjuk a path-t
        }
    }
    return typeof result === 'string' ? result : path;
}
