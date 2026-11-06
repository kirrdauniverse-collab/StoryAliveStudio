import React, { useState, useRef, useEffect } from 'react';
import { Zap, X, Wand2, PenTool, BookOpen, Film, Headphones, Save, Settings as SettingsIcon, Plus, Bot } from './Icons';
import { t as translate } from '../services/i18n';
import { logger } from '../services/loggerService';

/* ════════════════════════════════════════════════════════════════════
 * Task 16: QuickActions — lebegő műveleti gomb (FAB) teljes újratervezés
 *
 * A napló szerint a FAB eredetileg létezett, de a konténer visszaállítása
 * során elveszett. Ez a komponens a napló specifikációja alapján épül újra:
 *  - Gomb mérete növelve (w-11 → w-12)
 *  - Gradient háttér (from-indigo-600 via-violet-600 to-purple-700)
 *  - Border vastagítva (border-2), ring effekt hozzáadva
 *  - Pulse ring effekt zárt állapotban (animate-ping, bg-indigo-400/30)
 *  - Hover translate effekt (hover:-translate-y-0.5)
 *  - Ikon stroke vastagítva (strokeWidth 2 → 2.5)
 *  - Menü: glass morphism háttér (backdrop-blur-xl, bg-white/95)
 *  - Menü fejléc: gradient text (indigo → purple)
 *  - Menü elemek: hover translate effekt (hover:translate-x-0.5)
 *  - Menü szélesség növelve (w-56 → w-60)
 * ════════════════════════════════════════════════════════════════════ */

export interface QuickActionItem {
    id: string;
    label: string;
    icon?: React.ReactNode;
    onClick?: () => void;
}

interface QuickActionsProps {
    /** Gyors műveletek listája. Ha nincs megadva, alapértelmezett műveletek. */
    actions?: QuickActionItem[];
    /** Pozíció osztály (Tailwind), alapértelmezetten jobb-alsó sarok. */
    positionClass?: string;
    /** Címke a menü fejlécében. */
    title?: string;
    /** Nyitva van-e kezdetben (controlled mód). */
    isOpen?: boolean;
    /** OnChange callback (controlled mód). */
    onOpenChange?: (open: boolean) => void;
}

const DEFAULT_ACTIONS: QuickActionItem[] = [
    { id: 'ai-writer', label: 'AI Író', icon: <Wand2 className="w-4 h-4" /> },
    { id: 'editor', label: 'Szerkesztő', icon: <PenTool className="w-4 h-4" /> },
    { id: 'book', label: 'Könyvkötő', icon: <BookOpen className="w-4 h-4" /> },
    { id: 'comic', label: 'Képregény', icon: <Film className="w-4 h-4" /> },
    { id: 'audiobook', label: 'Hangoskönyv', icon: <Headphones className="w-4 h-4" /> },
    { id: 'save', label: 'Mentés', icon: <Save className="w-4 h-4" /> },
    { id: 'settings', label: 'Beállítások', icon: <SettingsIcon className="w-4 h-4" /> },
];

