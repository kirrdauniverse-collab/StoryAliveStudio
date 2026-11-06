import React, { useState, useRef, useEffect } from 'react';
import { t as translate } from '../services/i18n';

interface SmartTooltipProps {
    children: React.ReactNode;
    content: string;
    delay?: number; // ms, default 1000
    position?: 'top' | 'bottom' | 'left' | 'right';
}

export const SmartTooltip: React.FC<SmartTooltipProps> = ({ children, content, delay = 1000, position = 'top' }) => {
    const [isVisible, setIsVisible] = useState(false);
    const timerRef = useRef<any>(null);

    const handleMouseEnter = () => {
        timerRef.current = setTimeout(() => {
            setIsVisible(true);
        }, delay);
    };

    const handleMouseLeave = () => {
        if (timerRef.current) clearTimeout(timerRef.current);
        setIsVisible(false);
    };

    const handleTouchStart = () => {
        timerRef.current = setTimeout(() => {
            setIsVisible(true);
        }, delay);
    };

    const handleTouchEnd = () => {
        if (timerRef.current) clearTimeout(timerRef.current);
        setIsVisible(false);
    };

    const positionClasses = {
        top: 'bottom-full left-1/2 -translate-x-1/2 mb-2',
        bottom: 'top-full left-1/2 -translate-x-1/2 mt-2',
        left: 'right-full top-1/2 -translate-y-1/2 mr-2',
        right: 'left-full top-1/2 -translate-y-1/2 ml-2'
    };

    return (
        <div 
            className="relative inline-block"
            onMouseEnter={handleMouseEnter}
            onMouseLeave={handleMouseLeave}
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
        >
            {children}
            {isVisible && (
                <div className={`absolute z-[1000000] w-64 p-3 bg-zinc-900 border border-zinc-700 rounded-xl shadow-2xl text-xs text-zinc-200 leading-relaxed animate-fade-in pointer-events-none ${positionClasses[position]}`}>
                    <div className="font-bold mb-1 text-indigo-400">{translate('common.info')}</div>
                    {content}
                    {/* Arrow */}
                    <div className={`absolute w-2 h-2 bg-zinc-900 border-zinc-700 rotate-45 ${
                        position === 'top' ? 'bottom-[-5px] left-1/2 -translate-x-1/2 border-b border-r' :
                        position === 'bottom' ? 'top-[-5px] left-1/2 -translate-x-1/2 border-t border-l' :
                        position === 'left' ? 'right-[-5px] top-1/2 -translate-y-1/2 border-t border-r' :
                        'left-[-5px] top-1/2 -translate-y-1/2 border-b border-l'
                    }`} />
                </div>
            )}
        </div>
    );
};
