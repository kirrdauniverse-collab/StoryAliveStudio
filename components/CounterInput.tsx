import React from 'react';
import { Minus, Plus } from './Icons';

interface CounterInputProps {
    value: number;
    onChange: (val: number) => void;
    min?: number;
    max?: number;
    step?: number;
    label?: string;
    className?: string;
}

export const CounterInput: React.FC<CounterInputProps> = ({ value, onChange, min = 0, max = 100, step = 1, label, className = "" }) => {
    const handleDecrement = () => {
        if (value > min) onChange(Math.max(min, value - step));
    };

    const handleIncrement = () => {
        if (value < max) onChange(Math.min(max, value + step));
    };

    return (
        <div className={`flex flex-col gap-1 ${className}`}>
            {label && <label className="text-[10px] font-bold text-zinc-500 uppercase">{label}</label>}
            <div className="flex items-center bg-zinc-100 dark:bg-zinc-800 rounded-lg p-1 border border-zinc-200 dark:border-zinc-700">
                <button 
                    onClick={handleDecrement}
                    disabled={value <= min}
                    className="p-1 hover:bg-zinc-200 dark:hover:bg-zinc-700 rounded-md transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                >
                    <Minus className="w-3 h-3 text-zinc-600 dark:text-zinc-400" />
                </button>
                
                <input 
                    type="text" 
                    readOnly 
                    value={value} 
                    className="w-full text-center bg-transparent border-none outline-none text-xs font-mono font-bold text-indigo-600 dark:text-indigo-400 cursor-default"
                />

                <button 
                    onClick={handleIncrement}
                    disabled={value >= max}
                    className="p-1 hover:bg-zinc-200 dark:hover:bg-zinc-700 rounded-md transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                >
                    <Plus className="w-3 h-3 text-zinc-600 dark:text-zinc-400" />
                </button>
            </div>
        </div>
    );
};
