import React, { useRef, useEffect, useState } from 'react';
import { t as translate } from '../services/i18n';
import { RotateCw } from './Icons';
import { TextOnCoverConfig } from '../types';

interface DraggableTextProps {
    id: string;
    text: string | undefined;
    config: TextOnCoverConfig | undefined;
    isSelected: boolean;
    onSelect: (id: string) => void;
    onConfigChange: (newConfig: Partial<TextOnCoverConfig>) => void;
    containerRef: React.RefObject<HTMLDivElement>;
}

export const DraggableText: React.FC<DraggableTextProps> = ({ id, text, config, isSelected, onSelect, onConfigChange, containerRef }) => {
    const textRef = useRef<HTMLDivElement>(null);
    const interactionRef = useRef<any>(null);
    const [containerWidth, setContainerWidth] = useState(0);

    useEffect(() => {
        // M14-javítás (élőben talált hiba): a régi kód a callbackben
        // `containerRef.current!`-et használt — a ResizeObserver a lecsatlakozás
        // pillanatában is lőhet (React 18 a refet null-ra állítja, mielőtt a
        // cleanup lefutna) → „Cannot read properties of null (reading
        // 'getBoundingClientRect')" és a RAF-lánc a fő szálon akadt el.
        // Most a lokális `el`-t fogjuk (mint BookBinderPreview), null-checkkel.
        const el = containerRef.current;
        if (el) {
            const updateWidth = () => { if (el.isConnected) setContainerWidth(el.getBoundingClientRect().width); };
            const ro = new ResizeObserver(() => window.requestAnimationFrame(updateWidth));
            ro.observe(el);
            updateWidth();
            return () => ro.disconnect();
        }
    }, [containerRef]);

    if (!config) return null;

    const handleMouseDown = (e: any, mode: any) => {
        e.preventDefault();
        e.stopPropagation();
        onSelect(id);
        interactionRef.current = { mode, startX: e.clientX, startY: e.clientY, originalConfig: config };
        document.addEventListener('mousemove', handleMouseMove);
        document.addEventListener('mouseup', handleMouseUp);
    };

    const handleMouseMove = (e: any) => {
        if (!interactionRef.current || !containerRef.current) return;
        const { mode, startX, startY, originalConfig } = interactionRef.current;
        const rect = containerRef.current.getBoundingClientRect();
        
        const dx = (e.clientX - startX) / rect.width * 100;
        const dy = (e.clientY - startY) / rect.height * 100;

        if (mode === 'move') {
            onConfigChange({ x: originalConfig.x + dx, y: originalConfig.y + dy });
        } else if (mode === 'rotate') {
            const cx = rect.left + (originalConfig.x + originalConfig.width / 2) / 100 * rect.width;
            const cy = rect.top + (originalConfig.y) / 100 * rect.height;
            onConfigChange({ rotation: Math.atan2(e.clientY - cy, e.clientX - cx) * (180 / Math.PI) - 90 });
        } else if (mode.startsWith('resize')) {
            let nw = originalConfig.width;
            let nx = originalConfig.x;
            let nfs = originalConfig.fontSize;

            if (mode === 'resize-e') nw = Math.max(5, originalConfig.width + dx);
            else if (mode === 'resize-w') {
                const delta = Math.min(originalConfig.width - 5, -dx);
                nw = originalConfig.width + delta;
                nx = originalConfig.x - delta;
            }
            else if (mode === 'resize-n') {
                const factor = 1 - (dy / 20);
                nfs = Math.max(1, originalConfig.fontSize * factor);
            }
            else if (mode === 'resize-s') {
                const factor = 1 + (dy / 20);
                nfs = Math.max(1, originalConfig.fontSize * factor);
            }
            else if (mode.includes('nw')) {
                const delta = Math.min(originalConfig.width - 5, -dx);
                nw = originalConfig.width + delta;
                nx = originalConfig.x - delta;
                nfs = originalConfig.fontSize * (nw / originalConfig.width);
            }
            else if (mode.includes('ne')) {
                nw = Math.max(5, originalConfig.width + dx);
                nfs = originalConfig.fontSize * (nw / originalConfig.width);
            }
            else if (mode.includes('sw')) {
                const delta = Math.min(originalConfig.width - 5, -dx);
                nw = originalConfig.width + delta;
                nx = originalConfig.x - delta;
                nfs = originalConfig.fontSize * (nw / originalConfig.width);
            }
            else if (mode.includes('se')) {
                nw = Math.max(5, originalConfig.width + dx);
                nfs = originalConfig.fontSize * (nw / originalConfig.width);
            }

            onConfigChange({ width: nw, x: nx, fontSize: nfs });
        }
    };

    const handleMouseUp = () => {
        interactionRef.current = null;
        document.removeEventListener('mousemove', handleMouseMove);
        document.removeEventListener('mouseup', handleMouseUp);
    };

    const containerStyle: React.CSSProperties = {
        left: `${config.x}%`, 
        top: `${config.y}%`, 
        width: `${config.width}%`, 
        transform: `rotate(${config.rotation}deg)`, 
        color: config.color, 
        fontFamily: config.fontFamily, 
        fontSize: containerWidth > 0 ? `${(config.fontSize / 100) * containerWidth}px` : '12px', 
        textAlign: config.textAlign as any, 
        fontWeight: config.isBold ? 'bold' : 'normal', 
        fontStyle: config.isItalic ? 'italic' : 'normal', 
        position: 'absolute', 
        padding: '4px', 
        cursor: 'move', 
        userSelect: 'none', 
        lineHeight: '1.2', 
        whiteSpace: 'pre-wrap'
    };

    // Apply texture mask logic if image is present
    if (config.backgroundImage) {
        containerStyle.backgroundImage = `url(${config.backgroundImage})`;
        containerStyle.backgroundSize = 'cover';
        containerStyle.backgroundPosition = 'center';
        containerStyle.backgroundRepeat = 'no-repeat';
        containerStyle.WebkitBackgroundClip = 'text';
        containerStyle.backgroundClip = 'text';
        containerStyle.WebkitTextFillColor = 'transparent';
        containerStyle.color = 'transparent'; // Fallback
    }

    return (
        <div ref={textRef} style={containerStyle} onMouseDown={(e) => handleMouseDown(e, 'move')} onClick={(e) => { e.stopPropagation(); onSelect(id); }}>
            {text || <span className="opacity-50">{translate('editor.draggableText.placeholder')}</span>}
            {isSelected && (
                <div className="absolute -inset-1 border border-dashed border-indigo-500 pointer-events-none">
                    <div onMouseDown={(e) => handleMouseDown(e, 'rotate')} className="absolute -top-6 left-1/2 -translate-x-1/2 w-5 h-5 bg-white border border-indigo-500 rounded-full cursor-alias flex items-center justify-center pointer-events-auto shadow"><RotateCw className="w-3 h-3" /></div>
                    <div className="pointer-events-auto"><div onMouseDown={(e) => handleMouseDown(e, 'resize-nw')} className="absolute w-3 h-3 bg-white border border-indigo-600 rounded-full -top-1.5 -left-1.5 cursor-nw-resize" /></div>
                    <div className="pointer-events-auto"><div onMouseDown={(e) => handleMouseDown(e, 'resize-ne')} className="absolute w-3 h-3 bg-white border border-indigo-600 rounded-full -top-1.5 -right-1.5 cursor-ne-resize" /></div>
                    <div className="pointer-events-auto"><div onMouseDown={(e) => handleMouseDown(e, 'resize-sw')} className="absolute w-3 h-3 bg-white border border-indigo-600 rounded-full -bottom-1.5 -left-1.5 cursor-sw-resize" /></div>
                    <div className="pointer-events-auto"><div onMouseDown={(e) => handleMouseDown(e, 'resize-se')} className="absolute w-3 h-3 bg-white border border-indigo-600 rounded-full -bottom-1.5 -right-1.5 cursor-se-resize" /></div>
                    <div className="pointer-events-auto"><div onMouseDown={(e) => handleMouseDown(e, 'resize-n')} className="absolute w-3 h-3 bg-slate-100 border border-indigo-400 rounded-sm -top-1.5 left-1/2 -translate-x-1/2 cursor-n-resize" /></div>
                    <div className="pointer-events-auto"><div onMouseDown={(e) => handleMouseDown(e, 'resize-s')} className="absolute w-3 h-3 bg-slate-100 border border-indigo-400 rounded-sm -bottom-1.5 left-1/2 -translate-x-1/2 cursor-s-resize" /></div>
                    <div className="pointer-events-auto"><div onMouseDown={(e) => handleMouseDown(e, 'resize-w')} className="absolute w-3 h-3 bg-slate-100 border border-indigo-400 rounded-sm top-1/2 -translate-y-1/2 -left-1.5 cursor-w-resize" /></div>
                    <div className="pointer-events-auto"><div onMouseDown={(e) => handleMouseDown(e, 'resize-e')} className="absolute w-3 h-3 bg-slate-100 border border-indigo-400 rounded-sm top-1/2 -translate-y-1/2 -right-1.5 cursor-e-resize" /></div>
                </div>
            )}
        </div>
    );
};
