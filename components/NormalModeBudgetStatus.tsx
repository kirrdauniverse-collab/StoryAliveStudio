import React, { useEffect, useState } from 'react';
import { getNormalModeBudgetSnapshot, subscribeNormalModeBudget, NormalModeBudgetSnapshot, getActiveGenerationSnapshot, subscribeActiveGenerations, abortAllActiveGenerations, ActiveGenerationSnapshot, getNightShiftStatusSnapshot, subscribeNightShiftStatus, NightShiftStatusSnapshot } from '../services/ai/normalModeBudget';

export const NormalModeBudgetStatus: React.FC = () => {
    const [snapshot, setSnapshot] = useState<NormalModeBudgetSnapshot>(() => getNormalModeBudgetSnapshot());
    const [active, setActive] = useState<ActiveGenerationSnapshot>(() => getActiveGenerationSnapshot());
    const [night, setNight] = useState<NightShiftStatusSnapshot>(() => getNightShiftStatusSnapshot());
    const [, setTick] = useState(0);
    useEffect(() => subscribeNormalModeBudget(setSnapshot), []);
    useEffect(() => subscribeActiveGenerations(setActive), []);
    useEffect(() => subscribeNightShiftStatus(setNight), []);
    useEffect(() => { const t = setInterval(() => { setTick(v => v + 1); setSnapshot(getNormalModeBudgetSnapshot()); setNight(getNightShiftStatusSnapshot()); }, 1000); return () => clearInterval(t); }, []);
    if (!snapshot.active && active.activeCount === 0 && !night.active) return null;
    const statusText = night.active ? night.status : snapshot.active ? snapshot.status : `${active.nightShift ? 'Éjjeli mód' : 'AI generálás'}: ${active.activeCount} aktív feladat · ${active.models.join(', ')}`;
    return (
        <div role="status" aria-live="polite" className="fixed right-3 top-3 z-[500] flex max-w-[min(42rem,90vw)] items-center gap-3 rounded-md border border-amber-500/40 bg-zinc-950/95 px-3 py-2 text-[10px] font-semibold text-amber-200 shadow-xl">
            <span className="min-w-0">{statusText}</span>
            <button type="button" title="A helyi várakozást leállítja; a Puter/ComfyUI és más távoli szolgáltatók már átvett feladata még futhat." onClick={abortAllActiveGenerations} className="shrink-0 rounded border border-red-500/50 bg-red-950 px-2 py-1 text-[10px] font-black text-red-200 hover:bg-red-900">Megszakítás</button>
        </div>
    );
};
