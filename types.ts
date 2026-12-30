export enum ViewMode {
  EDITOR = 'EDITOR',
  AI_WRITER = 'AI_WRITER',
  BOOK_BINDER = 'BOOK_BINDER',
  COMIC_CREATOR = 'COMIC_CREATOR',
  AUDIOBOOK = 'AUDIOBOOK',
  MOVIE_MAKER = 'MOVIE_MAKER',
  GAME_CREATOR = 'GAME_CREATOR',
  SETTINGS = 'SETTINGS'
}

export type VideoProvider = 'GOOGLE_VEO' | 'HUGGING_FACE' | 'HUGGING_FACE_ZEROSCOPE' | 'HUGGING_FACE_ALI' | 'KLING_AI' | 'QWEN_VIDEO' | 'GROK_VIDEO';
export type AudioProvider = 'GOOGLE_TTS' | 'WEB_SPEECH_API' | 'HUGGING_FACE_MMS' | 'HUGGING_FACE_SPEECHT5';
export type ImageProvider = 'GOOGLE_IMAGEN' | 'HUGGING_FACE_SDXL' | 'HUGGING_FACE_REALISTIC' | 'OPENAI_DALLE' | 'GEMINI_NANO_BANANA';
export type GameModel = 'GEMINI_3_PRO' | 'GEMINI_3_FLASH' | 'GEMINI_2_5_FLASH' | 'GEMINI_1_5_FLASH' | 'DEEPSEEK_CODER_V2';

export type GlobalAIProvider = 'google' | 'openai' | 'deepseek' | 'grok' | 'mistral' | 'openrouter' | 'huggingface' | 'pollinations' | 'puter' | 'qwen' | 'glm' | 'kimi' | 'ernie' | 'together' | 'system' | 'local';

// ════════════════════════════════════════════════════════════════════════
// HELYI MODELL TÍPUSOK (Local LLM — Ollama, LM Studio, Bionic, GPT4All, Custom)
// ════════════════════════════════════════════════════════════════════════
/**
 * Helyi LLM szerver típusa.
 *  - 'ollama'   → alapértelmezett port: 11434 (GET /api/tags, POST /v1/chat/completions)
 *  - 'lmstudio' → alapértelmezett port: 1234   (GET /v1/models, POST /v1/chat/completions)
 *  - 'bionic'   → alapértelmezett port: 1235   (OpenAI-kompatibilis API)
 *  - 'gpt4all'  → alapértelmezett port: 4891   (GET /v1/models, POST /v1/chat/completions)
 *  - 'custom'   → a felhasználó által megadott URL-t használja
 */
export type LocalLLMType = 'ollama' | 'lmstudio' | 'bionic' | 'gpt4all' | 'lmplayground' | 'pocketpal' | 'custom';

/**
 * Egy regisztrált helyi modell (a getLocalLLMModels() eredménye).
 * A providerId mindig 'local', így az inferProviderFromModelId és a
 * runWithFallback felismeri, hogy a hívást a callLocalLLM-on keresztül
 * kell intézni.
 */
export interface LocalLLMModel {
    id: string;
    name?: string;
    size?: number;
    quantization?: string;
    modifiedAt?: string;
    providerId: 'local';
}

/**
 * A "Kapcsolat tesztelése" gomb eredménye a helyi modell panelen.
 */
export interface LocalLLMTestResult {
    success: boolean;
    message: string;
    modelCount?: number;
    serverType?: LocalLLMType;
    url?: string;
}

export interface ProviderSettings {
  videoProvider: VideoProvider;
  audioProvider: AudioProvider;
  imageProvider?: ImageProvider;
  gameModel?: GameModel;
  activeModelId?: string;
  huggingFaceToken?: string;
  openaiApiKey?: string;
  deepseekApiKey?: string;
  googleApiKey?: string;
  grokApiKey?: string;
  mistralApiKey?: string;
  qwenApiKey?: string;
  glmApiKey?: string;
  kimiApiKey?: string;
  ernieApiKey?: string;
  togetherApiKey?: string;  // Together AI (api.together.xyz)
  
  // New Global AI Settings
  globalAIProvider?: GlobalAIProvider;
  puterApiKey?: string;
  openRouterApiKey?: string;
  freeModelsOnly?: boolean;
  nightShiftEnabled?: boolean;
  suggestionValidationMode?: 'lenient' | 'balanced' | 'strict' | 'auto';
  nightShiftHardRetry?: boolean;
  nightShiftFallbackThreshold?: number;
  nightShiftFallbackModels?: string;
  fallbackModel1?: string;
  fallbackModel2?: string;
  fallbackModel3?: string;
  nightShiftSkipThreshold?: number;
  /** Per-model local reasoning preference: true = enable thinking, false = suppress. */
  localModelThinkingEnabled?: Record<string, boolean>;

  // ─── FINOMHANGOLT ÉJJELI MŰSZAK BEÁLLÍTÁSOK ──────────────────────────
  /** Maximális próbálkozások száma az éjjeli műszakban.
   *  0 = végtelen (sosem adja fel)
   *  1, 3, 10, 20, 50, 100 = konkrét limit
   *  Alapértelmezett: 0 (végtelen) — kompatibilis a korábbi viselkedéssel */
  nightShiftMaxRetries?: number;

  /** 429 (rate limit) esetén használt backoff ütemezés másodpercben.
   *  Például: [5, 10, 20, 60, 120, 240] — egyre hosszabb várakozás.
   *  Ha a tömb végére ér, az utolsó értéket használja. */
  nightShiftBackoffSchedule?: number[];

  /** AI megtagadás (refusal) esetén mit tegyen:
   *  - 'retry_strategies': Próbálja meg a 3 stratégiát (FICTION → ROBOT → MEDICAL)
   *  - 'switch_model': Azonnal váltson fallback modellre
   *  - 'both': Először stratégiák, aztán modellváltás (alapértelmezett) */
  nightShiftRefusalStrategy?: 'retry_strategies' | 'switch_model' | 'both';
  
