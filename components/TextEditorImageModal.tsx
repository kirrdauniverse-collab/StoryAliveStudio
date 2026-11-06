import React, { useState, useRef, useEffect, useCallback } from 'react';
import { ImagePlus, X, Wand2, Upload, Loader2, StopCircle, RefreshCw } from './Icons.tsx';
import { IMAGE_STYLES, IMAGE_FRAMES, IMAGE_RESOLUTIONS, IMAGE_ORIENTATIONS } from './EditorConstants.ts';
import { getAvailableModels, getProviderSettings } from '../services/ai/aiBase.ts';
import { logger } from '../services/loggerService.ts';
import { ModelManager } from './ModelManager.tsx';
import { t as translate } from '../services/i18n';

interface TextEditorImageModalProps {
    show: boolean;
    onClose: () => void;
    imageGenStyle: string;
    setImageGenStyle: (v: string) => void;
    contextSource: 'before' | 'around' | 'after';
    setContextSource: (v: 'before' | 'around' | 'after') => void;
    contextLength: number;
    setContextLength: (v: number) => void;
    promptModelId: string;
    setPromptModelId: (v: string) => void;
    imageModelId?: string;
    setImageModelId?: (v: string) => void;
    refreshingModels?: boolean;
    handleRefreshModels?: () => void;
    handleAutoPrompt: (adultThemes: string[], customInstruction?: string, frame?: string, resolution?: string, orientation?: string) => void;
    handleAbort: () => void;
    loading: boolean;
    imagePrompt: string;
    setImagePrompt: (v: string) => void;
    customInstruction?: string;
    setCustomInstruction?: (v: string) => void;
    fileInputRef: React.RefObject<HTMLInputElement>;
    onUploadClick: () => void;
    handleGenerateImage: (adultThemes: string[], frame?: string, resolution?: string, orientation?: string) => void;
    providerSettings: any;
    setProviderSettings: (s: any) => void;
}

