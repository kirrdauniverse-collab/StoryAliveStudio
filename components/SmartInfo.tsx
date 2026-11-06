import React, { useState, useRef, useEffect } from 'react';
import { t as translate } from '../services/i18n';
import { HelpCircle } from './Icons';

interface SmartInfoProps {
    text: string;
    children?: React.ReactNode;
    className?: string;
}

export const SmartInfo: React.FC<SmartInfoProps> = ({ text, children, className = "" }) => {
    const [show, setShow] = useState(false);
    const [coords, setCoords] = useState({ x: 0, y: 0 });
    const timerRef = useRef<any>(null);

    const handleMouseEnter = (e: React.MouseEvent) => {
        setCoords({ x: e.clientX, y: e.clientY });
        timerRef.current = setTimeout(() => {
            setShow(true);
        }, 1000);
    };

    const handleMouseLeave = () => {
        if (timerRef.current) clearTimeout(timerRef.current);
        setShow(false);
    };

    const handleMouseMove = (e: React.MouseEvent) => {
        if (!show) setCoords({ x: e.clientX, y: e.clientY });
    };

    useEffect(() => {
        return () => {
            if (timerRef.current) clearTimeout(timerRef.current);
        };
    }, []);

    return (
        <div 
            className={`relative inline-block ${className}`}
            onMouseEnter={handleMouseEnter}
            onMouseLeave={handleMouseLeave}
            onMouseMove={handleMouseMove}
        >
            {children || <HelpCircle className="w-3 h-3 text-zinc-400 cursor-help opacity-50 hover:opacity-100 transition-opacity" />}
            {show && (
                <div 
                    className="fixed z-[10000] p-3 bg-zinc-900 border border-indigo-500/30 text-white text-[11px] rounded-xl shadow-2xl animate-fade-in pointer-events-none max-w-[200px] leading-relaxed backdrop-blur-md"
                    style={{ 
                        left: coords.x + 15, 
                        top: coords.y + 15 
                    }}
                >
                    <div className="text-indigo-400 font-bold mb-1 border-b border-indigo-500/20 pb-1 uppercase tracking-tighter text-[9px]">
                        {translate('common.systemInfo')}
                    </div>
                    {text}
                </div>
            )}
        </div>
    );
};