  // Selected models per category
  textModel?: string;
  imageModel?: string;
  audioModel?: string;
  videoModel?: string;
  coderModel?: string;
  ocrModel?: string;
  speechModel?: string;

  // Default models per task
  defaultTextModel?: string;
  defaultImageModel?: string;
  defaultAudioModel?: string;
  defaultVideoModel?: string;
  defaultCoderModel?: string;

  enableAutoFallback?: boolean;
  aiChunkSize?: number;
  allowMatureContent?: boolean;
  editorPaperColor?: string;
  editorFontColor?: string;
  autoBackupEnabled?: boolean;
  autoBackupInterval?: number;
  /**
   * Új projekt indításakor kérjen-e azonnal mentési helyet (showSaveFilePicker).
   * Alapértelmezett: false — a Windows/OS mentés ablak ne ugorjon fel automatikusan.
   * A Beállítások → Rendszer panelen visszakapcsolható.
   */
  promptSaveOnNewProject?: boolean;
  autoChunkSize?: boolean;
  // JAVÍTÁS (2026-11-04): AI beállítások automatikus szinkronizálása a backend-del.
  // Ha bekapcsolva (alapértelmezett), az automatikus mentés mellé az AI beállítások
  // (modellválasztó, kedvencek, teszt eredmények, megjegyzések, fallback csomagméret,
  // éjjeli műszak beállítások) is szinkronizálódnak a szerverre, és konténer újraindulás
  // után visszatöltődnek. Kikapcsolható, ha a felhasználó nem akarja, hogy az AI
  // beállítások a szerverre kerüljenek.
  autoSyncAIConfig?: boolean;
  
  // API Throttling
  apiRetryInterval?: number;
  apiMaxRetries?: number;
  apiLongPauseInterval?: number;
  apiCallFrequency?: number;
  textGenerationDelay?: number;
  // HIBA JAVÍTÁS (2026-10-04): Konfigurálható válaszvárakozási idő (timeout).
  // Ha a modell nem válaszol ennyi másodpercen belül, a kérés megszakítódik
  // és a rendszer újrapróbálkozik / stratégiát vált / modellt vált.
  // Alapértelmezett: 60 mp (a felhasználó 30-120 sec közötti intervallumot kért).
  modelResponseTimeout?: number;
  imageGenerationDelay?: number;
  analysisDelay?: number;
  maxConcurrentThreads?: number;
  useStrictJsonSchema?: boolean;
  uiLanguage?: string;
  contentLanguage?: string;
  /** Optional external LanguageTool assistance; manuscript text is sent only when enabled. */
  /** Optional bundled Hungarian Hunspell assistance for proofreading tasks. */
  hunspellEnabled?: boolean;
  /** Optional independent AI review for proofreading/fix suggestions. */
  independentReviewEnabled?: boolean;
  independentReviewMode?: 'selective' | 'all';
  independentReviewModel?: string;
  independentReviewMeaning?: boolean;
  independentReviewNames?: boolean;
  independentReviewWordBoundaries?: boolean;
  independentReviewStyle?: boolean;
  independentReviewPunctuation?: boolean;
  languageToolEnabled?: boolean;
  languageToolBaseUrl?: string;
  /** Local-only credentials; never include these in backend settings sync. */
  languageToolUsername?: string;
  languageToolApiKey?: string;
  uiTheme?: string;
  // 4. kör (5. rész): egységes megjelenés-beállítások (localStorage-ban tárolva).
  /** UI betűméret: kicsi / normál / nagy. */
  uiFontSize?: 'small' | 'normal' | 'large';
  /** UI sűrűség: levegős / tömör (rácsok, listák, kártyák térközei). */
  uiDensity?: 'comfortable' | 'compact';
  customUiBg?: string;
  customUiText?: string;
  customUiBorder?: string;
  customWorkspaceBg?: string;
  customAccentColor?: string;
  
  // Task-specific last selected models
  lastWriterModel?: string;
  lastPromptModel?: string;
  lastCorrectionModel?: string;
  
  // Technical settings
  maxTokens?: number;
  temperature?: number;

  // ════════════════════════════════════════════════════════════════════
  // HELYI MODELL BEÁLLÍTÁSOK (Local LLM — Ollama / LM Studio / GPT4All)
  // ════════════════════════════════════════════════════════════════════
  /** Helyi modell (Ollama / LM Studio / GPT4All) engedélyezve. */
  localLLMEnabled?: boolean;
  /** Helyi szerver típusa. */
  localLLMType?: LocalLLMType;
  /** A helyi szerver baseURL-je (pl. http://localhost:11434/v1). */
  localLLMUrl?: string;
  /** Helyi szerver Bearer API kulcsa. LM Playground (Android): KÖTELEZŐ —
   *  az LM Playground Settings → Local API server képernyőjén generált kulcs.
   *  PocketPal AI (Android): OPCIÓNÁLIS — csak ha a PocketPal szerveren is
     *  beállítottál kulcsot; proxyn át kulcs nélkül is működik.
    *  LM Studio/Bionic: opcionális (csak ha a szerveren be van állítva kulcs).
    *  Ollama/GPT4All: nem használt. */
   localLLMApiKey?: string;
  /** Engedélyezi a támogatott helyi LLM szerver indítását a helyi StoryAlive szerveren keresztül. */
  localLLMAutoStart?: boolean;
  /** Automatikus kapcsolatfelvétel a helyi szerverrel induláskor. */
  localLLMAutoConnect?: boolean;
  /** KÖZVETLEN MÓD (cron-review/fejlesztés): ha true, a böngésző KÖZVETLENÜL
   *  hívja a helyi LLM szervert (nem a szerveroldali proxy-n keresztül).
   *  Ez akkor működik, ha a Chrome engedélyezte az "Insecure content" -et
   *  a Preview link domain-hez (Site Settings → Insecure content → Allow).
   *  Alapértelmezés: false (proxy mód, biztonságos). */
  localLLMDirectMode?: boolean;
  /** Az utolsó sikeres kapcsolatfelvételkor lekérdezett modellek listája
   *  (id szerint). Ez csak gyorsítótár — a "Modellek frissítése" gombbal
   *  lehet újra lekérdezni. */
  localLLMCachedModels?: string[];
  /** Utolsó ismert állapot — 'online' / 'offline' / 'unknown'.
   *  A UI mutatja, hogy éppen elérhető-e a helyi szerver. */
  localLLMStatus?: 'online' | 'offline' | 'unknown';

