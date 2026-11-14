import { useState, useEffect, useCallback } from 'react';

/**
 * M20-2 (2026-11-14): Perzisztens számérték localStorage-ban.
 * A felhasználó kérése: „Jó lenne ha lehetne változtatni az ablakok méretét
 * (például a borítónál…) minden modulban és meg is őrizné a beállításokat!"
 * Minden húzható panel/modal a saját kulcsán menti az értéket — újratöltés
 * után is ugyanakkora marad.
 */
export function usePersistentNumber(key: string, defaultValue: number): [number, (v: number) => void] {
    const [value, setValue] = useState<number>(() => {
        try {
            const raw = localStorage.getItem(key);
            const n = raw === null ? NaN : Number(raw);
            return Number.isFinite(n) ? n : defaultValue;
        } catch {
            return defaultValue;
        }
    });

    const set = useCallback((v: number) => {
        setValue(v);
        try { localStorage.setItem(key, String(v)); } catch { /* privát mód / quota — él tovább memóriában */ }
    }, [key]);

    return [value, set];
}

/**
 * M20-2: egérrel húzható „splitter" (osztósáv) logika.
 * Használat: onPointerDown={startDrag} a fogantyún; a callback minden
 * mousemove-nál megkapja a kurzor pozícióját.
 */
export function useDragSplitter(onMove: (e: MouseEvent) => void, onEnd?: () => void) {
    return useCallback((down: React.PointerEvent) => {
        down.preventDefault();
        const move = (e: MouseEvent) => onMove(e);
        const up = () => {
            window.removeEventListener('mousemove', move);
            window.removeEventListener('mouseup', up);
            onEnd?.();
        };
        window.addEventListener('mousemove', move);
        window.addEventListener('mouseup', up);
    }, [onMove, onEnd]);
}
