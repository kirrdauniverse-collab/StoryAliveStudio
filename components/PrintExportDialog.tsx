import { TOOLTIPS } from './tooltips';
import React, { useState } from 'react';
import { t as translate } from '../services/i18n';
import { Project, BookConfiguration } from '../types';
import { generateBookPDF, PrintExportOptions } from '../services/mediaExport';
import { generateEPUB, generateFB2, generateEbookHTML, generateEbookTXT, generateEbookMarkdown, LANGUAGES } from '../services/ebookExport';
import { generateAppleBooksEPUB } from '../services/appleBooksExport';
import { AlertTriangle } from './Icons';
import { X, Loader2 } from './Icons';

interface PrintExportDialogProps {
    project: Project;
    config: BookConfiguration;
    onClose: () => void;
}

const EXPORT_TYPES: { id: PrintExportOptions['exportType']; label: string; desc: string }[] = [
    { id: 'print', label: 'Nyomdai', desc: 'Kifutóval (bleed), színterek és DPI beállításokkal' },
    { id: 'ebook', label: 'E-BOOK', desc: 'Képernyőre optimalizált, kifutó nélküli PDF' },
    { id: 'simple', label: 'Egyszerű PDF', desc: 'Gyors, tömör PDF megosztásra' }
];

const COLOR_MODES: { id: PrintExportOptions['colorMode']; label: string; desc: string }[] = [
    { id: 'rgb', label: 'RGB', desc: 'Képernyőre / digitális terjesztés' },
    { id: 'cmyk', label: 'CMYK', desc: 'Nyomdai színbontás — a papír/kifutó valódi CMYK, a képek RGB-ben (a nyomda RIP-je konvertál)' }
];

const DPIS = [150, 300, 600];

type EbookFormat = 'pdf' | 'epub' | 'fb2' | 'apple' | 'html' | 'txt' | 'md';

const EBOOK_FORMATS: { id: EbookFormat; label: string; desc: string }[] = [
    { id: 'pdf', label: 'E-BOOK PDF', desc: 'Képernyőre optimalizált PDF, kifutó nélkül' },
    { id: 'epub', label: 'EPUB', desc: 'Szabványos e-könyv (Kindle, Tolino, olvasók)' },
    { id: 'apple', label: 'APPLE BOOKS', desc: 'Fixált oldalképes EPUB3 Apple eszközökre — képernyőbarát margókkal (nyomdai tükörmargó és hézagok nélkül)' },
    { id: 'fb2', label: 'FB2', desc: 'FictionBook XML — FBReader, CoolReader, Calibre (Apple Books NEM támogatja)' },
    { id: 'html', label: 'HTML', desc: 'Formázott önálló weblap, bárhol megnyitható' },
    { id: 'txt', label: 'TXT', desc: 'Egyszerű szöveg — maximális kompatibilitás' },
    { id: 'md', label: 'MD', desc: 'Markdown — íróknek, verziókövetéshez, publikáló platformokhoz' }
];

