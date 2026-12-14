import React, { useEffect, useState } from 'react';
import { getNormalModeBudgetSnapshot, subscribeNormalModeBudget, NormalModeBudgetSnapshot } from '../services/ai/normalModeBudget';

export const NormalModeBudgetStatus: React.FC = () => {
    const [snapshot, setSnapshot] = useState<NormalModeBudgetSnapshot>(() => getNormalModeBudgetSnapshot());
    useEffect(() => subscribeNormalModeBudget(setSnapshot), []);
    if (!snapshot.active) return null;
    return (
        <div role="status" aria-live="polite" className="fixed right-3 top-3 z-[500] max-w-[min(42rem,80vw)] rounded-md border border-amber-500/40 bg-zinc-950/95 px-3 py-2 text-[10px] font-semibold text-amber-200 shadow-xl">
            {snapshot.status}
        </div>
    );
};
