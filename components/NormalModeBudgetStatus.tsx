import React, { useEffect, useState } from 'react';
import { getNormalModeBudgetSnapshot, subscribeNormalModeBudget, NormalModeBudgetSnapshot } from '../services/ai/normalModeBudget';

export const NormalModeBudgetStatus: React.FC = () => {
    const [snapshot, setSnapshot] = useState<NormalModeBudgetSnapshot>(() => getNormalModeBudgetSnapshot());
    useEffect(() => subscribeNormalModeBudget(setSnapshot), []);
    if (!snapshot.active) return null;
    return (
        <div role="status" aria-live="polite" className="mt-1 max-w-[min(42rem,80vw)] rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-1 text-[10px] font-semibold text-amber-300">
            {snapshot.status}
        </div>
    );
};