  // ════════════════════════════════════════════════════════════════════
  // HELYI MODELL VÁRAKOZÁS / AZONNALI FOLYTATÁS (Task L1, 2026-11-06)
  // ════════════════════════════════════════════════════════════════════
  /** Helyi modell válaszvárakozás MÁSODPERCBEN. A helyi gépek (gyenge
   *  hardver) lassúak — akár 1 ÓRÁIG (3600 mp) is várhatunk egy válaszra.
   *  Alapértelmezés: 300 mp (5 perc). Tartomány: 30–3600 mp. */
  localLLMResponseTimeout?: number;
  /** SIKERES VÁLASZ UTÁN AZONNALI FOLYTATÁS (opcionális kapcsoló).
   *  Ha be van kapcsolva: a helyi modell SIKERES válasza után a rendszer
   *  NEM várja le a beállított szünetet (modell Pause / throttle delay),
   *  hanem a válasz feldolgozása után AZONNAL elküldi a következő feladatot.
   *  Sikertelen válasz után továbbra is érvényes a szünet/újrapróbálkozás.
   *  Alapértelmezés: false (kikapcsolva — a megszokott várakozás). */
  localLLMFastForward?: boolean;
}

export interface TextStyleConfig {
  fontFamily?: string;
  fontSize?: number;
  isBold?: boolean;
  isItalic?: boolean;
  isUnderline?: boolean;
  color?: string;
  textAlign?: 'left' | 'center' | 'right' | 'justify';
  // Gerinc-specifikus opciók (könyvborító gerinc szövege)
  writingMode?: 'vertical-rl' | 'vertical-lr'; // alulról felfelé | felülről lefelé
  letterSpacing?: number;  // betűköz (px)
  stretchX?: number;       // vízszintes nyújtás szorzója (1 = normál)
}

export interface ModelCapability {
    id: string;
    displayName: string;
    description: string;
    isPro: boolean;       
    isThinking: boolean;    
    isFast: boolean;      
    isImagen: boolean;     
    isVeo: boolean;        
    isTTS: boolean;        
    contextWindow: number;
    usageSnippet: string;
    bestFor: string;
    type: string;
    cost: string;
    testTask: 'text' | 'image' | 'video' | 'audio' | 'code' | 'vision' | 'ocr';
    providerId: string;
    favorite?: boolean;
    note?: string;
    blacklisted?: boolean;
    maxTokens?: number;
    chunkSize?: number;
    concurrency?: number;
    delay?: number;
    stopSequences?: string;
    temperature?: number;
    topP?: number;
    /** Task C1 (2026-11-06): VÁZLAT-KONTEXTUS nagy munkákhoz.
     *  Ha true, a batch/feladat feldolgozás előtt a rendszer elkészíti
     *  (vagy betölti a gyorsítótárból) a TÖRTÉNET VÁZLATÁT, és minden
     *  kisebb csomag elé odaadja a modellnek tömör kontextusként:
     *  a vázlat + az eddigi eredmények rövid kivonatát. Így a kismodellek
     *  jobban megőrzik a nagy munka (teljes elemzés, formázás, teljes
     *  könyv írás) kontextusát. */
    contextOutline?: boolean;
    /** Belső használatra — az utolsó sikeres hívás ideje (timestamp).
     *  Nem minden modellnél van kitöltve, csak a recordModelSuccess() hívás után. */
    _lastSuccess?: number;
}

export interface TextOnCoverConfig extends TextStyleConfig {
  x: number;
  y: number;
  width: number;
  rotation: number;
  color: string;
  fontFamily: string;
  fontSize: number;
  textAlign: 'left' | 'center' | 'right' | 'justify';
  isBold: boolean;
  isItalic: boolean;
  backgroundImage?: string;
}

export type PublicationType =
    | 'BOOK'
    | 'CALENDAR_PORTRAIT'
    | 'CALENDAR_LANDSCAPE'
    | 'CALENDAR_SQUARE'
    | 'CALENDAR_DESK'
    | 'CALENDAR_WALL'
    | 'CALENDAR_PLANNER'
    | 'NEWSPAPER'
    | 'NEWSPAPER_CLASSIC'
    | 'NEWSPAPER_MAGAZINE'
    | 'NEWSPAPER_TABLOID'
    | 'SCREENPLAY'
    | 'BLOG'
    | 'CV_RESUME'
    | 'SYNOPSIS'
    | 'POETRY'
    | 'RECIPE'
    | 'FAMILY_CHRONICLE'
    | 'COMIC_BOOK'
    | 'PHOTO_BOOK'
    | 'CALENDAR_HABIT'
    | 'NEWSPAPER_NEWSLETTER'
    | 'STAGE_PLAY'
    | 'EMAIL_NEWSLETTER'
    | 'MEETING_MINUTES'
    | 'TRAVEL_JOURNAL'
    | 'THESIS'
    | 'MINDFULNESS_JOURNAL'
    | 'CHILDRENS_BOOK';

export type CalendarEventCategory = 'ASTRONOMY' | 'CAR_MOTO' | 'EXHIBITIONS' | 'TOURS' | 'FESTIVALS' | 'CONCERTS' | 'SPORTS' | 'HISTORY' | 'TECH' | 'GASTRO' | 'NATURE' | 'ART' | 'NAMEDAYS' | 'MOON' | 'SCHOOL' | 'FILM';

/**
 * A naptár elrendezés stílusa — különböző vizuális megjelenések.
 */
export type CalendarLayout = 'classic' | 'modern' | 'minimal' | 'artistic' | 'photo';

/**
 * Az újság/magazin elrendezés stílusa.
 */
export type NewspaperLayout = 'mosaic' | 'classic' | 'magazine' | 'tabloid' | 'photoheavy';

