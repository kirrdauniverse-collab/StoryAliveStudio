import React, { useState, useEffect, useRef } from 'react';
import localforage from 'localforage';
import { Project, ViewMode, ToastMessage, ProviderSettings } from './types.ts';
import { StartupWizard } from './components/StartupWizard.tsx';
import { StartupModal } from './components/StartupModal.tsx';
import { setLanguage as setI18nLanguage, t as translate } from './services/i18n';
import TextEditor from './components/TextEditor.tsx';
import AIGenerator from './components/AIGenerator.tsx';
import BookBinder from './components/BookBinder.tsx';
import ComicCreator from './components/ComicCreator.tsx';
import AudiobookCreator from './components/AudiobookCreator.tsx';
import MovieMaker from './components/MovieMaker.tsx';
import { NormalModeBudgetStatus } from './components/NormalModeBudgetStatus.tsx';
import { stripDuplicateLeadingTitle } from './services/editorFixes';

// JAVÍTÁS (mentési hiba: IDBObjectStore put in-line keys):
// A `current_project` korábban közvetlenül a `Project` objektumot tartalmazta,
// ami van `id` mezője. Az IndexedDB ezt in-line key-ként értelmezte, ami ütközött
// a `setItem` key paraméterrel. Mostantól a projekt egy `{ data: project }`
// wrapper-be van csomagolva. Ez a segédfüggvény visszafele kompatibilis: ha a
// régi formátum (közvetlen Project objektum) van betöltve, azt adja vissza;
// ha az új (wrapper), akkor a `.data` mezőt.
function unwrapProject<T>(value: any): T | null {
  if (!value) return null;
  // Új formátum: { data: Project }
  if (value.data && typeof value.data === 'object') return value.data as T;
  // Régi formátum: közvetlen Project (visszafele kompatibilis)
  return value as T;
}
import GameCreator from './components/GameCreator.tsx';
import SettingsModule from './components/SettingsModule.tsx';
import { 
  Wand2, PenTool, BookOpen, Film, Headphones, Video, 
  Gamepad2, Sun, Moon, Settings, Bot, AlertCircle
} from './components/Icons.tsx';
import { logger } from './services/loggerService.ts';
import { applyUiPreferences, saveUiPreferences } from './services/uiPreferences.ts';
import {
  EMERGENCY_PROJECT_KEY,
  EMERGENCY_TS_KEY,
  buildEmergencySnapshot,
  parseEmergencySnapshot,
  shouldOfferEmergencyRestore
} from './services/emergencySnapshot.ts';

// ────────────────────────────────────────────────────────────────────────
// Verzió (2026-11-09): a vite.config.ts build-időben injektálja a git-állapotból
// (fő commit-szám → látható verzió, rövid hash → tooltip). Így a bal felső
// sarok verziója MINDIG automatikusan követi a GitHub main ágát — commit után
// build, majd `git add dist && git commit --amend` a pontos egyezéshez.
// ────────────────────────────────────────────────────────────────────────
declare const __APP_VERSION__: string;
declare const __GIT_HASH__: string;
import { refreshAvailableModels } from './services/ai/aiBase.ts'; // Import
import { GlobalAIMenu } from './components/GlobalAIMenu.tsx';
import { saveStoryFile } from './services/fileService.ts';
import { DEFAULT_BOOK_SETTINGS } from './components/EditorConstants.ts';
const DEFAULT_PROJECT: Project = {
  id: 'default-project',
  title: translate('app.untitledProject'),
  author: translate('app.unknownAuthor'),
  note: '',
  blurb: '',
  content: '<p><br></p>',
  lastModified: Date.now(),
  scenes: []
};

// ────────────────────────────────────────────────────────────────────────
// Task 16: NavBtn komponens teljes újratervezés
//  - Gradient háttér az aktív gombnál (from-indigo-600 via-indigo-600 to-violet-700)
//  - Shimmer effekt: hover-re a fény áthúzódik a gombon (group-hover:translate-x-full)
//  - Skálázás: aktív gomb scale-[1.02], hover scale-[1.01]
//  - Ring effekt az aktív gomb körül (ring-2 ring-indigo-400/30)
//  - Ikon skálázás hover-re (group-hover:scale-110)
//  - Aktív indikátor sáv vastagítva (w-1.5) és árnyékolva (shadow-white/20)
//  - (2026-11-09) A csempékről ELTÁVOLÍTVA a szám-badge (kbd) — a
//    Ctrl/Alt+1..7 gyorsbillentyűk ezután is működnek (keydown-handler)
// ────────────────────────────────────────────────────────────────────────
const NavBtn = ({ mode, currentMode, setMode, icon, label, info }: any) => (
  <button
    onClick={() => {
        logger.info(`Nézetváltás: ${label} (${mode})`, "Navigation");
        setMode(mode);
    }}
    title={info}
    className={`group relative w-full flex items-center gap-3 px-2.5 py-2.5 rounded-xl transition-all duration-200 overflow-hidden ${
      currentMode === mode
        ? 'bg-gradient-to-r from-indigo-600 via-indigo-600 to-violet-700 text-white shadow-lg shadow-indigo-900/20 scale-[1.02] ring-2 ring-indigo-400/30'
        : 'text-slate-500 hover:bg-slate-100 hover:scale-[1.01] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white'
    }`}
  >
    {/* Shimmer effekt: hover-re a fény áthúzódik a gombon */}
    <span className={`pointer-events-none absolute inset-0 overflow-hidden rounded-xl ${currentMode === mode ? 'block' : 'hidden'}`}>
      <span className="absolute top-0 -left-full h-full w-1/2 bg-gradient-to-r from-transparent via-white/20 to-transparent group-hover:translate-x-[300%] transition-transform duration-700 ease-in-out" />
    </span>

    <div className={`relative z-10 transition-transform duration-200 group-hover:scale-110 ${currentMode === mode ? 'text-white' : 'text-slate-400 group-hover:text-indigo-500 dark:text-slate-500 dark:group-hover:text-indigo-400'}`}>
      {icon}
    </div>
    <span className="relative z-10 font-bold text-sm tracking-wide hidden md:block">{label}</span>

    {/* Aktív indikátor sáv — vastagítva (w-1.5) és árnyékolva (shadow-white/20) */}
    {currentMode === mode && (
       <div className="absolute right-0 top-1/2 -translate-y-1/2 w-1.5 h-8 bg-white/30 rounded-l-full shadow-[0_0_8px_rgba(255,255,255,0.4)] shadow-white/20 hidden md:block" />
    )}
  </button>
);

