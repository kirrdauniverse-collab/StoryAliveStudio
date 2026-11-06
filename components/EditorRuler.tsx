import React from 'react';
import { MM_TO_PX } from './EditorConstants';

interface EditorRulerProps {
    lengthMm: number;
    orientation: 'horizontal' | 'vertical';
    zoom: number;
}

export const EditorRuler: React.FC<EditorRulerProps> = ({ lengthMm, orientation, zoom }) => {
    const isH = orientation === 'horizontal';
    const scale = zoom / 100;
    
    // A vonalzó teljes hossza pixelekben (zoomolva)
    const totalLengthPx = lengthMm * MM_TO_PX * scale;
    // A feliratok mérete ne skálázódjon teljesen, hogy olvasható maradjon, de a pozíció igen
    
    const ticks = [];
    // Minden 1mm-hez rajzolunk egy vonalat
    for (let i = 0; i <= lengthMm; i++) {
        // A pozíciót a pixel konverzió ÉS a zoom szorzatával kapjuk meg
        const pos = i * MM_TO_PX * scale;
        
        const isCm = i % 10 === 0;
        const isHalfCm = i % 5 === 0 && !isCm;
        
        // Vonal hossza (nem függ a zoomtól, csak design)
        let tickSize = 4; 
        if (isCm) tickSize = 12;
        else if (isHalfCm) tickSize = 8;

        if (isH) {
            ticks.push(
                <g key={i}>
                    {/* A vonalak koordinátáit számoljuk */}
                    <line x1={pos} y1={16} x2={pos} y2={16 - tickSize} stroke="currentColor" strokeWidth={isCm ? 1 : 0.5} className="text-zinc-500 dark:text-zinc-400" />
                    {isCm && (
                        // Számjegyek kiírása cm-enként
                        <text x={pos + 2} y={10} fontSize={9} className="fill-zinc-600 dark:fill-zinc-400 select-none font-sans font-bold" textAnchor="start">
                            {i / 10}
                        </text>
                    )}
                </g>
            );
        } else {
            ticks.push(
                <g key={i}>
                    <line x1={16} y1={pos} x2={16 - tickSize} y2={pos} stroke="currentColor" strokeWidth={isCm ? 1 : 0.5} className="text-zinc-500 dark:text-zinc-400" />
                    {isCm && (
                        <text x={2} y={pos + 10} fontSize={9} className="fill-zinc-600 dark:fill-zinc-400 select-none font-sans font-bold" textAnchor="start">
                            {i / 10}
                        </text>
                    )}
                </g>
            );
        }
    }

    const style: React.CSSProperties = isH 
        ? { width: '100%', height: '100%', overflow: 'hidden' }
        : { width: '100%', height: '100%', overflow: 'hidden' };

    return (
        <div className="select-none z-10 bg-zinc-50 dark:bg-zinc-900" style={style}>
            {/* SVG mérete expliciten a skálázott méret */}
            <svg width={isH ? totalLengthPx : '100%'} height={isH ? '100%' : totalLengthPx} className="overflow-visible">
                {ticks}
            </svg>
        </div>
    );
};
