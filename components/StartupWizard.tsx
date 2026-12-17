import { TOOLTIPS } from './tooltips';
import React, { useState, useEffect } from 'react';
import { t as translate } from '../services/i18n';
import { Wand2, Link, CheckCircle, Zap, FileText, Video, ImagePlus, ArrowRight } from './Icons';
import { ProviderSettings } from '../types';
import { refreshAvailableModels, getRawApiKey, saveApiKey } from '../services/ai/aiBase';

interface StartupWizardProps {
    isOpen: boolean;
    onClose: (dontShowAgain: boolean) => void;
    providerSettings: ProviderSettings;
    setProviderSettings: (s: ProviderSettings) => void;
}

const STEPS = [
    { id: 'welcome', title: translate('wizard.title'), icon: <Wand2 className="w-6 h-6" /> },
    { id: 'google', title: 'Az Agy: Google Gemini', icon: <Zap className="w-6 h-6" /> },
    { id: 'huggingface', title: 'Multimédia: Hugging Face', icon: <Video className="w-6 h-6" /> },
    { id: 'openai', title: 'Prémium Képek: OpenAI', icon: <ImagePlus className="w-6 h-6" /> },
    { id: 'tips', title: 'Profi Tippek & Trükkök', icon: <FileText className="w-6 h-6" /> }
];