/**
 * M20-3b (2026-11-14): Borítón elhelyezhető KÉPELEM (JPG/PNG/GIF/BMP).
 * A pozíció és méret %-os (a borító-oldal konténeréhez képest), a
 * szövegelemekkel (TextOnCoverConfig) azonos rendszerben — így a preview,
 * a nyomdai export és az e-könyv-úton való égetés ugyanarról a
 * koordinátarendszerről arányosít.
 */
export interface CoverImageElement {
  /** Egyedi azonosító (pl. "img-1731...") */
  id: string;
  /** data-URL (JPG/PNG/GIF/BMP — a FileReader dataURL-ként olvassa) */
  src: string;
  /** Melyik oldalon van: 'front' | 'back' */
  side: 'front' | 'back';
  /** Bal felső sarok X-pozíciója a oldal %-ában (0–100) */
  x: number;
  /** Bal felső sarok Y-pozíciója a oldal %-ában (0–100) */
  y: number;
  /** Szélesség a oldal szélességének %-ában */
  width: number;
  /** Elforgatás (fok) */
  rotation: number;
  /** Z-rend (nagyobb = felül) */
  z: number;
  /** Áttetszőség 0–1 (1 = teljesen opak) */
  opacity: number;
  /** lekerekítés (px, 0 = nincs) */
  borderRadius: number;
}

export interface BookConfiguration {  publicationType: PublicationType;
  format: 'ebook' | 'hardcover' | 'softcover' | 'calendar' | 'slidefilm';
  size: 'a4' | 'a5' | '5x8' | '6x9' | 'a3' | 'b3' | 'b4' | 'b5' | 'business_card' | 'publication' | 'calendar_sq' | 'custom';
  customWidthMm?: number;
  customHeightMm?: number;
  paperThicknessGsm: number;
  marginsMm: number;
  marginTopMm?: number;
  marginBottomMm?: number;
  marginLeftMm?: number;
  marginRightMm?: number;
  gutterMm?: number;
  /** Belív (szerkesztő) kifutó mm-ben. */
  bleedMm?: number;
  /** Borító kifutó mm-ben — külön a belívtől. Ha nincs megadva, a bleedMm érvényes. */
  coverBleedMm?: number;
  lineSpacing?: number;
  mirrorMargins?: boolean;
  showPageNumbers: boolean;
  startPageNumber: number;
  
  // Layout & Typography
  columns?: number;
  columnGapMm?: number;
  hyphenation?: boolean;
  // M12 (2026-11-13): kényszerített szóelválasztás erőssége (csúszka 0–100).
  // 0/undefined = csak a böngésző beépített elválasztása; >0 = a tördelőmotor
  // a magyar szótagolási szabályok (AkH 174–179) szerint lágy kötőjeleket
  // (U+00AD) injektál minden szabályos töréspontba — a csúszka a minimum
  // betűszámot vezérli a kötőjel előtt/utána és a minimum szóhosszt.
  hyphenationForce?: number;
  smartBreaks?: boolean;
  pageBreakStrictness?: number;
  lineBreakStrictness?: number;
  indentDialogues?: boolean;
  fontFamily?: string;
  fontSize?: number;
  // K1 (2026-11-08): könyv-csomag — fejezetújrakezdés (H1 mindig új oldalon)
  chapterNewPage?: boolean;
  // K1 (2026-11-08): könyv-csomag — initiálé (fejezet nyitó bekezdésének
  // nagy kezdőbetűje; a editor-content 'drop-caps' osztályán keresztül él)
  dropCaps?: boolean;
  
  // Calendar specific
  calendarYear?: number;
  calendarPages?: 1 | 12;
  includeNameDays?: boolean;
  includeEvents?: boolean; 
  calendarEventCategories?: CalendarEventCategory[];
  calendarCountry?: string;
  /** AI eseménykeresés modellje (2026-11-09): ha nincs beállítva, a
   * providerSettings.textModel / defaultTextModel, végül 'auto' használódik. */
  calendarAiModel?: string;
  /** A naptár elrendezés stílusa (classic, modern, minimal, artistic, photo) */
  calendarLayout?: CalendarLayout;
  /** Heti kezdőnap: hétfő (1) vagy vasárnap (0) */
  calendarWeekStart?: 0 | 1;
  /** Hét számok megjelenítése a naptárban */
  calendarShowWeekNumbers?: boolean;
  /** Magyar jeles napok, ünnepek megjelenítése */
  calendarShowHolidays?: boolean;
  /** Holdfázisok megjelenítése a naptárban */
  calendarShowMoonPhases?: boolean;
  /** Időjárás ikonok helye (későbbi bővítés) */
  calendarShowWeather?: boolean;
  /** Kép a hónap fejlécében */
  calendarHeaderImage?: string;
  /** Naptár akcentus szín (HTML színkód) */
  calendarAccentColor?: string;
  /** Naptár vasárnap kiemelés színe */
  calendarWeekendColor?: string;

  /** Újság/magazin elrendezés stílusa */
  newspaperLayout?: NewspaperLayout;
  /** Háttérkép az újság címlaphoz vagy főcikkhez */
  newspaperHeaderImage?: string;
  /** Képek a szöveg mögött (vízjelként) */
  newspaperBackgroundImage?: string;
  /** Újság akcentus szín */
  newspaperAccentColor?: string;
  /** Cikkek száma az újságban */
  newspaperArticleCount?: number;
  /** Képek száma az újságban */
  newspaperImageCount?: number;

