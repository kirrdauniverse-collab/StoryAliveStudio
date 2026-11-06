import React, { useState } from 'react';
import { HelpCircle } from './Icons';

interface InfoTooltipProps {
    content: string;
}

export const InfoTooltip: React.FC<InfoTooltipProps> = ({ content }) => {
    const [show, setShow] = useState(false);
    return (
        <div className="relative inline-block ml-1" onMouseEnter={() => setShow(true)} onMouseLeave={() => setShow(false)}>
            <HelpCircle className="w-3 h-3 text-zinc-400 cursor-help" />
            {show && (
                <div className="absolute z-[1000] bottom-full left-1/2 -translate-x-1/2 mb-2 w-48 p-2 bg-zinc-800 text-white text-[10px] rounded shadow-lg animate-fade-in pointer-events-none">
                    {content}
                </div>
            )}
        </div>
    );
};
