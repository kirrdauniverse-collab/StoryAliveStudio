import React, { useState, useEffect, useRef } from 'react';
import { t as translate } from '../services/i18n';
import { Bold, Italic, Underline, Type } from './Icons';
import { TextStyleConfig } from '../types';
import { FONT_FAMILIES, FONT_SIZES } from './EditorConstants';

interface RichTextInputProps {
    value: string;
    onChange: (value: string) => void;
    styleConfig?: TextStyleConfig;
    onStyleChange?: (style: TextStyleConfig) => void;
    placeholder?: string;
    label?: string;
    multiline?: boolean;
}

export const RichTextInput: React.FC<RichTextInputProps> = ({
    value,
    onChange,
    styleConfig,
    onStyleChange,
    placeholder,
    label,
    multiline = false
}) => {
    const [localVal, setLocalVal] = useState(value || '');
    const [isFocused, setIsFocused] = useState(false);
    const inputRef = useRef<any>(null);

    // Update local value if external value changes AND we are not focused
    useEffect(() => {
        if (!isFocused) {
            setLocalVal(value || '');
        }
    }, [value, isFocused]);

    const handleFocus = () => {
        setIsFocused(true);
    };

    const handleBlur = () => {
        setIsFocused(false);
        // Csak akkor hívjuk meg az onChange-t, ha tényleg változott az érték a focus óta
        if (localVal !== value) {
            onChange(localVal);
        }
    };

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        setLocalVal(e.target.value);
    };

    const defaultStyle: TextStyleConfig = {
        fontFamily: 'Inter',
        fontSize: 12,
        color: '#000000',
        isBold: false,
        isItalic: false,
        isUnderline: false,
    };

    const s = styleConfig || defaultStyle;

    const handleStyleToggle = (key: keyof TextStyleConfig) => {
        if (onStyleChange) {
            onStyleChange({ ...s, [key]: !s[key] });
        }
    };

    const handleStyleUpdate = (updates: Partial<TextStyleConfig>) => {
        if (onStyleChange) {
            onStyleChange({ ...s, ...updates });
        }
    };

    return (
        <div className="flex flex-col gap-2 w-full">
            {label && <label className="block text-[10px] font-black text-zinc-500 uppercase tracking-widest">{label}</label>}
            
            {onStyleChange && (
                <div className="flex flex-wrap items-center gap-2 p-1 bg-zinc-50 dark:bg-zinc-800/50 rounded-lg border border-zinc-200 dark:border-zinc-700">
                    <div className="flex items-center gap-1">
                        <select 
                            value={s.fontFamily || 'Inter'}
                            onChange={(e) => handleStyleUpdate({ fontFamily: e.target.value })}
                            className="text-xs p-1 rounded bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 outline-none w-24"
                        >
                            {FONT_FAMILIES.map(f => (
                                <option key={f} value={f} style={{ fontFamily: f }}>{f}</option>
                            ))}
                        </select>
                        <select 
                            value={s.fontSize || 12}
                            onChange={(e) => handleStyleUpdate({ fontSize: parseInt(e.target.value) || 12 })}
                            className="text-xs p-1 rounded bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 outline-none"
                        >
                            {FONT_SIZES.map(sz => (
                                <option key={sz} value={sz}>{sz}</option>
                            ))}
                        </select>
                    </div>

                    <div className="w-px h-4 bg-zinc-300 dark:bg-zinc-600"></div>

                    <div className="flex items-center gap-1">
                        <button 
                            onClick={() => handleStyleToggle('isBold')}
                            className={`p-1 rounded transition-colors ${s.isBold ? 'bg-indigo-100 dark:bg-indigo-900/50 text-indigo-600 dark:text-indigo-400' : 'hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-600 dark:text-zinc-400'}`}
                            title={translate('editor.toolbar.bold')}
                        >
                            <Bold className="w-3.5 h-3.5" />
                        </button>
                        <button 
                            onClick={() => handleStyleToggle('isItalic')}
                            className={`p-1 rounded transition-colors ${s.isItalic ? 'bg-indigo-100 dark:bg-indigo-900/50 text-indigo-600 dark:text-indigo-400' : 'hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-600 dark:text-zinc-400'}`}
                            title={translate('editor.toolbar.italic')}
                        >
                            <Italic className="w-3.5 h-3.5" />
                        </button>
                        <button 
                            onClick={() => handleStyleToggle('isUnderline')}
                            className={`p-1 rounded transition-colors ${s.isUnderline ? 'bg-indigo-100 dark:bg-indigo-900/50 text-indigo-600 dark:text-indigo-400' : 'hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-600 dark:text-zinc-400'}`}
                            title={translate('editor.toolbar.underline')}
                        >
                            <Underline className="w-3.5 h-3.5" />
                        </button>
                    </div>

                    <div className="w-px h-4 bg-zinc-300 dark:bg-zinc-600"></div>

                    <div className="flex items-center gap-1 px-1">
                        <input 
                            type="color" 
                            value={s.color || '#000000'}
                            onChange={(e) => handleStyleUpdate({ color: e.target.value })}
                            className="w-5 h-5 rounded cursor-pointer border-none p-0 bg-transparent"
                            title={translate('editor.toolbar.textColor')}
                        />
                    </div>
                </div>
            )}

            {multiline ? (
                <textarea
                    ref={inputRef}
                    value={localVal}
                    onChange={handleChange}
                    onFocus={handleFocus}
                    onBlur={handleBlur}
                    placeholder={placeholder}
                    className="w-full p-2 text-sm border border-zinc-200 dark:border-zinc-700 rounded-lg bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 focus:ring-2 focus:ring-indigo-500 outline-none resize-y min-h-[80px]"
                    style={{
                        fontFamily: s.fontFamily,
                        fontSize: `${s.fontSize}pt`,
                        fontWeight: s.isBold ? 'bold' : 'normal',
                        fontStyle: s.isItalic ? 'italic' : 'normal',
                        textDecoration: s.isUnderline ? 'underline' : 'none',
                        color: s.color,
                    }}
                />
            ) : (
                <input
                    ref={inputRef}
                    type="text"
                    value={localVal}
                    onChange={handleChange}
                    onFocus={handleFocus}
                    onBlur={handleBlur}
                    placeholder={placeholder}
                    className="w-full p-2 text-sm border border-zinc-200 dark:border-zinc-700 rounded-lg bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 focus:ring-2 focus:ring-indigo-500 outline-none"
                    style={{
                        fontFamily: s.fontFamily,
                        fontSize: `${s.fontSize}pt`,
                        fontWeight: s.isBold ? 'bold' : 'normal',
                        fontStyle: s.isItalic ? 'italic' : 'normal',
                        textDecoration: s.isUnderline ? 'underline' : 'none',
                        color: s.color,
                    }}
                />
            )}
            
            {isFocused && localVal !== value && (
                <p className="text-[9px] text-indigo-500 font-bold animate-pulse">
                    Módosítások mentése a mező elhagyásakor (kattints mellé)...
                </p>
            )}
        </div>
    );
};