export const TextEditorImageModal: React.FC<TextEditorImageModalProps> = ({
    show, onClose, imageGenStyle, setImageGenStyle, contextSource, setContextSource,
    contextLength, setContextLength, promptModelId, setPromptModelId, imageModelId, setImageModelId, refreshingModels, handleRefreshModels, handleAutoPrompt, handleAbort, loading, imagePrompt, setImagePrompt,
    customInstruction, setCustomInstruction,
    fileInputRef, onUploadClick, handleGenerateImage,
    providerSettings, setProviderSettings
}) => {
    const [adultThemes, setAdultThemes] = React.useState<string[]>([]);
    const [selectedFrame, setSelectedFrame] = React.useState('none');
    const [selectedResolution, setSelectedResolution] = React.useState('1024x1024');
    const [selectedOrientation, setSelectedOrientation] = React.useState('1:1');

    if (!show) return null;

    const settings = getProviderSettings();
    const isMatureAllowed = settings.allowMatureContent || false;

    const toggleAdultTheme = (theme: string) => {
        setAdultThemes(prev =>
            prev.includes(theme) ? prev.filter(t => t !== theme) : [...prev, theme]
        );
    };

    return (
        <div className="fixed inset-0 z-[9999] bg-black/60 flex items-center justify-center p-2 backdrop-blur-sm animate-fade-in" onClick={(e) => e.stopPropagation()}>
            <div className="bg-[var(--ui-bg)] rounded-xl shadow-2xl w-full max-w-md border border-[var(--ui-border)] p-6 flex flex-col max-h-[95vh]">
                <div className="flex justify-between items-center mb-4">
                    <h3 className="font-bold text-lg text-[var(--text-color)] flex items-center gap-2">
                        <ImagePlus className="w-5 h-5 text-indigo-500" />
                        {translate('editor.image.insert')}
                    </h3>
                    <button onClick={onClose} className="text-zinc-400 hover:text-indigo-500 transition-colors"><X className="w-5 h-5" /></button>
                </div>

                <div className="space-y-4 flex-1 overflow-y-auto pr-2 custom-scrollbar">
                    {/* 1. Stílus választó */}
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className="text-xs font-bold text-zinc-500 mb-2 block">{translate('editor.image.style')}</label>
                            <select value={imageGenStyle} onChange={e => setImageGenStyle(e.target.value)} className="w-full p-2 border border-[var(--ui-border)] rounded bg-[var(--ui-bg)] text-[var(--text-color)] text-xs outline-none focus:border-indigo-500 transition-colors">
                                {IMAGE_STYLES.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
                            </select>
                        </div>
                        <div>
                            <label className="text-xs font-bold text-zinc-500 mb-2 block">Képgeneráló Modell</label>
                            {setImageModelId && (
                                <ModelManager
                                    selectedModelId={imageModelId || 'auto'}
                                    onSelect={(m) => setImageModelId(m.id)}
                                    providerSettings={providerSettings}
                                    setProviderSettings={setProviderSettings}
                                />
                            )}
                        </div>
                    </div>

                    {/* 2. Felnőtt tartalom (közvetlenül a stílus alatt) */}
                    {isMatureAllowed && (
                        <div className="p-3 bg-red-50 dark:bg-red-900/10 border border-red-100 dark:border-red-900/30 rounded-lg">
                            <label className="text-[10px] font-bold text-red-500 mb-2 block uppercase tracking-wider">Felnőtt tartalom (18+)</label>
                            <div className="flex gap-4">
                                <label className="flex items-center gap-1.5 text-xs text-[var(--text-color)] opacity-80 cursor-pointer">
                                    <input type="checkbox" checked={adultThemes.includes('erotic')} onChange={() => toggleAdultTheme('erotic')} className="rounded text-red-500 focus:ring-red-500 bg-[var(--ui-bg)] border-[var(--ui-border)]" />
                                    Erotikus
                                </label>
                                <label className="flex items-center gap-1.5 text-xs text-[var(--text-color)] opacity-80 cursor-pointer">
                                    <input type="checkbox" checked={adultThemes.includes('horror')} onChange={() => toggleAdultTheme('horror')} className="rounded text-red-500 focus:ring-red-500 bg-[var(--ui-bg)] border-[var(--ui-border)]" />
                                    Rémisztő
                                </label>
                                <label className="flex items-center gap-1.5 text-xs text-[var(--text-color)] opacity-80 cursor-pointer">
                                    <input type="checkbox" checked={adultThemes.includes('gore')} onChange={() => toggleAdultTheme('gore')} className="rounded text-red-500 focus:ring-red-500 bg-[var(--ui-bg)] border-[var(--ui-border)]" />
                                    Véres
                                </label>
                            </div>
                        </div>
                    )}

                    {/* 3. Keret, Felbontás, Tájolás */}
                    <div className="grid grid-cols-1 gap-3 p-3 bg-zinc-50 dark:bg-zinc-900/40 rounded-lg border border-[var(--ui-border)]">
                        <div>
                            <label className="text-xs font-bold text-zinc-500 mb-2 block">Díszítő Keret</label>
                            <select value={selectedFrame} onChange={e => setSelectedFrame(e.target.value)} className="w-full p-2 border border-[var(--ui-border)] rounded bg-[var(--ui-bg)] text-[var(--text-color)] text-xs outline-none">
                                {IMAGE_FRAMES.map(f => <option key={f.id} value={f.id}>{f.label}</option>)}
                            </select>
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label className="text-xs font-bold text-zinc-500 mb-2 block">{translate('editor.image.resolution')}</label>
                                <select value={selectedResolution} onChange={e => setSelectedResolution(e.target.value)} className="w-full p-2 border border-[var(--ui-border)] rounded bg-[var(--ui-bg)] text-[var(--text-color)] text-xs outline-none">
                                    {IMAGE_RESOLUTIONS.map(r => <option key={r.id} value={r.id}>{r.label}</option>)}
                                </select>
                            </div>
                            <div>
                                <label className="text-xs font-bold text-zinc-500 mb-2 block">{translate('editor.image.orientation')}</label>
                                <select value={selectedOrientation} onChange={e => setSelectedOrientation(e.target.value)} className="w-full p-2 border border-[var(--ui-border)] rounded bg-[var(--ui-bg)] text-[var(--text-color)] text-xs outline-none">
                                    {IMAGE_ORIENTATIONS.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
                                </select>
                            </div>
                        </div>
                    </div>

                    {/* 4. Prompt Generálás (Modell + Beállítások) */}
                    <div className="bg-indigo-50/30 dark:bg-indigo-900/10 p-3 rounded-lg border border-indigo-100 dark:border-indigo-900/30">
                        <div className="flex justify-between items-center mb-2">
                            <label className="text-xs font-black uppercase text-indigo-600 dark:text-indigo-400">Prompt Automata</label>
                            <div className="flex items-center gap-2">
                                <ModelManager
                                    selectedModelId={promptModelId}
                                    onSelect={(m) => setPromptModelId(m.id)}
                                    providerSettings={providerSettings}
                                    setProviderSettings={setProviderSettings}
                                    size="sm"
                                />
                                {handleRefreshModels && (
                                    <button onClick={handleRefreshModels} disabled={refreshingModels} className="p-1.5 border border-[var(--ui-border)] rounded bg-[var(--ui-bg)] hover:bg-zinc-50 dark:hover:bg-zinc-800 disabled:opacity-50">
                                        <RefreshCw className={`w-3 h-3 text-zinc-500 ${refreshingModels ? 'animate-spin' : ''}`} />
                                    </button>
                                )}
                            </div>
                        </div>

                        <div className="space-y-3">
                            <div className="flex gap-4">
                                <div className="flex-1">
                                    <label className="text-[10px] text-zinc-500 block mb-1">Forrás: {contextSource === 'before' ? 'Előtt' : contextSource === 'around' ? 'Körül' : 'Után'}</label>
                                    <input type="range" min="0" max="2" step="1" value={contextSource === 'before' ? 0 : contextSource === 'around' ? 1 : 2} onChange={(e) => { const v = parseInt(e.target.value); setContextSource(v === 0 ? 'before' : v === 1 ? 'around' : 'after'); }} className="w-full h-1 bg-zinc-300 dark:bg-zinc-600 rounded-lg appearance-none cursor-pointer accent-indigo-500" />
                                </div>
                                <div className="flex-1">
                                    <label className="text-[10px] text-zinc-500 block mb-1">Kontextus: {contextLength} szó</label>
                                    <input type="range" min="10" max="200" step="10" value={contextLength} onChange={(e) => setContextLength(parseInt(e.target.value))} className="w-full h-1 bg-zinc-300 dark:bg-zinc-600 rounded-lg appearance-none cursor-pointer accent-indigo-500" />
                                </div>
                            </div>

                            {setCustomInstruction && (
                                <textarea value={customInstruction} onChange={(e) => setCustomInstruction(e.target.value)} className="w-full h-12 p-2 border border-[var(--ui-border)] rounded bg-[var(--ui-bg)] text-[var(--text-color)] text-[11px] resize-none outline-none focus:border-indigo-500" placeholder="Egyedi instrukció a prompt generátorhoz..." />
                            )}

                            <button
                                onClick={() => handleAutoPrompt(adultThemes, customInstruction, selectedFrame, selectedResolution, selectedOrientation)}
                                disabled={loading}
                                className="w-full py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded text-xs font-bold flex items-center justify-center gap-2 transition-colors shadow-lg shadow-indigo-900/20"
                            >
                                {loading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Wand2 className="w-3 h-3" />} Megfelelő Prompt Készítése a Szöveg Alapján
                            </button>
                        </div>
                    </div>

                    {/* 5. Prompt Mező */}
                    <div>
                        <label className="text-xs font-bold text-zinc-500 mb-2 block">Végleges Prompt (Szerkeszthető)</label>
                        <textarea
                            className="w-full h-24 p-2 border border-[var(--ui-border)] rounded bg-[var(--ui-bg)] text-[var(--text-color)] text-xs outline-none focus:border-indigo-500"
                            placeholder="Írd le mi legyen a képen, vagy használd a fenti generátort..."
                            value={imagePrompt}
                            onChange={(e) => setImagePrompt(e.target.value)}
                        />
                    </div>
                </div>

                <div className="pt-4 mt-4 border-t border-[var(--ui-border)] grid grid-cols-2 gap-3">
                    <button onClick={() => { logger.debug("Feltöltés gomb megnyomva a modalban", "ImageModal"); onUploadClick(); }} className="py-2 bg-[var(--ui-bg)] hover:bg-zinc-50 dark:hover:bg-zinc-800 rounded-lg border border-[var(--ui-border)] flex items-center justify-center gap-2 text-sm font-bold text-[var(--text-color)]">
                        <Upload className="w-4 h-4" /> {translate('editor.image.upload')}
                    </button>
                    <button
                        onClick={() => handleGenerateImage(adultThemes, selectedFrame, selectedResolution, selectedOrientation)}
                        disabled={loading || !imagePrompt.trim()}
                        className="py-2 bg-emerald-600 hover:bg-emerald-500 disabled:bg-zinc-400 text-white rounded-lg font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-emerald-900/20"
                    >
                        {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ImagePlus className="w-4 h-4" />} Generálás és Beillesztés
                    </button>
                </div>
            </div>
        </div>
    );
};
