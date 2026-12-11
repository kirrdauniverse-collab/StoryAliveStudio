import React, { useState, useRef, useEffect } from 'react';
import { X, Code, RefreshCw, Upload, PenTool, Image as ImageIcon, Paintbrush, MousePointerClick } from './Icons';
import { t as translate } from '../services/i18n';
import { sanitizeEditorHtml } from './editor/HtmlSanitizer';

// ════════════════════════════════════════════════════════════════════════════
// Típusok
// ════════════════════════════════════════════════════════════════════════════

/** Egyszerű színezés: két szín (karakter + háttér) az egész kijelölésre */
export interface SimpleColorizeOptions {
    characterColor: string;
    backgroundColor: string;
    /** Ha true, a háttérszín is alkalmazva lesz (különben csak karakter szín) */
    applyBackground: boolean;
}

/** Kép alapján színezés */
export interface ColorizeOptions {
    sourceImage: string;
    sampleResolution: number;
    colorIntensity: number;
    colorizeBackground: boolean;
    backgroundIntensity: number;
    invertColors: boolean;
    smoothPalette: boolean;
    contrast: number;
    saturation: number;
    // Új opció: ha true, CSAK a háttér színeződik, a karakterek eredeti
    // színe megmarad. A space karakterek háttérszínt kapnak.
    backgroundOnly: boolean;
    // ── HIBA JAVÍTÁS (2026-10-12, "Több mintavételi eljárás") ──
    // Új mező: a mintavételi eljárás típusa.
    //   - 'grid': Rács alapú (a felhasználó javaslata) — a szöveget rácsra osztja,
    //     minden karakter a kép megfelelő téglalapjának domináns színét kapja.
    //     JÓ: követi a szöveg sorstruktúráját.
    //     ROSSZ: nagy felbontású képeknél lassú lehet.
    //   - 'point': Pont alapú (az eredeti eljárás) — minden karakter a kép egy
    //     adott pontjából kapja a színt (vízszintes eloszlás).
    //     JÓ: gyors, egyszerű.
    //     ROSSZ: nem követi a szöveg sorstruktúráját, csak a vízszintes pozíciót.
    //   - 'flow': Folyamatos áramlás (új eljárás) — a szöveget úgy mintavételezi,
    //     mintha folyamatosan folyna a kép felett. A karakterek pozíciója a
    //     szöveg hossza alapján halad, de egy "függőleges hullám" mintát követ:
    //     a vízszintes pozíció lineárisan halad, a függőleges pozíció pedig egy
    //     szinuszos hullámot követ (0.0 → 1.0 → 0.0 → ...). Ezáltal a szöveg
    //     "bejárja" a kép területét, nem csak egy sávot.
    //     JÓ: esztétikus, a kép teljes tartalmát felhasználja.
    //     ROSSZ: a szín nem követi a szöveg tényleges sorait.
    samplingMethod: 'grid' | 'point' | 'flow';
}

/** Színező mód (nincs kijelölés) — egér gombokhoz rendelt színek */
export interface PaintModeOptions {
    leftClickColor: string;   // Bal egérgomb = karakter szín
    rightClickColor: string;  // Jobb egérgomb = háttér szín
    applyBackground: boolean; // Ha true, a jobb egérgomb háttérszínt alkalmaz
}

type Mode = 'simple' | 'image' | 'paint';

interface TextEditorColorizeModalProps {
    show: boolean;
    onClose: () => void;
    /** Egyszerű színezés (kijelölt szövegre) */
    onSimpleApply: (options: SimpleColorizeOptions) => void;
    /** Kép alapján színezés (kijelölt szövegre) */
    onImageApply: (options: ColorizeOptions) => void;
    /** Színező mód (nincs kijelölés) — engedélyezi az egérrel színezést */
    onPaintModeEnable: (options: PaintModeOptions) => void;
    onPaintModeDisable: () => void;
    /** A kijelölt szöveg (ha van) — sima szöveg, kompatibilitás miatt */
    selectedText?: string;
    // ── HIBA JAVÍTÁS (2026-10-12, "Preview nem azonos a tördelés") ──
    // A kijelölt szöveg HTML-ként (formázással, bekezdésekkel, sortörésekkel),
    // hogy a preview-ban ugyanazt a tördelést lássa a felhasználó, mint a
    // szerkesztőben.
    selectedHtml?: string;
    // A szerkesztő stílusa (betűtípus, betűméret, szélesség, margók), hogy a
    // preview ugyanazt a formátumot mutassa, mint a szerkesztő.
    editorStyle?: {
        font: string;
        width: number;
        paddingLeft: number;
        paddingRight: number;
        lineHeight: string;
    } | null;
    /** Van-e kijelölt szöveg */
    hasSelection: boolean;
}

const PRESET_COLORS = [
    '#ff0000', '#00ff00', '#0000ff', '#ffff00', '#ff00ff', '#00ffff',
    '#000000', '#ffffff', '#ff8800', '#8800ff', '#00ff88', '#ff0088',
    '#ff4444', '#44ff44', '#4444ff', '#444444', '#888888', '#dddddd'
];

// ════════════════════════════════════════════════════════════════════════════
// Fő komponens
// ════════════════════════════════════════════════════════════════════════════

