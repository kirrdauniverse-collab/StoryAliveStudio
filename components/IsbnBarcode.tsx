/**
 * IsbnBarcode.tsx — ISBN vonalkód generátor a BookBinderCover-hez.
 *
 * EAN-13 vonalkódot generál az ISBN számból, SVG formátumban.
 * A vonalkód mozgatható a borító konténeren belül (DraggableText-hez hasonlóan).
 *
 * Használat:
 *   <IsbnBarcode
 *     isbn="9789631234567"
 *     position={{ x: 20, y: 280 }}
 *     onPositionChange={(pos) => setConfig({ ...config, barcodePosition: pos })}
 *     scale={1}
 *     onScaleChange={(s) => setConfig({ ...config, barcodeScale: s })}
 *     containerRef={backContainerRef}
 *   />
 */

import React, { useRef, useEffect, useState, useCallback } from 'react';

export interface BarcodePosition {
    x: number;
    y: number;
}

interface IsbnBarcodeProps {
    isbn: string;
    position: BarcodePosition;
    onPositionChange: (pos: BarcodePosition) => void;
    scale: number;
    onScaleChange: (s: number) => void;
    containerRef: React.RefObject<HTMLDivElement>;
    visible: boolean;
}

// EAN-13 kódolási táblázatok
const L_CODES: number[][] = [
    [3,2,1,1], [2,2,2,1], [2,1,2,2], [1,4,1,1], [1,1,3,2],
    [1,2,3,1], [4,1,1,1], [1,3,1,2], [3,1,2,1], [1,2,1,3]
];

const G_CODES: number[][] = [
    [1,1,2,3], [1,2,2,2], [2,2,1,2], [1,1,4,1], [2,3,1,1],
    [1,3,2,1], [4,1,1,1], [1,1,1,4], [3,1,1,2], [1,1,2,3]
];

// Az első számjegy alapján a bal oldali számjegyek L/G mintája
const PARITY_TABLE: number[][] = [
    [0,0,0,0,0,0], // 0
    [0,1,0,1,1,1], // 1
    [0,1,1,0,1,1], // 2
    [0,1,1,1,0,1], // 3
    [0,1,1,1,1,0], // 4
    [0,1,0,1,1,1], // 5 (ugyanaz mint 1, de ritka)
    [0,1,1,0,1,1], // 6
    [0,1,1,1,0,1], // 7
    [0,1,1,1,1,0], // 8
    [0,1,0,1,1,1], // 9
];

/** Generálja az EAN-13 vonalkód SVG útvonalakat. */
function generateEAN13Bars(isbn: string): { bars: React.ReactNode[], width: number } {
    // Az ISBN-13 az EAN-13 formátum: 13 számjegy
    const digits = isbn.replace(/[^0-9]/g, '').split('').map(Number);

    if (digits.length !== 13) {
        return { bars: [], width: 0 };
    }

    const barWidth = 2; // px per modul
    const bars: React.ReactNode[] = [];
    let x = 0;
    let key = 0;

    // Bal oldali őrszema (start guard): 1-1-1
    bars.push(<rect key={key++} x={x} y={0} width={barWidth} height={100} fill="black" />);
    x += barWidth * 2;
    bars.push(<rect key={key++} x={x} y={0} width={barWidth} height={100} fill="black" />);
    x += barWidth;

    // Első 6 számjegy (L vagy G kódolás)
    const firstDigit = digits[0];
    const parityPattern = PARITY_TABLE[firstDigit] || PARITY_TABLE[0];

    for (let i = 1; i <= 6; i++) {
        const digit = digits[i];
        const isG = parityPattern[i - 1] === 1;
        const code = isG ? G_CODES[digit] : L_CODES[digit];

        for (let j = 0; j < 4; j++) {
            if (j % 2 === 0) {
                // Fekete sáv
                bars.push(<rect key={key++} x={x} y={0} width={code[j] * barWidth} height={100} fill="black" />);
            }
            x += code[j] * barWidth;
        }
    }

    // Középső őrszema (center guard): 1-1-1-1-1
    x += barWidth;
    bars.push(<rect key={key++} x={x} y={0} width={barWidth} height={100} fill="black" />);
    x += barWidth * 2;
    bars.push(<rect key={key++} x={x} y={0} width={barWidth} height={100} fill="black" />);
    x += barWidth;

    // Utolsó 6 számjegy (R kódolás — mindig L tükör)
    for (let i = 7; i <= 12; i++) {
        const digit = digits[i];
        const code = L_CODES[digit];

        for (let j = 0; j < 4; j++) {
            if (j % 2 === 1) {
                // Fekete sáv (tükör)
                bars.push(<rect key={key++} x={x} y={0} width={code[j] * barWidth} height={100} fill="black" />);
            }
            x += code[j] * barWidth;
        }
    }

    // Jobb oldali őrszema (end guard): 1-1-1
    bars.push(<rect key={key++} x={x} y={0} width={barWidth} height={100} fill="black" />);
    x += barWidth * 2;
    bars.push(<rect key={key++} x={x} y={0} width={barWidth} height={100} fill="black" />);
    x += barWidth;

    return { bars, width: x };
}