export const QuickActions: React.FC<QuickActionsProps> = ({
    actions,
    positionClass = 'fixed bottom-6 right-6 z-[9998]',
    title = 'Gyors Műveletek',
    isOpen: controlledOpen,
    onOpenChange,
}) => {
    const [internalOpen, setInternalOpen] = useState(false);
    const isOpen = controlledOpen !== undefined ? controlledOpen : internalOpen;
    const setOpen = (v: boolean) => {
        if (onOpenChange) onOpenChange(v);
        if (controlledOpen === undefined) setInternalOpen(v);
    };

    const containerRef = useRef<HTMLDivElement>(null);

    // Kattintás kívül → bezárás
    useEffect(() => {
        if (!isOpen) return;
        const handler = (e: MouseEvent) => {
            if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
                setOpen(false);
            }
        };
        // Kis késleltetés, hogy a nyitó kattintás ne zárja be azonnal
        const t = setTimeout(() => {
            document.addEventListener('mousedown', handler);
        }, 0);
        return () => {
            clearTimeout(t);
            document.removeEventListener('mousedown', handler);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOpen]);

    // ESC → bezárás
    useEffect(() => {
        if (!isOpen) return;
        const handler = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setOpen(false);
        };
        window.addEventListener('keydown', handler);
        return () => window.removeEventListener('keydown', handler);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOpen]);

    const items = actions && actions.length > 0 ? actions : DEFAULT_ACTIONS;

    const handleItemClick = (item: QuickActionItem) => {
        logger.info(`QuickActions: ${item.label} (${item.id})`, "QuickActions");
        if (item.onClick) item.onClick();
        setOpen(false);
    };

    return (
        <div ref={containerRef} className={positionClass}>
            {/* Menü panel — csak nyitva */}
            {isOpen && (
                <div
                    className="absolute bottom-14 right-0 w-60 mb-2 animate-fade-in-up origin-bottom-right"
                    role="menu"
                    aria-label={title}
                >
                    <div className="backdrop-blur-xl bg-white/95 dark:bg-slate-900/95 rounded-2xl shadow-2xl border border-indigo-200/50 dark:border-slate-700/50 overflow-hidden">
                        {/* Menü fejléc: gradient text (indigo → purple) */}
                        <div className="px-4 py-3 border-b border-slate-200/60 dark:border-slate-700/60 bg-gradient-to-r from-indigo-50/80 to-purple-50/80 dark:from-slate-800/80 dark:to-slate-800/80">
                            <div className="flex items-center gap-2">
                                <Bot className="w-4 h-4 text-indigo-500" />
                                <h3 className="gradient-text font-black text-sm uppercase tracking-wider">
                                    {title}
                                </h3>
                            </div>
                        </div>
                        {/* Menü elemek listája */}
                        <div className="py-1.5 max-h-[60vh] overflow-y-auto custom-scrollbar">
                            {items.map((item) => (
                                <button
                                    key={item.id}
                                    onClick={() => handleItemClick(item)}
                                    className="group w-full flex items-center gap-3 px-4 py-2.5 text-sm font-bold text-slate-700 dark:text-slate-200 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 hover:translate-x-0.5 hover:text-indigo-700 dark:hover:text-indigo-300 transition-all duration-150"
                                    role="menuitem"
                                >
                                    <span className="text-slate-500 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
                                        {item.icon || <Plus className="w-4 h-4" />}
                                    </span>
                                    <span>{item.label}</span>
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
            )}

            {/* FAB gomb — gradient háttér, pulse ring zárt állapotban */}
            <button
                onClick={() => setOpen(!isOpen)}
                aria-label={isOpen ? 'Gyors műveletek bezárása' : 'Gyors műveletek megnyitása'}
                aria-expanded={isOpen}
                className="group relative w-12 h-12 flex items-center justify-center rounded-full bg-gradient-to-br from-indigo-600 via-violet-600 to-purple-700 text-white shadow-xl shadow-indigo-900/30 border-2 border-white/40 dark:border-white/10 ring-2 ring-indigo-400/30 hover:-translate-y-0.5 hover:scale-105 active:scale-95 transition-all duration-200 focus:outline-none focus-visible:ring-4 focus-visible:ring-indigo-400/50"
            >
                {/* Pulse ring effekt — csak zárt állapotban, a FAB körülött ping-el */}
                {!isOpen && (
                    <span className="pointer-events-none absolute inset-0 rounded-full bg-indigo-400/30 animate-ping" aria-hidden="true" />
                )}
                {/* Ikon — stroke vastagítva (strokeWidth 2.5) */}
                <span className="relative z-10">
                    {isOpen ? (
                        <X className="w-5 h-5" strokeWidth={2.5} />
                    ) : (
                        <Zap className="w-5 h-5" strokeWidth={2.5} />
                    )}
                </span>
            </button>
        </div>
    );
};

export default QuickActions;