  coverImageFront?: string;
  coverImageBack?: string;
  spineText?: string;
  coverTitle?: string;
  coverAuthor?: string;
  coverBlurb?: string;
  spineColor?: string;
  frontTitleConfig?: TextOnCoverConfig;
  frontAuthorConfig?: TextOnCoverConfig;
  backBlurbConfig?: TextOnCoverConfig;
  /** M18 (2026-11-14): ISBN-vonalkód a borítón — eddig csak a
   *  BookBinderCover lokális state-jében élt, mentéskor elveszett.
   *  Most a bookSettings-be perzisztálódik, hogy az exportok
   *  (EPUB hátlap/előlap, nyomdai PDF) is rá tudják égetni. */
  isbn?: string;
  /** M18: vonalkód helye — 'back' | 'front' | 'both' | 'none' */
  showBarcodeOn?: 'back' | 'front' | 'both' | 'none';
  /** M18: vonalkód pozíciója a 480px-es preview-rendszerben (px) */
  barcodePositionBack?: { x: number; y: number };
  /** M18: vonalkód pozíciója az ELŐLAPON (px) */
  barcodePositionFront?: { x: number; y: number };
  /** M18: vonalkód méretezése (1 = preview-méret) */
  barcodeScale?: number;
  /** M20-3b (2026-11-14): KÉPELEMek a borítón (JPG/PNG/GIF/BMP) — a
   *  felhasználó kérése: ne csak vonalkód, hanem plusz elemek is (képek)
   *  kerülhessenek a borítóra. Minden kép perzisztál (bookSettings), a
   *  pozíció/méret a 480px-es preview-rendszerben %-os koordinátákkal él
   *  (a szövegekhez hasonlóan), így különböző exportméreteken arányosan skálázódik. */
  coverImages?: CoverImageElement[];
  discoveredEvents?: any[];
  generateToc?: boolean;
  tocPosition?: 'front' | 'back';
  tocStyle?: 'simple' | 'classic' | 'modern';
  tocPlacement?: 'start' | 'end';
  interiorPreviewMode?: 'native' | 'photo';
  headerAlignment?: 'outer' | 'inner' | 'center' | 'left' | 'right';
  blankFirstPage?: boolean;
  generateChapterIllustrations?: boolean;
  headerText?: string;
  footerText?: string;
  headerStyle?: TextStyleConfig;
  footerStyle?: TextStyleConfig;
  spineStyle?: TextStyleConfig;
  pageNumberStyle?: 'arabic' | 'roman' | 'futuristic' | 'binary' | 'hexadecimal' | 'cyberpunk' | 'morse' | 'barcode';
  paperColor?: string;
  showGuides?: boolean;
  nightShift?: boolean;
  indentFirstLine?: boolean;
  cursorStyle?: 'neon' | 'classic' | 'text';
  caretColor?: string;
  defaultFontFamily?: string;
  defaultFontSize?: number;
  defaultTextModel?: string;
  defaultImageModel?: string;
  defaultAudioModel?: string;
  defaultVideoModel?: string;
  defaultCoderModel?: string;
}

export interface Anomaly {
  char: string;
  context: string;
  action: 'skip' | 'replace' | 'keep';
  replacement?: string;
}

export interface VoiceSettings {
  voiceName: string;
  speed: number;
  language: string;
  smartEnhance?: boolean;
}

export type ImageStyle = 'realistic' | 'comic' | 'cinematic' | 'cartoon';
export type VideoAspectRatio = '16:9' | '9:16' | '1:1' | '21:9';
export type VideoTransition = 'cut' | 'fade' | 'dissolve';

export interface VideoSettings {
  enabled: boolean;
  textOnly?: boolean;
  style: ImageStyle;
  aspectRatio: VideoAspectRatio;
  burnSubtitles: boolean;
  transition?: VideoTransition;
  visualContext?: string;
  settingDetails?: string;
  mainCharacter?: string;
}

export interface AudioSegment {
  id: string;
  text: string;
  audioUrl: string | null;
  imageUrl?: string | null;
  illustrationScript?: string;
  status: 'pending' | 'loading' | 'success' | 'error' | 'retrying';
  errorMessage?: string;
  illustrationError?: string;
  duration?: number;
  retryCount?: number;
  voiceOverride?: string;
  speedOverride?: number;
  imageStyleOverride?: ImageStyle;
  chapterId?: string;
  chapterTitle?: string;
}

// ════════════════════════════════════════════════════════════════════════
// M10 (2026-11-12, MODULVÁLTÁS-ADATMEGŐRZÉS): a hangoskönyv AI Stúdió
// eredményei (karakterfelismerés, bekezdés-elemzés, fejezetek, zenei
// javaslatok, előkészített szöveg) korábban CSAK lokális useState-ben éltek
// → modulváltásnál / újratöltésnél ELVESZTEK. A típusaik ide költöztek,
// hogy az AudiobookState tartósan perzisztálhassa őket. Az
// AudiobookCreator import-aliasolással használja őket
// (AudioEmotionType as EmotionType stb.) — a komponens kódja változatlan.
// ════════════════════════════════════════════════════════════════════════
export type AudioEmotionType = 'neutral' | 'happy' | 'sad' | 'angry' | 'fear' | 'surprise' | 'anticipation';
export type AudioPacingType = 'slow' | 'medium' | 'fast';
export type AudioMusicMoodType = 'neutral' | 'tense' | 'melancholic' | 'comic' | 'epic' | 'romantic';
export type AudioMusicStyleType = 'classical' | 'ambient' | 'cinematic' | 'folk';
export type AudioMusicVolumeType = 'low' | 'medium' | 'high';

export interface AudioDetectedCharacter {
    id: string;
    name: string;
    age: string;
    gender: 'male' | 'female' | 'unknown';
    role: string;
    voiceSuggestion: string;
    sampleSentence: string;
    occurrences: number;
}

export interface AudioParagraphAnalysis {
    index: number;
    text: string;
    emotion: AudioEmotionType;
    pacing: AudioPacingType;
    pacingReason: string;
}

export interface AudioChapterInfo {
    id: string;
    title: string;
    startIndex: number;
    endIndex: number;
    estimatedMinutes: number;
    startText: string;
}

export interface AudioMusicSuggestion {
    chapterId: string;
    chapterTitle: string;
    mood: AudioMusicMoodType;
    style: AudioMusicStyleType;
    volume: AudioMusicVolumeType;
    description: string;
}

export interface AudioPreparedText {
    cleaned: string;
    changes: string[];
    narratorSegmentCount: number;
    dialogueSegmentCount: number;
}