export const IsbnBarcode: React.FC<IsbnBarcodeProps> = ({
    isbn,
    position,
    onPositionChange,
    scale,
    onScaleChange,
    containerRef,
    visible
}) => {
    const barcodeRef = useRef<HTMLDivElement>(null);
    const isDragging = useRef(false);
    const dragStart = useRef({ x: 0, y: 0, posX: 0, posY: 0 });
    const [isSelected, setIsSelected] = useState(false);

    const { bars, width: barcodeWidth } = generateEAN13Bars(isbn);

    const handleMouseDown = useCallback((e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        isDragging.current = true;
        dragStart.current = {
            x: e.clientX,
            y: e.clientY,
            posX: position.x,
            posY: position.y
        };
        setIsSelected(true);
    }, [position.x, position.y]);

    useEffect(() => {
        if (!visible) return;

        const handleMouseMove = (e: MouseEvent) => {
            if (!isDragging.current || !containerRef.current) return;
            e.preventDefault();

            const dx = (e.clientX - dragStart.current.x) / scale;
            const dy = (e.clientY - dragStart.current.y) / scale;

            const containerRect = containerRef.current.getBoundingClientRect();
            const maxX = containerRect.width / scale - barcodeWidth - 10;
            const maxY = containerRect.height / scale - 120;

            const newX = Math.max(0, Math.min(maxX, dragStart.current.posX + dx));
            const newY = Math.max(0, Math.min(maxY, dragStart.current.posY + dy));

            onPositionChange({ x: newX, y: newY });
        };

        const handleMouseUp = () => {
            isDragging.current = false;
        };

        const handleClickOutside = (e: MouseEvent) => {
            if (barcodeRef.current && !barcodeRef.current.contains(e.target as Node)) {
                setIsSelected(false);
            }
        };

        document.addEventListener('mousemove', handleMouseMove);
        document.addEventListener('mouseup', handleMouseUp);
        document.addEventListener('mousedown', handleClickOutside);

        return () => {
            document.removeEventListener('mousemove', handleMouseMove);
            document.removeEventListener('mouseup', handleMouseUp);
            document.removeEventListener('mousedown', handleClickOutside);
        };
    }, [visible, scale, barcodeWidth, containerRef, onPositionChange]);

    if (!visible || !isbn || isbn.replace(/[^0-9]/g, '').length !== 13) return null;

    const digits = isbn.replace(/[^0-9]/g, '');

    return (
        <div
            ref={barcodeRef}
            onMouseDown={handleMouseDown}
            style={{
                position: 'absolute',
                left: `${position.x}px`,
                top: `${position.y}px`,
                transform: `scale(${scale})`,
                transformOrigin: 'top left',
                cursor: isDragging.current ? 'grabbing' : 'grab',
                userSelect: 'none',
                backgroundColor: 'white',
                padding: '4px 6px',
                borderRadius: '2px',
                boxShadow: isSelected ? '0 0 0 2px #4f46e5' : 'none',
                zIndex: 50,
            }}
        >
            {/* Vonalkód SVG */}
            <svg
                width={barcodeWidth}
                height={70}
                viewBox={`0 0 ${barcodeWidth} 100`}
                style={{ display: 'block' }}
            >
                {bars}
            </svg>
            {/* ISBN szám a vonalkód alatt */}
            <div style={{
                fontFamily: 'monospace',
                fontSize: '10px',
                textAlign: 'center',
                width: barcodeWidth,
                color: 'black',
                marginTop: '2px',
                letterSpacing: '1px'
            }}>
                ISBN {digits.substring(0,3)}-{digits.substring(3,4)}-{digits.substring(4,9)}-{digits.substring(9,12)}-{digits.substring(12)}
            </div>
            {/* Méretező gombok ha kijelölt */}
            {isSelected && (
                <div style={{ position: 'absolute', top: '-20px', right: '-5px', display: 'flex', gap: '2px' }}>
                    <button
                        onMouseDown={(e) => { e.stopPropagation(); }}
                        onClick={(e) => { e.stopPropagation(); onScaleChange(Math.max(0.5, scale - 0.1)); }}
                        style={{
                            width: '18px', height: '18px',
                            border: '1px solid #4f46e5', borderRadius: '3px',
                            backgroundColor: 'white', cursor: 'pointer',
                            fontSize: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center',
                            color: '#4f46e5', padding: 0
                        }}
                    >−</button>
                    <button
                        onMouseDown={(e) => { e.stopPropagation(); }}
                        onClick={(e) => { e.stopPropagation(); onScaleChange(Math.min(3, scale + 0.1)); }}
                        style={{
                            width: '18px', height: '18px',
                            border: '1px solid #4f46e5', borderRadius: '3px',
                            backgroundColor: 'white', cursor: 'pointer',
                            fontSize: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center',
                            color: '#4f46e5', padding: 0
                        }}
                    >+</button>
                </div>
            )}
        </div>
    );
};
