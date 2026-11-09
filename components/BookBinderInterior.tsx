import { TOOLTIPS } from './tooltips';
import { t as translate } from '../services/i18n';
import React from 'react';
import { PAPER_COLORS, PAPER_TYPES } from './BookBinderConstants';
import { CalendarBinderSettings } from './CalendarBinderSettings';
import { BookConfiguration, Project, ProviderSettings } from '../types';

interface BookBinderInteriorProps {
    config: BookConfiguration;
    setConfig: React.Dispatch<React.SetStateAction<BookConfiguration>>;
    project?: Project;
    updateProject?: any;
    showToast?: any;
    /** AI modellválasztóhoz (2026-11-09): a naptár eseménykeresés is
     * ModelManager-ből választ modellt. */
    providerSettings?: ProviderSettings;
    setProviderSettings?: (s: ProviderSettings) => void;
}


export const BookBinderInterior: React.FC<BookBinderInteriorProps> = ({ config, setConfig, project, updateProject, showToast, providerSettings, setProviderSettings }) => {
    const isCalendar = config.publicationType?.startsWith('CALENDAR');
    const isNewspaper = config.publicationType === 'NEWSPAPER';

    const isPhoto = config.interiorPreviewMode === 'photo';

    const handleModeChange = (mode: 'native' | 'photo') => {
        setConfig(p => ({ ...p, interiorPreviewMode: mode }));
    };

    return (
        <div className="max-w-2xl mx-auto space-y-6">
            <div className="bg-white dark:bg-slate-800 p-8 rounded-2xl shadow-sm border dark:border-slate-700 space-y-6">
                <h3 className="font-bold text-2xl dark:text-white">{translate('bookbinder.interior.title')}</h3>

                {isCalendar ? (
                    <CalendarBinderSettings config={config} setConfig={setConfig} providerSettings={providerSettings} setProviderSettings={setProviderSettings} />
                ) : (
                    <>
                        <div className="bg-zinc-50 dark:bg-zinc-800/50 p-4 rounded-xl border border-zinc-200 dark:border-zinc-700 flex flex-col gap-4">
                            <h4 className="text-xs font-black text-zinc-400 uppercase tracking-widest">{translate('bookbinder.interior.creationMode')}</h4>
                            <div className="flex flex-col gap-3">
                                <label className="flex items-center gap-3 cursor-pointer p-2 hover:bg-white dark:hover:bg-zinc-800 rounded-lg transition-all group">
                                    <input type="radio" name="previewMode" checked={!isPhoto} onChange={() => handleModeChange('native')} className="w-4 h-4 text-indigo-600 focus:ring-indigo-500" />
                                    <div className="flex flex-col">
                                        <span className="text-sm font-bold text-zinc-700 dark:text-zinc-200 group-hover:text-indigo-600 transition-colors">{translate('bookbinder.interior.mode.native')}</span>
                                        <span className="text-[10px] text-zinc-400 leading-tight">{translate('bookbinder.interior.mode.native.desc')}</span>
                                    </div>
                                </label>
                                <label className="flex items-center gap-3 cursor-pointer p-2 hover:bg-white dark:hover:bg-zinc-800 rounded-lg transition-all group">
                                    <input type="radio" name="previewMode" checked={isPhoto} onChange={() => handleModeChange('photo')} className="w-4 h-4 text-indigo-600 focus:ring-indigo-500" />
                                    <div className="flex flex-col">
                                        <span className="text-sm font-bold text-zinc-700 dark:text-zinc-200 group-hover:text-indigo-600 transition-colors">{translate('bookbinder.interior.mode.photo')}</span>
                                        <span className="text-[10px] text-zinc-400 leading-tight">{translate('bookbinder.interior.mode.photo.desc')}</span>
                                    </div>
                                </label>
                            </div>
                        </div>

                        <div className="space-y-4">
                            <h4 className="font-bold dark:text-white text-sm uppercase tracking-wider">{translate('bookbinder.interior.paperColor')}</h4>
                            <div className="grid grid-cols-5 gap-2">
                                {PAPER_COLORS.map(pc => (
                                    <button key={pc.id} onClick={() => setConfig(p => ({ ...p, paperColor: pc.id }))}
                                        className={`h-12 rounded-lg border-2 transition-all ${config.paperColor === pc.id ? 'border-indigo-500 scale-110 shadow-md' : 'border-transparent hover:border-zinc-300 dark:hover:border-zinc-600'}`}
                                        style={{ backgroundColor: pc.id }}
                                        title={pc.label}
                                    />
                                ))}
                            </div>
                            <div className="text-xs text-zinc-400 text-center">{PAPER_COLORS.find(pc => pc.id === (config.paperColor || '#ffffff'))?.label || translate('bookbinder.interior.paperColor.snow')}</div>
                        </div>

                        <div className="space-y-3 border-t dark:border-slate-700 pt-4">
                            <h4 className="font-bold dark:text-white text-sm uppercase tracking-wider">{translate('bookbinder.interior.paperType')}</h4>
                            <div className="grid grid-cols-2 gap-2">
                                {PAPER_TYPES.map(pt => {
                                    const active = (config.paperThicknessGsm || 80) === pt.gsm;
                                    return (
                                        <button key={pt.gsm} onClick={() => setConfig(p => ({ ...p, paperThicknessGsm: pt.gsm }))}
                                            className={`text-left p-3 rounded-xl border-2 transition-all ${active ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/30 shadow-md' : 'border-zinc-200 dark:border-zinc-700 hover:border-zinc-300 dark:hover:border-zinc-600'}`}>
                                            <div className={`font-bold text-sm ${active ? 'text-indigo-600 dark:text-indigo-300' : 'text-zinc-700 dark:text-zinc-200'}`}>{pt.label}</div>
                                            <div className="text-[10px] text-zinc-400 mt-0.5">{pt.desc}</div>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    </>
                )}
            </div>
        </div>
    );
};