export const StartupWizard: React.FC<StartupWizardProps> = ({ isOpen, onClose, providerSettings, setProviderSettings }) => {
    const [currentStep, setCurrentStep] = useState(0);
    const [dontShowAgain, setDontShowAgain] = useState(true);

    // Alapértelmezett kulcs betöltése
    const getDefaultKey = () => {
        // 2026-12-17: a kulcs egyetlen helye a helyi kulcstár
        // (api_key_google). A régi user_gemini_key másolatot átvesszük,
        // majd töröljük, hogy ne maradjon duplikált kulcs a tárhelyen.
        const stored = getRawApiKey('google');
        if (stored) return stored;
        const legacy = localStorage.getItem('user_gemini_key');
        if (legacy) {
            saveApiKey('google', legacy);
            localStorage.removeItem('user_gemini_key');
            return legacy;
        }
        return '';
    };

    const [googleKey, setGoogleKey] = useState(getDefaultKey());
    const [hfToken, setHfToken] = useState(providerSettings.huggingFaceToken || '');
    const [openaiKey, setOpenaiKey] = useState(providerSettings.openaiApiKey || '');

    useEffect(() => {
        if (!isOpen) return;
        setGoogleKey(getDefaultKey());
        setHfToken(providerSettings.huggingFaceToken || '');
        setOpenaiKey(providerSettings.openaiApiKey || '');
    }, [isOpen, providerSettings]);

    const handleNext = () => {
        if (currentStep < STEPS.length - 1) {
            setCurrentStep(c => c + 1);
        } else {
            handleFinish();
        }
    };

    const handleFinish = async () => {
        // MINDENT mentünk, ellenőrzés nélkül
        if (googleKey && googleKey.trim().length > 0) {
            saveApiKey('google', googleKey.trim());
            localStorage.removeItem('user_gemini_key');
        }

        setProviderSettings({
            ...providerSettings,
            huggingFaceToken: hfToken.trim(),
            openaiApiKey: openaiKey.trim()
        });

        // Frissítés indítása a háttérben (a hardcoded listával, ha a kulcs kamu)
        refreshAvailableModels(true).catch(console.error);

        onClose(dontShowAgain);
    };

    const handleSkip = () => {
        if (googleKey && googleKey.trim()) { saveApiKey('google', googleKey.trim()); localStorage.removeItem('user_gemini_key'); }
        refreshAvailableModels(true).catch(console.error);
        onClose(dontShowAgain);
    };

    if (!isOpen) return null;

    const stepContent = () => {
        switch (currentStep) {
            case 0:
                return (
                    <div className="space-y-4 text-center">
                        <div className="flex justify-center mb-4">
                            <div className="w-20 h-20 bg-indigo-100 dark:bg-indigo-900/50 rounded-full flex items-center justify-center text-indigo-600 dark:text-indigo-400">
                                <Wand2 className="w-10 h-10" />
                            </div>
                        </div>
                        <h3 className="text-xl font-bold dark:text-white">{translate('wizard.title')}</h3>
                        <p className="text-slate-600 dark:text-slate-300">
                            Ez az alkalmazás a mesterséges intelligencia erejével segít könyveket írni, hangoskönyveket gyártani, illusztrálni és játékokat készíteni.
                        </p>
                    </div>
                );
            case 1:
                return (
                    <div className="space-y-4">
                        <div className="bg-indigo-50 dark:bg-indigo-900/20 p-4 rounded-lg border border-indigo-200 dark:border-indigo-800 flex gap-3 items-start">
                            <Zap className="w-5 h-5 text-indigo-600 flex-shrink-0 mt-0.5" />
                            <div className="text-sm text-indigo-800 dark:text-indigo-200">
                                <strong>Google Gemini API:</strong> Ez a motor hajtja a szöveggenerálást.
                            </div>
                        </div>

                        <div>
                            <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-2">
                                API Kulcs
                            </label>
                            <input
                                type="text" 
                                value={googleKey}
                                onChange={(e) => setGoogleKey(e.target.value)}
                                placeholder="Másold ide a kulcsot..."
                                className="w-full p-3 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-800 dark:text-white font-mono text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                            />
                            <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-indigo-600 dark:text-indigo-400 font-bold hover:underline mt-2">
                                <Link className="w-3 h-3" /> Kulcs beszerzése (Ingyenes)
                            </a>
                        </div>
                    </div>
                );
            case 2:
                return (
                    <div className="space-y-4">
                        <p className="text-slate-600 dark:text-slate-300 text-sm">
                            A Google eszközei mellett használhatod a <strong>Hugging Face</strong> ingyenes modelljeit is.
                        </p>
                        <div>
                            <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-2">Hugging Face Token</label>
                            <input
                                type="password"
                                value={hfToken}
                                onChange={(e) => setHfToken(e.target.value)}
                                placeholder="hf_..."
                                className="w-full p-3 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-800 dark:text-white font-mono text-sm focus:ring-2 focus:ring-pink-500 outline-none"
                            />
                        </div>
                    </div>
                );
            case 3:
                return (
                    <div className="space-y-4">
                        <p className="text-slate-600 dark:text-slate-300 text-sm">
                            Opcionális: OpenAI API kulcs a DALL-E 3 képgenerátorhoz.
                        </p>
                        <div>
                            <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-2">OpenAI API Kulcs</label>
                            <input
                                type="password"
                                value={openaiKey}
                                onChange={(e) => setOpenaiKey(e.target.value)}
                                placeholder="sk-..."
                                className="w-full p-3 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-800 dark:text-white font-mono text-sm focus:ring-2 focus:ring-emerald-500 outline-none"
                            />
                        </div>
                    </div>
                );
            case 4:
                return (
                    <div className="space-y-4">
                        <h4 className="font-bold dark:text-white">Tippek:</h4>
                        <ul className="space-y-3 text-sm text-slate-600 dark:text-slate-300 h-64 overflow-y-auto custom-scrollbar pr-2">
                            <li className="flex items-start gap-2">
                                <span className="bg-indigo-100 text-indigo-700 rounded px-1.5 py-0.5 text-xs font-bold font-mono">ÚJ</span>
                                <span><strong>Játékfejlesztés:</strong> A Játéksufniban generálhatsz működő HTML5 játékokat!</span>
                            </li>
                            <li className="flex items-start gap-2">
                                <span className="bg-emerald-100 text-emerald-700 rounded px-1.5 py-0.5 text-xs font-bold font-mono">Tipp</span>
                                <span>Használd a jobb gombos menüt vagy a "✨ AI" formázást egyedi utasításokhoz.</span>
                            </li>
                        </ul>
                    </div>
                );
            default: return null;
        }
    };

    return (
        <div className="fixed inset-0 z-[300] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
            <div className="bg-white dark:bg-slate-900 w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
                <div className="bg-white dark:bg-slate-950 p-4 border-b border-slate-200 dark:border-slate-800 flex justify-between items-center">
                    <h2 className="text-lg font-bold dark:text-white flex items-center gap-2">
                        {STEPS[currentStep].icon}
                        {STEPS[currentStep].title}
                    </h2>
                    <div className="flex gap-1">
                        {STEPS.map((_, idx) => (
                            <div key={idx} className={`w-2 h-2 rounded-full transition-colors ${idx === currentStep ? 'bg-indigo-600' : 'bg-slate-300 dark:bg-slate-700'}`} />
                        ))}
                    </div>
                </div>

                <div className="p-6 overflow-y-auto flex-1">
                    {stepContent()}
                </div>

                <div className="p-4 bg-white dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex justify-between items-center">
                    <label className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400 cursor-pointer hover:text-slate-800 dark:hover:text-white">
                        <input 
                            type="checkbox" 
                            checked={dontShowAgain}
                            onChange={(e) => setDontShowAgain(e.target.checked)}
                            className="w-4 h-4 rounded text-indigo-600 accent-indigo-600"
                        />
                        Ne jelenjen meg többé
                    </label>

                    <div>
                        <button
                            onClick={handleSkip}
                            className="text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white text-sm font-bold px-4 py-2"
                        >
                            Kihagyás
                        </button>
                        <button
                            onClick={handleNext}
                            className="bg-indigo-600 hover:bg-indigo-500 text-white px-6 py-2 rounded-xl font-bold shadow-lg flex items-center gap-2 transition-all"
                        >
                            {currentStep === STEPS.length - 1 ? (
                                <>{translate('wizard.finish')} <CheckCircle className="w-4 h-4" /></>
                            ) : (
                                <>{translate('wizard.next')} <ArrowRight className="w-4 h-4" /></>
                            )}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};
