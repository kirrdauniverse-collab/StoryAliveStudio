import React, { useRef, useState, useCallback, useEffect } from 'react';
import { X } from './Icons';
import { usePersistentNumber } from './usePersistentLayout';

/**
 * M20-2 (2026-11-14): ÁTMÉRETEZHETŐ MODAL.
 * A felhasználó kérése: lehessen változtatni az ablakok méretét minden
 * modulban, és a beállítás maradjon meg (perzisztencia). Ez a komponens
 * egy általános modal, amely:
 *   - a szélességét jobb alsó sarkánál húzva változtatja (min/max között),
 *   - a magasságát alsó élénél húzva változtatja,
 *   - a méretet localStorage-ban menti (storageKey), így újratöltés után
 *     is megmarad,
 *   - tartalma görgethető, így a kicsi méret sem rejt el semmit.
 * A szélesség viewport-arányban (vw %) tárolódik, hogy különböző
 * képernyőn is értelmes legyen.
 */
interface ResizableModalProps {
    title: React.ReactNode;
    onClose: () => void;
    /** localStorage kulcs a méret perzisztenciájához (modulonként egyedi!) */
    storageKey: string;
    children: React.ReactNode;
    /** Alap szélesség (vw %) és magasság (px) */
    defaultWidthVw?: number;
    defaultHeightPx?: number;
    minVw?: number;
    maxVw?: number;
    minHeightPx?: number;
    maxHeightPx?: number;
    footer?: React.ReactNode;
    zIndex?: number;
}

export const ResizableModal: React.FC<ResizableModalProps> = ({
    title,
    onClose,
    storageKey,
    children,
    defaultWidthVw = 46,
    defaultHeightPx = 520,
    minVw = 30,
    maxVw = 94,
    minHeightPx = 260,
    maxHeightPx = 88,
    footer,
    zIndex = 1001
}) => {
    const [widthVw, setWidthVw] = usePersistentNumber(`sa_modal_w_${storageKey}`, defaultWidthVw);
    const [heightPx, setHeightPx] = usePersistentNumber(`sa_modal_h_${storageKey}`, defaultHeightPx);
    const [dragging, setDragging] = useState<null | 'se' | 's'>(null);
    const startRef = useRef({ x: 0, y: 0, w: 0, h: 0 });

    // Magasság-korlát: viewport %-ban tároljuk, px helyett arányosan.
    // (Egyszerűbb és robusztusabb: a magasság is viewport-arány.)
    const [heightVh, setHeightVh] = usePersistentNumber(`sa_modal_hvh_${storageKey}`, defaultHeightPx / window.innerHeight * 100);

    const startDrag = useCallback((mode: 'se' | 's') => (e: React.PointerEvent) => {
        e.preventDefault();
        e.stopPropagation();
        startRef.current = { x: e.clientX, y: e.clientY, w: widthVw, h: heightVh };
        setDragging(mode);
    }, [widthVw, heightVh]);

    useEffect(() => {
        if (!dragging) return;
        const move = (e: MouseEvent) => {
            const dx = e.clientX - startRef.current.x;
            const dy = e.clientY - startRef.current.y;
            if (dragging === 'se' || dragging === 's') {
                const dh = dy / window.innerHeight * 100;
                setHeightVh(Math.min(88, Math.max(28, startRef.current.h + dh)));
            }
            if (dragging === 'se') {
                const dw = dx / window.innerWidth * 100;
                setWidthVw(Math.min(maxVw, Math.max(minVw, startRef.current.w + dw)));
            }
        };
        const up = () => setDragging(null);
        window.addEventListener('mousemove', move);
        window.addEventListener('mouseup', up);
        return () => {
            window.removeEventListener('mousemove', move);
            window.removeEventListener('mouseup', up);
        };
    }, [dragging, setWidthVw, setHeightVh, minVw, maxVw]);

    return (
        <div
            className="fixed inset-0 bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm"
            style={{ zIndex }}
            onClick={onClose}
        >
            <div
                className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl shadow-2xl flex flex-col overflow-hidden"
                style={{ width: `${widthVw}vw`, height: `${heightVh}vh` }}
                onClick={e => e.stopPropagation()}
            >
                {/* Fejléc — fogantyúként is működik (M20-2) */}
                <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 shrink-0">
                    <h3 className="text-lg font-black text-zinc-900 dark:text-white flex items-center gap-2">{title}</h3>
                    <button onClick={onClose} className="p-2 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-lg text-zinc-500">
                        <X className="w-4 h-4" />
                    </button>
                </div>

                {/* Tartalom — görgethető */}
                <div className="flex-1 overflow-y-auto p-6 custom-scrollbar">
                    {children}
                </div>

                {footer && <div className="px-6 py-3 border-t border-zinc-200 dark:border-zinc-800 shrink-0">{footer}</div>}

                {/* Átméretezési fogantyúk */}
                <div
                    onPointerDown={startDrag('s')}
                    title="Magasság húzása"
                    className="absolute-none cursor-s-resize"
                    style={{ position: 'absolute', bottom: 0, left: '20%', right: '20%', height: 6, cursor: 's-resize' }}
                />
                <div
                    onPointerDown={startDrag('se')}
                    title="Méret húzása"
                    style={{ position: 'absolute', right: 0, bottom: 0, width: 18, height: 18, cursor: 'se-resize' }}
                >
                    <svg viewBox="0 0 18 18" className="w-full h-full text-zinc-400 dark:text-zinc-600">
                        <path d="M17 17 L 17 9 L 9 17 Z M 17 17 L 17 13 L 13 17 Z" fill="currentColor" opacity="0.6" />
                        <path d="M17 5 L 5 17 M 17 10 L 10 17" stroke="currentColor" strokeWidth="1.4" opacity="0.5" />
                    </svg>
                </div>
            </div>
        </div>
    );
};
