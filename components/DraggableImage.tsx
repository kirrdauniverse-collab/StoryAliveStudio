import React, { useRef } from 'react';
import { CoverImageElement } from '../types';

/**
 * M20-3b (2026-11-14): HÚZHATÓ/ÁTMÉRETEZHETŐ KÉP a borítón.
 * A felhasználó kérése: „nem csak ISBN számot lehetne rá tenni hanem
 * plusz elemeket is (JPG, PNG, GIF, BMP)". A DraggableText mintájára:
 *  - mozgatás a kép húzásával (%, konténerhez képest),
 *  - átméretezés jobb-alsó fogantyúból (aránytartó),
 *  - elforgatás felső fogantyúból,
 *  - áttetszőség/z-rend a tulajdonságsávból (a hívó kezeli).
 * Az állapot a config.coverImages[] eleme — mentéskor perzisztál.
 */
interface DraggableImageProps {
    element: CoverImageElement;
    isSelected: boolean;
    onSelect: (id: string) => void;
    /** Részleges módosítás (x/y/width/rotation…) visszairatása */
    onChange: (patch: Partial<CoverImageElement>) => void;
    /** Törlés gomb (kiválasztott állapotban) */
    onDelete: () => void;
    containerRef: React.RefObject<HTMLDivElement>;
}

export const DraggableImage: React.FC<DraggableImageProps> = ({ element, isSelected, onSelect, onChange, onDelete, containerRef }) => {
    const interactionRef = useRef<any>(null);

    const handleMouseDown = (e: React.MouseEvent, mode: 'move' | 'resize' | 'rotate') => {
        e.preventDefault();
        e.stopPropagation();
        onSelect(element.id);
        interactionRef.current = { mode, startX: e.clientX, startY: e.clientY, orig: { ...element } };
        document.addEventListener('mousemove', handleMouseMove as any);
        document.addEventListener('mouseup', handleMouseUp);
    };

    const handleMouseMove = (e: MouseEvent) => {
        if (!interactionRef.current || !containerRef.current) return;
        const { mode, startX, startY, orig } = interactionRef.current;
        const rect = containerRef.current.getBoundingClientRect();

        const dx = (e.clientX - startX) / rect.width * 100;
        const dy = (e.clientY - startY) / rect.height * 100;

        if (mode === 'move') {
            onChange({ x: orig.x + dx, y: orig.y + dy });
        } else if (mode === 'resize') {
            // Aránytartó átméretezés (szélesség %; a magasság a képarányból jön)
            onChange({ width: Math.max(3, Math.min(200, orig.width + dx)) });
        } else if (mode === 'rotate') {
            const cx = rect.left + (orig.x + orig.width / 2) / 100 * rect.width;
            const cy = rect.top + orig.y / 100 * rect.height + 20;
            onChange({ rotation: Math.atan2(e.clientY - cy, e.clientX - cx) * (180 / Math.PI) - 90 });
        }
    };

    const handleMouseUp = () => {
        interactionRef.current = null;
        document.removeEventListener('mousemove', handleMouseMove as any);
        document.removeEventListener('mouseup', handleMouseUp);
    };

    return (
        <div
            style={{
                position: 'absolute',
                left: `${element.x}%`,
                top: `${element.y}%`,
                width: `${element.width}%`,
                transform: `rotate(${element.rotation}deg)`,
                zIndex: 20 + (element.z || 0),
                opacity: element.opacity ?? 1,
                cursor: 'move',
                userSelect: 'none',
            }}
            onMouseDown={(e) => handleMouseDown(e, 'move')}
            onClick={(e) => { e.stopPropagation(); onSelect(element.id); }}
        >
            <img
                src={element.src}
                alt=""
                draggable={false}
                style={{ width: '100%', display: 'block', borderRadius: element.borderRadius || 0, pointerEvents: 'none' }}
            />
            {isSelected && (
                <div className="absolute -inset-0.5 border-2 border-dashed border-emerald-500 pointer-events-none">
                    {/* Forgató fogantyú */}
                    <div
                        onMouseDown={(e) => handleMouseDown(e, 'rotate')}
                        className="absolute -top-6 left-1/2 -translate-x-1/2 w-5 h-5 bg-white border border-emerald-500 rounded-full cursor-alias flex items-center justify-center pointer-events-auto shadow text-[10px] text-emerald-600"
                        title="Forgatás húzással"
                    >⟳</div>
                    {/* Átméretező fogantyú (aránytartó) */}
                    <div
                        onMouseDown={(e) => handleMouseDown(e, 'resize')}
                        className="absolute -bottom-1.5 -right-1.5 w-3.5 h-3.5 bg-white border border-emerald-600 rounded-full cursor-se-resize pointer-events-auto"
                        title="Átméretezés húzással (aránytartó)"
                    />
                    {/* Törlés */}
                    <div
                        onClick={(e) => { e.stopPropagation(); onDelete(); }}
                        className="absolute -top-2 -right-2 w-5 h-5 bg-red-500 text-white rounded-full cursor-pointer flex items-center justify-center text-[11px] font-black pointer-events-auto shadow"
                        title="Kép eltávolítása a borítóról"
                    >✕</div>
                </div>
            )}
        </div>
    );
};