export interface AudiobookState {
  step: 'ANOMALY_CHECK' | 'SETTINGS' | 'PLAYER';
  segments: AudioSegment[];
  voiceSettings: VoiceSettings;
  videoSettings: VideoSettings;
  anomalies: Anomaly[];
  // M10: AI Stúdió eredmények perzisztálása (korábban lokálisak voltak)
  detectedCharacters?: AudioDetectedCharacter[];
  paragraphAnalyses?: AudioParagraphAnalysis[];
  chapters?: AudioChapterInfo[];
  musicSuggestions?: AudioMusicSuggestion[];
  preparedText?: AudioPreparedText | null;
  preparedTextOverride?: string | null;
}

export interface ComicPanel {
  id: string;
  description: string;
  caption?: string;
  dialogue?: string;
  onomatopoeia?: string;
  imageUrl?: string | null;
  status: 'pending' | 'loading' | 'success' | 'error' | 'retrying';
}

// M10 (2026-11-12, MODULVÁLTÁS-ADATMEGŐRZÉS): a képregény-modul
// karakterfelismerés / hangulatelemzés / buborékstílusok eredményei korábban
// CSAK lokális useState-ben éltek → modulváltásnál elvesztek. A típusaik ide
// költöztek; a ComicCreator import-aliasolással használja őket.
export type ComicBubbleStyle = 'classic' | 'manga' | 'shout' | 'whisper';
export type ComicMoodType = 'somber' | 'cheerful' | 'action' | 'romantic' | 'mysterious' | 'humorous' | 'epic';

export interface ComicDetectedCharacter {
    id: string;
    name: string;
    appearance: string;
    role: string;
    occurrences: number;
    source: 'ai' | 'heuristic';
}

export interface ComicMoodAnalysis {
    mood: ComicMoodType;
    confidence: number;
    description: string;
    suggestedStyleId: string;
    keywords: string[];
    source: 'ai' | 'heuristic';
}

export interface ComicState {
  step: 'SCRIPT' | 'SETTINGS' | 'PRODUCTION';
  panels: ComicPanel[];
  style: string;
  layout: 'grid' | 'strip' | 'masonry';
  bookStyle?: string;
  // M10: perzisztált AI-eredmények és felhasználói beállítások
  panelLayout?: 'classic' | 'filmstrip' | 'dynamic' | 'manga';
  characters?: ComicDetectedCharacter[];
  moodAnalysis?: ComicMoodAnalysis | null;
  panelBubbleStyles?: Record<string, ComicBubbleStyle>;
}


export interface MovieScene {
  id: string;
  sceneNumber?: number;
  title?: string;
  description: string;
  characters?: string[];
  location?: string;
  chapterId?: string;
  chapterTitle?: string;
  mood?: string;
  camera?: string;
  audio?: string;
  duration: number;
  imageUrl?: string | null;
  videoUrl?: string | null;
  status: 'pending' | 'loading' | 'success' | 'error';
  visualPrompt?: string;
}

// M10 (2026-11-12, MODULVÁLTÁS-ADATMEGŐRZÉS): tempó-elemzés eredménye
// korábban lokális useState-ben élt a MovieMaker-ben.
export interface MoviePacingResult {
    sceneId: string;
    sceneNumber: number;
    level: 'slow' | 'medium' | 'fast';
    score: number;
    reason: string;
}

export interface MovieState {
  step: 'ANALYZE' | 'SCRIPT' | 'SETTINGS' | 'PRODUCTION';
  scenes: MovieScene[];
  style: string;
  // M10: kameramozgás/zene-metaadat, forgatókönyv-formátum, elemzési
  // eredmények és generálási beállítások (korábban lokálisak voltak)
  sceneMeta?: Record<string, { cameraMovement: string; musicMood: string; }>;
  scriptFormat?: string;
  pacingResults?: MoviePacingResult[] | null;
  autoStyle?: string | null;
  aspectRatio?: '16:9' | '9:16' | '21:9';
  shotType?: string;
}

export type GameCategory = 'DIGITAL' | 'ANALOG';
export type DigitalGenre = 'PLATFORMER' | 'RPG_TEXT' | 'QUIZ' | 'CLICKER' | 'SHOOTER' | 'PUZZLE';
export type AnalogGenre = 'BOARD_GAME' | 'CARD_GAME' | 'RPG_TABLETOP' | 'LARP' | 'SCAVENGER_HUNT';

export interface GameAsset {
  id: string;
  name: string;
  description: string;
  type: 'card' | 'token' | 'location' | 'character' | 'rule';
  imageUrl?: string;
  validationWarning?: string;
}

// ════════════════════════════════════════════════════════════════════════
// M10 (2026-11-12, MODULVÁLTÁS-ADATMEGŐRZÉS): a játékkészítő helyi
// típusai ide költöztek, hogy a GameState tartósan perzisztálhassa őket
// (elemzés / karakterek / küldetések / tárgyak / nehézség). A GameCreator
// import-aliasolással használja őket (GameStoryCharacter as StoryCharacter
// stb.) — a komponens kódja változatlan maradt.
// ════════════════════════════════════════════════════════════════════════
export type GameDifficulty = 'EASY' | 'NORMAL' | 'HARD' | 'EXTREME';

export interface GameStoryCharacter {
    name: string;
    description: string;
    strength: number;      // 1-10
    agility: number;       // 1-10
    intelligence: number;  // 1-10
    charisma: number;      // 1-10
}

export interface GameStoryConflict { title: string; description: string; }
export interface GameStoryLocation { name: string; description: string; }
export interface GameStoryResource { name: string; description: string; }

export interface GameStoryAnalysis {
    summary: string;
    characters: GameStoryCharacter[];
    conflicts: GameStoryConflict[];
    locations: GameStoryLocation[];
    resources: GameStoryResource[];
}

export interface GameQuest {
    name: string;
    description: string;
    objective: string;
    reward: string;
    difficulty: GameDifficulty;
}

export type GameRarity = 'COMMON' | 'UNCOMMON' | 'RARE' | 'EPIC' | 'LEGENDARY';

export interface GameItem {
    name: string;
    description: string;
    effect: string;
    rarity: GameRarity;
}