export const PrintExportDialog: React.FC<PrintExportDialogProps> = ({ project, config, onClose }) => {
    const [exportType, setExportType] = useState<PrintExportOptions['exportType']>('print');
    const [colorMode, setColorMode] = useState<PrintExportOptions['colorMode']>('cmyk');
    const [dpi, setDpi] = useState(300);
    // H5 (2026-11-08): tartalomjegyzék-opció a mentésekhez — PDF útnál
    // alapból BE, e-könyv útnál alapból KI (a felhasználó kérése).
    const [tocPdf, setTocPdf] = useState(true);
    const [tocEbook, setTocEbook] = useState(false);
    const [includeCoverFront, setIncludeCoverFront] = useState(true);
    const [includeCoverBack, setIncludeCoverBack] = useState(false);
    const [backCoverPosition, setBackCoverPosition] = useState<'afterFront' | 'atEnd'>('atEnd');
    const [ebookFormat, setEbookFormat] = useState<EbookFormat>('epub');
    const [ebookTitle, setEbookTitle] = useState(config.coverTitle || project.title || '');
    const [ebookAuthor, setEbookAuthor] = useState(config.coverAuthor || project.author || '');
    const [ebookLang, setEbookLang] = useState('hu');
    const [ebookCover, setEbookCover] = useState(true);
    // M14: PDF-képtömörítés — null = automatikus (nyomdai úton PNG, képernyő/
    // könyv úton JPEG); a felhasználó explicit választhat a dialógusban.
    const [imageFormat, setImageFormat] = useState<'png' | 'jpeg' | null>(null);
    const [jpegQuality, setJpegQuality] = useState(0.85);
    const [generating, setGenerating] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [progress, setProgress] = useState(0);

    const isEbookFile = exportType === 'ebook' && ebookFormat !== 'pdf';
    // M14: érvényes képformátum — a felhasználó választása, vagy útvonal szerinti alap
    const effectiveImageFormat: 'png' | 'jpeg' = imageFormat || (exportType === 'print' ? 'png' : 'jpeg');

    const handleGenerate = async () => {
        setGenerating(true);
        setProgress(0);
        setError(null);
        try {
            let filename: string;
            if (isEbookFile) {
                // E6/M15: a borító-opciók (hátlap + pozíció) mostantól az
                // e-könyv útnak is átadják — korábban CSAK a PDF-út kapta,
                // ezért nem került be a hátsó borító hiába volt bepipálva.
                const ebookOpts = { title: ebookTitle, author: ebookAuthor, lang: ebookLang, includeCover: ebookCover, includeToc: tocEbook, includeCoverBack, backCoverPosition };
                filename = ebookFormat === 'apple' ? await generateAppleBooksEPUB(project, ebookOpts, (p) => setProgress(p))
                    : ebookFormat === 'epub' ? await generateEPUB(project, ebookOpts, (p) => setProgress(p))
                    : ebookFormat === 'fb2' ? await generateFB2(project, ebookOpts)
                    : ebookFormat === 'html' ? await generateEbookHTML(project, ebookOpts)
                    : ebookFormat === 'md' ? await generateEbookMarkdown(project, ebookOpts)
                    : await generateEbookTXT(project, ebookOpts);
            } else {
                const opts: PrintExportOptions = {
                    exportType,
                    colorMode,
                    dpi,
                    hyphenation: false, // Mindig false — a szerkesztő végzi
                    includeCoverFront,
                    includeCoverBack,
                    backCoverPosition,
                    includeToc: tocPdf, // H5: PDF-nél alapból aktív
                    // M14: képtömörítés — a szöveg ugyanúgy törik, csak a
                    // becsomagolt oldalak képminősége/mérete változik
                    imageFormat: effectiveImageFormat,
                    jpegQuality,
                    onProgress: (done, total) => setProgress(Math.round((done / total) * 100)),
                };
                filename = await generateBookPDF(project, opts);
            }
            onClose();
            if (typeof window !== 'undefined' && window.alert) window.alert(`${translate('toast.saved')}: ${filename}`);
        } catch (e: any) {
            console.error(e);
            setError(e?.message || translate('toast.error'));
        } finally {
            setGenerating(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
            <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl max-w-lg w-full p-6 space-y-5 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
                {!project.isProofread && (
                    <div className="flex items-start gap-2 text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-lg p-3">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>Figyelem: a tartalom nincs leformázva (isProofread). A mentés az aktuális szerkesztői beállításokkal készül — a pontos belívhez előbb formázd a szöveget.</span>
                    </div>
                )}
                <div className="flex items-center justify-between">
                    <h3 className="text-xl font-bold dark:text-white">{translate('print.title')}</h3>
                    <button onClick={onClose} className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg" title={translate('common.close')}>
                        <X className="w-5 h-5 dark:text-white" />
                    </button>
                </div>

                {/* Export type */}
                <div>
                    <h4 className="text-xs font-black text-zinc-400 uppercase tracking-widest mb-2">{translate('print.destination')}</h4>
                    <div className="flex flex-col gap-2">
                        {EXPORT_TYPES.map(t => (
                            <label key={t.id} className={`flex items-start gap-3 p-3 rounded-xl border-2 cursor-pointer transition-all ${exportType === t.id ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/30' : 'border-zinc-200 dark:border-zinc-700 hover:border-zinc-300'}`}>
                                <input type="radio" name="exportType" checked={exportType === t.id} onChange={() => setExportType(t.id)} className="mt-0.5 w-4 h-4 text-indigo-600 focus:ring-indigo-500" />
                                <div>
                                    <div className={`font-bold text-sm ${exportType === t.id ? 'text-indigo-600 dark:text-indigo-300' : 'dark:text-white'}`}>{t.label}</div>
                                    <div className="text-[10px] text-zinc-400 leading-tight">{t.desc}</div>
                                </div>
                            </label>
                        ))}
                    </div>
                </div>

                {/* E-Könyv formátum (ha E-BOOK kimenet van kiválasztva) */}
                {exportType === 'ebook' && (
                    <div>
                        <h4 className="text-xs font-black text-zinc-400 uppercase tracking-widest mb-2">E-Könyv Formátum</h4>
                        <div className="grid grid-cols-2 gap-2">
                            {EBOOK_FORMATS.map(f => (
                                <label key={f.id} className={`flex items-start gap-2 p-2.5 rounded-xl border-2 cursor-pointer transition-all ${ebookFormat === f.id ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/30' : 'border-zinc-200 dark:border-zinc-700 hover:border-zinc-300'}`}>
                                    <input type="radio" name="ebookFormat" checked={ebookFormat === f.id} onChange={() => setEbookFormat(f.id)} className="mt-0.5 w-4 h-4 text-indigo-600 focus:ring-indigo-500" />
                                    <div>
                                        <div className={`font-bold text-sm ${ebookFormat === f.id ? 'text-indigo-600 dark:text-indigo-300' : 'dark:text-white'}`}>{f.label}</div>
                                        <div className="text-[10px] text-zinc-400 leading-tight">{f.desc}</div>
                                    </div>
                                </label>
                            ))}
                        </div>
                    </div>
                )}

                {/* FB2 olvasó-tipp (E2): a felhasználó nem tudta, mivel nyitható meg */}
                {isEbookFile && ebookFormat === 'fb2' && (
                    <div className="flex items-start gap-2 text-xs text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-900/20 border border-sky-200 dark:border-sky-800 rounded-lg p-3">
                        <span className="shrink-0">💡</span>
                        <span>Az FB2 szabványos FictionBook XML — az <b>Apple Books NEM támogatja</b>. Megnyitásához használj FBReader-t, CoolReader-t vagy KyBook-ot (iOS), illetve AlReader-t (Windows/Android).</span>
                    </div>
                )}

                {/* Apple Books tipp (E4) */}
                {isEbookFile && ebookFormat === 'apple' && (
                    <div className="flex items-start gap-2 text-xs text-zinc-600 dark:text-zinc-300 bg-zinc-100 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700 rounded-lg p-3">
                        <span className="shrink-0">🍎</span>
                        <span>iPhone/iPad: <b>Fájlok → Megosztás → Apple Books</b>. Mac: dupla kattintás a fájlra, vagy <b>Books → Fájl → Importálás</b>. (Az .ibooks formátumot az Apple 2020-ban megszüntette — az Apple Books ma szabvány EPUB 3-at használ.)</span>
                    </div>
                )}

                {/* E-Könyv metaadatok */}
                {exportType === 'ebook' && (
                    <div className="space-y-3">
                        <h4 className="text-xs font-black text-zinc-400 uppercase tracking-widest mb-2">Metaadatok</h4>
                        <div>
                            <label className="text-xs font-bold text-zinc-500 dark:text-zinc-400 block mb-1">Cím</label>
                            <input type="text" value={ebookTitle} onChange={e => setEbookTitle(e.target.value)} className="w-full p-2 border rounded-lg dark:bg-slate-800 dark:text-white dark:border-slate-700" />
                        </div>
                        <div>
                            <label className="text-xs font-bold text-zinc-500 dark:text-zinc-400 block mb-1">{translate('wizard.author')}</label>
                            <input type="text" value={ebookAuthor} onChange={e => setEbookAuthor(e.target.value)} className="w-full p-2 border rounded-lg dark:bg-slate-800 dark:text-white dark:border-slate-700" />
                        </div>
                        <div className="flex gap-3">
                            <div className="flex-1">
                                <label className="text-xs font-bold text-zinc-500 dark:text-zinc-400 block mb-1">Nyelv</label>
                                <select value={ebookLang} onChange={e => setEbookLang(e.target.value)} className="w-full p-2 border rounded-lg dark:bg-slate-800 dark:text-white dark:border-slate-700">
                                    {LANGUAGES.map(l => <option key={l.code} value={l.code}>{l.name}</option>)}
                                </select>
                            </div>
                            <label className="flex-1 flex items-end gap-2 cursor-pointer pb-2">
                                <input type="checkbox" checked={ebookCover} onChange={(e) => setEbookCover(e.target.checked)} className="w-5 h-5 text-indigo-600 rounded focus:ring-indigo-500" />
                                <div>
                                    <div className="font-bold text-sm dark:text-white">Borító</div>
                                    <div className="text-[10px] text-zinc-400">Előlap a könyv elején</div>
                                </div>
                            </label>
                        </div>
                    </div>
                )}

                {/* Color mode */}
                {!isEbookFile && (
                <div>
                    <h4 className="text-xs font-black text-zinc-400 uppercase tracking-widest mb-2">{translate('print.color')}</h4>
                    <div className="flex gap-2">
                        {COLOR_MODES.map(c => (
                            <label key={c.id} className={`flex-1 p-3 rounded-xl border-2 cursor-pointer transition-all ${colorMode === c.id ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/30' : 'border-zinc-200 dark:border-zinc-700 hover:border-zinc-300'}`}>
                                <input type="radio" name="colorMode" checked={colorMode === c.id} onChange={() => setColorMode(c.id)} className="hidden" />
                                <div className={`font-bold text-sm ${colorMode === c.id ? 'text-indigo-600 dark:text-indigo-300' : 'dark:text-white'}`}>{c.label}</div>
                                <div className="text-[10px] text-zinc-400 leading-tight">{c.desc}</div>
                            </label>
                        ))}
                    </div>
                </div>
                )}

                {/* DPI */}
                {!isEbookFile && (
                <div>
                    <h4 className="text-xs font-black text-zinc-400 uppercase tracking-widest mb-2">Felbontás (DPI)</h4>
                    <div className="flex gap-2">
                        {DPIS.map(d => (
                            <button key={d} onClick={() => setDpi(d)} className={`flex-1 py-2.5 rounded-xl border-2 font-bold transition-all ${dpi === d ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-300' : 'border-zinc-200 dark:border-zinc-700 dark:text-white hover:border-zinc-300'}`}>
                                {d}
                            </button>
                        ))}
                    </div>
                    <p className="mt-1.5 text-[10px] text-zinc-400 leading-snug">{translate('print.dpi.hint')}</p>
                    {/* 3. kör: a kifutók NEM itt állíthatók — a szerkesztő
                        Margók beállításaiból jönnek (belív és borító külön). */}
                    {exportType === 'print' && (
                        <p className="mt-1 text-[10px] font-semibold text-indigo-500 dark:text-indigo-300 leading-snug">
                            {translate('print.bleedInterior')} {config.bleedMm ?? 0} mm
                            {' · '}
                            {translate('print.bleedCover')} {config.coverBleedMm ?? config.bleedMm ?? 0} mm
                        </p>
                    )}
                </div>
                )}

                {/* M14: Képformátum (PDF-méret) — a szövegtördelésre nincs hatással */}
                {!isEbookFile && (
                <div>
                    <h4 className="text-xs font-black text-zinc-400 uppercase tracking-widest mb-2">{translate('print.compression')}</h4>
                    <div className="flex gap-2">
                        <label className={`flex-1 p-3 rounded-xl border-2 cursor-pointer transition-all ${effectiveImageFormat === 'png' ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/30' : 'border-zinc-200 dark:border-slate-700 hover:border-zinc-300'}`}>
                            <input type="radio" name="imageFormat" checked={effectiveImageFormat === 'png'} onChange={() => setImageFormat('png')} className="hidden" />
                            <div className="font-bold text-sm text-indigo-600 dark:text-indigo-300">{translate('print.compression.png')}</div>
                            <div className="text-[10px] text-zinc-400 leading-tight">{translate('print.compression.png.desc')}</div>
                        </label>
                        <label className={`flex-1 p-3 rounded-xl border-2 cursor-pointer transition-all ${effectiveImageFormat === 'jpeg' ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/30' : 'border-zinc-200 dark:border-slate-700 hover:border-zinc-300'}`}>
                            <input type="radio" name="imageFormat" checked={effectiveImageFormat === 'jpeg'} onChange={() => setImageFormat('jpeg')} className="hidden" />
                            <div className="font-bold text-sm text-indigo-600 dark:text-indigo-300">{translate('print.compression.jpeg')}</div>
                            <div className="text-[10px] text-zinc-400 leading-tight">{translate('print.compression.jpeg.desc')}</div>
                        </label>
                    </div>
                    {effectiveImageFormat === 'jpeg' && (
                        <div className="mt-2 px-1">
                            <label className="text-[10px] font-bold text-zinc-500 dark:text-zinc-400 flex justify-between mb-1">
                                <span>{translate('print.compression.quality')}</span>
                                <span>{Math.round(jpegQuality * 100)}%</span>
                            </label>
                            <input type="range" min="0.5" max="0.95" step="0.05" value={jpegQuality}
                                onChange={(e) => setJpegQuality(parseFloat(e.target.value))}
                                className="w-full accent-indigo-600" />
                        </div>
                    )}
                </div>
                )}

                {/* Opciók — borítók + tartalomjegyzék (H5: PDF-nél alapból BE, e-könyvnél KI) */}
                <div className="flex flex-col gap-3 pt-2 border-t dark:border-slate-700">

                    {/* Tartalomjegyzék (H5) — az aktuális mentési útnak megfelelő állapot */}
                    {(() => {
                        const isPdfPath = !(exportType === 'ebook' && ebookFormat !== 'pdf');
                        const checked = isPdfPath ? tocPdf : tocEbook;
                        const setChecked = isPdfPath ? setTocPdf : setTocEbook;
                        return (
                            <label className="flex items-center justify-between cursor-pointer">
                                <div>
                                    <div className="font-bold text-sm dark:text-white">Tartalomjegyzék beillesztése</div>
                                    <div className="text-[10px] text-zinc-400">
                                        {isPdfPath
                                            ? 'Fejezetek + oldalszámok egy külön oldalon a belív elején'
                                            : ebookFormat === 'apple'
                                                ? 'Fejezetlista-oldal a fixált lapok elé (a Books TOC-menüje ettől függetlenül mindig megvan)'
                                                : 'Fejezetlista a könyv elején'}
                                    </div>
                                </div>
                                <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} className="w-5 h-5 text-indigo-600 rounded focus:ring-indigo-500" />
                            </label>
                        );
                    })()}
                    {/* Előlap borító */}
                    <label className="flex items-center justify-between cursor-pointer">
                        <div>
                            <div className="font-bold text-sm dark:text-white">Előlap borító beillesztése</div>
                            <div className="text-[10px] text-zinc-400">A borító előlapja a belív elé</div>
                        </div>
                        <input type="checkbox" checked={includeCoverFront} onChange={(e) => setIncludeCoverFront(e.target.checked)} className="w-5 h-5 text-indigo-600 rounded focus:ring-indigo-500" />
                    </label>

                    {/* Hátlap borító — E6/M15: PDF-nél ÉS e-könyvnél is működik */}
                    <label className="flex items-center justify-between cursor-pointer">
                        <div>
                            <div className="font-bold text-sm dark:text-white">Hátlap borító beillesztése</div>
                            <div className="text-[10px] text-zinc-400">A borító hátlapja (égetett blurb-szöveggel) — PDF-nél és e-könyvnél is</div>
                        </div>
                        <input type="checkbox" checked={includeCoverBack} onChange={(e) => setIncludeCoverBack(e.target.checked)} className="w-5 h-5 text-indigo-600 rounded focus:ring-indigo-500" />
                    </label>

                    {/* Hátlap pozíció — csak ha a hátlap be van pipálva */}
                    {includeCoverBack && (
                        <div className="ml-4 pl-2 border-l-2 border-indigo-300 dark:border-indigo-700">
                            <div className="text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-2">Hátlap pozíciója:</div>
                            <div className="flex gap-2">
                                <label className={`flex-1 p-2 rounded-lg border-2 cursor-pointer transition-all ${backCoverPosition === 'afterFront' ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/30' : 'border-zinc-200 dark:border-zinc-700 hover:border-zinc-300'}`}>
                                    <input
                                        type="radio"
                                        name="backCoverPosition"
                                        checked={backCoverPosition === 'afterFront'}
                                        onChange={() => setBackCoverPosition('afterFront')}
                                        className="hidden"
                                    />
                                    <div className={`text-xs font-bold text-center ${backCoverPosition === 'afterFront' ? 'text-indigo-600 dark:text-indigo-300' : 'dark:text-white'}`}>
                                        📖 Fedél után
                                    </div>
                                    <div className="text-[10px] text-zinc-400 text-center mt-1">Az előlap után</div>
                                </label>
                                <label className={`flex-1 p-2 rounded-lg border-2 cursor-pointer transition-all ${backCoverPosition === 'atEnd' ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/30' : 'border-zinc-200 dark:border-zinc-700 hover:border-zinc-300'}`}>
                                    <input
                                        type="radio"
                                        name="backCoverPosition"
                                        checked={backCoverPosition === 'atEnd'}
                                        onChange={() => setBackCoverPosition('atEnd')}
                                        className="hidden"
                                    />
                                    <div className={`text-xs font-bold text-center ${backCoverPosition === 'atEnd' ? 'text-indigo-600 dark:text-indigo-300' : 'dark:text-white'}`}>
                                        📕 Szöveg végére
                                    </div>
                                    <div className="text-[10px] text-zinc-400 text-center mt-1">A könyv végére</div>
                                </label>
                            </div>
                        </div>
                    )}
                </div>

                {error && (
                    <div className="text-sm text-red-500 bg-red-50 dark:bg-red-900/20 rounded-lg p-3">{error}</div>
                )}

                {generating && (
                    <div className="space-y-2">
                        <div className="w-full h-2 bg-zinc-200 dark:bg-zinc-700 rounded-full overflow-hidden">
                            <div className="h-full bg-indigo-600 rounded-full transition-all duration-200" style={{ width: `${progress}%` }} />
                        </div>
                        <div className="text-xs text-zinc-400 text-center font-bold">{progress}% kész</div>
                    </div>
                )}

                <button
                    onClick={handleGenerate}
                    disabled={generating}
                    className={`w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold flex items-center justify-center gap-2 transition-colors ${generating ? 'opacity-50 cursor-not-allowed' : ''}`}
                >
                    {generating ? <><Loader2 className="w-5 h-5 animate-spin" /> {translate('common.processing')}</> : (exportType === 'ebook' && ebookFormat !== 'pdf' ? `${ebookFormat === 'apple' ? 'APPLE BOOKS' : ebookFormat.toUpperCase()} Generálása` : 'PDF Generálása')}
                </button>
            </div>
        </div>
    );
};