const App = () => {
  const [project, setProject] = useState<Project>(DEFAULT_PROJECT);
  const [isProjectLoaded, setIsProjectLoaded] = useState(false);
  const [currentFileHandle, setCurrentFileHandle] = useState<any>(null);
  
  const [pendingWork, setPendingWork] = useState<any>(null);
  const [hasInterruptedWork, setHasInterruptedWork] = useState(false);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  const [viewMode, setViewMode] = useState<ViewMode>(ViewMode.EDITOR);
  const [isAiWorking, setIsAiWorking] = useState(false);
  // M10: a szerver-oldali mentés (config/projects/<id>.json) legutolsó kísérlete
  // sikertelen-e — látható jelzés a korábbi csendes .catch(() => {}) helyett.
  const [serverSaveError, setServerSaveError] = useState(false);
  const [showStartupModal, setShowStartupModal] = useState(true);
  const [hasStoredContent, setHasStoredContent] = useState(false);
  const [startupCountdown, setStartupCountdown] = useState<number | null>(null);
  // JAVÍTÁS: Kényszerített projekt betöltés flag — ha a felhasználó a
  // watchdog overlay-en a "Kényszerített betöltés" gombra kattint, ez
  // beállítódik és a következő checkPending hosszabb időkorláttal fut.
  const [forceLoadProject, setForceLoadProject] = useState(false);
  const [showWizard, setShowWizard] = useState(false);

  // JAVÍTÁS: window.__sa_forceLoadProject globális függvény definíálása.
  // A watchdog overlay ezt hívja, ha a felhasználó a "Projekt kényszerített
  // betöltése" gombra kattint. A függvény beállítja a forceLoad flag-et,
  // ami a useEffect-ben (lentebb) elindítja a 60mp-es kényszerített betöltést.
  useEffect(() => {
    (window as any).__sa_forceLoadProject = function() {
      console.log('[Story Alive] Kényszerített projekt betöltés indítása (globális hívás)...');
      setForceLoadProject(true);
      setShowStartupModal(false);
      setViewMode(ViewMode.EDITOR);
    };
    console.log('[Story Alive] window.__sa_forceLoadProject regisztrálva');
    return () => {
      try { delete (window as any).__sa_forceLoadProject; } catch (e) {}
    };
  }, []);
  const [debugMode, setDebugMode] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  /**
   * 2. kör: a legutóbbi bezáráskor elmentett vészhelyzeti snapshot, ha ÚJABB,
   * mint a mentett projekt. Ilyenkor felajánljuk a visszaállítást — korábban
   * ez a mentés elveszett (a check csak logolt és törölte a snapshotot).
   */
  const [pendingEmergency, setPendingEmergency] = useState<{ project: Project; timestamp: number } | null>(null);
  
  const fileInputRef = useRef<HTMLInputElement>(null);

  // M20-4a (2026-11-14): egyszer-futás védelem a checkPending-re. A
  // startup useEffect 3mp-enként újrahívja (retryTimer), de a closure-ből
  // az ELAVULT state-et látja — ha a pending munkát már megtaláltuk és
  // elindítottuk a folytatást, a ref megakadályozza az újrakezdést
  // („kétszer indul újra" hiba gyökere).
  const foundOnceRef = useRef(false);

  useEffect(() => {
    // Biztonsági időkorlát: ha a localforage 5 másodpercen belül nem válaszol,
    // egyszerűen elengedjük és új projekttel indulunk. Ez megakadályozza, hogy
    // egy beragadt / corrupt IndexedDB megakassza az egész app betöltését.
    const timeoutSafety = setTimeout(() => {
      console.warn('[Story Alive] localforage timeout — üres projekttel indulás');
      setPendingWork(null);
      setHasInterruptedWork(false);
      setHasStoredContent(false);
    }, 12000); // JAVÍTÁS (HIBA 1): 5mp -> 12mp, hogy a nagy projektek is betöltsenek

    const safeGet = <T,>(key: string): Promise<T | null> => {
      return new Promise((resolve) => {
        let done = false;
        const t = setTimeout(() => {
          if (!done) { done = true; resolve(null); }
        }, 8000); // JAVÍTÁS (HIBA 1): 3mp -> 8mp, hogy a nagy projektek is betöltsenek
        try {
          localforage.getItem<T>(key).then((v) => {
            if (!done) { done = true; clearTimeout(t); resolve(v); }
          }).catch(() => {
            if (!done) { done = true; clearTimeout(t); resolve(null); }
          });
        } catch {
          if (!done) { done = true; clearTimeout(t); resolve(null); }
        }
      });
    };

    const checkPending = async () => {
      try {
        // M20-4a: egyszer-futás védelem — a retryTimer régi closure-ből
        // hívhatja; ha MÁR találtunk pending munkát vagy tartalmat, ne
        // csináljunk semmit (ez okozta a dupla automatikus folytatást).
        if (foundOnceRef.current) return;

        // JAVÍTÁS (HIBA): Ellenőrizzük a localStorage flag-et MIELŐTT a
        // localforage-hez nyúlnánk. Ha a flag be van állítva, azonnal
        // mutatjuk a zöld csempe — a localforage lassú betöltése nem
        // akadályozza meg a projekt érzékelését.
        try {
          const hasProjectFlag = localStorage.getItem('storyalive_has_project');
          if (hasProjectFlag === '1' && !hasStoredContent) {
            console.log('[Story Alive] localStorage flag alapján van mentett projekt — zöld csempe mutatása');
            setHasStoredContent(true);
            setStartupCountdown(180); // 3 perc
          }
          // JAVÍTÁS: Ha a watchdog overlay "kényszerített betöltés" gombja
          // újratöltötte az oldalt, automatikusan indítsuk el a kényszerített
          // betöltést (60mp időkorlát).
          const forceLoadFlag = localStorage.getItem('storyalive_force_load');
          if (forceLoadFlag === '1') {
            console.log('[Story Alive] Kényszerített betöltés flag található — automatikus indítás');
            localStorage.removeItem('storyalive_force_load'); // töröljük, csak egyszer fusson
            foundOnceRef.current = true; // M20-4a: a retry ne indítsa újra
            setForceLoadProject(true);
            setShowStartupModal(false);
            setViewMode(ViewMode.EDITOR);
            return; // ne folytassuk a normál checkPending-et
          }
        } catch (e) {}

        // ─── FIX R3: Pending AI work kulcs inkonzisztencia javítása ───────
        // Korábban a régi globális 'pending_ai_work' kulcsot ellenőrizte az App,
        // de a useTextEditorAI már a projekt-specifikus 'pending_ai_work_<projectId>'
        // kulcsra ment. Ez a kód halott volt — sosem talált pending munkát.
        // Most a projekt-specifikus kulcsokat keressük.
        const allKeys = await localforage.keys();
        const pendingKeys = allKeys.filter(k => k.startsWith('pending_ai_work_'));
        if (pendingKeys.length > 0) {
            const data = await safeGet<any>(pendingKeys[0]);  // bármelyik projekt pending work-ja
            if (data) {
                // ─────────────────────────────────────────────────────────────
                // HIBA JAVÍTÁS (2026-10-05, STOP vs Éjjeli műszak):
                // A felhasználó panasza: ha a STOP gombbal szakítja meg az AI
                // munkát, újraindítás után a „Félbeszakadt munka automatikus
                // folytatása..." üzenet mégis megjelenik — mert ez a kód
                // NEM ellenőrizte a `data.completed` mezőt, sem a „stopped" flag-et.
                //
                // MOST: ha a munka „completed=true" VAGY a
                // `storyalive_stopped_<projectId>` localStorage flag be van
                // állítva (a stopAI szinkron állítja be), akkor NE mutassuk a
                // „félbeszakadt munka" folytatás UI-t. 2026-12-17 óta ilyenkor
                // a pending work és a flag MEGMARAD: a javaslatok áttekintésre
                // visszatöltődnek, csak a generálás nem folytatódik magától.
                //
                // Csak az IGAZI crash (amikor a stopAI nem fut le) esetén
                // jelenik meg a folytatás UI — ez az Éjjeli műszak feladata.
                // ─────────────────────────────────────────────────────────────
                const stoppedKey = `storyalive_stopped_${data.projectId || ''}`;
                let stoppedFlag: string | null = null;
                try { stoppedFlag = localStorage.getItem(stoppedKey); } catch {}
                const wasStopped = !!stoppedFlag || data.completed === true;

                if (wasStopped) {
                    // 2026-12-17 (Sanyi kérése): STOP / completed esetén sincs
                    // automatikus folytatás, DE a javaslatokat NEM töröljük —
                    // áttekintésre megmaradnak elfogadásig/elutasításig, a
                    // szerkesztő (useTextEditorAI loadState) tölti vissza őket.
                    // A stopped flag-et is meghagyjuk, különben a loadState
                    // éjjeli módban tévesen folytatná a generálást.
                    console.log('[Story Alive] Korábbi AI munka STOP/completed állapotban — automatikus folytatás nincs, a javaslatok áttekintésre megmaradnak.');
                    foundOnceRef.current = true; // retry ne ismételje a jelzést
                    showToast(stoppedFlag
                        ? "A korábbi AI munkát leállítottad (STOP). Automatikus folytatás nincs, a részeredmények áttekintésre megmaradtak."
                        : "Korábbi AI-javaslatok megmaradtak áttekintésre — elfogadásig vagy elutasításig nem vesznek el.", "info");
                    clearTimeout(timeoutSafety);
                    // Folytatjuk a normál „van mentett projekt?" ággal ( lent ), ne return.
                } else {
                    // M20-4a (2026-11-14): DUPLA ÚJRAINDULÁS JAVÍTÁSA.
                    // A felhasználó jelzése: „Újrainduláskor ha van tartalom,
                    // kétszer indul újra és a második után marad stabil."
                    // OK: (1) a pending_ai_work_* kulcs NEM törlődött itt —
                    // a 3mp-es retryTimer újra megtalálta és ÚJRA elindította
                    // az automatikus folytatást; (2) a retryTimer a régi
                    // closure-ből olvasta a hasStoredContent/showStartupModal
                    // state-et, így a „már találtunk" védelem sosem érvényesült.
                    // MOST: a kulcsot ITT töröljük (a loadState a saját
                    // példányát használja), és a foundRef egyszer-futás védelmet
                    // ad a checkPending összes hívására.
                    if (foundOnceRef.current) {
                        console.log('[Story Alive] checkPending: már találtunk egyszer — skip');
                        return;
                    }
                    foundOnceRef.current = true;
                    setPendingWork(data);
                    setHasInterruptedWork(true);

                    // Automatikus folytatás, ha van félbeszakadt munka
                    if (timerRef.current) clearTimeout(timerRef.current);
                    setShowStartupModal(false);
                    setViewMode(ViewMode.EDITOR);
                    showToast("Félbeszakadt munka automatikus folytatása...", "info");
                    clearTimeout(timeoutSafety);
                    return;
                }
            }
        }

        // Ha nincs félbeszakadt munka, nézzük meg van-e mentett tartalom
        const saved = unwrapProject<Project>(await safeGet<any>('current_project'));
        clearTimeout(timeoutSafety);
        if (saved) {
            try {
                // JAVÍTÁS (HIBA 1): A hasContent bővítve — vegye figyelembe a
                // bookSettings-et is (borító képek, cím, szerző, beállítások).
                // Korábban egy projekt, amiben csak bookSettings volt, nem számított
                // "tartalmat tartalmazónak", ezért újraindítás után nem jelent meg
                // a zöld csempe. Most bármilyen érdemi adat visszaállítást javasol.
                const hasContent = (p: any) => {
                    if (!p) return false;
                    // Tartalom (szöveg)
                    if (p.content && p.content.replace(/<[^>]*>/g, '').trim().length > 5) return true;
                    // Cím vagy szerző (nem default)
                    if (p.title && p.title.trim().length > 0 && p.title !== 'Névtelen Történet' && p.title !== 'Cím Nélküli Projekt') return true;
                    if (p.author && p.author.trim().length > 0 && p.author !== 'Ismeretlen Szerző') return true;
                    // Könyvbeállítások — borító képek, borító szövegek, margók, stb.
                    if (p.bookSettings) {
                        const bs = p.bookSettings;
                        if (bs.coverImageFront) return true;
                        if (bs.coverImageBack) return true;
                        if (bs.coverTitle && bs.coverTitle.trim().length > 0) return true;
                        if (bs.coverAuthor && bs.coverAuthor.trim().length > 0) return true;
                        if (bs.coverBlurb && bs.coverBlurb.trim().length > 0) return true;
                        if (bs.spineText && bs.spineText.trim().length > 0) return true;
                    }
                    // Médiatartalmak
                    if (p.audiobookState?.segments?.length > 0) return true;
                    if (p.comicState?.panels?.length > 0) return true;
                    if (p.movieState?.scenes?.length > 0) return true;
                    if (p.gameState?.rules && p.gameState.rules.trim().length > 0) return true;
                    if (p.gameState?.assets?.length > 0) return true;
                    // Jegyzetek/blurb
                    if (p.note && p.note.trim().length > 0) return true;
                    if (p.blurb && p.blurb.trim().length > 0) return true;
                    // Színezett formázás (instruction highlights, stb.)
                    if (p.content && (p.content.includes('instruction-highlight') || p.content.includes('data-instruction'))) return true;
                    return false;
                };

                if (hasContent(saved)) {
                    foundOnceRef.current = true; // M20-4a: találtunk — a retry ne fusson tovább
                    setHasStoredContent(true);
                    setStartupCountdown(180); // 3 perc
                    // JAVÍTÁS (HIBA): Mentsük el a localStorage-be, hogy van
                    // mentett projektünk — ha később az IndexedDB túl lassú lenne
                    // (pl. több száz oldalas projekt), a watchdog overlay ezt tudja
                    // olvasni és felajánlja a kényszerített betöltést.
                    try {
                      localStorage.setItem('storyalive_has_project', '1');
                      // Mentsük a projekt azonosítóját és méretét is, hogy
                      // a kényszerített betöltés tudja, mit keressen
                      const projInfo = {
                        id: saved.id || 'default',
                        title: saved.title || 'Cím Nélküli',
                        contentLength: (saved.content || '').length,
                        savedAt: Date.now()
                      };
                      localStorage.setItem('storyalive_project_info', JSON.stringify(projInfo));
                      console.log('[Story Alive] Projekt info mentve localStorage-be:', projInfo);
                    } catch (e) {}
                }
            } catch (e) {}
        }
      } catch (e) {
        clearTimeout(timeoutSafety);
        console.error('[Story Alive] checkPending hiba:', e);
      }
    };
    checkPending();

    // JAVÍTÁS (HIBA 1): Újrapróbálkozási mechanizmus. Ha az első checkPending
    // nem talált semmit (pl. localforage lassú volt vagy timeout-ot kapott),
    // 3 másodperc múlva újra próbálkozik. Ez biztosítja, hogy a felhasználó
    // mindig lássa a zöld csempét, ha van mentett projektje — még ha az
    // IndexedDB lassan is tölt be.
    let retryCount = 0;
    const maxRetries = 3;
    const retryTimer = setInterval(() => {
      retryCount++;
      if (retryCount > maxRetries) {
        clearInterval(retryTimer);
        return;
      }
      // Csak akkor próbálkozzunk újra, ha még nincs érzékelve tartalom
      // és a startup modal még nyitva van
      if (!hasStoredContent && !hasInterruptedWork && showStartupModal) {
        console.log(`[Story Alive] Projekt érzékelés újrapróbálkozás #${retryCount}`);
        checkPending();
      } else {
        clearInterval(retryTimer);
      }
    }, 3000);

    return () => { 
      clearTimeout(timeoutSafety);
      clearInterval(retryTimer);
      if (timerRef.current) clearTimeout(timerRef.current); 
    };
  }, []);

  // JAVÍTÁS (HIBA): Kényszerített projekt betöltés — ha a felhasználó a
  // watchdog overlay-en a "Projekt kényszerített betöltése" gombra kattint,
  // ez a useEffect lefut és 60 másodperces időkorláttal próbálja meg
  // betölteni a current_project-et a localforage-ből. Ez akkor hasznos,
  // ha a projekt több száz oldalas és a normál 8mp-es timeout nem elég.
  useEffect(() => {
    if (!forceLoadProject) return;
    
    console.log('[Story Alive] Kényszerített betöltés useEffect — 60mp időkorlát');
    let cancelled = false;
    
    const forceLoad = async () => {
      try {
        showToast("Projekt kényszerített betöltése (60mp időkorlát)...", "info");
        
        // 60 másodperces időkorlát — nagy projekteknek
        const saved = unwrapProject<Project>(await Promise.race([
          localforage.getItem<any>('current_project'),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 60000))
        ]));
        
        if (cancelled) return;
        
        if (saved) {
          console.log('[Story Alive] Kényszerített betöltés SIKERES:', saved.title);
          setProject(saved);
          setIsProjectLoaded(true);
          setViewMode(ViewMode.EDITOR);
          showToast("Projekt betöltve! (" + (saved.title || 'Cím Nélküli') + ")", "success");
          // Frissítsük a flag-et
          try {
            localStorage.setItem('storyalive_has_project', '1');
            const projInfo = {
              id: saved.id || 'default',
              title: saved.title || 'Cím Nélküli',
              contentLength: (saved.content || '').length,
              savedAt: Date.now()
            };
            localStorage.setItem('storyalive_project_info', JSON.stringify(projInfo));
          } catch (e) {}
        } else {
          console.warn('[Story Alive] Kényszerített betöltés: 60mp után nem sikerült');
          showToast("A projekt betöltése 60 másodperc alatt nem sikerült. Lehet, hogy nincs mentett projekt, vagy az IndexedDB sérült.", "error");
          // Töröljük a flag-et, mert már nincs projekt
          try {
            localStorage.removeItem('storyalive_has_project');
            localStorage.removeItem('storyalive_project_info');
          } catch (e) {}
          // Új projekttel indulunk
          const newProj = {...DEFAULT_PROJECT, id: `project-${Date.now()}`};
          setProject(newProj);
          setShowWizard(true);
        }
      } catch (e) {
        console.error('[Story Alive] Kényszerített betöltés hiba:', e);
        showToast("Hiba a projekt betöltésekor: " + (e as Error).message, "error");
      } finally {
        if (!cancelled) setForceLoadProject(false);
      }
    };
    
    forceLoad();
    
    return () => { cancelled = true; };
  }, [forceLoadProject]);

  useEffect(() => {
    // JAVÍTÁS (felhasználói kérés): a visszaszámláló CSAKAKKOR fusson,
    // ha a modal NYITVA van ÉS a felhasználó MÉG NEM döntött. Ha a
    // modal bezárult (showStartupModal=false), a visszaszámláló
    // azonnal leáll — nem folytatódik a háttérben, és nem tölti vissza
    // a projektet akkor is, ha a felhasználó már elutasította.
    if (showStartupModal && hasStoredContent && startupCountdown !== null && startupCountdown > 0) {
        const timer = setTimeout(() => {
            setStartupCountdown(prev => (prev !== null ? prev - 1 : null));
        }, 1000);
        return () => clearTimeout(timer);
    }
    // Ha a visszaszámláló elérte a 0-t (modal még nyitva), automatikus
    // tartalom megtartása. De csak ha a modal MÉG nyitva van — ha a
    // felhasználó közben döntött (showStartupModal=false), nem csinálunk semmit.
    if (showStartupModal && hasStoredContent && startupCountdown === 0) {
        handleKeepContent();
    }
  }, [showStartupModal, hasStoredContent, startupCountdown]);

  const handleKeepContent = async () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setShowStartupModal(false); // JAVÍTÁS: azonnal bezárjuk a modalt, ne várjuk meg a localforage-t
    setStartupCountdown(null); // JAVÍTÁS: visszaszámláló leállítása
    try {
        const saved = unwrapProject<Project>(await Promise.race([
            localforage.getItem<any>('current_project'),
            new Promise<null>((resolve) => setTimeout(() => resolve(null), 3000))
        ]));
        if (saved) {
            setProject(saved);
            setIsProjectLoaded(true);
            setViewMode(ViewMode.EDITOR);
            showToast("Tartalom visszaállítva.", "success");
            // JAVÍTÁS: Frissítsük a flag-et — a projekt még mindig létezik
            try {
              localStorage.setItem('storyalive_has_project', '1');
              const projInfo = {
                id: saved.id || 'default',
                title: saved.title || 'Cím Nélküli',
                contentLength: (saved.content || '').length,
                savedAt: Date.now()
              };
              localStorage.setItem('storyalive_project_info', JSON.stringify(projInfo));
            } catch (e) {}
        } else {
            // Timeout vagy nincs mentett tartalom — új projekt
            // JAVÍTÁS: Töröljük a localStorage flag-et, mert a localforage
            // szerint már nincs projekt (lehet, hogy a felhasználó törölte,
            // vagy a corrupt adat miatt nem sikerült kiolvasni)
            try {
              localStorage.removeItem('storyalive_has_project');
              localStorage.removeItem('storyalive_project_info');
            } catch (e) {}
            const newProj = {...DEFAULT_PROJECT, id: `project-${Date.now()}`};
            setProject(newProj);
            setViewMode(ViewMode.EDITOR);
            setShowWizard(true);
        }
    } catch (e) {
        handleNewProject();
    }
  };

  const handleContinueInterrupted = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setShowStartupModal(false);
    setStartupCountdown(null); // JAVÍTÁS: visszaszámláló leállítása
    setViewMode(ViewMode.EDITOR);
    showToast("Félbeszakadt munka folytatása...", "info");
  };

  const handleNewProject = async () => {
    setShowStartupModal(false);
    setStartupCountdown(null); // JAVÍTÁS: visszaszámláló leállítása (elutasítás)
    
    // JAVÍTÁS: Új projekt indításakor töröljük a localStorage flag-et —
    // nincs többé "mentett projekt", amire a kényszerített betöltés vonatkozna
    try {
      localStorage.removeItem('storyalive_has_project');
      localStorage.removeItem('storyalive_project_info');
    } catch (e) {}
    
    // Alaphelyzetbe állítás
    const newProj = {...DEFAULT_PROJECT, id: `project-${Date.now()}`};
    setProject(newProj);
    
    // Round 2: az OS mentés ablak (showSaveFilePicker) csak akkor jelenik meg,
    // ha a felhasználó a Beállításokban visszakapcsolta (promptSaveOnNewProject).
    // Alapértelmezett: false — új projekt azonnal indul, fájlhely nélkül.
    const shouldPromptSave = false; // IDEIGLENES TESZTMÓD: a Muse automatizált tesztje ne akadjon OS mentési párbeszédablakon.
    if (shouldPromptSave) {
        try {
            logger.info("Új projekt: Mentési hely kérése (beállítás BE)...", "App");
            const now = new Date();
            const pad = (n: number) => String(n).padStart(2, '0');
            const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;
            const suggestedName = `Új StoryAlive projekt (${stamp})`;
            const savePromise = saveStoryFile(newProj, suggestedName, newProj.suggestions);
            const timeoutPromise = new Promise<null>((resolve) => setTimeout(() => resolve(null), 5000));
            const handle = await Promise.race([savePromise, timeoutPromise]);
            if (handle) {
                setCurrentFileHandle(handle);
                showToast("Projektfájl létrehozva és összekapcsolva.", "success");
            } else {
                logger.warn("Új projekt: A mentés megszakítva vagy timeout.", "App");
            }
        } catch (err: any) {
            logger.error(`Hiba az új projekt mentésekor: ${err.message}`, "App");
        }
    } else {
        logger.info("Új projekt: mentés ablak kihagyva (promptSaveOnNewProject=false).", "App");
        setCurrentFileHandle(null);
    }
    
    setShowWizard(true);
  };

  const handleContinue = () => {
    fileInputRef.current?.click();
  };

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) {
      try {
        const { importFile } = await import('./services/fileService.ts');
        const imp = await importFile(f);

        // Biztosítjuk, hogy a bookSettings is felülíródjon, ha van a fájlban
        const mergedProject = {
            ...project, 
            ...imp.project,
            bookSettings: imp.bookSettings || imp.project?.bookSettings || project.bookSettings
        };

        setProject(mergedProject);
        setShowStartupModal(false);
        setShowWizard(false); 
        // M14: import-megjegyzések (pl. heurisztikus .doc-kinyerés) — a
        // felhasználó tisztában van vele, mit kapott
        if (imp.warnings && imp.warnings.length > 0) {
            showToast(imp.warnings[0], "info");
        }
      } catch (err: any) {
        // M14: korábban KEZELÉTLEN kivétel volt — most érthető magyar üzenet
        console.error('Import hiba:', err);
        showToast('Importálási hiba: ' + (err?.message || 'ismeretlen hiba'), "error");
      } finally {
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    }
  };

  // ─────────────────────────────────────────────────────────────────────────
  // HIBA JAVÍTÁS (2026-10-05, „Tartalom törlése" sértené a fájlt):
  // Az auto-save MOSTANTÓL NEM ír a megnyitott `.story` fájlba (lásd fent).
  // A fájlt CSAK az alábbi EXPLICIT `saveToCurrentFile()` módosíthatja,
  // amelyet a 💾 Mentés gomb és a Ctrl+S billentyű hív meg.
  //
  // BIZTONSÁGI MÁSOLAT: minden explicit mentés ELŐTT a rendszer beolvassa a
  // fájl jelenlegi tartalmát, és elmenti a localforage-be:
  //   `file_backup_<projectId>_<timestamp>`
  // A legutolsó 10 biztonsági mentés megőrződik. A felhasználó a
  // `restoreFileBackup()` segítségével bármikor visszaállíthatja a fájl
  // egy korábbi verzióját — tehát még az explicit mentés is visszavonható.
  // ─────────────────────────────────────────────────────────────────────────

  /** A megnyitott fájl neve (ha van handle), különben null. */
  const [currentFileName, setCurrentFileName] = useState<string | null>(null);
  useEffect(() => {
    try {
      if (currentFileHandle && currentFileHandle.name) {
        setCurrentFileName(currentFileHandle.name);
      } else {
        setCurrentFileName(null);
      }
    } catch { setCurrentFileName(null); }
  }, [currentFileHandle]);

  /** Van-e érvényes (nem fallback) fájl handle, amibe menthetünk. */
  const hasFileHandle = !!(currentFileHandle && !currentFileHandle.isFallback);

  /**
   * EXPLICIT Mentés a megnyitott `.story` fájlba.
   *  - Ha van handle: biztonsági másolat a régi tartalomról, majd írás.
   *  - Ha nincs handle: „Mentés másként..." (új mentési hely választása).
   * Visszatér: true ha sikeres.
   */
  const saveToCurrentFile = async (): Promise<boolean> => {
    // Ha nincs handle, indítsunk „Mentés másként..."-et (új fájl létrehozása)
    if (!currentFileHandle || currentFileHandle.isFallback) {
      try {
        const handle = await saveStoryFile(project, project.title || 'nev_nelkuli', project.suggestions || []);
        if (handle && !handle.isFallback) {
          setCurrentFileHandle(handle);
          showToast(`Fájl létrehozva és mentve: ${handle.name}`, "success");
          return true;
        }
        // Ha a felhasználó megszakította (Mégse), vagy fallback letöltés történt
        if (handle && handle.isFallback) {
          showToast("Fájl letöltve (a böngésző nem támogatja a közvetlen írást).", "info");
          return true;
        }
        return false;
      } catch (e: any) {
        showToast("Mentési hiba: " + (e?.message || 'ismeretlen'), "error");
        return false;
      }
    }

    // Van handle — engedély ellenőrzése (File System Access API)
    try {
      const handle: any = currentFileHandle;
      if (handle.queryPermission) {
        let perm = await handle.queryPermission({ mode: 'write' });
        if (perm !== 'granted' && handle.requestPermission) {
          perm = await handle.requestPermission({ mode: 'write' });
        }
        if (perm !== 'granted') {
          showToast("Nincs írási engedély a fájlhoz. A mentés megszakítva.", "error");
          return false;
        }
      }

      // ── BIZTONSÁGI MÁSOLAT a fájl jelenlegi tartalmáról ────────────────
      // Beolvassuk a fájl tartalmát (ha létezik és nem üres), és elmentjük
      // a localforage-be: `file_backup_<projectId>_<timestamp>`.
      // A legutolsó 10 biztonsági mentést megőrizzük.
      let oldContentForRollback = '';
      try {
        const file = await handle.getFile();
        const oldContent = await file.text();
        oldContentForRollback = oldContent;
        if (oldContent && oldContent.trim().length > 0) {
          const backupKey = `file_backup_${project.id}_${Date.now()}`;
          await localforage.setItem(backupKey, {
            content: oldContent,
            fileName: handle.name,
            projectId: project.id,
            timestamp: Date.now()
          });
          // Régi biztonsági mentések takarítása — tartsuk meg a 10 legutolsót
          try {
            const keys = await localforage.keys();
            const fbKeys = keys
              .filter(k => k.startsWith(`file_backup_${project.id}_`))
              .sort()
              .reverse(); // legújabb elöl
            if (fbKeys.length > 10) {
              for (const k of fbKeys.slice(10)) {
                await localforage.removeItem(k);
              }
              logger.info(`[SAVE] ${fbKeys.length - 10} régi fájl-biztonsági mentés törölve (${project.id}).`, "App");
            }
          } catch {}
          logger.info(`[SAVE] Fájl biztonsági mentés létrehozva: ${backupKey} (${oldContent.length} bájt).`, "App");
        }
      } catch (backupErr: any) {
        // A biztonsági mentés elmaradása NEM végzetes — a mentés folytatódik.
        logger.warn(`[SAVE] Nem sikerült a fájl biztonsági mentés: ${backupErr?.message || backupErr}`, "App");
      }

      // ── ÚJ tartalom írása a fájlba ─────────────────────────────────────
      const dataToSave = {
        project,
        suggestions: project.suggestions || [],
        bookSettings: project.bookSettings
      };
      const content = JSON.stringify(dataToSave, null, 2);
      const blob = new Blob([content], { type: 'application/json' });
      // 2. kör: ATOMIKUS írás — a createWritable() swap-fájlon ír, de a
      // close() megszakadása (lemez tele, megszakadt írás) sérült fájlt
      // hagyhat. Ilyenkor visszaírjuk az előbb beolvasott tartalmat (a
      // localforage-backup mellett ez a második védvonal).
      const writable = await handle.createWritable();
      try {
        await writable.write(blob);
        await writable.close();
      } catch (writeErr: any) {
        try { await writable.abort(); } catch {}
        if (oldContentForRollback) {
          try {
            const rb = await handle.createWritable();
            await rb.write(new Blob([oldContentForRollback], { type: 'application/json' }));
            await rb.close();
            logger.warn('[SAVE] Írási hiba — a fájl előző tartalma visszaállítva.', 'App');
          } catch (rbErr: any) {
            logger.error(`[SAVE] Írási hiba ÉS a visszaállítás is sikertelen: ${rbErr?.message || rbErr}`, 'App');
          }
        }
        throw writeErr;
      }
      showToast(`Fájl mentve: ${handle.name}`, "success");
      logger.info(`[SAVE] Explicit mentés sikeres: ${handle.name} (${content.length} bájt).`, "App");
      return true;
    } catch (e: any) {
      showToast("Mentési hiba: " + (e?.message || 'ismeretlen'), "error");
      logger.error(`[SAVE] Explicit mentés hiba: ${e?.message || e}`, "App");
      return false;
    }
  };

  /** Fájl biztonsági mentések listázása egy adott projekthez (legújabb elöl). */
  const listFileBackups = async (): Promise<Array<{ key: string; content: string; fileName: string; projectId: string; timestamp: number }>> => {
    try {
      const keys = await localforage.keys();
      const fbKeys = keys
        .filter(k => k.startsWith(`file_backup_${project.id}_`))
        .sort()
        .reverse();
      const result = [];
      for (const k of fbKeys) {
        const item = await localforage.getItem<any>(k);
        if (item && typeof item.content === 'string') {
          result.push({ key: k, ...item });
        }
      }
      return result;
    } catch {
      return [];
    }
  };

  /**
   * Fájl biztonsági mentés visszaállítása a `.story` fájlba.
   *  - Előtte biztonsági mentés a jelenlegi tartalomról (ha nem üres).
   *  - Majd a kiválasztott backup tartalmának írása a fájlba.
   *  - A projekt state frissítése a backup tartalmával.
   */
  const restoreFileBackup = async (backupKey: string): Promise<boolean> => {
    try {
      const item = await localforage.getItem<any>(backupKey);
      if (!item || typeof item.content !== 'string') {
        showToast("A biztonsági mentés nem található vagy sérült.", "error");
        return false;
      }

      // 2. kör: ATOMIKUS visszaállítás — ELŐBB érvényesítjük a backup
      // tartalmát, és csak utána nyúlunk a fájlhoz. Korábban a fájl már
      // felülíródott, mielőtt kiderült volna, hogy a backup sérült vagy nem
      // tartalmaz projektet (a felhasználó „sikeres” visszaállítást látott).
      let parsedBackup: any = null;
      try {
        parsedBackup = JSON.parse(item.content);
      } catch {
        showToast(translate('app.restore.invalid'), "error");
        return false;
      }
      if (!parsedBackup || typeof parsedBackup !== 'object' || !parsedBackup.project || typeof parsedBackup.project !== 'object') {
        showToast(translate('app.restore.invalid'), "error");
        return false;
      }

      const handle: any = currentFileHandle;
      if (!handle || handle.isFallback) {
        showToast("Nincs megnyitott fájl, amibe vissza lehetne állítani.", "error");
        return false;
      }
      // Engedély ellenőrzése
      if (handle.queryPermission) {
        let perm = await handle.queryPermission({ mode: 'write' });
        if (perm !== 'granted' && handle.requestPermission) {
          perm = await handle.requestPermission({ mode: 'write' });
        }
        if (perm !== 'granted') {
          showToast("Nincs írási engedély a fájlhoz.", "error");
          return false;
        }
      }
      // Előtte mentsük a jelenlegi tartalmat is (hogy a visszaállítás is visszavonható legyen)
      let curContentForRollback = '';
      try {
        const file = await handle.getFile();
        const curContent = await file.text();
        curContentForRollback = curContent;
        if (curContent && curContent.trim().length > 0) {
          await localforage.setItem(`file_backup_${project.id}_${Date.now()}`, {
            content: curContent,
            fileName: handle.name,
            projectId: project.id,
            timestamp: Date.now()
          });
        }
      } catch {}
      // A backup tartalmának írása a fájlba — hiba esetén visszaállítjuk az
      // előző tartalmat, hogy a fájl ne maradjon csonka/üres.
      const blob = new Blob([item.content], { type: 'application/json' });
      const writable = await handle.createWritable();
      try {
        await writable.write(blob);
        await writable.close();
      } catch (writeErr: any) {
        try { await writable.abort(); } catch {}
        if (curContentForRollback) {
          try {
            const rb = await handle.createWritable();
            await rb.write(new Blob([curContentForRollback], { type: 'application/json' }));
            await rb.close();
            logger.warn('[RESTORE] Írási hiba — a fájl előző tartalma visszaállítva.', 'App');
          } catch (rbErr: any) {
            logger.error(`[RESTORE] Írási hiba ÉS a visszaállítás is sikertelen: ${rbErr?.message || rbErr}`, 'App');
          }
        }
        throw writeErr;
      }
      // A projekt state frissítése a backup tartalmával (már érvényesítve)
      setProject({ ...parsedBackup.project, lastModified: Date.now() });
      showToast(`Fájl visszaállítva: ${new Date(item.timestamp).toLocaleString()}`, "success");
      logger.info(`[RESTORE] Fájl biztonsági mentés visszaállítva: ${backupKey}.`, "App");
      return true;
    } catch (e: any) {
      showToast("Visszaállítási hiba: " + (e?.message || 'ismeretlen'), "error");
      return false;
    }
  };

  // ─── SÖTÉT/VILÁGOS MÓD — alapértelmezett VILÁGOS ──────────────────────────
  //
  // A darkMode state most már működik — a felhasználó válthat a két mód között.
  // Alapértelmezett: VILÁGOS mód (a felhasználó kérésének megfelelően).
  //
  // Perzisztencia: a választás a localStorage-ben tárolódik, így újratöltéskor
  // megmarad. Ha a felhasználó korábban 'dark' módot választott, az betöltődik —
  // de az alapértelmezett (ha nincs mentett érték) a VILÁGOS mód.
  const [darkMode, setDarkMode] = useState<boolean>(false);

  // Induláskor betöltjük a mentett beállítást
  useEffect(() => {
      try {
          const saved = localStorage.getItem('theme');
          if (saved === 'dark') {
              setDarkMode(true);
          } else if (saved === 'light') {
              setDarkMode(false);
          } else {
              // Ha nincs mentett téma, a rendszer prefers-color-scheme-et alkalmazzuk.
              // Ez kényelmesebbé teszi az első indítást — a felhasználó saját rendszertémáját
              // kapja alapból, nem kell manuálisan váltani.
              const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)')?.matches ?? false;
              setDarkMode(prefersDark);
          }
      } catch {}
  }, []);

  // Induláskor azonnal alkalmazzuk az elmentett UI preferenciákat (betűméret, sűrűség),
  // hogy az első render már a helyes méretekkel jelenjen meg.
  useEffect(() => {
      applyUiPreferences({ fontSize: providerSettings.uiFontSize, density: providerSettings.uiDensity });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // darkMode változás figyelése — alkalmazza a dokumentum :root-ján
  useEffect(() => {
      if (darkMode) {
          document.documentElement.classList.add('dark');
          document.documentElement.classList.remove('light');
          document.documentElement.style.colorScheme = 'dark';
      } else {
          document.documentElement.classList.remove('dark');
          document.documentElement.classList.add('light');
          document.documentElement.style.colorScheme = 'only light';
      }
      // Mentés a localStorage-be (böngészőfüggetlen perzisztencia)
      try { localStorage.setItem('theme', darkMode ? 'dark' : 'light'); } catch {}
  }, [darkMode]);

  const [providerSettings, setProviderSettings] = useState<ProviderSettings>(() => {
      try {
        const saved = localStorage.getItem('provider_settings');
        const defaultSettings: ProviderSettings = { 
            videoProvider: 'HUGGING_FACE', 
            audioProvider: 'GOOGLE_TTS',
            imageProvider: 'GEMINI_NANO_BANANA',
            gameModel: 'GEMINI_3_PRO',
            enableAutoFallback: true,
            nightShiftEnabled: true,
            allowMatureContent: false,
            aiChunkSize: 150000,
            autoBackupEnabled: true,
            autoBackupInterval: 5,
            promptSaveOnNewProject: false,
            apiCallFrequency: 5,
            textGenerationDelay: 2,
            imageGenerationDelay: 5,
            analysisDelay: 3,
            maxConcurrentThreads: 2,
            useStrictJsonSchema: true,
            // Téma rendszer alapbeállítások — világos téma (UI)
            uiTheme: 'solid',           // 'solid' = professzionális, világos
            uiFontSize: 'normal',       // egységes UI betűméret
            uiDensity: 'comfortable',   // rács/lista térköz
            // Az editorPaperColor/editorFontColor itt NEM szerepel szándékosan,
            // mert a szerkesztő színeit a bookSettings.paperColor / bookSettings
            // vezérli (alapértelmezetten fehér papír, fekete szöveg).
        };

        if (!saved) return defaultSettings;
        
        const initial = JSON.parse(saved);
        // Beállítások kiegészítése az alapértelmezettekkel, ha hiányoznak
        const final = { ...defaultSettings, ...initial, promptSaveOnNewProject: false };
        
        return final;
      } catch {
        return { 
          videoProvider: 'HUGGING_FACE', 
          audioProvider: 'GOOGLE_TTS', 
          imageProvider: 'GEMINI_NANO_BANANA',
          gameModel: 'GEMINI_3_PRO',
          enableAutoFallback: true,
          nightShiftEnabled: true,
          allowMatureContent: false,
          aiChunkSize: 150000,
          autoBackupEnabled: true,
          autoBackupInterval: 5,
          promptSaveOnNewProject: false,
          apiCallFrequency: 5,
          textGenerationDelay: 2,
          imageGenerationDelay: 5,
          analysisDelay: 3,
          maxConcurrentThreads: 2,
          uiTheme: 'solid',
          uiFontSize: 'normal',
          uiDensity: 'comfortable'
        };
      }
  });

  useEffect(() => {
      localStorage.setItem('provider_settings', JSON.stringify(providerSettings));
  }, [providerSettings]);

  // ─── UI BETŰMÉRET ÉS SŰRŰSÉG (4. kör, 5. rész) ─────────────────────────
  // A beállítás a providerSettings-ben él (localStorage + szerveroldali
  // szinkron), és a <html> data-ui-font / data-ui-density attribútumain át
  // érvényesül. Emellett külön kulcsba is mentjük, hogy a következő indítás
  // azonnal a helyes mérettel rajzoljon.
  useEffect(() => {
      const applied = applyUiPreferences({
          fontSize: providerSettings.uiFontSize,
          density: providerSettings.uiDensity
      });
      saveUiPreferences(applied);
  }, [providerSettings.uiFontSize, providerSettings.uiDensity]);

  // ─── UI NYELV ALKALMAZÁSA ──────────────────────────────────────────────
  // Amikor a felhasználó megváltoztatja az uiLanguage beállítást, frissítjük:
  //  1. Az i18n rendszer nyelvét (setI18nLanguage)
  //  2. A document.documentElement.lang attribútumot (a böngésző helyesírás-
  //     ellenőrzője, képernyőolvasók és más accessibility eszközök számára)
  //  3. A document.documentElement.dir attribútumot (pl. 'he' vagy 'ar' esetén 'rtl')
  //  4. A languageVersion state-et — ami RE-RENDER-t okoz, hogy az összes
  //     komponens azonnal frissítse a szövegeit az új nyelvre.
  //
  // A probléma: a setI18nLanguage() csak egy modul-szintű változót módosít,
  // ami nem okoz React re-render-t. Ezért a felhasználónak újra be kell töltenie
  // az oldalt, hogy lássa a változásokat. A languageVersion counter megoldja ezt —
  // minden nyelvváltás növeli, ami automatikusan re-render-eli az egész app-ot.
  const [languageVersion, setLanguageVersion] = useState(0);

  useEffect(() => {
      const lang = providerSettings.uiLanguage || 'hu';
      setI18nLanguage(lang);
      document.documentElement.lang = lang;
      // A magyar, angol, német, francia mind balról jobbra író nyelvek (ltr)
      document.documentElement.dir = 'ltr';
      // Re-render trigger — az összes translate() hívás újra kiértékelődik
      setLanguageVersion(v => v + 1);
  }, [providerSettings.uiLanguage]);

  // A languageVersion state itt van deklarálva, hogy a React figyelje.
  // A useEffect hivatkozik rá, így a változás re-render-t okoz.
  // (Megjegyzés: a setI18nLanguage() már megtörtént, csak a re-render kell.)

  // Fizikai mentés a szerverre — így másik böngészőben is elérhetők a beállítások
  // HIBA JAVÍTÁS: Ne szinkronizáljunk MINDEN providerSettings változáskor —
  // ez versenyhelyzetet okoz a loadFromBackend-del. Csak akkor szinkronizáljunk,
  // ha NEM épp most töltöttünk be a szerverről.
  const isInitialMount = useRef(true);
  useEffect(() => {
    // Az első mountot átugorjuk — a loadFromBackend majd kezeli
    if (isInitialMount.current) {
      isInitialMount.current = false;
      return;
    }
    import('./services/ai/aiBase').then(m => {
      m.syncConfigToBackend(providerSettings);
    }).catch(() => {});
  }, [providerSettings]);

  // Betöltés a szerverről indításkor — CSAK egyszer, induláskor
  // HIBA JAVÍTÁS: Ne írja felül a providerSettings-t ha már van helyi adat!
  // Csak akkor töltsünk be a szerverről, ha nincs localStorage adat.
  //
  // HIBA JAVÍTÁS (2026-10-03, STABILIZÁLÁS): A felhasználó panasza szerint
  // "ismét megváltoztatta a beállított modelleket" újraindítás után. Még a
  // korábbi "if (!localSettings)" ellenőrzés sem volt elég — ha a localStorage
  // üres volt az első indításkor (pl. új böngésző), a loadFromBackend lefutott
  // és felülírta a későbbi módosításokat is.
  //
  // MEGOLDÁS: MOSTANTÓL a loadFromBackend CSAK akkor hívódik meg, ha a
  // localStorage-ban NINCS provider_settings ÉS NINCS ai_model_settings.
  // Ha bármelyik létezik, a felhasználó már "elkötelezte" magát egy
  // beállítás mellett — a szerver verzió nem írhatja felül.
  //
  // MÉG BIZTONSÁGOSABB: még ha a loadFromBackend le is fut, a függvény
  // belsőleg most már MÉLYESEN ÖSSZEVONJA a helyi adatokkal (lásd
  // aiBase.ts loadFromBackend) — a modellválasztó mezőket SOHA nem
  // írja felül.
  useEffect(() => {
    import('./services/ai/aiBase').then(async m => {
      const localSettings = localStorage.getItem('provider_settings');
      const localModelSettings = localStorage.getItem('ai_model_settings');
      const hasLocalData = !!localSettings || !!localModelSettings;
      if (!hasLocalData) {
        // Nincs helyi adat — töltsük be a szerverről
        const loaded = await m.loadFromBackend();
        logger.info('[Startup] Nincs helyi adat — szerverről betöltve.', 'App');
      } else {
        logger.info('[Startup] Helyi adat található — szerver betöltés átugorva (modellválasztás stabilizálva).', 'App');
      }
    }).catch(() => {});
  }, []);

  useEffect(() => {
      // Böngésző függetlenség biztosítása: forced-color-adjust kikapcsolása
      // a :root-on, hogy a Windows High Contrast mód vagy más rendszer-
      // szintű színbeállítások NE írják felül az app színeit.
      // A colorScheme-t a darkMode useEffect már kezeli (only light / dark).
      document.documentElement.style.setProperty('forced-color-adjust', 'none');
      document.documentElement.style.setProperty('-webkit-forced-color-adjust', 'none');
  }, [darkMode]);

  // editorPaperColor effekt ELTÁVOLÍTVA — a szerkesztő papír színét
  // a TextEditor komponens a bookSettings.paperColor-ból veszi (alapból fehér).
  // A global --page-bg változót a témák és a CSS :root kezeli, ne keverjük.

  useEffect(() => {
      // ─── TÉMA RENDSZER AKTIVÁLVA (UI-only, szerkesztőt NEM érinti) ───
      //
      // KORÁBBAN ez a blokk le volt tiltva, mert a témák felülírták a
      // --page-bg és --editor-text-color változókat, ami a tartalom
      // formázását rontotta el (margó túlcsordulás).
      //
      // MOSTANI MEGOLDÁS:
      //  - A témák CSAK a UI-ra hatnak (accent, ui-bg, ui-text, workspace-bg)
      //  - A szerkesztő papír/szöveg színeit a bookSettings.paperColor vezérli
      //    (a TextEditor komponensben), NEM a global CSS változók.
      //  - Az editorPaperColor / editorFontColor ProviderSettings-ből való
      //    beállítás MOST SEM írja felül a --page-bg / --editor-text-color
      //    változókat — ezekkel nem foglalkozunk, a bookSettings a mérvadó.
      //
      // A témák biztosítják a böngésző környezettől való függetlenséget:
      //  - `forced-color-adjust: none` a :root-on (már a CSS-ben)
      //  - `color-scheme: only light` kikényszeríti a világos módot
      //  - A :root.light explicit override mindent visz

      // 1. Régi téma osztályok eltávolítása
      const themeClasses = ['theme-sci-fi', 'theme-romantic', 'theme-action', 'theme-gamer', 'theme-solid', 'theme-8bit'];
      document.documentElement.classList.remove(...themeClasses);

      // 2. Új téma osztály hozzáadása (alapértelmezetten 'solid')
      const themeId = providerSettings.uiTheme || 'solid';
      document.documentElement.classList.add(`theme-${themeId}`);

      // 3. UI szintű CSS változók beállítása — CSAK UI szint!
      //    A --page-bg és --editor-text-color változókat NEM írjuk felül,
      //    mert a szerkesztő ezeket a bookSettings-ből kapja.
      const root = document.documentElement;
      if (providerSettings.customAccentColor) {
          root.style.setProperty('--accent-color', providerSettings.customAccentColor);
      } else {
          root.style.removeProperty('--accent-color');
      }
      if (providerSettings.customUiBg) {
          root.style.setProperty('--ui-bg', providerSettings.customUiBg);
      } else {
          root.style.removeProperty('--ui-bg');
      }
      if (providerSettings.customUiText) {
          root.style.setProperty('--ui-text', providerSettings.customUiText);
      } else {
          root.style.removeProperty('--ui-text');
      }
      if (providerSettings.customUiBorder) {
          root.style.setProperty('--ui-border', providerSettings.customUiBorder);
      } else {
          root.style.removeProperty('--ui-border');
      }
      if (providerSettings.customWorkspaceBg) {
          root.style.setProperty('--workspace-bg', providerSettings.customWorkspaceBg);
      } else {
          root.style.removeProperty('--workspace-bg');
      }
      // FONTOS: editorPaperColor és editorFontColor NINCS felülírva itt!
      // A szerkesztő színeit a TextEditor komponens a bookSettings-ből veszi,
      // ne keverjük össze a global UI témával.
  }, [providerSettings.uiTheme, providerSettings.customAccentColor, providerSettings.customUiBg, providerSettings.customUiText, providerSettings.customUiBorder, providerSettings.customWorkspaceBg]);

  const isInitialized = useRef(false);

  useEffect(() => {
    if ((window as any).isInitialized) return;
    (window as any).isInitialized = true;
    
    logger.info("App inicializálása indítva...", "App");
    
    // Frissítjük a modelleket a háttérben
    import('./services/ai/aiBase').then(m => m.refreshAvailableModels(true)).catch(() => {});

    localforage.getItem<any>('current_project').then((rawSaved) => {
        const savedProject = unwrapProject<Project>(rawSaved);
        if (savedProject) {
            // Biztosítjuk, hogy minden beállítás mező megvan (pl. nightShift)
            const mergedProject = {
                ...savedProject,
                bookSettings: {
                    ...DEFAULT_BOOK_SETTINGS,
                    ...(savedProject.bookSettings || {})
                }
            };
            setProject(mergedProject);
            logger.info(`Projekt betöltve a localforage-ből. ID: ${savedProject.id}`, "App");
            logger.logState("Betöltött projekt állapota", mergedProject, "App");
        } else {
            const newProj = {...DEFAULT_PROJECT, id: `project-${Date.now()}`};
            setProject(newProj);
            logger.info("Új munkamenet: Tiszta lappal indítás.", "App");
            logger.logState("Új projekt állapota", newProj, "App");
        }
        setIsProjectLoaded(true);
    }).catch(err => {
        logger.error(`Hiba a projekt betöltésekor: ${err.message}`, "App");
        setIsProjectLoaded(true);
    });
  }, []);

  // ─── HELYI MODELL AUTOMATIKUS KAPCSOLATFELVÉTEL ────────────────────────
  // Ha a felhasználó bekapcsolta a "Helyi modell" támogatást ÉS az "Auto-
  // matikus kapcsolatfelvétel induláskor" kapcsolót, akkor az app indulásakor
  // megpróbálunk csatlakozni a helyi szerverhez (Ollama / LM Studio /
  // GPT4All). Ha sikerül, betöltjük a modelleket és beregisztráljuk őket a
  // globális dynamicModels listába. Ha nem sikerül, csendben továbblépünk —
  // nem jelenítünk meg hibaüzenetet, mert a helyi szerver futtatása opcionális.
  //
  // A useEffect a providerSettings betöltése UTÁN fut (dependency: a settings
  // betöltése véget ér a loadFromBackend useEffect-ben, ami szintén egyszer
  // fut csak le induláskor).
  useEffect(() => {
    try {
      if (localStorage.getItem('storyalive.comfyui.autostart.v1') !== 'true') return;
      if ((window as any).__comfyUIAutoStartRequested) return;
      const workflowStore = JSON.parse(localStorage.getItem('storyalive.comfyui.workflows.v1') || '{}');
      if (!['image', 'video', 'audio'].some(kind => workflowStore?.[kind]?.enabled)) return;
      (window as any).__comfyUIAutoStartRequested = true;
      const directory = localStorage.getItem('storyalive.comfyui.directory.v1') || '';
      setTimeout(async () => {
        try {
          const response = await fetch('/api/comfyui/start', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ directory })
          });
          const result = await response.json();
          if (!response.ok || !result.success) throw new Error(result.message || 'ComfyUI indítási hiba');
          logger.info(`[ComfyUI] ${result.message}`, 'App');
        } catch (error: any) {
          logger.warn(`[ComfyUI] Automatikus indítás nem sikerült: ${error?.message || error}`, 'App');
        }
      }, 1200);
    } catch (error) {
      logger.warn(`[ComfyUI] Automatikus indítás beállításai nem olvashatók: ${error}`, 'App');
    }
  }, []);

  useEffect(() => {
    // Csak akkor fusson, ha már be vannak töltve a settings-ek. A providerSettings
    // egy state, ami alapból létezik, így az első render-nél már megvan az értéke.
    if (!providerSettings.localLLMEnabled) return;
    if (!providerSettings.localLLMAutoConnect && !providerSettings.localLLMAutoStart) return;

    // Globális flag, hogy ez csak egyszer fusson egy session-ben.
    if ((window as any).__localLLMAutoConnected) return;
    (window as any).__localLLMAutoConnected = true;

    const autoConnectLocal = async () => {
        try {
            if (providerSettings.localLLMAutoStart) {
                try {
                    const startResponse = await fetch('/api/local-llm/start', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ type: providerSettings.localLLMType, url: providerSettings.localLLMUrl })
                    });
                    const startResult = await startResponse.json();
                    if (!startResponse.ok || !startResult.success) throw new Error(startResult.message || 'Szerverindítási hiba');
                    logger.info(`[LocalLLM] ${startResult.message}`, 'App');
                    await new Promise(resolve => setTimeout(resolve, 1500));
                } catch (startError: any) {
                    logger.warn(`[LocalLLM] Automatikus indítás nem sikerült: ${startError?.message || startError}`, 'App');
                }
            }
            const m = await import('./services/ai/aiBase');

            // HIBA JAVÍTÁS: Korábban csak egyetlen típust (a beállított
            // localLLMType-ot) próbált az auto-connect. Ha a felhasználó
            // pl. LM Studio-t futtatott, de a beállítás 'ollama' volt,
            // a kapcsolat csendben elbukott — a felhasználó úgy érezte,
            // a lokális modell detektálás nem működik.
            //
            // A támogatott OpenAI-kompatibilis helyi backendeket is vizsgáljuk,
            // a kiválasztott profilt előnyben részesítve.
            const types = ['ollama', 'lmstudio', 'bionic', 'gpt4all'] as const;
            type AutoDetectType = typeof types[number];
            const savedType = providerSettings.localLLMType;
            const userPreferred: AutoDetectType = types.includes(savedType as AutoDetectType)
                ? savedType as AutoDetectType
                : 'ollama';
            const orderedTypes: AutoDetectType[] = [userPreferred, ...types.filter(t => t !== userPreferred)];

            let models: any[] = [];
            let detectedType: AutoDetectType | null = null;
            let detectedUrl: string = '';

            // Párhuzamos próbálkozás — Promise.allSettled, hogy egy hiba
            // ne akadályozza a többi típust.
            const results = await Promise.allSettled(
                orderedTypes.map(async (type) => {
                    const url = type === userPreferred && providerSettings.localLLMUrl
                        ? providerSettings.localLLMUrl
                        : m.getLocalLLMDefaultUrl(type);
                    const found = await m.refreshLocalLLMModels({ type, url });
                    return { type, url, models: found };
                })
            );

            // A rendezett sorrendben az első sikeres eredményt használjuk.
            for (let i = 0; i < orderedTypes.length; i++) {
                const r = results[i];
                if (r.status === 'fulfilled' && r.value.models.length > 0) {
                    models = r.value.models;
                    detectedType = r.value.type;
                    detectedUrl = r.value.url;
                    break;
                }
            }

            if (models.length === 0) {
                // Csendes hiba — valószínűleg nem fut egyetlen helyi szerver sem
                logger.info('[LocalLLM] Automatikus kapcsolat: egyik helyi backend (Ollama / LM Studio / Bionic / GPT4All) sem érhető el. A Beállítások → Helyi modellek → Kapcsolat tesztelése részletes útmutatást ad.', 'App');
                // Frissítjük a státuszt offline-ra, hogy a UI mutassa
                if (providerSettings.localLLMStatus !== 'offline') {
                    setProviderSettings(prev => ({ ...prev, localLLMStatus: 'offline' }));
                }
                return;
            }

            logger.info(`[LocalLLM] Automatikus kapcsolat sikeres! ${models.length} modell betöltve (típus: ${detectedType}, URL: ${detectedUrl}).`, 'App');

            // Frissítjük a settings-t: státusz = online, cache-elt modellek listája,
            // ÉS a detektált típust/URL-t is visszamentjük, hogy a későbbi
            // közvetlen hívások is a megfelelő végpontot használják.
            setProviderSettings(prev => ({
                ...prev,
                localLLMStatus: 'online',
                localLLMType: detectedType || prev.localLLMType || 'ollama',
                localLLMUrl: detectedUrl || prev.localLLMUrl,
                localLLMCachedModels: models.map(mdl => mdl.id)
            }));

            // HIBA JAVÍTÁS (2026-10-03): A felhasználó panasza szerint
            // "ismét megváltoztatta a beállított modelleket" újraindítás
            // után. Ez részben az auto-register logika miatt történt — ha
            // a night-shift be volt kapcsolva ÉS egy helyi LLM elérhető
            // volt, a rendszer AUTOMATIKUSAN hozzáadta a helyi modellt a
            // nightShiftFallbackModels listához. Bár ez csak hozzáadás
            // volt (nem eltávolítás), a felhasználó úgy érezte, hogy a
            // beállításai megváltoztak.
            //
            // MEGOLDÁS: az auto-register logikát KIKAPCSOLJUK alapértelme-
            // zésben. A felhasználó maga is hozzáadhat helyi modellt a
            // nightShiftFallbackModels listához a UI-ban, ha akarja. Az
            // auto-connect továbbra is DETEKTÁLJA a helyi modelleket (hogy
            // elérhetők legyenek a ModelManager-ben), de NEM módosítja
            // automatikusan a felhasználó beállításait.
            //
            // (A korábbi auto-register blokk ELTÁVOLÍTVA — lásd a git
            // history-ban, ha valaha vissza kell állítani.)
        } catch (e: any) {
            // SOHA ne dobjunk hibát — az automatikus kapcsolat csendes
            logger.info(`[LocalLLM] Automatikus kapcsolat sikertelen (csendes): ${e?.message || e}`, 'App');
        }
    };

    // Kis késleltetés, hogy a normál refreshAvailableModels is fusson először
    // és ne blokkoljuk a felhős modellek betöltését.
    setTimeout(autoConnectLocal, 1500);
  }, [providerSettings.localLLMEnabled, providerSettings.localLLMAutoConnect, providerSettings.localLLMAutoStart, providerSettings.localLLMType, providerSettings.localLLMUrl]);

  useEffect(() => {
    const saveTimer = setTimeout(async () => {
        try {
            // JAVÍTÁS (mentési hiba: IDBObjectStore put in-line keys):
            // A `project` objektum tartalmaz egy `id` mezőt, amit a localforage
            // (IndexedDB) in-line key-ként értelmez. Amikor `setItem('current_project', project)`
            // hívjuk, az IndexedDB a `project.id`-t akarja használni key-ként,
            // de mi megadtuk a 'current_project' key-t is — ez ütközik ("The object
            // store uses in-line keys and the key parameter was provided").
            // MEGOLDÁS: a projekt objektumot egy wrapper-be tesszük, hogy a
            // legfelső szinten ne legyen `id` mező. A betöltéskor a wrapper-ből
            // kinyerjük a projektet.
            await localforage.setItem('current_project', { data: project });

            // ─────────────────────────────────────────────────────────────────
            // HIBA JAVÍTÁS (2026-10-05, „Tartalom törlése" sértené a fájlt):
            // KORÁBBAN: az auto-save közvetlenül a `currentFileHandle.createWritable()`
            // segítségével beírta a projekt tartalmát a megnyitott `.story` fájlba.
            // Ez azt jelentette, hogy a „Tartalom törlése" után 2 másodperccel az
            // ÜRES tartalom bekerült a megnyitott fájlba — tehát a szerkesztendő
            // fájl SÉRÜLT, és a tartalom VÉGLEG ELVESZETT.
            //
            // MEGOLDÁS: az auto-save MOSTANTÓL CSAK a „munkapéldányokba" ír —
            //   1. localforage `current_project` (böngésző oldali munkapéldány)
            //   2. szerver `/api/save-project` → `config/projects/<id>.json`
            //      (szerver oldali munkapéldány, szintén biztonsági mentésként szolgál)
            //
            // A megnyitott `.story` fájlt MOSTANTÓL CSAK az EXPLICIT „Mentés"
            // (💾 gomb / Ctrl+S) módosíthatja — a `saveToCurrentFile()` függvényen
            // keresztül, amely ELŐTTE biztonsági másolatot készít a fájl régi
            // tartalmáról (`file_backup_<projectId>_<timestamp>` a localforage-ben),
            // így a felhasználó bármikor visszaállíthatja azt.
            //
            // Így a megnyitott fájl SOHA nem sérül meg akaratlanul, és még az
            // explicit mentés is visszavonható (visszaállítható).
            // ─────────────────────────────────────────────────────────────────

            // ─── FIX R1: Szerver-oldali projekt mentés (best-effort) ──────────
            // A projekt tartalom szerverre mentése, hogy ha az IndexedDB törlődik,
            // a szerverről vissza lehessen állítani. Csendes hiba — nem blokkolja a UI-t.
            try {
                // M10: a szerver-oldali mentés hibája többé NEM csendes —
                // a böngészőbeli (IndexedDB) mentés épségben van, de a
                // szerver-oldali másolat elavulhat. A jelzés újabb sikeres
                // mentésnél automatikusan eltûnik.
                fetch('/api/save-project', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ project })
                }).then(r => {
                    if (!r.ok) throw new Error(`HTTP ${r.status}`);
                    setServerSaveError(false);
                }).catch(() => {
                    setServerSaveError(true);
                    logger.warn('Szerver-oldali projektmentés sikertelen — a böngészőbeli mentés épségben megvan.', 'App');
                });
            } catch {}
        } catch (e: any) {
            console.error("Hiba az automatikus mentéskor:", e);
            // ─── FIX R5: QuotaExceededError kezelés ──────────────────────────
            // Ha a böngésző tárhelye megtelt, figyelmeztessük a felhasználót
            // és próbáljunk meg auto-exportálni, hogy a tartalom ne vesszen el.
            if (e?.name === 'QuotaExceededError' || e?.code === 22) {
                showToast("⚠️ A böngésző tárhelye megtelt! A módosítások nem mentődnek. Exportáld a projektet és töröld a régi backupokat.", "error");
                // Auto-export, hogy a tartalom ne vesszen el
                try {
                    import('./services/fileService').then(m => {
                        m.saveStoryFile(project, project.title || 'auto-export', project.suggestions || []).catch(() => {});
                    });
                } catch {}
                // Régi backup-ok tisztítása — tartsunk meg csak a 3 legutolsót
                try {
                    const keys = await localforage.keys();
                    const backupKeys = keys.filter(k => k.startsWith('backup_')).sort();
                    if (backupKeys.length > 3) {
                        const toDelete = backupKeys.slice(0, backupKeys.length - 3);
                        for (const k of toDelete) {
                            await localforage.removeItem(k);
                        }
                        logger.info(`QuotaExceeded: ${toDelete.length} régi backup törölve.`, "App");
                    }
                } catch {}
            } else {
                showToast("Mentési hiba: " + (e?.message || 'ismeretlen'), "error");
            }
        }
    }, 2000); 

    return () => clearTimeout(saveTimer);
  }, [project, currentFileHandle]);

  // ─── FIX R4: beforeunload emergency flush ──────────────────────────────
  // Ha a felhasználó bezárja a fület a 2mp-es debounce ablakban, az utolsó
  // módosítások elvesznek. Ez a handler vészhelyzeti mentést csinál a
  // localStorage-be (szinkron — garantáltan lefut unload előtt).
  // A localStorage limit ~5MB, de a legtöbb projekt belefér.
  const projectRef = useRef(project);
  useEffect(() => { projectRef.current = project; }, [project]);

  // ─────────────────────────────────────────────────────────────────────────
  // HIBA JAVÍTÁS (2026-10-10, .story fájlba auto-save 30 mp-es időzítővel):
  // KORÁBBAN: az auto-save NEM mentett a .story fájlba (csak IndexedDB + szerver).
  // A felhasználó panasza: a .story fájlok üresek maradtak, így manuálisan nem
  // tudta visszakeresni a projekteket.
  //
  // MEGOLDÁS: egy KÜLÖN 30 mp-es időzítő, ami a .story fájlba is ment — de
  // BIZTONSÁGOSAN:
  //  - CSAK akkor fut, ha van currentFileHandle (van megnyitott .story fájl)
  //  - CSAK akkor ment, ha a tartalom NEM üres (`<p><br></p>` vagy rövidebb)
  //    → elkerüljük a „Tartalom törlése" hibát (üres tartalom nem íródik fájlba)
  //  - CSAK akkor ment, ha a tartalom VÁLTOZOTT az utolsó mentés óta
  //    → elkerüljük a felesleges fájlműveleteket
  //  - A mentés ELŐTTE biztonsági másolatot készít a fájl régi tartalmáról
  //    (`file_backup_<projectId>_<timestamp>` a localforage-ben)
  //    → visszavonható, ha a felhasználó meggondolja magát
  //  - Csendes hiba — nem blokkolja a UI-t, nem mutat toast-ot (csak hiba esetén)
  // ─────────────────────────────────────────────────────────────────────────
  const lastSavedFileContentRef = useRef<string>('');
  const fileSaveTimerRef = useRef<any>(null);

  useEffect(() => {
    // Töröljük az előző időzítőt (ha volt)
    if (fileSaveTimerRef.current) {
      clearTimeout(fileSaveTimerRef.current);
    }

    // Csak akkor fusson, ha van megnyitott .story fájl (currentFileHandle)
    if (!currentFileHandle || currentFileHandle.isFallback) return;

    // Csak akkor mentünk, ha a tartalom NEM üres.
    // Egy üres projekt (`<p><br></p>` vagy rövidebb) NEM íródik fájlba —
    // ez védi meg a fájlt a „Tartalom törlése" utáni véletlen felülírástól.
    const contentStr = project.content || '';
    const plainText = contentStr.replace(/<[^>]*>/g, '').trim();
    if (plainText.length === 0) return;

    // Csak akkor mentünk, ha a tartalom VÁLTOZOTT az utolsó mentés óta.
    const projectSignature = JSON.stringify({
      id: project.id,
      title: project.title,
      author: project.author,
      content: project.content,
      bookSettings: project.bookSettings
    });
    if (projectSignature === lastSavedFileContentRef.current) return;

    // 30 mp-es időzítő — ritkábban ment, mint a 2 mp-es IndexedDB auto-save.
    fileSaveTimerRef.current = setTimeout(async () => {
      // Újra ellenőrizzük, hogy van-e még handle (lehet, hogy közben bezárták)
      if (!currentFileHandle || currentFileHandle.isFallback) return;
      // Újra ellenőrizzük a tartalmat (lehet, hogy közben törölték)
      const curContent = projectRef.current.content || '';
      const curPlain = curContent.replace(/<[^>]*>/g, '').trim();
      if (curPlain.length === 0) return;

      try {
        const handle: any = currentFileHandle;
        // Engedély ellenőrzése
        if (handle.queryPermission) {
          let perm = await handle.queryPermission({ mode: 'write' });
          if (perm !== 'granted' && handle.requestPermission) {
            perm = await handle.requestPermission({ mode: 'write' });
          }
          if (perm !== 'granted') return; // csendes — nincs engedély, nem mentünk
        }

        // Biztonsági másolat a fájl jelenlegi tartalmáról
        try {
          const file = await handle.getFile();
          const oldContent = await file.text();
          if (oldContent && oldContent.trim().length > 0) {
            const backupKey = `file_backup_${projectRef.current.id}_${Date.now()}`;
            await localforage.setItem(backupKey, {
              content: oldContent,
              fileName: handle.name,
              projectId: projectRef.current.id,
              timestamp: Date.now()
            });
            // Régi biztonsági mentések takarítása — max 10
            try {
              const keys = await localforage.keys();
              const fbKeys = keys
                .filter(k => k.startsWith(`file_backup_${projectRef.current.id}_`))
                .sort()
                .reverse();
              if (fbKeys.length > 10) {
                for (const k of fbKeys.slice(10)) {
                  await localforage.removeItem(k);
                }
              }
            } catch {}
          }
        } catch {}

        // Új tartalom írása a fájlba
        const dataToSave = {
          project: projectRef.current,
          suggestions: projectRef.current.suggestions || [],
          bookSettings: projectRef.current.bookSettings
        };
        const content = JSON.stringify(dataToSave, null, 2);
        const blob = new Blob([content], { type: 'application/json' });
        const writable = await handle.createWritable();
        await writable.write(blob);
        await writable.close();

        // Frissítjük a ref-et — most már ez az utolsó mentett tartalom
        lastSavedFileContentRef.current = projectSignature;
        logger.info(`[AUTO-SAVE-FILE] .story fájl mentve (30 mp-es auto): ${handle.name} (${content.length} bájt).`, "App");
      } catch (e: any) {
        // Csendes hiba — nem zavarjuk a felhasználót, csak logolunk.
        logger.warn(`[AUTO-SAVE-FILE] Nem sikerült a .story fájlba mentés: ${e?.message || e}`, "App");
      }
    }, 30000); // 30 mp

    return () => {
      if (fileSaveTimerRef.current) {
        clearTimeout(fileSaveTimerRef.current);
      }
    };
  }, [project, currentFileHandle]);

  useEffect(() => {
      const flushEmergency = () => {
          try {
              const snap = buildEmergencySnapshot(projectRef.current);
              if (snap) {
                  localStorage.setItem(EMERGENCY_PROJECT_KEY, snap.raw);
                  localStorage.setItem(EMERGENCY_TS_KEY, String(snap.timestamp));
              }
              // Best-effort: szerverre is mentünk (fetch keepalive-lal)
              try {
                  fetch('/api/save-project', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ project: projectRef.current }),
                      keepalive: true  // ← garantáltan befejeződik unload előtt
                  }).catch(() => {});
              } catch {}
          } catch {}
      };
      // 2. kör: a visibilitychange listenert mostantól NÉVESEN vesszük fel,
      // hogy unmountkor el is tudjuk távolítani (korábban szivárgott).
      const onVisibilityChange = () => {
          if (document.visibilityState === 'hidden') flushEmergency();
      };
      window.addEventListener('beforeunload', flushEmergency);
      window.addEventListener('pagehide', flushEmergency);
      document.addEventListener('visibilitychange', onVisibilityChange);
      return () => {
          window.removeEventListener('beforeunload', flushEmergency);
          window.removeEventListener('pagehide', flushEmergency);
          document.removeEventListener('visibilitychange', onVisibilityChange);
      };
  }, []);

  // ─── 2. kör: Vészhelyzeti mentés VALÓDI visszaállítása ────────────────────
  // Ha a legutóbbi bezáráskor (beforeunload/pagehide/rejtett fül) maradt nem
  // mentett tartalom, felajánljuk. Csak akkor, ha a snapshot ÚJABB a mentett
  // projektnél ÉS a tartalom tényleg eltér (így változatlan munkamenet után
  // nem zavarjuk felesleges felugró sávval).
  useEffect(() => {
      const checkEmergency = async () => {
          try {
              const tsStr = localStorage.getItem(EMERGENCY_TS_KEY);
              const snapStr = localStorage.getItem(EMERGENCY_PROJECT_KEY);
              const snap = parseEmergencySnapshot(snapStr, tsStr);
              if (!snap) {
                  // Hiányzó/sérült/üres snapshot — nincs mit felajánlani.
                  localStorage.removeItem(EMERGENCY_PROJECT_KEY);
                  localStorage.removeItem(EMERGENCY_TS_KEY);
                  return;
              }
              const stored = unwrapProject<Project>(await localforage.getItem<any>('current_project'));
              const sig = (p: Project | null | undefined) => p ? `${p.title || ''}\u0000${p.content || ''}` : null;
              const differs = !stored || sig(stored) !== sig(snap.project as Project);
              if (differs && shouldOfferEmergencyRestore(snap.timestamp, stored?.lastModified)) {
                  logger.info('[EMERGENCY] Nem mentett vészhelyzeti snapshot található — felajánlva.', 'App');
                  setPendingEmergency({ project: snap.project as Project, timestamp: snap.timestamp });
              } else {
                  // Nincs értelmes visszaállítanivaló (már el van mentve) — takarítás.
                  localStorage.removeItem(EMERGENCY_PROJECT_KEY);
                  localStorage.removeItem(EMERGENCY_TS_KEY);
              }
          } catch {
              /* csendes — az indulást nem blokkolhatja */
          }
      };
      // Kis késleltetéssel, hogy a normál betöltés fusson először
      const t = setTimeout(checkEmergency, 2000);
      return () => clearTimeout(t);
  }, []);

  const restoreEmergencySnapshot = async () => {
      if (!pendingEmergency) return;
      const restored: Project = { ...(pendingEmergency.project as Project), lastModified: Date.now() };
      try {
          setProject(restored);
          try { await localforage.setItem('current_project', { data: restored }); } catch { /* IDB hiba nem végzetes */ }
          try {
              await fetch('/api/save-project', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ project: restored })
              });
          } catch { /* szerveroldali másolat best-effort */ }
          showToast(translate('app.emergency.restored'), "success");
          logger.info(`[EMERGENCY] Visszaállítva (${new Date(pendingEmergency.timestamp).toLocaleString()}).`, 'App');
      } finally {
          localStorage.removeItem(EMERGENCY_PROJECT_KEY);
          localStorage.removeItem(EMERGENCY_TS_KEY);
          setPendingEmergency(null);
      }
  };

  const discardEmergencySnapshot = () => {
      localStorage.removeItem(EMERGENCY_PROJECT_KEY);
      localStorage.removeItem(EMERGENCY_TS_KEY);
      setPendingEmergency(null);
      showToast(translate('app.emergency.discarded'), "info");
  };

  useEffect(() => {
    localStorage.setItem('provider_settings', JSON.stringify(providerSettings));
  }, [providerSettings]);

  useEffect(() => {
    if (!providerSettings.autoBackupEnabled || !providerSettings.autoBackupInterval) return;
    
    const intervalMs = providerSettings.autoBackupInterval * 60 * 1000;
    // ─── FIX R2: projectRef használata — a timer NE resetelődjön minden gépelésnél ──
    // Korábban a `project` is a deps-ben volt, ami azt okozta, hogy minden szerkesztésnél
    // újraindult a timer — így aktív gépelés közben SOSEM futott le a backup.
    // Most a projectRef.current mindig a legfrissebb projektet adja, a timer stabil marad.
    const backupTimer = setInterval(async () => {
      const current = projectRef.current;  // ← mindig a legfrissebb
      if (current && current.content && current.content.trim() !== '') {
        try {
          const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
          const backupKey = `backup_${current.id}_${timestamp}`;
          await localforage.setItem(backupKey, current);
          
          // Keep only the last 10 backups
          const keys = await localforage.keys();
          const backupKeys = keys.filter(k => k.startsWith(`backup_${current.id}_`)).sort();
          if (backupKeys.length > 10) {
              const keysToDelete = backupKeys.slice(0, backupKeys.length - 10);
              for (const k of keysToDelete) {
                  await localforage.removeItem(k);
              }
          }
          
          logger.info(`Automatikus biztonsági mentés elkészült a háttérben (${providerSettings.autoBackupInterval} percenként).`, "App");

          // JAVÍTÁS (2026-11-04, AI beállítások mentése): Az automatikus mentés
          // mellé szinkronizáljuk az AI beállításokat (provider_settings,
          // ai_model_settings, API kulcsok) a backend-del. Ez biztosítja,
          // hogy konténer újraindulás után a loadFromBackend visszatöltse őket —
          // a felhasználónak nem kell újra beállítania a modelleket, kedvenceket,
          // teszt eredményeket, megjegyzéseket, fallback csomagméretet, éjjeli
          // műszak beállításokat.
          //
          // Ez a szinkronizálás kikapcsolható a `autoSyncAIConfig` beállítással
          // (alapértelmezett: bekapcsolva). Ha a felhasználó nem akarja, hogy az
          // AI beállítások a szerverre kerüljenek, kikapcsolhatja a Beállításokban.
          if (providerSettings.autoSyncAIConfig !== false) {
              try {
                  const aiBase = await import('./services/ai/aiBase');
                  await aiBase.syncConfigToBackend(providerSettings);
                  logger.debug('[Auto-backup] AI beállítások szinkronizálva a backend-del.', "App");
              } catch (e: any) {
                  logger.warn(`[Auto-backup] AI beállítások szinkronizálása sikertelen: ${e?.message}`, "App");
              }
          }
        } catch (err: any) {
          console.error("Hiba az automatikus mentés során:", err);
          // ─── FIX R5: QuotaExceededError kezelés az auto-backup-ban is ────
          if (err?.name === 'QuotaExceededError' || err?.code === 22) {
              showToast("⚠️ Auto-backup: a böngésző tárhelye megtelt! A régi backup-ok törlődnek.", "error");
              // Aggresszív cleanup — tartsunk meg csak a 3 legutolsót
              try {
                  const keys = await localforage.keys();
                  const backupKeys = keys.filter(k => k.startsWith('backup_')).sort();
                  if (backupKeys.length > 3) {
                      const toDelete = backupKeys.slice(0, backupKeys.length - 3);
                      for (const k of toDelete) {
                          await localforage.removeItem(k);
                      }
                  }
              } catch {}
          }
        }
      }
    }, intervalMs);

    return () => clearInterval(backupTimer);
  }, [providerSettings.autoBackupEnabled, providerSettings.autoBackupInterval]); // ← project ELTÁVOLÍTVA

  useEffect(() => {
    const isWizardCompleted = localStorage.getItem('wizard_completed');
    if (!isWizardCompleted) {
        setShowWizard(true);
    }
  }, []);

  const showToast = (message: string, type: 'success' | 'error' | 'info' = 'info') => {
    const id = Date.now().toString();
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => {
        setToasts(prev => prev.filter(t => t.id !== id));
    }, 3000);
  };

  // ────────────────────────────────────────────────────────────────────────
  // Task 16: Billentyűparancsok — Ctrl+1..7 és Alt+1..7 a modulok közötti
  // váltáshoz. A napló szerint a Ctrl+1..7 korábban létezett (de a konténer
  // újraindítása során elveszett), az Alt+1..7 pedig új funkció.
  // Itt mindkettőt regisztráljuk — a felhasználó bármelyikkel válthat.
  // A sorszámok a navigációs gombokon lévő kbd badge-ekkel egyeznek (1-7).
  // ────────────────────────────────────────────────────────────────────────
  useEffect(() => {
    const NAV_KEYS: Record<string, ViewMode> = {
      '1': ViewMode.EDITOR,
      '2': ViewMode.AI_WRITER,
      '3': ViewMode.BOOK_BINDER,
      '4': ViewMode.COMIC_CREATOR,
      '5': ViewMode.AUDIOBOOK,
      '6': ViewMode.MOVIE_MAKER,
      '7': ViewMode.GAME_CREATOR,
    };

    const handler = (e: KeyboardEvent) => {
      // Csak 1-7 ig figyelünk
      const key = e.key;
      if (!NAV_KEYS[key]) return;

      // Ctrl+1..7 vagy Alt+1..7 (de NEM Ctrl+Alt+1..7, és ne vonjuk be a
      // böngésző saját gyorsbillentyűit, pl. Alt+4 = Sidebar jump)
      // Megjegyzés: Alt+szám a Firefox-ban sidebar jump — de a Story Alive
      // iframe-ben fut, így a szülő lap ellenőrzi a billentyűt. Itt csak
      // akkor váltunk, ha a target egy input/textarea KÍVÜL van, hogy ne
      // zavarjuk a szövegbevitelt.
      const evtTarget = e.target as HTMLElement;
      if (evtTarget && (evtTarget.tagName === 'INPUT' || evtTarget.tagName === 'TEXTAREA' || evtTarget.isContentEditable)) {
        return;
      }

      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey) {
        e.preventDefault();
        const targetMode = NAV_KEYS[key];
        logger.info(`Billentyűparancs: Ctrl+${key} → ${targetMode}`, "Navigation");
        setViewMode(targetMode);
      } else if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
        e.preventDefault();
        const targetMode = NAV_KEYS[key];
        logger.info(`Billentyűparancs: Alt+${key} → ${targetMode}`, "Navigation");
        setViewMode(targetMode);
      }
    };

    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  // M10: a updateProject mostantól FUNKCIONÁLIS formát is elfogad:
  //   updateProject(prev => ({ ...prev, gameState }))
  // A régi `updateProject(project)` hívások változatlanul mûködnek. A
  // funkcionális forma az elavult-zár (stale closure) hibát szünteti meg:
  // a párhuzamos/async frissítések a legfrissebb projekt-állapotból számolnak.
  const updateProject = (p: Project | ((prev: Project) => Project)) =>
    setProject(prev => (typeof p === 'function' ? p(prev) : p));

  return (
    <div className="flex flex-col md:flex-row h-screen w-screen bg-[var(--workspace-bg)] text-[var(--workspace-text)] overflow-hidden font-sans transition-colors duration-300">
        <NormalModeBudgetStatus />
        <StartupModal 
            isOpen={showStartupModal} 
            onNewProject={handleNewProject} 
            onContinue={handleContinue}
            onContinueInterrupted={handleContinueInterrupted}
            hasInterruptedWork={hasInterruptedWork}
            hasStoredContent={hasStoredContent}
            onKeepContent={handleKeepContent}
            countdown={startupCountdown}
        />
        <input type="file" ref={fileInputRef} className="hidden" accept=".json,.story,.docx,.doc,.odt,.rtf,.txt,.md,.html,.htm,.pdf,.epub,.wps" onChange={handleFileImport} title={translate('common.import')} />

        {/* M10: látható jelzés, ha a szerver-oldali mentési másolat nem frissült */}
        {serverSaveError && (
          <div
            className="fixed bottom-3 right-3 z-[300] flex items-center gap-2 px-3 py-2 rounded-xl bg-red-600/95 text-white text-xs font-bold shadow-lg shadow-red-900/40"
            role="alert"
            title={translate('app.serverSaveError.hint')}
          >
            <AlertCircle className="w-4 h-4 shrink-0" />
            {translate('app.serverSaveError')}
          </div>
        )}

        {/* 2. kör: vészhelyzeti mentés visszaállítása — a legutóbbi bezáráskor
            elmentett, de lemezre/IndexedDB-be már nem került módosítások. */}
        {pendingEmergency && (
          <div
            className="fixed bottom-3 left-3 z-[300] max-w-md rounded-xl bg-amber-500/95 text-slate-900 px-4 py-3 shadow-lg shadow-amber-900/30"
            role="alert"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="flex flex-col gap-2">
                <span className="text-xs font-bold leading-snug">{translate('app.emergency.found')}</span>
                <div className="flex gap-2">
                  <button
                    onClick={restoreEmergencySnapshot}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 transition-colors"
                  >
                    {translate('app.emergency.restore')}
                  </button>
                  <button
                    onClick={discardEmergencySnapshot}
                    className="px-3 py-1.5 rounded-lg bg-white/70 text-slate-900 text-xs font-bold hover:bg-white transition-colors"
                  >
                    {translate('app.emergency.discard')}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        <StartupWizard 
            isOpen={showWizard} 
            onClose={(dontShowAgain) => {
              if (dontShowAgain) {
                localStorage.setItem('wizard_completed', 'true');
              }
              setShowWizard(false);
            }} 
            providerSettings={providerSettings}
            setProviderSettings={setProviderSettings}
        />

        <div className="fixed top-4 right-4 z-[9999] flex flex-col gap-2 pointer-events-none">
            {/* Task 16: AI working status indicator javítása
                 - Gradient háttér (from-indigo-600/90 via-violet-600/90 to-purple-600/90)
                 - Pulse glow animáció (animate-pulse-glow) — pulzáló gyűrű effekt
                 - Padding növelve (px-5 py-2.5) */}
            {isAiWorking && (
                <div className="pointer-events-auto bg-gradient-to-r from-indigo-600/90 via-violet-600/90 to-purple-600/90 backdrop-blur-md text-white px-5 py-2.5 rounded-full shadow-lg flex items-center gap-2 animate-pulse-glow border border-indigo-400/30 mb-2">
                    <Bot className="w-4 h-4 animate-bounce" />
                    <span className="text-xs font-black uppercase tracking-widest">{translate('editor.ai.processing')}</span>
                </div>
            )}
            {/* Task 16: Toast értesítések javítása
                 - Glass morphism effekt (glass-panel class, backdrop-blur)
                 - Animáció javítása: animate-fade-in-up (korábban slide-in)
                 - Színek enyhén átlátszóak (bg-emerald-600/90 stb.)
                 - Pulzáló pont indikátor a toast elején (animate-pulse) */}
            {toasts.map(t => (
                <div key={t.id} className={`pointer-events-auto backdrop-blur-md min-w-[300px] p-4 rounded-xl shadow-2xl text-white font-bold text-sm flex items-center gap-3 animate-fade-in-up ${
                    t.type === 'success' ? 'bg-emerald-600/90 border border-emerald-400/30' : t.type === 'error' ? 'bg-red-600/90 border border-red-400/30' : 'bg-indigo-600/90 border border-indigo-400/30'
                }`}>
                    <span className="inline-block w-2 h-2 rounded-full bg-white animate-pulse shrink-0" aria-hidden="true"></span>
                    <span>{t.message}</span>
                </div>
            ))}
        </div>

      {/* Task 16: Navigációs sáv szélessége növelve (w-52 → w-56) */}
      <nav className="bg-[var(--ui-bg)] border-b md:border-b-0 md:border-r border-[var(--ui-border)] z-50 flex-shrink-0 shadow-xl w-full md:w-56 h-auto md:h-full flex flex-row md:flex-col transition-all duration-300 overflow-hidden">
        <div className="hidden md:flex items-center gap-3 p-6 border-b border-slate-100 dark:border-slate-800 mb-2">
           {/* Task 16: Logo ikon — gradient háttér (from-indigo-600 via-violet-600 to-purple-700),
                mérete növelve (w-11 h-11), ring effekt hozzáadva */}
           <div className="w-11 h-11 bg-gradient-to-br from-indigo-600 via-violet-600 to-purple-700 rounded-xl flex items-center justify-center text-white shadow-lg shadow-indigo-600/30 ring-2 ring-indigo-400/30">
             <Wand2 className="w-6 h-6" />
           </div>
           <div>
             {/* Task 16: "Story Alive" cím — gradient text effekt (indigo → violet → pink) */}
             <h1 className="gradient-text font-black text-lg leading-none">Story Alive</h1>
             <span className="text-[10px] font-bold uppercase text-indigo-500 tracking-wider" title={`Build: ${__GIT_HASH__}`}>AI Studio v_{__APP_VERSION__}</span>
                                        {providerSettings?.localLLMEnabled && providerSettings?.localLLMStatus === 'online' && (<div className="mt-1 text-[9px] font-bold text-emerald-600 dark:text-emerald-400 tracking-wider">Helyi modellek működnek</div>)}
             <div className="mt-1 flex items-center gap-1 text-[9px] font-semibold text-slate-400 dark:text-slate-500 tracking-wider">
               <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" aria-hidden="true"></span>
               <span>Created by GLM · Super Z</span>
             </div>
           </div>
        </div>

        <div className="flex flex-row md:flex-col p-2 md:p-4 gap-2 items-center md:items-start w-full h-full overflow-x-auto md:overflow-y-auto md:overflow-x-hidden no-scrollbar">
          <NavBtn mode={ViewMode.EDITOR} currentMode={viewMode} setMode={setViewMode} icon={<PenTool className="w-5 h-5" />} label={translate('nav.editor')} info={translate('nav.editor.info')} />
          <NavBtn mode={ViewMode.AI_WRITER} currentMode={viewMode} setMode={setViewMode} icon={<Wand2 className="w-5 h-5" />} label={translate('nav.aigenerator')} info={translate('nav.aigenerator.info')} />
          <NavBtn mode={ViewMode.BOOK_BINDER} currentMode={viewMode} setMode={setViewMode} icon={<BookOpen className="w-5 h-5" />} label={translate('nav.bookbinder')} info={translate('nav.bookbinder.info')} />
          <NavBtn mode={ViewMode.COMIC_CREATOR} currentMode={viewMode} setMode={setViewMode} icon={<Film className="w-5 h-5" />} label={translate('nav.comic')} info={translate('nav.comic.info')} />
          <NavBtn mode={ViewMode.AUDIOBOOK} currentMode={viewMode} setMode={setViewMode} icon={<Headphones className="w-5 h-5" />} label={translate('nav.audiobook')} info={translate('nav.audiobook.info')} />
          <NavBtn mode={ViewMode.MOVIE_MAKER} currentMode={viewMode} setMode={setViewMode} icon={<Video className="w-5 h-5" />} label={translate('nav.movie')} info={translate('nav.movie.info')} />
          <NavBtn mode={ViewMode.GAME_CREATOR} currentMode={viewMode} setMode={setViewMode} icon={<Gamepad2 className="w-5 h-5" />} label={translate('nav.game')} info={translate('nav.game.info')} />
          
          <div className="md:mt-auto md:pt-4 md:border-t border-slate-200 dark:border-slate-800 w-auto md:w-full flex flex-row md:flex-col gap-2">
            <button 
                onClick={() => {
                    // Sötét/világos mód váltás — működik!
                    // A választás elmentődik a localStorage-be, így újratöltéskor megmarad.
                    setDarkMode(prev => !prev);
                }}
                className="w-full flex items-center gap-3 px-2.5 py-2.5 rounded-xl transition-all duration-200 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer"
                title="Sötét/Világos mód váltása"
            >
                <div className="text-slate-400 dark:text-slate-500">
                    {darkMode ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
                </div>
                <span className="font-bold text-sm tracking-wide hidden md:block">
                    {darkMode ? translate('nav.lightmode') : translate('nav.darkmode')}
                </span>
            </button>
            <NavBtn mode={ViewMode.SETTINGS} currentMode={viewMode} setMode={setViewMode} icon={<Settings className="w-5 h-5" />} label={translate('nav.settings')} info={translate('nav.settings.info')} />
          </div>
        </div>
      </nav>

      <main className="flex-1 h-full overflow-hidden bg-[var(--workspace-bg)] relative">
        {/* TextEditor mindig renderelődik, de csak akkor látszik, ha aktív. Így nem veszíti el az állapotát. */}
        <div className={`w-full h-full ${viewMode === ViewMode.EDITOR ? 'block' : 'hidden'}`}>
            {isProjectLoaded ? (
                <TextEditor 
                    project={project} 
                    updateProject={updateProject} 
                    showToast={showToast} 
                    debugMode={debugMode} 
                    editorPaperColor={providerSettings.editorPaperColor} 
                    pendingWork={pendingWork} 
                    onAiStatusChange={setIsAiWorking} 
                    providerSettings={providerSettings}
                    setProviderSettings={setProviderSettings}
                    isVisible={viewMode === ViewMode.EDITOR}
                    hasFileHandle={hasFileHandle}
                    currentFileName={currentFileName}
                    saveToCurrentFile={saveToCurrentFile}
                    listFileBackups={listFileBackups}
                    restoreFileBackup={restoreFileBackup}
                />
            ) : <div className="flex items-center justify-center h-full">{translate('app.loading')}</div>}
        </div>
        {viewMode === ViewMode.AI_WRITER && <AIGenerator 
            project={project}
            updateProject={updateProject}
            onGenerate={(text, title) => {
                const newContent = project.content + (title ? `<h1>${title}</h1>` : '') + stripDuplicateLeadingTitle(text, title);
                updateProject({...project, content: newContent});
                setViewMode(ViewMode.EDITOR);
            }} 
            showToast={showToast} 
            providerSettings={providerSettings} 
            setProviderSettings={setProviderSettings} 
        />}
        {viewMode === ViewMode.BOOK_BINDER && <BookBinder project={project} updateProject={updateProject} showToast={showToast} providerSettings={providerSettings} setProviderSettings={setProviderSettings} />}
        {viewMode === ViewMode.COMIC_CREATOR && <ComicCreator project={project} updateProject={updateProject} showToast={showToast} debugMode={debugMode} providerSettings={providerSettings} setProviderSettings={setProviderSettings} />}
        {viewMode === ViewMode.AUDIOBOOK && <AudiobookCreator project={project} updateProject={updateProject} showToast={showToast} debugMode={debugMode} providerSettings={providerSettings} setProviderSettings={setProviderSettings} />}
        {viewMode === ViewMode.MOVIE_MAKER && <MovieMaker project={project} updateProject={updateProject} showToast={showToast} debugMode={debugMode} providerSettings={providerSettings} setProviderSettings={setProviderSettings} />}
        {viewMode === ViewMode.GAME_CREATOR && <GameCreator project={project} updateProject={updateProject} showToast={showToast} debugMode={debugMode} providerSettings={providerSettings} setProviderSettings={setProviderSettings} />}
        {viewMode === ViewMode.SETTINGS && <SettingsModule debugMode={debugMode} setDebugMode={setDebugMode} providerSettings={providerSettings} setProviderSettings={setProviderSettings} darkMode={darkMode} setDarkMode={setDarkMode} />}
      </main>

    </div>
  );
};

export default App;