export interface GameState {
  category: GameCategory;
  digitalGenre: DigitalGenre;
  analogGenre: AnalogGenre;
  title: string;
  description: string;
  code: string | null;
  rules: string;
  assets: GameAsset[];
  status: 'idle' | 'generating' | 'ready' | 'error';
  // M10: elemzés/karakterek/küldetések/tárgyak (korábban lokálisak voltak)
  difficulty?: GameDifficulty;
  analysis?: GameStoryAnalysis | null;
  characters?: GameStoryCharacter[];
  quests?: GameQuest[];
  items?: GameItem[];
}

export interface AIFormattingRoleStyle {
    enabled: boolean;
    fontFamily?: string;
    fontSize?: number;
    bold?: boolean;
    italic?: boolean;
    underline?: boolean;
    color?: string;
    alignment?: 'left' | 'center' | 'right' | 'justify';
}

export type AIFormattingProfile = Partial<Record<'bookTitle' | 'subtitle' | 'author' | 'chapterTitle' | 'sectionTitle' | 'body' | 'dialogue' | 'quote', AIFormattingRoleStyle>>;

export interface AIEditSettings {
    creativity: number;
    strictness?: number;
    /** 1-33 enged?keny, 34-66 norm?l, 67-100 szigor? javaslatvalid?ci?. */
    validationStrictness?: number;
    /** Number of successful editorial quality-review passes (1-3). Defaults to 1. */
    qualityPasses?: number;
    depth: number;
    formatType?: string;
    mode: 'fix' | 'expand' | 'continue' | 'proofread' | 'format';
    variationCount: number;
    autoHyphenate: boolean;
    dialogueIndent: boolean;
    /** Preserve the book's intentional blank first page during AI formatting. */
    blankFirstPage?: boolean;
    keepEmptyLines: boolean;
    headerText: string;
    autoParagraphs: boolean;
    insertEmptyLines: boolean;
    removeEmptyLines: boolean;
    forcedModel: string;
    nightShift?: boolean;
    /** Separate additional instructions per editor AI task; legacy customInstruction is migrated on load. */
    customInstructionsByMode?: Partial<Record<'fix' | 'expand' | 'continue' | 'proofread' | 'format', string>>;
    customInstruction?: string;
    /** Opt-in model rotation for formatting when Night Shift is active and global fallback is off. */
    formatRecoveryEnabled?: boolean;
    /** Optional semantic-role typography profile used only by AI book formatting. */
    formattingProfile?: AIFormattingProfile;
}

export interface StoryBibleCharacter {
    id: string;
    name: string;
    description: string;
    type: 'bio' | 'tech' | 'other';
    importance: 'major' | 'minor' | 'extra';
    visualDescription?: string;
    referenceImageUrl?: string;
}

export interface StoryBibleLocation {
    id: string;
    name: string;
    description: string;
    visualDescription?: string;
    timeOfDay?: string;
    weather?: string;
}

export interface StoryBiblePlotPoint {
    id: string;
    description: string;
    status: 'happened' | 'planned';
}

export interface StoryBible {
    characters: StoryBibleCharacter[];
    locations: StoryBibleLocation[];
    plotPoints: StoryBiblePlotPoint[];
    notes: string;
}

export interface Project {
  id: string;
  title: string;
  author: string;
  note: string;
  blurb: string;
  content: string;
  isProofread?: boolean;
  coverImage?: string;
  bookSettings?: BookConfiguration;
  audiobookState?: AudiobookState;
  comicState?: ComicState;
  movieState?: MovieState;
  gameState?: GameState;
  scenes: any[];
  suggestions?: AIFixSuggestion[];
  storyBible?: StoryBible;
  lastModified: number;
  // JAVÍTÁS (2026-11-04, feladat-specifikus modellválasztás): Projekt-specifikus
  // modellválasztások minden AI funkcióhoz. A kulcs a feladat típusa (fix, expand,
  // continue, proofread, format, story, translation, analysis, image, video, audio,
  // code, vision, ocr), az érték a modell ID. A globális provider_settings nem
  // íródik felül — a felhasználó itt, az AI segédben választott modell csak az
  // aktuális projektre érvényes. Ha nincs beállítva, a globális alapértelmezett
  // modell használata.
  aiModels?: Record<string, string>;
}

/**
 * M10 (2026-11-12): funkcionális projektfrissítés típusa. A modulok így a
 * legfrissebb projekt-állapotból számolhatják az új projektet:
 *   updateProject(prev => ({ ...prev, gameState }))
 * — az elavult (stale) `project` pillanatkép többé nem írhat felül frissebb
 * adatot. A régi `updateProject(project)` hívások változatlanul működnek.
 */
export type ProjectUpdate = (p: Project | ((prev: Project) => Project)) => void;

export interface StorySettings {
  genre: string;
  mood: string;
  style: string;
  lengthCategory: 'flash' | 'short_story' | 'novella' | 'novel';
  customWordCount: number;
  prompt: string;
  referenceImage?: string;
  referenceImageMimeType?: string;
  customInstruction?: string;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}

export interface SuggestionDiagnosticChunk {
  chunkIndex: number;
  chunkCount: number;
  mode: string;
  providerId: string;
  modelId: string;
  capturedAt: string;
  /** Exact HTML/text chunk sent through the formatting pipeline. */
  sourceChunk: string;
  /** Complete, untruncated text returned by the model for this chunk. */
  rawModelResponse: string;
  /** Parsed/normalized suggestion payload derived from rawModelResponse. */
  parsedModelResponse: unknown;
}

export interface SuggestionDiagnosticExport {
  version: 1;
  temporary: true;
  chunks: SuggestionDiagnosticChunk[];
}

