import React from 'react';
import { t as translate } from '../services/i18n';
import { X, Bold, Italic, AlignLeft, AlignCenter, AlignRight, Check, ImagePlus, Trash2, Minus, Plus } from './Icons';
import { CounterInput } from './CounterInput';
import { FONT_FAMILIES } from './BookBinderConstants';
import { TextOnCoverConfig, TextStyleConfig } from '../types';

interface CoverTextSidebarStylerProps {
    config: TextOnCoverConfig | TextStyleConfig | undefined;
    onConfigChange: (updates: Partial<TextOnCoverConfig | TextStyleConfig>) => void;
    onClose: () => void;
    /** Gerinc szövegének szerkesztésekor igaz — gerinc-specifikus opciók jelennek meg */
    isSpine?: boolean;
}

export const CoverTextSidebarStyler: React.FC<CoverTextSidebarStylerProps> = ({ config, onConfigChange, onClose, isSpine }) => {
    if (!config) return null; 
    const hvc = (p: any, v: any) => onConfigChange({ [p]: v });

    return (
        <div className="h-full flex flex-col p-2 md:p-0">
            <div className="flex justify-between items-center mb-4 pb-2 border-b dark:border-slate-700">
                <h3 className="font-bold text-lg dark:text-white">Szöveg Formázás</h3>
                <button onClick={onClose} className="text-slate-400 hover:text-slate-600"><X className="w-5 h-5" /></button>
            </div>
            <div className="flex-1 overflow-y-auto space-y-4 pr-2 custom-scrollbar">
                <div>
                    <label className="font-semibold text-slate-600 dark:text-slate-300 block mb-1">{translate('editor.toolbar.fontFamily')}</label>
                    <select value={config.fontFamily} onChange={e => hvc('fontFamily', e.target.value)} className="w-full p-2 border rounded dark:bg-slate-800 dark:text-white">
                        {FONT_FAMILIES.map(f => <option key={f} value={f} style={{ fontFamily: f }}>{f}</option>)}
                    </select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                    <CounterInput 
                        label="Méret"
                        value={config.fontSize}
                        onChange={v => hvc('fontSize', v)}
                        min={1} max={500} step={1}
                    />
                    <CounterInput 
                        label="Forgatás"
                        value={(config as any).rotation || 0}
                        onChange={v => hvc('rotation', v)}
                        min={-360} max={360} step={5}
                    />
                </div>

                {isSpine && (
                    <div className="space-y-3">
                        <div>
                            <label className="font-semibold text-slate-600 dark:text-slate-300 block mb-1">Szöveg Iránya</label>
                            <select value={(config as any).writingMode || 'vertical-rl'} onChange={e => hvc('writingMode', e.target.value)} className="w-full p-2 border rounded dark:bg-slate-800 dark:text-white">
                                <option value="vertical-rl">Alulról felfelé</option>
                                <option value="vertical-lr">Felülről lefelé</option>
                            </select>
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                            <CounterInput 
                                label="Betűköz"
                                value={(config as any).letterSpacing || 0}
                                onChange={v => hvc('letterSpacing', v)}
                                min={0} max={100} step={1}
                            />
                            <CounterInput 
                                label="Nyújtás %"
                                value={Math.round(((config as any).stretchX || 1) * 100)}
                                onChange={v => hvc('stretchX', v / 100)}
                                min={50} max={300} step={5}
                            />
                        </div>
                    </div>
                )}
                <div>
                    <label className="font-semibold text-slate-600 dark:text-slate-300 block mb-1">{translate('print.color')}</label>
                    <input type="color" value={config.color} onChange={e => hvc('color', e.target.value)} className="w-full h-10 p-0 border-none rounded cursor-pointer" />
                </div>
                
                {/* Text Texture Control */}
                <div className="bg-slate-50 dark:bg-slate-800 p-3 rounded-lg border dark:border-slate-700">
                    <label className="font-semibold text-slate-600 dark:text-slate-300 block mb-2 text-xs uppercase">Textúra / Maszk</label>
                    {(config as any).backgroundImage ? (
                        <div className="flex items-center gap-2">
                            <div className="w-10 h-10 rounded border overflow-hidden">
                                <img src={(config as any).backgroundImage} className="w-full h-full object-cover" alt="Texture" />
                            </div>
                            <button onClick={() => hvc('backgroundImage', undefined)} className="text-red-500 hover:text-red-600 text-xs font-bold flex items-center gap-1">
                                <Trash2 className="w-3 h-3" /> {translate('common.delete')}
                            </button>
                        </div>
                    ) : (
                        <button onClick={() => {
                            const input = document.createElement('input');
                            input.type = 'file';
                            input.accept = 'image/*';
                            input.onchange = (e: any) => {
                                const file = e.target.files[0];
                                if (file) {
                                    const reader = new FileReader();
                                    reader.onload = (re) => hvc('backgroundImage', re.target?.result);
                                    reader.readAsDataURL(file);
                                }
                            };
                            input.click();
                        }} className="w-full py-2 border-2 border-dashed border-slate-300 dark:border-slate-600 rounded-lg text-slate-500 hover:text-indigo-500 hover:border-indigo-500 transition-colors flex items-center justify-center gap-2 text-xs font-bold">
                            <ImagePlus className="w-4 h-4" /> {translate('common.upload')}
                        </button>
                    )}
                    <p className="text-[10px] text-slate-400 mt-1">A betűk színét a feltöltött kép adja.</p>
                </div>

                <div className="flex flex-wrap gap-2">
                    <button onClick={() => hvc('isBold', !config.isBold)} className={`p-2 rounded border ${config.isBold ? 'bg-indigo-600 text-white' : 'dark:bg-slate-800 dark:text-white'}`}><Bold /></button>
                    <button onClick={() => hvc('isItalic', !config.isItalic)} className={`p-2 rounded border ${config.isItalic ? 'bg-indigo-600 text-white' : 'dark:bg-slate-800 dark:text-white'}`}><Italic /></button>
                    <button onClick={() => hvc('textAlign', 'left')} className={`p-2 rounded border ${config.textAlign === 'left' ? 'bg-indigo-600 text-white' : 'dark:bg-slate-800 dark:text-white'}`}><AlignLeft /></button>
                    <button onClick={() => hvc('textAlign', 'center')} className={`p-2 rounded border ${config.textAlign === 'center' ? 'bg-indigo-600 text-white' : 'dark:bg-slate-800 dark:text-white'}`}><AlignCenter /></button>
                    <button onClick={() => hvc('textAlign', 'right')} className={`p-2 rounded border ${config.textAlign === 'right' ? 'bg-indigo-600 text-white' : 'dark:bg-slate-800 dark:text-white'}`}><AlignRight /></button>
                </div>
            </div>
            
            <button 
                onClick={onClose}
                className="mt-4 w-full py-2 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-lg flex items-center justify-center gap-2 transition-colors"
            >
                <Check className="w-4 h-4" /> {translate('common.close')}
            </button>
        </div>
    );
};
