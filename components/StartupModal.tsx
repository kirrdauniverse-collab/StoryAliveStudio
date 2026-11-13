import { TOOLTIPS } from './tooltips';
import React from 'react';
import { t as translate } from '../services/i18n';
import { FileText, Plus, Sparkles } from './Icons';

interface StartupModalProps {
    isOpen: boolean;
    onNewProject: () => void;
    onContinue: () => void;
    onContinueInterrupted?: () => void;
    hasInterruptedWork?: boolean;
    hasStoredContent?: boolean;
    onKeepContent?: () => void;
    countdown?: number | null;
}

export const StartupModal: React.FC<StartupModalProps> = ({ isOpen, onNewProject, onContinue, onContinueInterrupted, hasInterruptedWork, hasStoredContent, onKeepContent, countdown }) => {
    if (!isOpen) return null;

    const formatCountdown = (seconds: number) => {
        const m = Math.floor(seconds / 60);
        const s = seconds % 60;
        return `${m}:${s.toString().padStart(2, '0')}`;
    };

    // H1 (2026-11-13): a réteg z-[300]→z-[400] — első látogatáskor a StartupWizard
    // (szintén z-[300]) a DOM-ban később jön, így LETAKARTA ezt a modalt, és a
    // „Projekt folytatása (.story)” gomb nem volt kattintható, amíg a varázslót
    // be nem zárták. Az indítóablak mindig a varázsló FÖLÉ kerül; a varázsló a
    // modalt lezáró döntés után válik elérhetővé.
    return (
        <div className="fixed inset-0 z-[400] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
            <div className="bg-white dark:bg-slate-900 w-full max-w-md rounded-2xl shadow-2xl p-8 text-center border border-indigo-500/20">
                <h2 className="text-2xl font-bold mb-6 dark:text-white">{translate('wizard.title')}</h2>
                <p className="text-slate-600 dark:text-slate-300 mb-8">
                    {translate('app.chooseOption')}
                </p>
                
                <div className="space-y-4">
                    {hasStoredContent && (
                        <button
                            onClick={onKeepContent}
                            className="w-full bg-emerald-600 hover:bg-emerald-500 text-white p-4 rounded-xl font-bold shadow-lg flex flex-col items-center justify-center gap-1 transition-all border-2 border-emerald-400/30"
                        >
                            <div className="flex items-center gap-3">
                                <Sparkles className="w-5 h-5" />
                                Tartalom megtartása
                            </div>
                            {countdown !== null && (
                                <span className="text-[10px] opacity-80 font-mono">
                                    Automatikus folytatás: {formatCountdown(countdown)}
                                </span>
                            )}
                        </button>
                    )}

                    <button
                        onClick={onNewProject}
                        className="w-full bg-indigo-600 hover:bg-indigo-500 text-white p-4 rounded-xl font-bold shadow-lg flex items-center justify-center gap-3 transition-all"
                    >
                        <Plus className="w-5 h-5" />
                        {translate('app.startNewProject')}
                    </button>
                    
                    <button
                        onClick={onContinue}
                        className="w-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-white p-4 rounded-xl font-bold flex items-center justify-center gap-3 transition-all"
                    >
                        <FileText className="w-5 h-5" />
                        Projekt folytatása (.story)
                    </button>

                    {hasInterruptedWork && (
                        <button
                            onClick={onContinueInterrupted}
                            className="w-full bg-amber-500 hover:bg-amber-400 text-white p-4 rounded-xl font-bold shadow-lg flex items-center justify-center gap-3 transition-all animate-pulse"
                        >
                            <Sparkles className="w-5 h-5" />
                            Félbeszakadt munka folytatása
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
};