export const TextEditorColorizeModal: React.FC<TextEditorColorizeModalProps> = ({
    show, onClose, onSimpleApply, onImageApply, onPaintModeEnable, onPaintModeDisable,
    selectedText, selectedHtml, editorStyle, hasSelection
}) => {
    // Mód választás
    const [mode, setMode] = useState<Mode>(hasSelection ? 'simple' : 'paint');

    // Egyszerű mód változók
    const [characterColor, setCharacterColor] = useState('#ff0000');
    const [backgroundColor, setBackgroundColor] = useState('#ffff00');
    const [applyBackground, setApplyBackground] = useState(true);

    // Kép alapján mód változók
    const [uploadedImage, setUploadedImage] = useState<string | null>(null);
    const [sourceImage, setSourceImage] = useState<string | null>(null);
    const [sampleResolution, setSampleResolution] = useState(2);
    const [colorIntensity, setColorIntensity] = useState(100);
    const [colorizeBackground, setColorizeBackground] = useState(false);
    const [backgroundIntensity, setBackgroundIntensity] = useState(50);
    // Új opció: ha true, CSAK a háttér színeződik, a karakterek eredeti
    // színe megmarad. A space karakterek háttérszínt kapnak.
    const [backgroundOnly, setBackgroundOnly] = useState(false);
    const [invertColors, setInvertColors] = useState(false);
    const [smoothPalette, setSmoothPalette] = useState(true);
    const [contrast, setContrast] = useState(100);
    const [saturation, setSaturation] = useState(100);
    // ── HIBA JAVÍTÁS (2026-10-12, "Több mintavételi eljárás") ──
    // Új state: a mintavételi eljárás típusa (grid / point / flow)
    const [samplingMethod, setSamplingMethod] = useState<'grid' | 'point' | 'flow'>('grid');

    // Paint mód változók (nincs kijelölés)
    const [leftClickColor, setLeftClickColor] = useState('#ff0000');
    const [rightClickColor, setRightClickColor] = useState('#ffff00');
    const [paintApplyBackground, setPaintApplyBackground] = useState(true);
    const [paintModeActive, setPaintModeActive] = useState(false);
    // Preview zoom — a színezett szöveg kicsinyítve/nagyítva jelenjen meg
    const [previewZoom, setPreviewZoom] = useState(0.7);

    const fileInputRef = useRef<HTMLInputElement>(null);
    const charColorInputRef = useRef<HTMLInputElement>(null);
    const bgColorInputRef = useRef<HTMLInputElement>(null);
    const imageInputRef = useRef<HTMLInputElement>(null);

    // Aktív kép a kép alapján módhoz
    const activeImage = uploadedImage || sourceImage;

    // Amikor a modal megnyílik, beállítjuk a megfelelő módot
    useEffect(() => {
        if (show) {
            if (hasSelection) {
                // Ha van kijelölt szöveg: egyszerű vagy kép alapján mód
                setMode('simple');
                // Ha volt paint mód aktív, tiltsuk le
                if (paintModeActive) {
                    onPaintModeDisable();
                    setPaintModeActive(false);
                }
            } else {
                // Ha nincs kijelölt szöveg: EGYBÖL aktiváljuk a paint módot
                // (a kis csempe jelenjen meg, ne a nagy modal)
                if (!paintModeActive) {
                    onPaintModeEnable({
                        leftClickColor,
                        rightClickColor,
                        applyBackground: paintApplyBackground,
                    });
                    setPaintModeActive(true);
                }
            }
        }
    }, [show, hasSelection]);

    // Ha a modal bezáródik, tiltsuk le a paint módot
    const handleClose = () => {
        if (paintModeActive) {
            onPaintModeDisable();
            setPaintModeActive(false);
        }
        onClose();
    };

    // Kép feltöltése
    const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const acceptedTypes = ['image/png', 'image/bmp', 'image/jpeg', 'image/jpg', 'image/gif'];
        if (!acceptedTypes.includes(file.type)) {
            alert('Nem támogatott fájlformátum! Elfogadott: PNG, BMP, JPG, GIF');
            return;
        }
        const reader = new FileReader();
        reader.onload = (ev) => {
            const result = ev.target?.result as string;
            setUploadedImage(result);
        };
        reader.readAsDataURL(file);
    };

    // Apply kezelése a módtól függően
    const handleApply = () => {
        if (mode === 'simple' && hasSelection) {
            onSimpleApply({ characterColor, backgroundColor, applyBackground });
            handleClose();
        } else if (mode === 'image' && hasSelection) {
            if (!activeImage) {
                alert('Nincs kép kiválasztva! Tölts fel egy képet.');
                return;
            }
            onImageApply({
                sourceImage: activeImage,
                sampleResolution,
                colorIntensity,
                colorizeBackground,
                backgroundIntensity,
                invertColors,
                smoothPalette,
                contrast,
                saturation,
                backgroundOnly,
                samplingMethod,
            });
            handleClose();
        }
        // Paint módban nincs "Apply" — a színezés az egérrel történik
    };

    // Paint mód aktiválása/tiltása
    const togglePaintMode = () => {
        if (paintModeActive) {
            onPaintModeDisable();
            setPaintModeActive(false);
        } else {
            onPaintModeEnable({
                leftClickColor,
                rightClickColor,
                applyBackground: paintApplyBackground,
            });
            setPaintModeActive(true);
        }
    };

    // Ha a paint mód színei változnak, frissítjük a paint módot
    useEffect(() => {
        if (paintModeActive) {
            onPaintModeEnable({
                leftClickColor,
                rightClickColor,
                applyBackground: paintApplyBackground,
            });
        }
    }, [leftClickColor, rightClickColor, paintApplyBackground]);

    if (!show) return null;

    // ═════ PAINT MÓD AKTÍV — kis csempe, nem takarja a szerkesztőt ═════
    if (!hasSelection && paintModeActive) {
        return (
            // HIBA JAVÍTÁS (2026-10-09, Festőmód — menük visszaugranak):
            // KORÁBBAN: a külső <div>-en NEM volt `onClick={e => e.stopPropagation()}`.
            // A kattintások felbuborékoltak a TextEditor.tsx szülő div-éig (2639. sor),
            // ami `setShowColorPicker(false); setShowFileMenu(false)`-t hívott →
            // a menük "visszagörgettek" festés bezárásakor.
            // MOSTANTÓL: stopPropagation megakadályozza a felbuborékolt kattintást.
            <div className="fixed bottom-4 right-4 z-[9999] animate-fade-in" onClick={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()}>
                <div className="bg-[var(--ui-bg)] rounded-xl shadow-2xl border border-purple-500 p-3 w-64">
                    {/* Header — Bezárás gomb */}
                    <div className="flex items-center justify-between mb-2 pb-2 border-b border-zinc-200 dark:border-zinc-700">
                        <span className="text-xs font-bold text-purple-600 dark:text-purple-300 flex items-center gap-1.5">
                            <MousePointerClick className="w-3.5 h-3.5" />
                            {translate('editor.colorize.paintMode')}
                        </span>
                        <button
                            onClick={handleClose}
                            className="text-zinc-400 hover:text-red-500 transition-colors"
                            title={translate('common.close')}
                        >
                            <X className="w-4 h-4" />
                        </button>
                    </div>

                    {/* Színek gyors megjelenítése */}
                    <div className="space-y-2 mb-3">
                        <div className="flex items-center gap-2 text-xs">
                            <span className="w-4 h-4 rounded border border-zinc-300 dark:border-zinc-600" style={{ backgroundColor: leftClickColor }}></span>
                            <span className="text-zinc-600 dark:text-zinc-400">🖱️ Bal = karakter</span>
                        </div>
                        {paintApplyBackground && (
                            <div className="flex items-center gap-2 text-xs">
                                <span className="w-4 h-4 rounded border border-zinc-300 dark:border-zinc-600" style={{ backgroundColor: rightClickColor }}></span>
                                <span className="text-zinc-600 dark:text-zinc-400">🖱️ Jobb = háttér</span>
                            </div>
                        )}
                    </div>

                    {/* Szín módosító gombok — color picker rel */}
                    <div className="flex gap-1 mb-2">
                        <button
                            onClick={() => charColorInputRef.current?.click()}
                            className="flex-1 py-1.5 px-2 bg-purple-600 hover:bg-purple-500 text-white rounded-md text-[10px] font-bold"
                            title="Karakter szín módosítása"
                        >
                            <span className="inline-block w-3 h-3 rounded-sm mr-1 align-middle" style={{ backgroundColor: leftClickColor }}></span>
                            Karakter
                        </button>
                        {paintApplyBackground && (
                            <button
                                onClick={() => bgColorInputRef.current?.click()}
                                className="flex-1 py-1.5 px-2 bg-purple-600 hover:bg-purple-500 text-white rounded-md text-[10px] font-bold"
                                title="Háttérszín módosítása"
                            >
                                <span className="inline-block w-3 h-3 rounded-sm mr-1 align-middle" style={{ backgroundColor: rightClickColor }}></span>
                                Háttér
                            </button>
                        )}
                    </div>

                    {/* Színpaletta — gyors színváltás */}
                    <div className="flex flex-wrap gap-1 mb-2">
                        {PRESET_COLORS.slice(0, 12).map(c => (
                            <button
                                key={c}
                                // HIBA JAVÍTÁS (2026-10-09, Festőmód — jobb gomb színválasztás):
                                // KORÁBBAN: csak `onClick` (bal gomb) volt → a jobb gomb
                                // nem választott színt. MOSTANTÓL `onMouseDown`-nal
                                // kezelve, hogy a JOBB gomb is válasszon színt.
                                // `e.button === 0` (bal) → leftClickColor,
                                // `e.button === 2` (jobb) → rightClickColor.
                                onMouseDown={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    if (e.button === 0) {
                                        setLeftClickColor(c);
                                    } else if (e.button === 2) {
                                        setRightClickColor(c);
                                    }
                                }}
                                onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); }}
                                onClick={(e) => { e.preventDefault(); e.stopPropagation(); setLeftClickColor(c); }}
                                className={`w-5 h-5 rounded border ${leftClickColor === c || rightClickColor === c ? 'border-purple-600 scale-110' : 'border-zinc-300 dark:border-zinc-600'} hover:scale-110 transition-transform`}
                                style={{ backgroundColor: c }}
                                title={`Bal=karakter, Jobb=háttér: ${c}`}
                            />
                        ))}
                    </div>

                    {/* Háttérszín kapcsoló */}
                    <label className="flex items-center justify-between cursor-pointer p-1 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 mb-2">
                        <span className="text-[10px] text-zinc-600 dark:text-zinc-400">Háttérszín engedélyezése</span>
                        <input
                            type="checkbox"
                            checked={paintApplyBackground}
                            onChange={(e) => setPaintApplyBackground(e.target.checked)}
                            className="w-4 h-4 accent-purple-600 rounded"
                        />
                    </label>

                    {/* Kép alapján színezés gomb */}
                    <button
                        onClick={() => imageInputRef.current?.click()}
                        className="w-full py-1.5 mb-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-md text-xs font-bold flex items-center justify-center gap-1"
                        title={translate('editor.colorize.image')}
                    >
                        <ImageIcon className="w-3.5 h-3.5" /> {translate('editor.colorize.image')}
                    </button>

                    {/* Leállítás gomb */}
                    <button
                        onClick={togglePaintMode}
                        className="w-full py-1.5 bg-red-600 hover:bg-red-500 text-white rounded-md text-xs font-bold flex items-center justify-center gap-1"
                    >
                        <X className="w-3.5 h-3.5" /> {translate('editor.colorize.disablePaintMode')}
                    </button>

                    {/* Rejtett color inputok */}
                    <input
                        ref={charColorInputRef}
                        type="color"
                        value={leftClickColor}
                        onChange={(e) => setLeftClickColor(e.target.value)}
                        className="hidden"
                    />
                    <input
                        ref={bgColorInputRef}
                        type="color"
                        value={rightClickColor}
                        onChange={(e) => setRightClickColor(e.target.value)}
                        className="hidden"
                    />
                    {/* Kép feltöltés input — a kép alapján színezéshez */}
                    <input
                        ref={imageInputRef}
                        type="file"
                        accept="image/png,image/bmp,image/jpeg,image/jpg,image/gif"
                        onChange={handleFileUpload}
                        className="hidden"
                    />
                </div>
            </div>
        );
    }

    // ═════ NORMÁL MODAL (nincs paint mód, vagy van kijelölés) ═════
    return (
        <div className="fixed inset-0 z-[9999] bg-black/60 flex items-center justify-center p-2 backdrop-blur-sm animate-fade-in" onClick={(e) => e.stopPropagation()}>
            <div className="bg-[var(--ui-bg)] rounded-xl shadow-2xl w-[32rem] max-w-[95vw] max-h-[90vh] overflow-y-auto border border-[var(--ui-border)] p-5">
                {/* Header */}
                <div className="flex justify-between items-center mb-4 sticky top-0 bg-[var(--ui-bg)] pb-2 z-10">
                    <h3 className="font-bold text-zinc-800 dark:text-white flex items-center gap-2">
                        <Code className="w-5 h-5 text-purple-500" />
                        {translate('editor.colorize.title')}
                    </h3>
                    <button onClick={handleClose} className="text-zinc-400 hover:text-zinc-600 dark:hover:text-white">
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Mód választó — csak ha van kijelölés */}
                {hasSelection ? (
                    <div className="flex gap-2 mb-4 p-1 bg-zinc-100 dark:bg-zinc-800 rounded-lg">
                        <button
                            onClick={() => setMode('simple')}
                            className={`flex-1 py-2 px-3 rounded-md text-sm font-bold flex items-center justify-center gap-1.5 transition-all ${mode === 'simple' ? 'bg-white dark:bg-zinc-700 text-purple-600 dark:text-purple-300 shadow-sm' : 'text-zinc-500 dark:text-zinc-400'}`}
                        >
                            <Paintbrush className="w-4 h-4" /> {translate('editor.colorize.simple')}
                        </button>
                        <button
                            onClick={() => setMode('image')}
                            className={`flex-1 py-2 px-3 rounded-md text-sm font-bold flex items-center justify-center gap-1.5 transition-all ${mode === 'image' ? 'bg-white dark:bg-zinc-700 text-purple-600 dark:text-purple-300 shadow-sm' : 'text-zinc-500 dark:text-zinc-400'}`}
                        >
                            <ImageIcon className="w-4 h-4" /> {translate('editor.colorize.image')}
                        </button>
                    </div>
                ) : (
                    <div className="mb-4 p-3 bg-amber-50 dark:bg-amber-900/20 rounded-lg border border-amber-200 dark:border-amber-700">
                        <p className="text-xs text-amber-700 dark:text-amber-300">
                            <strong>{translate('editor.colorize.paintMode')}:</strong> {translate('editor.colorize.paintMode.desc')}
                        </p>
                    </div>
                )}

                {/* ═════ EGYSZERŰ MÓD (kijelölt szövegre) ═════ */}
                {hasSelection && mode === 'simple' && (
                    <div className="space-y-4">
                        {/* Preview */}
                        {selectedText && (
                            <div className="p-3 bg-zinc-100 dark:bg-zinc-800 rounded-lg">
                                <div className="text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-2">Előnézet:</div>
                                <div className="text-sm" style={{
                                    fontFamily: 'serif',
                                    color: characterColor,
                                    backgroundColor: applyBackground ? backgroundColor : 'transparent',
                                    padding: '4px 8px',
                                    borderRadius: '4px',
                                    lineHeight: '1.6',
                                }}>
                                    {selectedText.substring(0, 150)}{selectedText.length > 150 ? '...' : ''}
                                </div>
                            </div>
                        )}

                        {/* Karakter szín */}
                        <ColorPicker
                            label={translate('editor.colorize.color')}
                            color={characterColor}
                            onChange={setCharacterColor}
                        />

                        {/* Háttérszín */}
                        <div>
                            <label className="flex items-center justify-between cursor-pointer p-2 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 mb-2">
                                <div>
                                    <div className="text-sm font-bold text-zinc-700 dark:text-zinc-300">Háttérszín alkalmazása</div>
                                    <div className="text-[10px] text-zinc-500">Ha bepipálod, a karakterek háttere is színeződik</div>
                                </div>
                                <input
                                    type="checkbox"
                                    checked={applyBackground}
                                    onChange={(e) => setApplyBackground(e.target.checked)}
                                    className="w-5 h-5 accent-purple-600 rounded"
                                />
                            </label>
                            {applyBackground && (
                                <ColorPicker
                                    label="Háttérszín"
                                    color={backgroundColor}
                                    onChange={setBackgroundColor}
                                />
                            )}
                        </div>

                        {/* Apply gomb */}
                        <button
                            onClick={handleApply}
                            className="w-full py-2.5 bg-purple-600 hover:bg-purple-500 text-white rounded-lg text-sm font-bold shadow-md"
                        >
                            {translate('editor.colorize.apply')}
                        </button>
                    </div>
                )}

                {/* ═════ KÉP ALAPJÁN MÓD (kijelölt szövegre) ═════ */}
                {hasSelection && mode === 'image' && (
                    <div className="space-y-4">
                        {/* Sticky preview: eredeti kép + színezett szöveg */}
                        <div className="sticky top-0 z-10 bg-[var(--ui-bg)] pb-3 border-b border-zinc-200 dark:border-zinc-700">
                            {/* Kép feltöltése */}
                            <div className="mb-3 p-2 border-2 border-dashed border-zinc-300 dark:border-zinc-600 rounded-lg">
                                <div className="flex items-center justify-between">
                                    <span className="text-xs font-bold text-zinc-700 dark:text-zinc-300">Forrás kép:</span>
                                    <button
                                        onClick={() => fileInputRef.current?.click()}
                                        className="px-3 py-1 bg-purple-600 hover:bg-purple-500 text-white rounded-md text-xs font-bold flex items-center gap-1"
                                    >
                                        <Upload className="w-3.5 h-3.5" /> Kép feltöltése
                                    </button>
                                    <input
                                        ref={fileInputRef}
                                        type="file"
                                        accept="image/png,image/bmp,image/jpeg,image/jpg,image/gif"
                                        onChange={handleFileUpload}
                                        className="hidden"
                                    />
                                </div>
                            </div>

                            {/* Preview: eredeti kép + színezett szöveg */}
                            {activeImage ? (
                                <div className="grid grid-cols-2 gap-2 bg-zinc-100 dark:bg-zinc-800 rounded-lg p-2">
                                    {/* Eredeti kép */}
                                    <div>
                                        <div className="text-[10px] font-bold text-zinc-600 dark:text-zinc-400 mb-1 text-center">Eredeti kép</div>
                                        <img src={activeImage} alt="Eredeti" className="max-h-24 w-full object-contain rounded border border-zinc-300 dark:border-zinc-600" />
                                    </div>
                                    {/* Színezett szöveg preview — zoom funkcióval, hogy elférjen */}
                                    <div>
                                        <div className="flex items-center justify-between mb-1">
                                            <div className="text-[10px] font-bold text-zinc-600 dark:text-zinc-400">Színezett szöveg</div>
                                            <div className="flex gap-0.5">
                                                <button
                                                    onClick={() => setPreviewZoom(z => Math.max(0.3, z - 0.1))}
                                                    className="w-5 h-5 text-[10px] bg-zinc-200 dark:bg-zinc-700 rounded hover:bg-zinc-300 dark:hover:bg-zinc-600"
                                                    title="Kicsinyítés"
                                                >−</button>
                                                <span className="text-[9px] text-zinc-500 w-8 text-center">{Math.round(previewZoom * 100)}%</span>
                                                <button
                                                    onClick={() => setPreviewZoom(z => Math.min(2, z + 0.1))}
                                                    className="w-5 h-5 text-[10px] bg-zinc-200 dark:bg-zinc-700 rounded hover:bg-zinc-300 dark:hover:bg-zinc-600"
                                                    title="Nagyítás"
                                                >+</button>
                                            </div>
                                        </div>
                                        {/* ── HIBA JAVÍTÁS (2026-10-12, "Preview és szerkesztő tördelése eltér") ──
                                            KORÁBBAN: a preview konténer `max-h-24 overflow-y-auto` volt, és a
                                            belső div `width: '100%'`-et használt. Ez azt jelentette, hogy a
                                            preview a MODAL szélességéhez igazodott (nem a szerkesztőhöz), így
                                            a szöveg rövidebb sorokra tört, és az arányok megváltoztak.
                                            MOSTANTÓL: a preview konténer `overflow: hidden` (nincs scroll),
                                            a belső div a Szerkesztő szélességét használja (editorStyle.width),
                                            és a `transform: scale()` zsugorítja az egészet, hogy elférjen
                                            a modalban. Így a szöveg pontosan úgy tördelődik, mint a
                                            szerkesztőben, csak kisebb méretben. */}
                                        <div className="overflow-hidden p-1 bg-white dark:bg-zinc-900 rounded border border-purple-300 dark:border-purple-700" style={{ height: '96px' }}>
                                            {selectedText ? (
                                                <div style={{
                                                    transform: `scale(${previewZoom})`,
                                                    transformOrigin: 'top left',
                                                    width: (editorStyle?.width || 400) + 'px',
                                                    margin: 0,
                                                    padding: 0,
                                                }}>
                                                    <ColorizedTextPreview
                                                        text={selectedText}
                                                        html={selectedHtml}
                                                        editorStyle={editorStyle}
                                                        image={activeImage}
                                                        colorIntensity={colorIntensity}
                                                        contrast={contrast}
                                                        saturation={saturation}
                                                        invertColors={invertColors}
                                                        colorizeBackground={colorizeBackground}
                                                        backgroundIntensity={backgroundIntensity}
                                                        backgroundOnly={backgroundOnly}
                                                        samplingMethod={samplingMethod}
                                                    />
                                                </div>
                                            ) : (
                                                <div className="text-xs text-zinc-400 text-center py-4">Nincs kijelölt szöveg</div>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            ) : (
                                <div className="text-center py-6 text-zinc-500 dark:text-zinc-400 bg-zinc-100 dark:bg-zinc-800 rounded-lg">
                                    <ImageIcon className="w-10 h-10 mx-auto mb-2 opacity-50" />
                                    <p className="text-xs">Tölts fel egy képet (PNG, BMP, JPG, GIF)</p>
                                </div>
                            )}
                        </div>

                        {/* Beállító csúszkák és opciók */}
                        {activeImage && (
                            <div className="space-y-3">
                                {/* ── HIBA JAVÍTÁS (2026-10-12, "Több mintavételi eljárás") ──
                                    Új választó: a mintavételi eljárás típusa. */}
                                <div>
                                    <label className="text-[10px] font-bold text-zinc-500 dark:text-zinc-400 uppercase">Mintavételi eljárás</label>
                                    <div className="mt-1 grid grid-cols-3 gap-1">
                                        <button
                                            onClick={() => setSamplingMethod('grid')}
                                            className={`py-1.5 px-1 text-[10px] rounded font-bold transition-colors ${
                                                samplingMethod === 'grid'
                                                    ? 'bg-purple-600 text-white'
                                                    : 'bg-zinc-200 dark:bg-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-300 dark:hover:bg-zinc-600'
                                            }`}
                                            title="Rács: a szöveget rácsra osztja, minden karakter a kép megfelelő téglalapjának domináns színét kapja. Követi a szöveg sorstruktúráját."
                                        >
                                            Rács
                                        </button>
                                        <button
                                            onClick={() => setSamplingMethod('point')}
                                            className={`py-1.5 px-1 text-[10px] rounded font-bold transition-colors ${
                                                samplingMethod === 'point'
                                                    ? 'bg-purple-600 text-white'
                                                    : 'bg-zinc-200 dark:bg-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-300 dark:hover:bg-zinc-600'
                                            }`}
                                            title="Pont: minden karakter a kép egy adott pontjából kapja a színt (vízszintes eloszlás). Gyors, de nem követi a sorokat."
                                        >
                                            Pont
                                        </button>
                                        <button
                                            onClick={() => setSamplingMethod('flow')}
                                            className={`py-1.5 px-1 text-[10px] rounded font-bold transition-colors ${
                                                samplingMethod === 'flow'
                                                    ? 'bg-purple-600 text-white'
                                                    : 'bg-zinc-200 dark:bg-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-300 dark:hover:bg-zinc-600'
                                            }`}
                                            title="Áramlás: a szöveg folyamatosan bejárja a kép területét egy hullámmintát követve. Esztétikus, a kép teljes tartalmát felhasználja."
                                        >
                                            Áramlás
                                        </button>
                                    </div>
                                    <p className="text-[10px] text-zinc-400 dark:text-zinc-600 mt-1 italic">
                                        {samplingMethod === 'grid' && 'A szöveg rácsra osztva, minden karakter a kép megfelelő téglalapjának átlagszínét kapja.'}
                                        {samplingMethod === 'point' && 'Minden karakter a kép egy adott pontjából kapja a színt (vízszintes eloszlás).'}
                                        {samplingMethod === 'flow' && 'A szöveg hullámszerűen bejárja a kép területét, így a kép teljes tartalma felhasználásra kerül.'}
                                    </p>
                                </div>

                                <Slider label="Színerősség" value={colorIntensity} min={0} max={100} onChange={setColorIntensity} unit="%" />
                                <Slider label="Kontraszt" value={contrast} min={0} max={200} onChange={setContrast} unit="%" />
                                <Slider label="Szaturáció" value={saturation} min={0} max={200} onChange={setSaturation} unit="%" />
                                <Slider label="Mintavételezés pontossága" value={sampleResolution} min={1} max={10} onChange={setSampleResolution} unit="px" />

                                <Checkbox label="Invertált színek" desc="A kép világos részeiből sötét betűk lesznek" checked={invertColors} onChange={setInvertColors} />
                                <Checkbox label="Színpaletta simítása" desc="A szomszédos pixelek átlagát használja" checked={smoothPalette} onChange={setSmoothPalette} />
                                <Checkbox label="Háttérszín színezése" desc="A betűk hátterét is színezi (a space karaktereket is)" checked={colorizeBackground} onChange={setColorizeBackground} />

                                {/* Új opció: CSAK háttér színezése.
                                    Ha be van kapcsolva, a karakterek eredeti színe megmarad,
                                    csak a hátterük színeződik (a space karakterekkel együtt).
                                    Automatikusan bekapcsolja a colorizeBackground-ot is. */}
                                <Checkbox
                                    label="Csak háttér színezése"
                                    desc="A karakterek eredeti színe megmarad, csak a háttér színeződik"
                                    checked={backgroundOnly}
                                    onChange={(v) => {
                                        setBackgroundOnly(v);
                                        if (v && !colorizeBackground) setColorizeBackground(true);
                                    }}
                                />

                                {colorizeBackground && (
                                    <div className="ml-4 pl-2 border-l-2 border-purple-300 dark:border-purple-700">
                                        <Slider label="Háttérszín erőssége" value={backgroundIntensity} min={0} max={100} onChange={setBackgroundIntensity} unit="%" />
                                    </div>
                                )}

                                <button
                                    onClick={handleApply}
                                    className="w-full py-2.5 bg-purple-600 hover:bg-purple-500 text-white rounded-lg text-sm font-bold shadow-md"
                                >
                                    {translate('editor.colorize.apply')}
                                </button>
                            </div>
                        )}
                    </div>
                )}

                {/* ═════ PAINT MÓD (nincs kijelölés) ═════ */}
                {!hasSelection && (
                    <div className="space-y-4">
                        <div className="p-3 bg-purple-50 dark:bg-purple-900/20 rounded-lg border border-purple-200 dark:border-purple-700">
                            <p className="text-xs text-purple-700 dark:text-purple-300 mb-2">
                                <strong>Használat:</strong>
                            </p>
                            <ul className="text-xs text-purple-700 dark:text-purple-300 list-disc list-inside space-y-1">
                                <li><strong>Bal egérgomb</strong> → karakter szín alkalmazása a kattintott karakterre</li>
                                <li><strong>Jobb egérgomb</strong> → háttér szín alkalmazása (ha engedélyezve)</li>
                                <li><strong>Lenyomva tartott egér</strong> → több karakter színezése</li>
                                <li>A színeket bármikor megváltoztathatod — a színező ablak nyitva marad</li>
                            </ul>
                        </div>

                        {/* Bal egérgomb szín (karakter) */}
                        <ColorPicker
                            label="🖱️ Bal egérgomb — Karakter szín"
                            color={leftClickColor}
                            onChange={setLeftClickColor}
                        />

                        {/* Jobb egérgomb szín (háttér) */}
                        <div>
                            <label className="flex items-center justify-between cursor-pointer p-2 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 mb-2">
                                <div>
                                    <div className="text-sm font-bold text-zinc-700 dark:text-zinc-300">Háttérszín alkalmazása (jobb egérgomb)</div>
                                    <div className="text-[10px] text-zinc-500">Ha bepipálod, a jobb egérgomb háttérszínt alkalmaz</div>
                                </div>
                                <input
                                    type="checkbox"
                                    checked={paintApplyBackground}
                                    onChange={(e) => setPaintApplyBackground(e.target.checked)}
                                    className="w-5 h-5 accent-purple-600 rounded"
                                />
                            </label>
                            {paintApplyBackground && (
                                <ColorPicker
                                    label="🖱️ Jobb egérgomb — Háttérszín"
                                    color={rightClickColor}
                                    onChange={setRightClickColor}
                                />
                            )}
                        </div>

                        {/* Paint mód aktiválása gomb */}
                        <button
                            onClick={togglePaintMode}
                            className={`w-full py-2.5 rounded-lg text-sm font-bold shadow-md flex items-center justify-center gap-2 transition-colors ${paintModeActive ? 'bg-red-600 hover:bg-red-500 text-white' : 'bg-green-600 hover:bg-green-500 text-white'}`}
                        >
                            {paintModeActive ? (
                                <><X className="w-4 h-4" /> {translate('editor.colorize.disablePaintMode')}</>
                            ) : (
                                <><MousePointerClick className="w-4 h-4" /> {translate('editor.colorize.enablePaintMode')}</>
                            )}
                        </button>

                        {paintModeActive && (
                            <div className="p-3 bg-green-50 dark:bg-green-900/20 rounded-lg border border-green-200 dark:border-green-700">
                                <p className="text-xs text-green-700 dark:text-green-300">
                                    ✅ <strong>Színezés aktív!</strong> Kattints a szövegbe a színezéshez.
                                    A színeket fent bármikor megváltoztathatod. A modal nyitva marad.
                                </p>
                            </div>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
};

// ════════════════════════════════════════════════════════════════════════════
// Segéd komponens: színválasztó
// ════════════════════════════════════════════════════════════════════════════

interface ColorPickerProps {
    label: string;
    color: string;
    onChange: (color: string) => void;
}

const ColorPicker: React.FC<ColorPickerProps> = ({ label, color, onChange }) => (
    <div>
        <label className="text-xs font-bold text-zinc-700 dark:text-zinc-300 block mb-2">{label}</label>
        <div className="flex items-center gap-3 mb-2">
            <input
                type="color"
                value={color}
                onChange={(e) => onChange(e.target.value)}
                className="w-16 h-10 rounded cursor-pointer border-2 border-zinc-300 dark:border-zinc-600"
            />
            <input
                type="text"
                value={color}
                onChange={(e) => onChange(e.target.value)}
                className="flex-1 p-2 border rounded-lg dark:bg-slate-800 dark:text-white dark:border-slate-700 text-sm font-mono"
                placeholder="#ff0000"
            />
        </div>
        <div className="flex gap-1 flex-wrap">
            {PRESET_COLORS.map(c => (
                <button
                    key={c}
                    onClick={() => onChange(c)}
                    className={`w-7 h-7 rounded-md border-2 hover:scale-110 transition-transform ${color === c ? 'border-purple-600 scale-110' : 'border-zinc-300 dark:border-zinc-600'}`}
                    style={{ backgroundColor: c }}
                    title={c}
                />
            ))}
        </div>
    </div>
);

// ════════════════════════════════════════════════════════════════════════════
// Segéd komponens: csúszka
// ════════════════════════════════════════════════════════════════════════════

interface SliderProps {
    label: string;
    value: number;
    min: number;
    max: number;
    onChange: (v: number) => void;
    unit?: string;
}

const Slider: React.FC<SliderProps> = ({ label, value, min, max, onChange, unit }) => (
    <div>
        <div className="flex justify-between text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1">
            <span>{label}</span>
            <span>{value}{unit}</span>
        </div>
        <input
            type="range"
            min={min}
            max={max}
            value={value}
            onChange={(e) => onChange(parseInt(e.target.value))}
            className="w-full accent-purple-600"
        />
    </div>
);

// ════════════════════════════════════════════════════════════════════════════
// Segéd komponens: checkbox
// ════════════════════════════════════════════════════════════════════════════

interface CheckboxProps {
    label: string;
    desc: string;
    checked: boolean;
    onChange: (v: boolean) => void;
}

const Checkbox: React.FC<CheckboxProps> = ({ label, desc, checked, onChange }) => (
    <label className="flex items-center justify-between cursor-pointer p-2 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800">
        <div>
            <div className="text-sm font-bold text-zinc-700 dark:text-zinc-300">{label}</div>
            <div className="text-[10px] text-zinc-500">{desc}</div>
        </div>
        <input
            type="checkbox"
            checked={checked}
            onChange={(e) => onChange(e.target.checked)}
            className="w-5 h-5 accent-purple-600 rounded"
        />
    </label>
);

// ════════════════════════════════════════════════════════════════════════════
// ColorizedTextPreview — a kijelölt szöveg valós idejű színezett preview-ja
// ════════════════════════════════════════════════════════════════════════════

interface ColorizedTextPreviewProps {
    text: string;
    // ── HIBA JAVÍTÁS (2026-10-12, "Preview nem azonos a tördelés") ──
    // A kijelölt szöveg HTML-ként (formázással, bekezdésekkel, sortörésekkel).
    html?: string;
    // A szerkesztő stílusa (betűtípus, betűméret, szélesség, margók).
    editorStyle?: {
        font: string;
        width: number;
        paddingLeft: number;
        paddingRight: number;
        lineHeight: string;
    } | null;
    image: string;
    colorIntensity: number;
    contrast: number;
    saturation: number;
    invertColors: boolean;
    colorizeBackground: boolean;
    backgroundIntensity: number;
    backgroundOnly: boolean;
    samplingMethod: 'grid' | 'point' | 'flow';
}

const ColorizedTextPreview: React.FC<ColorizedTextPreviewProps> = ({
    text, html, editorStyle, image, colorIntensity, contrast, saturation, invertColors,
    colorizeBackground, backgroundIntensity, backgroundOnly, samplingMethod
}) => {
    // ── HIBA JAVÍTÁS (2026-10-12, "Preview nem azonos a tördelés") ──
    // ÚJ megközelítés: a HTML-t egy rejtett div-be rendereljük a szerkesztő
    // stílusával, majd mérjük a karakterek tényleges pozícióját a DOM-ban.
    // Ezek alapján számoljuk ki a kép pozícióját minden karakterhez.
    // A HTML struktúrát megtartjuk, csak span-eket adunk a karakterek köré.
    const [colorizedHtml, setColorizedHtml] = useState<string>('');
    const containerRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!text || !image) {
            setColorizedHtml('');
            return;
        }

        const img = new Image();
        img.crossOrigin = 'Anonymous';
        img.onload = () => {
            try {
                const canvas = document.createElement('canvas');
                canvas.width = img.naturalWidth || img.width;
                canvas.height = img.naturalHeight || img.height;
                const ctx = canvas.getContext('2d');
                if (!ctx) return;
                ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

                const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
                const data = imageData.data;
                const imgW = canvas.width;
                const imgH = canvas.height;

                // ── Karakter szín módosító függvény ──
                const applyCharColorMods = (rIn: number, gIn: number, bIn: number): [number, number, number] => {
                    let r = rIn, g = gIn, b = bIn;
                    if (invertColors) { r = 255 - r; g = 255 - g; b = 255 - b; }
                    if (contrast !== 100) {
                        const factor = (259 * (contrast + 255)) / (255 * (259 - contrast));
                        r = factor * (r - 128) + 128;
                        g = factor * (g - 128) + 128;
                        b = factor * (b - 128) + 128;
                    }
                    if (saturation !== 100) {
                        const gray = 0.2989 * r + 0.5870 * g + 0.1140 * b;
                        r = gray + (r - gray) * (saturation / 100);
                        g = gray + (g - gray) * (saturation / 100);
                        b = gray + (b - gray) * (saturation / 100);
                    }
                    r = r * (colorIntensity / 100);
                    g = g * (colorIntensity / 100);
                    b = b * (colorIntensity / 100);
                    r = Math.max(0, Math.min(255, Math.round(r)));
                    g = Math.max(0, Math.min(255, Math.round(g)));
                    b = Math.max(0, Math.min(255, Math.round(b)));
                    return [r, g, b];
                };

                const applyBgColorMods = (rIn: number, gIn: number, bIn: number): [number, number, number] => {
                    let r = rIn * (backgroundIntensity / 100);
                    let g = gIn * (backgroundIntensity / 100);
                    let b = bIn * (backgroundIntensity / 100);
                    r = Math.max(0, Math.min(255, Math.round(r)));
                    g = Math.max(0, Math.min(255, Math.round(g)));
                    b = Math.max(0, Math.min(255, Math.round(b)));
                    return [r, g, b];
                };

                // ── 1. LÉPÉS: A HTML-t egy rejtett div-be rendereljük a szerkesztő stílusával ──
                // Ez a div a document.body-hoz kerül, teljesen elrejtve (position: absolute,
                // visibility: hidden, bal szélen kívül), hogy ne zavarja a layout-ot és
                // a mérés pontos legyen. Nem a containerRef-be tesszük, mert az a
                // már meglévő colorizedHtml-t tartalmazza, ami torzítaná a mérést.
                if (!containerRef.current) return;
                // A szerkesztő BELSŐ szélességét használjuk (editorStyle.width = szerkesztő
                // szélessége minusz padding). NEM adunk hozzá padding-ot, mert az
                // boxSizing: border-box miatt a padding levonódna a width-ből, és a
                // tényleges szélesség sokkal kisebb lenne, mint a szerkesztőben.
                const measureWidth = editorStyle?.width || 400;
                const measureDiv = document.createElement('div');
                measureDiv.style.position = 'absolute';
                measureDiv.style.left = '-9999px';
                measureDiv.style.top = '0';
                measureDiv.style.visibility = 'hidden';
                measureDiv.style.font = editorStyle?.font || '14px serif';
                measureDiv.style.width = measureWidth + 'px';
                measureDiv.style.paddingLeft = '0px';
                measureDiv.style.paddingRight = '0px';
                measureDiv.style.lineHeight = editorStyle?.lineHeight || '1.6';
                measureDiv.style.boxSizing = 'content-box';
                measureDiv.style.whiteSpace = 'normal';
                // BIZTONSÁG (2026-12-11): a mérendő HTML is tisztítva kerül a DOM-ba.
                measureDiv.innerHTML = sanitizeEditorHtml(html || text);

                // Hozzáadjuk a body-hoz, hogy a mérés pontos legyen
                document.body.appendChild(measureDiv);

                // ── 2. LÉPÉS: Karakterek span-be csomagolása (szín nélkül) ──
                // HIBA JAVÍTÁS (2026-10-12, "Hézagok megváltoznak színezéskor"):
                // KORÁBBAN: a karakterek pozícióját a text node-okon mértük (Range API),
                // utána csomagoltuk span-ekbe. De a span-ekbe csomagolás megváltoztatja
                // a hézagokat (kerning, &nbsp; vs sima szóköz, stb.), így a mért pozíciók
                // nem egyeztek a végső pozíciókkal.
                // MOSTANTÓL: először csomagoljuk a karaktereket span-ekbe (szín nélkül),
                // UTÁNA mérjük a span-ek pozícióját. Így a mérés a tényleges végső
                // pozíciókat tükrözi.
                // FONT: a szóközöket NEM cseréljük &nbsp;-re, hanem sima szóközként
                // hagyjuk — így a span-ekben lévő szóközök ugyanolyan szélesek, mint
                // a text node-okban lévők.
                const containerRect0 = measureDiv.getBoundingClientRect();
                if (containerRect0.height === 0) {
                    measureDiv.remove();
                    return;
                }

                // 2a. Text node-ok kigyűjtése
                const textNodeData: { node: Text; text: string }[] = [];
                const walker0 = document.createTreeWalker(measureDiv, NodeFilter.SHOW_TEXT);
                let tn: Node | null;
                while (tn = walker0.nextNode()) {
                    const t = tn.textContent || '';
                    if (t) textNodeData.push({ node: tn as Text, text: t });
                }

                // 2b. Karakterek span-ekbe csomagolása (fordított sorrendben)
                interface CharInfo {
                    span: HTMLSpanElement;
                    char: string;
                    isSpace: boolean;
                }
                const charInfos: CharInfo[] = [];

                for (let ni = textNodeData.length - 1; ni >= 0; ni--) {
                    const { node: textNode, text } = textNodeData[ni];
                    for (let i = text.length - 1; i >= 0; i--) {
                        const ch = text[i];
                        const isSpace = /\s/.test(ch);
                        const span = document.createElement('span');
                        span.style.display = 'inline';
                        span.textContent = ch; // sima szóköz, nem &nbsp;
                        try {
                            const range = document.createRange();
                            range.setStart(textNode, i);
                            range.setEnd(textNode, i + 1);
                            range.deleteContents();
                            range.insertNode(span);
                        } catch (e) { /* ignore */ }
                        charInfos.unshift({ span, char: ch, isSpace });
                    }
                }

                if (charInfos.length === 0) {
                    measureDiv.remove();
                    return;
                }

                // ── 3. LÉPÉS: Span-ek pozíciójának mérése ──
                // Most, hogy a karakterek már span-ekben vannak, mérjük a span-ek
                // pozícióját. Ez a tényleges végső pozíció, amit a felhasználó is lát.
                interface CharPos {
                    char: string;
                    xPercent: number;
                    yPercent: number;
                    lineTop: number;
                    lineBottom: number;
                    isSpace: boolean;
                    spanIdx: number;
                }
                const charPositions: CharPos[] = [];
                const containerRect = measureDiv.getBoundingClientRect();
                const containerTop = containerRect.top;
                const containerLeft = containerRect.left;
                const containerWidth = containerRect.width;
                const containerHeight = containerRect.height;

                charInfos.forEach((ci, idx) => {
                    const rect = ci.span.getBoundingClientRect();
                    if (rect.width === 0 && rect.height === 0) return;
                    const xPercent = (rect.left - containerLeft) / containerWidth;
                    const yPercent = (rect.top - containerTop) / containerHeight;
                    const lineTop = yPercent;
                    const lineBottom = (rect.bottom - containerTop) / containerHeight;
                    charPositions.push({
                        char: ci.char,
                        xPercent: Math.max(0, Math.min(1, xPercent)),
                        yPercent: Math.max(0, Math.min(1, yPercent)),
                        lineTop: Math.max(0, Math.min(1, lineTop)),
                        lineBottom: Math.max(0, Math.min(1, lineBottom)),
                        isSpace: ci.isSpace,
                        spanIdx: idx,
                    });
                });

                if (charPositions.length === 0) {
                    measureDiv.remove();
                    return;
                }

                // ── 4. LÉPÉS: Sorok azonosítása a yPercent alapján ──
                interface LineInfo {
                    lineTop: number;
                    lineBottom: number;
                    minX: number;
                    maxX: number;
                    chars: CharPos[];
                }
                const lines: LineInfo[] = [];
                let currentLine: LineInfo | null = null;
                const lineThreshold = 0.02;
                charPositions.forEach(cp => {
                    if (!currentLine || Math.abs(cp.lineTop - currentLine.lineTop) > lineThreshold) {
                        currentLine = {
                            lineTop: cp.lineTop,
                            lineBottom: cp.lineBottom,
                            minX: cp.xPercent,
                            maxX: cp.xPercent,
                            chars: [cp],
                        };
                        lines.push(currentLine);
                    } else {
                        currentLine.chars.push(cp);
                        currentLine.minX = Math.min(currentLine.minX, cp.xPercent);
                        currentLine.maxX = Math.max(currentLine.maxX, cp.xPercent);
                        currentLine.lineBottom = Math.max(currentLine.lineBottom, cp.lineBottom);
                    }
                });

                if (lines.length === 0) {
                    measureDiv.remove();
                    return;
                }
                const firstLineTop = lines[0].lineTop;
                const lastLineBottom = lines[lines.length - 1].lineBottom;
                const totalTextHeight = lastLineBottom - firstLineTop;
                if (totalTextHeight <= 0) {
                    measureDiv.remove();
                    return;
                }

                // ── 5. LÉPÉS: Színek kinyerése és alkalmazása a span-ekre ──
                // A színeket a span-ek pozíciója alapján számítjuk ki, majd
                // közvetlenül a span-ek style.color és style.backgroundColor
                // tulajdonságát állítjuk be. Mivel a span-ek már a helyükön
                // vannak, a színezés nem változtatja meg a pozíciójukat.
                const sampleAt = (xPercent: number, yPercent: number, isBackground: boolean): string | null => {
                    if (isBackground && !colorizeBackground) return null;
                    const x = Math.min(imgW - 1, Math.max(0, Math.floor(xPercent * imgW)));
                    const y = Math.min(imgH - 1, Math.max(0, Math.floor(yPercent * imgH)));
                    let r: number, g: number, b: number;
                    if (isBackground) {
                        let rs = 0, gs = 0, bs = 0, count = 0;
                        const radius = 2;
                        for (let dy = -radius; dy <= radius; dy++) {
                            for (let dx = -radius; dx <= radius; dx++) {
                                const px = Math.min(imgW - 1, Math.max(0, x + dx));
                                const py = Math.min(imgH - 1, Math.max(0, y + dy));
                                const idx = (py * imgW + px) * 4;
                                rs += data[idx]; gs += data[idx + 1]; bs += data[idx + 2];
                                count++;
                            }
                        }
                        r = rs / count;
                        g = gs / count;
                        b = bs / count;
                        const [mr, mg, mb] = applyBgColorMods(r, g, b);
                        return `rgb(${mr},${mg},${mb})`;
                    } else {
                        const idx = (y * imgW + x) * 4;
                        r = data[idx];
                        g = data[idx + 1];
                        b = data[idx + 2];
                        const [mr, mg, mb] = applyCharColorMods(r, g, b);
                        return `rgb(${mr},${mg},${mb})`;
                    }
                };

                const sampleColorByPosition = (xPercent: number, yPercent: number, isBackground: boolean): string | null => {
                    if (isBackground && !colorizeBackground) return null;
                    let xP = xPercent;
                    let yP = yPercent;
                    if (samplingMethod === 'grid') {
                        const charCount = charPositions.length;
                        const gridCols = Math.max(1, Math.ceil(Math.sqrt(charCount * (imgW / imgH))));
                        const gridRows = Math.max(1, Math.ceil(charCount / gridCols));
                        const cellW = 1 / gridCols;
                        const cellH = 1 / gridRows;
                        const col = Math.min(gridCols - 1, Math.floor(xP / cellW));
                        const row = Math.min(gridRows - 1, Math.floor(yP / cellH));
                        xP = (col + 0.5) * cellW;
                        yP = (row + 0.5) * cellH;
                    } else if (samplingMethod === 'flow') {
                        yP = yP + 0.4 * Math.sin(xP * Math.PI * 4);
                        yP = Math.max(0, Math.min(1, yP));
                    }
                    return sampleAt(xP, yP, isBackground);
                };

                // Színek alkalmazása a span-ekre (a pozíciójuk alapján)
                lines.forEach(line => {
                    const lineYPct = (line.lineTop - firstLineTop) / totalTextHeight;
                    const lineHeightPct = (line.lineBottom - line.lineTop) / totalTextHeight;
                    const lineMinX = line.minX;
                    const lineMaxX = line.maxX;
                    const lineWidth = lineMaxX - lineMinX;
                    line.chars.forEach(cp => {
                        const charXInLine = lineWidth > 0 ? (cp.xPercent - lineMinX) / lineWidth : 0.5;
                        const charYPct = lineYPct + lineHeightPct / 2;
                        const span = charInfos[cp.spanIdx].span;
                        // Ha backgroundOnly be van kapcsolva, CSAK a háttérszínt
                        // állítjuk be — a karakter eredeti színe megmarad.
                        if (!backgroundOnly) {
                            const color = sampleColorByPosition(charXInLine, charYPct, false) || 'rgb(0,0,0)';
                            span.style.color = color;
                        }
                        const bgColor = sampleColorByPosition(charXInLine, charYPct, true);
                        if (bgColor) {
                            span.style.backgroundColor = bgColor;
                        }
                    });
                });

                // ── 6. LÉPÉS: A színezett HTML kinyerése ──
                // BIZTONSÁG (2026-12-11): a végső, megjelenített HTML is tisztítva.
                const result = sanitizeEditorHtml(measureDiv.innerHTML);
                measureDiv.remove();
                setColorizedHtml(result);
            } catch (e) {
                console.error('Preview hiba:', e);
            }
        };
        img.src = image;
    }, [text, html, editorStyle, image, colorIntensity, contrast, saturation, invertColors,
        colorizeBackground, backgroundIntensity, backgroundOnly, samplingMethod]);

    if (!text) return null;

    // ── A színezett HTML megjelenítése a szerkesztő stílusával ──
    // A zoom-ot a külső div transform: scale() kezeli, itt csak a formátumot adjuk meg.
    // A konténer div MINDIG létezik (még ha nincs is színezett HTML), hogy a
    // containerRef.current elérhető legyen a useEffect számára.
    // A belső div (amely a colorizedHtml-t tartalmazza) szintén megkapja a
    // szerkesztő stílusát, hogy a szöveg tördelése megegyezzen a szerkesztővel.
    return (
        <div
            ref={containerRef}
            className="text-xs"
            style={{
                font: editorStyle?.font || '14px serif',
                // ── HIBA JAVÍTÁS (2026-10-12, "Preview tördelése nem egyezik") ──
                // editorStyle.width már a BELSŐ szélesség (szerkesztő szélessége
                // minusz padding). NEM szabad padding-ot hozzáadni, mert a
                // boxSizing: border-box miatt a padding levonódik a width-ből,
                // és a tényleges szélesség = width - paddingLeft - paddingRight,
                // ami sokkal kisebb lesz, mint a szerkesztő belső szélessége.
                // Ez volt a fő oka, hogy a preview sorai rövidebbek voltak!
                width: (editorStyle?.width || 400) + 'px',
                paddingLeft: '0px',
                paddingRight: '0px',
                lineHeight: editorStyle?.lineHeight || '1.6',
                boxSizing: 'content-box',
                whiteSpace: 'normal',
                wordWrap: 'break-word',
                overflowWrap: 'break-word',
            }}
        >
            {colorizedHtml ? (
                <div
                    style={{
                        font: 'inherit',
                        width: '100%',
                        lineHeight: 'inherit',
                        whiteSpace: 'normal',
                        wordWrap: 'break-word',
                        overflowWrap: 'break-word',
                    }}
                    dangerouslySetInnerHTML={{ __html: colorizedHtml }}
                />
            ) : (
                <div className="text-zinc-400">Színezett preview betöltése...</div>
            )}
        </div>
    );
};