export interface AIFixSuggestion {
    chunkIndex?: number;
    chunkCount?: number;
  id: string;
  originalSnippet: string;
  suggestedSnippet: string;
  explanation: string;
  type: 'Helyesírás' | 'Nyelgtan' | 'Stílus' | 'Ismétlés' | 'Logika' | 'Formázás' | 'Bővítés' | 'Folytatás' | 'Javítás' | 'Infó' | 'Korrektúra' | 'Formatálás' | 'Egyéb' | 'Kép' | 'LAYOUT_UPDATE';
  imageUrl?: string;
  validationWarning?: string;
  /** A non-approving independent review is advisory and remains visible for author decision. */
  independentReviewWarning?: string;
  /** Original model explanation kept only when it ignored the StoryAlive UI language. */
  modelExplanationOriginal?: string;
  layoutProps?: { margin?: string; pageSize?: string; orientation?: string; };
  /** Source-mirror anchors captured when the AI task starts; used to rebase edits after unrelated document changes. */
  sourceAnchors?: Array<{ start: number; end: number; before: string; after: string }>;
  /** Temporary formatting diagnostic; never written to the normal run log. */
  diagnosticExport?: SuggestionDiagnosticExport;
}

export interface GeneratedContent {
  title: string;
  content: string;
}

export const GENRES = [
  'Fantasy', 'Sci-Fi', 'Cyberpunk', 'Krimi', 'Romantikus', 'Horror', 'Thriller',
  'Történelmi', 'Kaland', 'Mese', 'Disztópia', 'Humor', 'Életrajz', 'Spirituális',
  'Erotikus (18+)', 'Ismeretterjesztő'
];

export const MOODS = [
  'Boldog', 'Sötét', 'Rejtélyes', 'Szomorú', 'Reményteli', 'Feszült', 'Nosztalgikus',
  'Melankólikus', 'Euforikus', 'Nyomasztó', 'Békés', 'Kaotikus', 'Szenvedélyes', 'Semleges'
];

export const AI_STYLES = [
  'Klasszikus Mesélő', 'Modern Minimalista', 'Lírai',
  'Tömör', 'Humoros', 'Sötét & Nyers', 'Újságírói', 'Forgatókönyv', 'Magyarázó', 'Narratív'
];

export const LENGTH_OPTIONS = {
  flash: { label: 'Villám (300 szó)', defaultWords: 300 },
  short_story: { label: 'Novella (1.5k szó)', defaultWords: 1500 },
  novella: { label: 'Kisregény (10k szó)', defaultWords: 10000 },
  novel: { label: 'Regény (40k szó)', defaultWords: 40000 }
};

export const TARGET_LANGUAGES = [
  'Angol', 'Angol (brit)', 'Angol (amerikai)', 'Német', 'Francia', 'Spanyol', 'Olasz',
  'Portugál', 'Portugál (brazil)', 'Orosz', 'Ukrán', 'Lengyel', 'Cseh', 'Szlovák',
  'Szlovén', 'Horvát', 'Szerb', 'Román', 'Bolgár', 'Görög', 'Holland', 'Dán',
  'Svéd', 'Norvég', 'Finn', 'Észt', 'Lett', 'Litván', 'Izlandi', 'Ír', 'Walesi',
  'Albán', 'Magyar', 'Török', 'Arab', 'Héber', 'Perzsa', 'Hindi', 'Bengáli',
  'Urdu', 'Tamil', 'Telugu', 'Kínai (egyszerűsített)', 'Kínai (hagyományos)',
  'Japán', 'Koreai', 'Thai', 'Vietnámi', 'Indonéz', 'Maláj', 'Filippínó',
  'Szuahéli', 'Afrikaans', 'Örmény', 'Grúz', 'Azerbajdzsáni', 'Baszk', 'Latin',
  'Fehérorosz', 'Macedón', 'Bosnyák', 'Kazah', 'Üzbég', 'Kirgiz', 'Tádzsik',
  'Mongol', 'Nepáli', 'Maráthi', 'Gudzsaráti', 'Kannada', 'Malajálam', 'Pandzsábi',
  'Pastu', 'Kurd', 'Szingaléz', 'Burmai', 'Khmer', 'Laoszi', 'Amhara', 'Joruba',
  'Hausa', 'Zulu', 'Xhosza', 'Máltai', 'Luxemburgi', 'Feröeri'
];

export const TRANS_STYLES = [
  'Hivatalos', 'Irodalmi', 'Szleng / Köznyelvi', 'Technikai', 'Költői'
];

export const ANALYSIS_TYPES = [
  'Szerkezeti elemzés', 'Karakterfejlődés', 'Stilisztikai kritika', 'Logikai ellentmondások', 'Összefoglaló',
  'Karakter és Helyszín kinyerés', 'Mély logikai elemzés'
];

export const formatPageNumber = (num: number, style?: 'arabic' | 'roman' | 'futuristic' | 'binary' | 'hexadecimal' | 'cyberpunk' | 'morse' | 'barcode') => {
  if (!style || style === 'arabic') return String(num);
  
  if (style === 'roman') {
    const romanMap: { [key: string]: number } = {
      M: 1000, CM: 900, D: 500, CD: 400,
      C: 100, XC: 90, L: 50, XL: 40,
      X: 10, IX: 9, V: 5, IV: 4, I: 1
    };
    let n = num;
    let result = '';
    for (const key in romanMap) {
      while (n >= romanMap[key]) {
        result += key;
        n -= romanMap[key];
      }
    }
    return result || String(num);
  }
  
  if (style === 'futuristic') {
    return `PAGE-[${String(num).padStart(3, '0')}]`;
  }
  
  if (style === 'binary') {
    return num.toString(2);
  }
  
  if (style === 'hexadecimal') {
    return `0x${num.toString(16).toUpperCase()}`;
  }

  if (style === 'cyberpunk') {
    return `//${String(num).padStart(3, '0')}//`;
  }

  if (style === 'morse') {
    const morseDigits = [
      '-----', '.----', '..---', '...--', '....-',
      '.....', '-....', '--...', '---..', '----.'
    ];
    return String(num).split('').map(digit => morseDigits[parseInt(digit)] || digit).join(' ');
  }

  if (style === 'barcode') {
    const bin = num.toString(2);
    let bar = '║';
    for (let i = 0; i < bin.length; i++) {
      bar += bin[i] === '1' ? '█║' : '▌│';
    }
    bar += '║';
    return `${bar} (${num})`;
  }
  
  return String(num);
};
