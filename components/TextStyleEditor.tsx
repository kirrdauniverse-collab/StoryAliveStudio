import React from 'react';
import { t as translate } from '../services/i18n';
import { TextStyleConfig } from '../types';
import { Bold, Italic, Underline, Type, AlignLeft, AlignCenter, AlignRight } from './Icons';
import { FONT_FAMILIES } from './EditorConstants';

interface TextStyleEditorProps {
    label: string;
    style?: TextStyleConfig;
    onChange: (s: TextStyleConfig) => void;
}

export const TextStyleEditor: React.FC<TextStyleEditorProps> = ({ label, style, onChange }) => {
    const s = style || { fontSize: 10, isBold: false, isItalic: false, isUnderline: false };
    return (
        <div className="space-y-2 p-3 bg-slate-50 dark:bg-slate-900/50 rounded-lg border dark:border-slate-700">
            <div className="flex items-center justify-between">
                <label className="text-xs font-bold uppercase text-slate-500">{label} {translate('common.style')}</label>
                <div className="flex gap-1">
                    <button 
                        onClick={() => onChange({ ...s, isBold: !s.isBold })}
                        className={`p-1.5 rounded ${s.isBold ? 'bg-indigo-600 text-white' : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 border'}`}
                    >
                        <Bold className="w-3.5 h-3.5" />
                    </button>
                    <button 
                        onClick={() => onChange({ ...s, isItalic: !s.isItalic })}
                        className={`p-1.5 rounded ${s.isItalic ? 'bg-indigo-600 text-white' : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 border'}`}
                    >
                        <Italic className="w-3.5 h-3.5" />
                    </button>
                    <button 
                        onClick={() => onChange({ ...s, isUnderline: !s.isUnderline })}
                        className={`p-1.5 rounded ${s.isUnderline ? 'bg-indigo-600 text-white' : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 border'}`}
                    >
                        <Underline className="w-3.5 h-3.5" />
                    </button>
                </div>
            </div>
            <div className="flex items-center gap-3">
                <div className="flex-1 flex items-center gap-2">
                    <Type className="w-4 h-4 text-slate-400" />
                    <input 
                        type="number" 
                        value={s.fontSize || 10} 
                        onChange={e => onChange({ ...s, fontSize: parseInt(e.target.value) || 10 })}
                        className="w-full bg-transparent border-none focus:ring-0 text-sm font-medium"
                        min={6} max={36}
                    />
                    <span className="text-xs text-slate-400">pt</span>
                </div>
                <input 
                    type="color" 
                    value={s.color || '#888888'} 
                    onChange={e => onChange({ ...s, color: e.target.value })}
                    className="w-8 h-8 rounded cursor-pointer border-none bg-transparent"
                />
            </div>
            <div className="flex items-center gap-2">
                <select value={s.fontFamily || 'serif'} onChange={e => onChange({ ...s, fontFamily: e.target.value })}
                    className="flex-1 p-1 text-xs border rounded bg-white dark:bg-slate-800 dark:border-slate-600 dark:text-white">
                    {FONT_FAMILIES.map(f => <option key={f} value={f} style={{ fontFamily: f }}>{f}</option>)}
                </select>
                <div className="flex gap-0.5">
                    <button onClick={() => onChange({ ...s, textAlign: 'left' })}
                        className={`p-1 rounded ${s.textAlign === 'left' || !s.textAlign ? 'bg-indigo-600 text-white' : 'bg-white dark:bg-slate-800 border'}`}>
                        <AlignLeft className="w-3 h-3" />
                    </button>
                    <button onClick={() => onChange({ ...s, textAlign: 'center' })}
                        className={`p-1 rounded ${s.textAlign === 'center' ? 'bg-indigo-600 text-white' : 'bg-white dark:bg-slate-800 border'}`}>
                        <AlignCenter className="w-3 h-3" />
                    </button>
                    <button onClick={() => onChange({ ...s, textAlign: 'right' })}
                        className={`p-1 rounded ${s.textAlign === 'right' ? 'bg-indigo-600 text-white' : 'bg-white dark:bg-slate-800 border'}`}>
                        <AlignRight className="w-3 h-3" />
                    </button>
                </div>
            </div>
        </div>
    );
};
