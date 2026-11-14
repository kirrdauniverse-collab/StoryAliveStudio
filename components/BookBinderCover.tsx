import React, { useState, useRef } from 'react';
import { t as translate } from '../services/i18n';
import { CounterInput } from './CounterInput';
import { Project, BookConfiguration } from '../types';
import { Loader2, Wand2, Upload, FileText, Type } from './Icons';
import { ModelManager } from './ModelManager';
import { generateBlurb, generateIllustration, generateImagePrompt } from '../services/geminiService';
import { generatePrintCoverBMP, generateCoverExport } from '../services/mediaExport';
import { DraggableText } from './DraggableText';
import { IsbnBarcode, BarcodePosition } from './IsbnBarcode';
import { stripHtml } from '../services/geminiService';
import { SIZES } from './BookBinderConstants';
import { TOOLTIPS } from './tooltips';

interface BookBinderCoverProps {
    project: Project;
    config: BookConfiguration;
    setConfig: React.Dispatch<React.SetStateAction<BookConfiguration>>;
    showToast: (msg: string, type: 'success' | 'error') => void;
    selectedText: string | null;
    setSelectedText: (id: string | null) => void;
    providerSettings: any;
    setProviderSettings: (s: any) => void;
}

export const BookBinderCover: React.FC<BookBinderCoverProps> = ({ project, config, setConfig, showToast, selectedText, setSelectedText, providerSettings, setProviderSettings }) => {
    const [selectedCoverSide, setSelectedCoverSide] = useState<'front' | 'back' | 'unfolded'>('front');
    const [frontCoverPrompt, setFrontCoverPrompt] = useState('');
    const [backCoverPrompt, setBackCoverPrompt] = useState('');
    const [loadingState, setLoadingState] = useState({ front: false, back: false, blurb: false, prompt: false });
    const [selectedModel, setSelectedModel] = useState(providerSettings?.imageModel || 'imagen-3.0-generate-002');
    const [bmpDpi, setBmpDpi] = useState(300);

    // ─── ISBN VONALKÓD STATE ──────────────────────────────────────────
    // M18 (2026-11-14): eddig lokális useState — mentéskor/reloadnál
    // ELVESZETT, és az exportok nem érhették el. Most a configba
    // (bookSettings) íródik, így perzisztál és az e-könyv/nyomdai
    // export is rá tudja égetni a borítóra.
    const [isbnInput, setIsbnInput] = useState(config.isbn || '');
    const [showBarcodeOn, setShowBarcodeOn] = useState<'back' | 'front' | 'both' | 'none'>(config.showBarcodeOn || 'none');
    const [barcodePositionBack, setBarcodePositionBack] = useState<BarcodePosition>(config.barcodePositionBack || { x: 20, y: 280 });
    const [barcodePositionFront, setBarcodePositionFront] = useState<BarcodePosition>(config.barcodePositionFront || { x: 20, y: 280 });
    const [barcodeScale, setBarcodeScale] = useState(config.barcodeScale || 1);
    const [showIsbnModal, setShowIsbnModal] = useState(false);

    // M18: minden vonalkód-módosítás AZONNAL a configba is íródik
    // (mentéskor a bookSettings-be kerül — az export innen olvassa).
    const persistIsbn = (isbn: string) => { setIsbnInput(isbn); setConfig(p => ({ ...p, isbn })); };
    const persistShowBarcodeOn = (v: 'back' | 'front' | 'both' | 'none') => { setShowBarcodeOn(v); setConfig(p => ({ ...p, showBarcodeOn: v })); };
    const persistBarcodePosBack = (pos: BarcodePosition) => { setBarcodePositionBack(pos); setConfig(p => ({ ...p, barcodePositionBack: pos })); };
    const persistBarcodePosFront = (pos: BarcodePosition) => { setBarcodePositionFront(pos); setConfig(p => ({ ...p, barcodePositionFront: pos })); };
    const persistBarcodeScale = (s: number) => { setBarcodeScale(s); setConfig(p => ({ ...p, barcodeScale: s })); };
    
    const frontContainerRef = useRef<HTMLDivElement>(null);
    const backContainerRef = useRef<HTMLDivElement>(null);

    const handleAutoPrompt = async () => {
        setLoadingState(s => ({ ...s, prompt: true }));
        try {
            const context = project.content?.substring(0, 1000) || config.coverTitle;
            const style = "Professional book cover art, high resolution, catchy, thematic";
            const prompt = await generateImagePrompt(context, style, selectedCoverSide === 'front' ? "Front cover composition" : "Back cover background", "", "");
            
            if (selectedCoverSide === 'front') setFrontCoverPrompt(prompt);
            else setBackCoverPrompt(prompt);
            
            showToast(translate('bookbinder.cover.promptGenerated'), "success");
        } catch (e) {
            showToast(translate('bookbinder.cover.promptGenerationFailed'), "error");
        } finally {
            setLoadingState(s => ({ ...s, prompt: false }));
        }
    };

    return (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-10">
            <div className="space-y-6">
                <div className="flex gap-4">
                    <button onClick={() => setSelectedCoverSide('front')} title={TOOLTIPS.bookbinder.coverFront} className={`flex-1 py-2 rounded-lg font-bold border-2 ${selectedCoverSide === 'front' ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-900/30 dark:text-white' : 'border-transparent bg-white dark:bg-slate-800 dark:text-slate-400'}`}>{translate('bookbinder.cover.front')}</button>
                    <button onClick={() => setSelectedCoverSide('back')} title={TOOLTIPS.bookbinder.coverBack} className={`flex-1 py-2 rounded-lg font-bold border-2 ${selectedCoverSide === 'back' ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-900/30 dark:text-white' : 'border-transparent bg-white dark:bg-slate-800 dark:text-slate-400'}`}>{translate('bookbinder.cover.back')}</button>
                    <button onClick={() => setSelectedCoverSide('unfolded')} title={TOOLTIPS.bookbinder.coverUnfolded} className={`flex-1 py-2 rounded-lg font-bold border-2 ${selectedCoverSide === 'unfolded' ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-900/30 dark:text-white' : 'border-transparent bg-white dark:bg-slate-800 dark:text-slate-400'}`}>{translate('bookbinder.cover.unfolded')}</button>
                </div>
                <div className="bg-white dark:bg-slate-800 p-6 rounded-2xl shadow-sm border dark:border-slate-700 space-y-4">
                    <h3 className="font-bold text-lg dark:text-white">{translate('bookbinder.cover.texts')}</h3>
                    {selectedCoverSide === 'front' ? (
                        <div className="space-y-3">
                            <div><label className="text-xs font-black uppercase text-slate-400">{translate('bookbinder.cover.bookTitle')}</label><input type="text" value={config.coverTitle} onChange={e => setConfig(p => ({ ...p, coverTitle: e.target.value }))} className="w-full p-3 border rounded-xl dark:bg-slate-900 dark:text-white dark:border-slate-700 font-bold" /></div>
                            <div><label className="text-xs font-black uppercase text-slate-400">{translate('bookbinder.cover.author')}</label><input type="text" value={config.coverAuthor} onChange={e => setConfig(p => ({ ...p, coverAuthor: e.target.value }))} className="w-full p-3 border rounded-xl dark:bg-slate-900 dark:text-white dark:border-slate-700" /></div>
                        </div>
                    ) : selectedCoverSide === 'back' ? (
                        <div className="space-y-3">
                            <div className="flex justify-between items-center">
                                <label className="text-xs font-black uppercase text-slate-400">{translate('bookbinder.cover.backBlurb')}</label>
                                <button onClick={async () => { 
                                    if (!project.content) return; 
                                    setLoadingState(s => ({ ...s, blurb: true })); 
                                    try { 
                                        const b = await generateBlurb(project.content); 
                                        setConfig(p => ({ ...p, coverBlurb: b })); 
                                        showToast(translate('bookbinder.cover.blurbGenerated'), "success"); 
                                    } catch(e) { 
                                        showToast(translate('bookbinder.cover.blurbGenerationFailed'), "error"); 
                                    } finally { 
                                        setLoadingState(s => ({ ...s, blurb: false })); 
                                    } 
                                }} disabled={loadingState.blurb} className="text-[10px] font-black uppercase text-indigo-600 hover:text-indigo-700 flex items-center gap-1">
                                    {loadingState.blurb ? <Loader2 className="w-3 h-3 animate-spin" /> : <Wand2 className="w-3 h-3" />} {translate('bookbinder.cover.image.generate')}
                                </button>
                            </div>
                            <textarea value={config.coverBlurb} onChange={e => setConfig(p => ({ ...p, coverBlurb: e.target.value }))} className="w-full h-40 p-3 border rounded-xl dark:bg-slate-900 dark:text-white dark:border-slate-700 text-sm leading-relaxed" />
                        </div>
                    ) : selectedCoverSide === 'unfolded' ? (
                        <div className="space-y-3">
                            <p className="text-sm text-slate-500 dark:text-slate-400">{translate('bookbinder.cover.unfolded.desc')}</p>
                                <div><label className="text-xs font-black uppercase text-slate-400">{translate('bookbinder.cover.spineColor')}</label><input type="color" value={config.spineColor || '#334155'} onChange={e => setConfig(p => ({ ...p, spineColor: e.target.value }))} className="w-full h-10 p-1 border rounded-xl dark:bg-slate-900 dark:border-slate-700 cursor-pointer" /></div>
                                <div>
                                    <label className="text-xs font-black uppercase text-slate-400">{translate('bookbinder.cover.spineText')}</label>
                                    <div className="flex gap-2">
                                        <input type="text" value={config.spineText || project.title} onChange={e => setConfig(p => ({ ...p, spineText: e.target.value }))} className="flex-1 p-3 border rounded-xl dark:bg-slate-900 dark:text-white dark:border-slate-700" />
                                        <button onClick={() => setSelectedText('spine')} className="px-4 bg-slate-100 dark:bg-slate-700 rounded-xl hover:bg-indigo-50 dark:hover:bg-slate-600 transition-colors">
                                            <Type className="w-5 h-5 text-indigo-600" />
                                        </button>
                                    </div>
                                </div>
                        </div>
                    ) : null}

                    <div className="flex justify-between items-center pt-4">
                        <h3 className="font-bold text-lg dark:text-white">{translate('bookbinder.cover.imageGeneration')}</h3>
                        <button onClick={handleAutoPrompt} title={TOOLTIPS.bookbinder.coverAutoPrompt || TOOLTIPS.ai.generateImagePrompt} disabled={loadingState.prompt} className="text-[10px] font-black uppercase text-indigo-600 hover:text-indigo-700 flex items-center gap-1">
                            {loadingState.prompt ? <Loader2 className="w-3 h-3 animate-spin" /> : <Wand2 className="w-3 h-3" />} {translate('bookbinder.cover.promptGeneration')}
                        </button>
                    </div>
                    <textarea value={selectedCoverSide === 'front' ? frontCoverPrompt : backCoverPrompt} onChange={e => selectedCoverSide === 'front' ? setFrontCoverPrompt(e.target.value) : setBackCoverPrompt(e.target.value)} className="w-full h-24 p-4 border rounded-xl dark:bg-slate-900 dark:text-white dark:border-slate-700 text-sm" placeholder={translate('bookbinder.cover.promptPlaceholder')} />
                    <div className="flex flex-wrap items-center gap-2 mb-3">
                        <ModelManager
                            selectedModelId={selectedModel}
                            onSelect={(m) => setSelectedModel(m.id)}
                            providerSettings={providerSettings}
                            setProviderSettings={setProviderSettings}
                            size="sm"
                            taskType="image"
                        />
                        <div className="flex items-center gap-3 ml-auto">
                            <div className="flex items-center gap-1">
                                <label className="text-[9px] font-bold text-zinc-500 uppercase">{translate('bookbinder.cover.creativity')}</label>
                                <input type="range" min="0" max="100" value={providerSettings?.imageCreativity ?? 70}
                                    onChange={e => setProviderSettings({...providerSettings, imageCreativity: parseInt(e.target.value)})}
                                    className="w-12 h-1 accent-indigo-600" />
                            </div>
                            <div className="flex items-center gap-1">
                                <label className="text-[9px] font-bold text-zinc-500 uppercase">{translate('bookbinder.cover.steps')}</label>
                                <input type="number" min="1" max="50" value={providerSettings?.imageSteps ?? 8}
                                    onChange={e => setProviderSettings({...providerSettings, imageSteps: parseInt(e.target.value)})}
                                    className="w-10 p-0.5 text-[10px] border rounded text-center" />
                            </div>
                        </div>
                    </div>
                    <div className="flex gap-2">
                        <button onClick={async () => {
                            setLoadingState(s => ({ ...s, [selectedCoverSide]: true }));
                            try {
                                const prompt = selectedCoverSide === 'front' ? frontCoverPrompt : backCoverPrompt;
                                const img = await generateIllustration(prompt || (selectedCoverSide === 'front' ? config.coverTitle || 'Book cover' : 'detailed book cover background'), '9:16');
                                setConfig(p => ({ ...p, [selectedCoverSide === 'front' ? 'coverImageFront' : 'coverImageBack']: img }));
                                showToast(translate('bookbinder.cover.imageGenerated'), "success");
                            } catch (e) { showToast(translate('bookbinder.cover.generationFailed'), "error"); }
                            finally { setLoadingState(s => ({ ...s, [selectedCoverSide]: false })); }
                        }} disabled={loadingState.front || loadingState.back} className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white py-3 rounded-xl font-bold flex items-center justify-center gap-2">
                            {(loadingState.front || loadingState.back) ? <Loader2 className="w-5 h-5 animate-spin" /> : <Wand2 className="w-5 h-5" />}
                            {translate('bookbinder.cover.generateImage')}
                        </button>
                        <button onClick={() => { const input = document.createElement('input'); input.type = 'file'; input.accept = 'image/*'; input.onchange = (e: any) => { const file = e.target.files[0]; if (file) { const reader = new FileReader(); reader.onload = (re) => { setConfig(p => ({ ...p, [selectedCoverSide === 'front' ? 'coverImageFront' : 'coverImageBack']: re.target?.result as string })); }; reader.readAsDataURL(file); } }; input.click(); }} className="bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 p-3 rounded-xl"><Upload className="w-5 h-5 dark:text-white" /></button>
                    </div>
                    {/* JAVÍTÁS (HIBA 4): Bővített borító exportáló UI — külön/egyesített, BMP/JPG */}
                    <div className="mt-3 pt-3 border-t dark:border-slate-700">
                        <p className="text-[10px] font-black uppercase text-zinc-400 mb-2">{translate('bookbinder.cover.save')}</p>
                        <div className="flex flex-wrap items-center gap-2">
                            <select value={bmpDpi} onChange={e => setBmpDpi(parseInt(e.target.value))} title={translate('bookbinder.cover.resolution')} className="text-[10px] p-1 border rounded dark:bg-slate-800 dark:text-white dark:border-slate-700">
                                <option value={150}>150 DPI</option>
                                <option value={300}>300 DPI</option>
                                <option value={600}>600 DPI</option>
                            </select>
                            <span className="text-[9px] text-zinc-400">{translate('bookbinder.export.format')}:</span>
                            <div className="flex gap-1">
                                <button onClick={() => generateCoverExport(project, bmpDpi, 'bmp', 'unfolded')} title={translate('bookbinder.cover.export.unfoldedBmp')} className="px-2 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded text-[10px] font-bold">BMP</button>
                                <button onClick={() => generateCoverExport(project, bmpDpi, 'png', 'unfolded')} title={translate('bookbinder.cover.export.unfoldedPng')} className="px-2 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded text-[10px] font-bold">PNG</button>
                                <button onClick={() => generateCoverExport(project, bmpDpi, 'jpg', 'unfolded')} title={translate('bookbinder.cover.export.unfoldedJpg')} className="px-2 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded text-[10px] font-bold">JPG</button>
                            </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1 mt-2">
                            <span className="text-[9px] text-zinc-400 mr-1">{translate('bookbinder.cover.export.separate')}:</span>
                            <button onClick={() => generateCoverExport(project, bmpDpi, 'bmp', 'front')} title={translate('bookbinder.cover.export.frontBmp')} className="px-1.5 py-1 bg-slate-600 hover:bg-slate-700 text-white rounded text-[9px] font-bold">{translate('bookbinder.cover.export.bmpFront')}</button>
                            <button onClick={() => generateCoverExport(project, bmpDpi, 'png', 'front')} title={translate('bookbinder.cover.export.frontPng')} className="px-1.5 py-1 bg-slate-600 hover:bg-slate-700 text-white rounded text-[9px] font-bold">{translate('bookbinder.cover.export.pngFront')}</button>
                            <button onClick={() => generateCoverExport(project, bmpDpi, 'jpg', 'front')} title={translate('bookbinder.cover.export.frontJpg')} className="px-1.5 py-1 bg-slate-600 hover:bg-slate-700 text-white rounded text-[9px] font-bold">{translate('bookbinder.cover.export.jpgFront')}</button>
                            <button onClick={() => generateCoverExport(project, bmpDpi, 'bmp', 'back')} title={translate('bookbinder.cover.export.backBmp')} className="px-1.5 py-1 bg-slate-600 hover:bg-slate-700 text-white rounded text-[9px] font-bold">{translate('bookbinder.cover.export.bmpBack')}</button>
                            <button onClick={() => generateCoverExport(project, bmpDpi, 'png', 'back')} title={translate('bookbinder.cover.export.backPng')} className="px-1.5 py-1 bg-slate-600 hover:bg-slate-700 text-white rounded text-[9px] font-bold">{translate('bookbinder.cover.export.pngBack')}</button>
                            <button onClick={() => generateCoverExport(project, bmpDpi, 'jpg', 'back')} title={translate('bookbinder.cover.export.backJpg')} className="px-1.5 py-1 bg-slate-600 hover:bg-slate-700 text-white rounded text-[9px] font-bold">{translate('bookbinder.cover.export.jpgBack')}</button>
                            <button onClick={() => generateCoverExport(project, bmpDpi, 'bmp', 'spine')} title={translate('bookbinder.cover.export.spineBmp')} className="px-1.5 py-1 bg-slate-600 hover:bg-slate-700 text-white rounded text-[9px] font-bold">{translate('bookbinder.cover.export.bmpSpine')}</button>
                            <button onClick={() => generateCoverExport(project, bmpDpi, 'png', 'spine')} title={translate('bookbinder.cover.export.spinePng')} className="px-1.5 py-1 bg-slate-600 hover:bg-slate-700 text-white rounded text-[9px] font-bold">{translate('bookbinder.cover.export.pngSpine')}</button>
                            <button onClick={() => generateCoverExport(project, bmpDpi, 'jpg', 'spine')} title={translate('bookbinder.cover.export.spineJpg')} className="px-1.5 py-1 bg-slate-600 hover:bg-slate-700 text-white rounded text-[9px] font-bold">{translate('bookbinder.cover.export.jpgSpine')}</button>
                        </div>
                    </div>

                    {/* ─── ISBN VONALKÓD GOMB ÉS MODAL ─────────────────────── */}
                    <div className="flex items-center gap-2 mt-2">
                        <button
                            onClick={() => setShowIsbnModal(true)}
                            className="px-3 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl font-bold text-xs flex items-center gap-1"
                        >
                            📊 ISBN Vonalkód
                        </button>
                        {showBarcodeOn !== 'none' && (
                            <span className="text-[10px] text-green-600 font-bold">
                                ✓ {showBarcodeOn === 'both' ? 'Elő+Hátlap' : showBarcodeOn === 'back' ? 'Hátlap' : 'Előlap'}
                            </span>
                        )}
                    </div>
                </div>
            </div>
            <div className="flex justify-center items-start pt-10 w-full overflow-auto">
                {(() => {
                    // Kiszámoljuk a méreteket a preview-hoz
                    const sizeDef = SIZES[config.size] || SIZES['a5'];
                    const pageW = sizeDef.w;
                    const pageH = sizeDef.h;
                    
                    const textLength = project.content ? stripHtml(project.content).length : 0;
                    const approxPages = Math.ceil(textLength / 1200); 
                    const spineWidthMm = Math.max(5, (approxPages / 2) * ((config.paperThicknessGsm || 90) / 800));
                    
                    // JAVÍTÁS (HIBA 3): A kiterített borító szélessége = 2 * pageW + spine + bleed.
                    // Korábban fix 480px magasság volt — széles képernyőn ez túl nagy és a menü kitakarta.
                    // Most a kiterített nézet az elérhető szélességhez igazodik, de nem haladja meg a 480px magasságot.
                    // Különbség: 'unfolded' nézetben 2 oldal + gerinc látszik, ezért kisebb magasságra kell méretezni.
                    const isUnfolded = selectedCoverSide === 'unfolded';
                    const unfoldedWidthMm = 2 * pageW + spineWidthMm + 6; // +6mm bleed (2x3mm)
                    
                    // Cél: az unfolded nézet elférjen az elérhető szélességben, de legfeljebb 400px magas legyen
                    // Az egyszerű borító pedig maradjon 480px magas (az eredeti méret)
                    const maxHeight = isUnfolded ? 400 : 480;
                    const maxUnfoldedWidth = 700; // pixel — elfér a legtöbb képernyőn a menü mellett
                    
                    let displayHeight: number;
                    let displayWidth: number;
                    let displaySpine: number;
                    let scale: number;
                    
                    if (isUnfolded) {
                        // Kiterített: először a magassághöz igazítjuk, aztán ellenőrizzük, hogy a szélesség is belefér-e
                        const heightScale = maxHeight / pageH;
                        const widthBasedScale = maxUnfoldedWidth / unfoldedWidthMm;
                        scale = Math.min(heightScale, widthBasedScale);
                        displayHeight = pageH * scale;
                        displayWidth = pageW * scale;
                        displaySpine = spineWidthMm * scale;
                    } else {
                        // Sima borító: fix 480px magasság
                        displayHeight = 480;
                        scale = displayHeight / pageH;
                        displayWidth = pageW * scale;
                        displaySpine = spineWidthMm * scale;
                    }
                    
                    if (selectedCoverSide === 'unfolded') {
                        return (
                            <div className="relative shadow-2xl flex" style={{ height: `${displayHeight}px`, width: `${displayWidth * 2 + displaySpine}px` }}>
                                {/* Back */}
                                <div ref={backContainerRef} className="relative bg-[#eee]" style={{ width: `${displayWidth}px`, height: `${displayHeight}px`, overflow: 'hidden' }}>
                                    {config.coverImageBack && <img src={config.coverImageBack} className="w-full h-full object-cover" alt="back" />}
                                    <DraggableText id="blurb" text={config.coverBlurb} config={config.backBlurbConfig} isSelected={selectedText === 'blurb'} onSelect={setSelectedText} onConfigChange={(nx: any) => setConfig(p => ({ ...p, backBlurbConfig: { ...p.backBlurbConfig, ...nx } }))} containerRef={backContainerRef} />
                                    <IsbnBarcode isbn={isbnInput} position={barcodePositionBack} onPositionChange={persistBarcodePosBack} scale={barcodeScale} onScaleChange={persistBarcodeScale} containerRef={backContainerRef} visible={showBarcodeOn === 'back' || showBarcodeOn === 'both'} />
                                </div>
                                {/* Spine */}
                                {/* Spine */}
                                <div className="relative flex items-center justify-center overflow-hidden cursor-pointer hover:ring-2 ring-indigo-500 transition-all" 
                                     style={{ width: `${Math.max(8, displaySpine)}px`, height: `${displayHeight}px`, backgroundColor: config.spineColor || '#334155' }}
                                     onClick={() => setSelectedText('spine')}>
                                    {displaySpine >= 8 && (
                                        <div className={`font-bold tracking-widest flex items-center justify-center w-full h-full px-1 ${config.spineStyle?.isItalic ? 'italic' : ''} ${config.spineStyle?.isUnderline ? 'underline' : ''}`}
                                             style={{
                                                writingMode: config.spineStyle?.writingMode || 'vertical-rl',
                                                textOrientation: 'mixed',
                                                fontSize: `${Math.max(6, (config.spineStyle?.fontSize || 12) * scale / 3.78)}px`,
                                                fontWeight: config.spineStyle?.isBold ? 'bold' : 'normal',
                                                color: config.spineStyle?.color || 'white',
                                                fontFamily: config.spineStyle?.fontFamily || 'serif',
                                                letterSpacing: `${config.spineStyle?.letterSpacing || 0}px`,
                                                transform: config.spineStyle?.stretchX ? `scaleX(${config.spineStyle.stretchX})` : undefined,
                                                maxHeight: '100%',
                                                lineHeight: 1.4
                                             }}>
                                            {config.spineText || project.title}
                                        </div>
                                    )}
                                </div>
                                {/* Front */}
                                <div ref={frontContainerRef} className="relative bg-[#eee]" style={{ width: `${displayWidth}px`, height: `${displayHeight}px`, overflow: 'hidden' }}>
                                    {config.coverImageFront && <img src={config.coverImageFront} className="w-full h-full object-cover" alt="front" />}
                                    <DraggableText id="title" text={config.coverTitle} config={config.frontTitleConfig} isSelected={selectedText === 'title'} onSelect={setSelectedText} onConfigChange={(nx: any) => setConfig(p => ({ ...p, frontTitleConfig: { ...p.frontTitleConfig, ...nx } }))} containerRef={frontContainerRef} />
                                    <DraggableText id="author" text={config.coverAuthor} config={config.frontAuthorConfig} isSelected={selectedText === 'author'} onSelect={setSelectedText} onConfigChange={(nx: any) => setConfig(p => ({ ...p, frontAuthorConfig: { ...p.frontAuthorConfig, ...nx } }))} containerRef={frontContainerRef} />
                                    <IsbnBarcode isbn={isbnInput} position={barcodePositionFront} onPositionChange={persistBarcodePosFront} scale={barcodeScale} onScaleChange={persistBarcodeScale} containerRef={frontContainerRef} visible={showBarcodeOn === 'front' || showBarcodeOn === 'both'} />
                                </div>
                            </div>
                        );
                    }

                    return (
                        <div className="relative shadow-2xl rounded-sm overflow-hidden" style={{ width: `${displayWidth}px`, height: `${displayHeight}px`, backgroundColor: '#eee' }}>
                            {selectedCoverSide === 'front' ? (
                                <div className="w-full h-full relative" ref={frontContainerRef}>
                                    {config.coverImageFront && <img src={config.coverImageFront} className="w-full h-full object-cover" alt="front" />}
                                    <DraggableText id="title" text={config.coverTitle} config={config.frontTitleConfig} isSelected={selectedText === 'title'} onSelect={setSelectedText} onConfigChange={(nx: any) => setConfig(p => ({ ...p, frontTitleConfig: { ...p.frontTitleConfig, ...nx } }))} containerRef={frontContainerRef} />
                                    <DraggableText id="author" text={config.coverAuthor} config={config.frontAuthorConfig} isSelected={selectedText === 'author'} onSelect={setSelectedText} onConfigChange={(nx: any) => setConfig(p => ({ ...p, frontAuthorConfig: { ...p.frontAuthorConfig, ...nx } }))} containerRef={frontContainerRef} />
                                    {/* M18-javítás: a vonalkód az EGYSZERŰ előlap-nézetben is látszódjon
                                        (eddig csak a kiterített nézetben volt bent — a hátlap-nézetből
                                        hiányzott, ezért tűnt úgy, hogy a beállítás 'nem működik'). */}
                                    <IsbnBarcode isbn={isbnInput} position={barcodePositionFront} onPositionChange={persistBarcodePosFront} scale={barcodeScale} onScaleChange={persistBarcodeScale} containerRef={frontContainerRef} visible={showBarcodeOn === 'front' || showBarcodeOn === 'both'} />
                                </div>
                            ) : (
                                <div className="w-full h-full relative" ref={backContainerRef}>
                                    {config.coverImageBack && <img src={config.coverImageBack} className="w-full h-full object-cover" alt="back" />}
                                    <DraggableText id="blurb" text={config.coverBlurb} config={config.backBlurbConfig} isSelected={selectedText === 'blurb'} onSelect={setSelectedText} onConfigChange={(nx: any) => setConfig(p => ({ ...p, backBlurbConfig: { ...p.backBlurbConfig, ...nx } }))} containerRef={backContainerRef} />
                                    {/* M18-javítás: ugyanez a hátlap-nézetre. */}
                                    <IsbnBarcode isbn={isbnInput} position={barcodePositionBack} onPositionChange={persistBarcodePosBack} scale={barcodeScale} onScaleChange={persistBarcodeScale} containerRef={backContainerRef} visible={showBarcodeOn === 'back' || showBarcodeOn === 'both'} />
                                </div>
                            )}
                        </div>
                    );
                })()}
            </div>

            {/* ─── ISBN VONALKÓD MODAL ────────────────────────────────── */}
            {showIsbnModal && (
                <div className="absolute inset-0 z-[1001] bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm" onClick={() => setShowIsbnModal(false)}>
                    <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-6 rounded-3xl max-w-md w-full shadow-2xl" onClick={e => e.stopPropagation()}>
                        <h3 className="text-lg font-black text-zinc-900 dark:text-white mb-4 flex items-center gap-2">
                            📊 ISBN Vonalkód Generátor
                        </h3>
                        <div className="space-y-4">
                            <div>
                                <label className="text-xs font-bold text-zinc-500 uppercase block mb-1">ISBN szám (13 számjegy)</label>
                                <input
                                    type="text"
                                    value={isbnInput}
                                    onChange={e => persistIsbn(e.target.value.replace(/[^0-9]/g, '').substring(0, 13))}
                                    placeholder="pl. 9789631234567"
                                    className="w-full p-3 border rounded-xl dark:bg-zinc-800 dark:border-zinc-700 dark:text-white font-mono text-sm"
                                />
                                <p className="text-[10px] text-zinc-400 mt-1">
                                    Az ISBN-13 formátum: 13 számjegy (pl. 978-majd 10 számjegy). A vonalkód csak 13 számjegyre generálható.
                                </p>
                            </div>
                            <div>
                                <label className="text-xs font-bold text-zinc-500 uppercase block mb-2">Hova tegyük a vonalkódot?</label>
                                <div className="grid grid-cols-3 gap-2">
                                    <button
                                        onClick={() => persistShowBarcodeOn('front')}
                                        className={`p-3 rounded-xl border-2 font-bold text-xs transition-all ${showBarcodeOn === 'front' ? 'border-purple-600 bg-purple-50 dark:bg-purple-900/20 text-purple-600' : 'border-zinc-200 dark:border-zinc-700 text-zinc-500'}`}
                                    >
                                        📕 Előlap
                                    </button>
                                    <button
                                        onClick={() => persistShowBarcodeOn('back')}
                                        className={`p-3 rounded-xl border-2 font-bold text-xs transition-all ${showBarcodeOn === 'back' ? 'border-purple-600 bg-purple-50 dark:bg-purple-900/20 text-purple-600' : 'border-zinc-200 dark:border-zinc-700 text-zinc-500'}`}
                                    >
                                        📗 Hátlap
                                    </button>
                                    <button
                                        onClick={() => persistShowBarcodeOn('both')}
                                        className={`p-3 rounded-xl border-2 font-bold text-xs transition-all ${showBarcodeOn === 'both' ? 'border-purple-600 bg-purple-50 dark:bg-purple-900/20 text-purple-600' : 'border-zinc-200 dark:border-zinc-700 text-zinc-500'}`}
                                    >
                                        📚 Mindkettő
                                    </button>
                                </div>
                            </div>
                            {showBarcodeOn !== 'none' && isbnInput.length === 13 && (
                                <div className="p-3 bg-green-50 dark:bg-green-900/20 rounded-xl border border-green-200 dark:border-green-800">
                                    <p className="text-xs text-green-700 dark:text-green-400 font-bold">
                                        ✓ Vonalkód aktiválva! A borítón mozgasd az egérrel a pozícionáláshoz. Kattints a vonalkódra a méretezéshez (+/− gombok).
                                    </p>
                                </div>
                            )}
                            {showBarcodeOn !== 'none' && isbnInput.length !== 13 && (
                                <div className="p-3 bg-amber-50 dark:bg-amber-900/20 rounded-xl border border-amber-200 dark:border-amber-800">
                                    <p className="text-xs text-amber-700 dark:text-amber-400 font-bold">
                                        ⚠️ Add meg a teljes 13 számjegyes ISBN-t a vonalkód generálásához! ({isbnInput.length}/13)
                                    </p>
                                </div>
                            )}
                            <div className="flex gap-2">
                                {showBarcodeOn !== 'none' && (
                                    <button
                                        onClick={() => { persistShowBarcodeOn('none'); }}
                                        className="flex-1 py-2 bg-red-100 dark:bg-red-900/20 text-red-600 dark:text-red-400 rounded-xl font-bold text-xs hover:bg-red-200 dark:hover:bg-red-900/30"
                                    >
                                        ✗ Vonalkód eltávolítása
                                    </button>
                                )}
                                <button
                                    onClick={() => setShowIsbnModal(false)}
                                    className="flex-1 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold text-xs"
                                >
                                    ✓ Kész
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};
