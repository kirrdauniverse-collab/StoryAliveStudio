import React, { useState, useEffect } from 'react';
import { X, Trash2, RotateCw, AlignLeft, AlignCenter, AlignRight, ZoomIn, ZoomOut, RefreshCcw, Type, MessageSquare, Wand2, Loader2 } from './Icons';
import { t as translate } from '../services/i18n';
import { generateIllustration } from '../services/geminiService';
import { getProviderSettings } from '../services/ai/aiBase';
import { IMAGE_QUALITY_BOOSTERS } from './ImageConstants';
import { logger } from '../services/loggerService';

interface TextEditorImageToolsProps {
    imageNode: HTMLImageElement | null;
    onClose: () => void;
    onUpdate: () => void;
}

type CaptionPosition = 'below' | 'above' | 'left' | 'right';

export const TextEditorImageTools: React.FC<TextEditorImageToolsProps> = ({ imageNode, onClose, onUpdate }) => {
    const [widthVal, setWidthVal] = useState(100);
    const [rotation, setRotation] = useState(0);
    const [isMirrored, setIsMirrored] = useState(false);
    // Felirat (caption) állapot
    const [hasCaption, setHasCaption] = useState(false);
    const [captionPosition, setCaptionPosition] = useState<CaptionPosition>('below');
    // Opcionális keret a felirat körül
    const [captionBorder, setCaptionBorder] = useState(false);
    // ─── A4 (2026-11-08, Kiro ImageEditPanel mintája): AI ÚJRAGENERÁLÁS ───
    // A beszúrt kép helyben cserélhető egy új AI-képre: a prompt-mező az eredeti
    // prompttal (img alt) előfeltöltve jelenik meg, a generálás pedig a kép src-
    // ját cseréli IN-PLACE (a méret/igazítás/felirat beállítások megmaradnak).
    const [regenPrompt, setRegenPrompt] = useState('');
    const [regenerating, setRegenerating] = useState(false);

    useEffect(() => {
        if (!imageNode) return;
        // Szélesség beolvasása
        const wStyle = imageNode.style.width;
        if (wStyle && wStyle.includes('%')) {
            setWidthVal(parseInt(wStyle));
        } else if (wStyle && wStyle.includes('px')) {
             setWidthVal(100); 
        } else {
            setWidthVal(100);
        }

        // Transzformációk beolvasása
        const transform = imageNode.style.transform || '';
        const rotMatch = transform.match(/rotate\((-?\d+)deg\)/);
        setRotation(rotMatch ? parseInt(rotMatch[1]) : 0);
        setIsMirrored(transform.includes('scaleX(-1)'));

        // Felirat állapot beolvasása
        const figure = imageNode.parentElement;
        if (figure && figure.tagName === 'FIGURE') {
            const figcaption = figure.querySelector('figcaption');
            setHasCaption(!!figcaption);
            const pos = (figure.getAttribute('data-caption-position') as CaptionPosition) || 'below';
            setCaptionPosition(pos);
            // Keret állapot beolvasása
            setCaptionBorder(figure.getAttribute('data-caption-border') === 'true');
        } else {
            setHasCaption(false);
            setCaptionPosition('below');
            setCaptionBorder(false);
        }

        // A4: az újragenerálási prompt-mezőt az eredeti prompttal (alt) töltjük elő
        setRegenPrompt(imageNode.getAttribute('alt') || '');
    }, [imageNode]);

    const updateStyle = (w: number, r: number, m: boolean) => {
        if (!imageNode) return;
        imageNode.style.width = `${w}%`;
        let t = `rotate(${r}deg)`;
        if (m) t += ' scaleX(-1)';
        imageNode.style.transform = t;
        onUpdate();
    };

    const handleWidth = (e: React.ChangeEvent<HTMLInputElement>) => {
        const val = parseInt(e.target.value);
        setWidthVal(val);
        updateStyle(val, rotation, isMirrored);
    };

    const handleRotate = (deg: number) => {
        const newRot = rotation + deg;
        setRotation(newRot);
        updateStyle(widthVal, newRot, isMirrored);
    };

    const handleMirror = () => {
        const newMirror = !isMirrored;
        setIsMirrored(newMirror);
        updateStyle(widthVal, rotation, newMirror);
    };

    const handleAlign = (type: 'left' | 'center' | 'right') => {
        if (!imageNode) return;
        // Ha a kép figure-ben van, az igazítást a figure-re alkalmazzuk
        const target = imageNode.parentElement?.tagName === 'FIGURE' ? imageNode.parentElement as HTMLElement : imageNode;
        target.style.display = 'block';
        if (type === 'center') {
            target.style.float = 'none';
            target.style.margin = '0 auto';
        } else if (type === 'left') {
            target.style.float = 'left';
            target.style.margin = '0 1em 1em 0';
        } else {
            target.style.float = 'right';
            target.style.margin = '0 0 1em 1em';
        }
        onUpdate();
    };

    // ════════════════════════════════════════════════════════════════════
    // FELIRAT (CAPTION) FUNKCIÓ
    // ════════════════════════════════════════════════════════════════════

    /** A CSS stílusok beállítása a figure elemre a pozíció alapján. */
    const applyCaptionPositionStyle = (figure: HTMLElement, position: CaptionPosition) => {
        const figcaption = figure.querySelector('figcaption') as HTMLElement | null;
        switch (position) {
            case 'below':
                figure.style.display = 'block';
                figure.style.flexDirection = '';
                figure.style.alignItems = '';
                if (figcaption) {
                    figcaption.style.display = 'block';
                    figcaption.style.textAlign = 'center';
                    figcaption.style.width = '100%';
                    figcaption.style.marginTop = '0.5em';
                    figcaption.style.marginBottom = '0';
                    figcaption.style.marginLeft = '0';
                    figcaption.style.marginRight = '0';
                    figcaption.style.flex = '';
                }
                break;
            case 'above':
                figure.style.display = 'flex';
                figure.style.flexDirection = 'column-reverse';
                figure.style.alignItems = 'center';
                if (figcaption) {
                    figcaption.style.display = 'block';
                    figcaption.style.textAlign = 'center';
                    figcaption.style.width = '100%';
                    figcaption.style.marginTop = '0';
                    figcaption.style.marginBottom = '0.5em';
                    figcaption.style.marginLeft = '0';
                    figcaption.style.marginRight = '0';
                    figcaption.style.flex = '';
                }
                break;
            case 'left':
                figure.style.display = 'flex';
                figure.style.flexDirection = 'row';
                figure.style.alignItems = 'flex-start';
                if (figcaption) {
                    figcaption.style.display = 'block';
                    figcaption.style.textAlign = 'left';
                    figcaption.style.width = 'auto';
                    figcaption.style.flex = '1';
                    figcaption.style.marginTop = '0';
                    figcaption.style.marginBottom = '0';
                    figcaption.style.marginLeft = '0.5em';
                    figcaption.style.marginRight = '0';
                }
                break;
            case 'right':
                figure.style.display = 'flex';
                figure.style.flexDirection = 'row-reverse';
                figure.style.alignItems = 'flex-start';
                if (figcaption) {
                    figcaption.style.display = 'block';
                    figcaption.style.textAlign = 'left';
                    figcaption.style.width = 'auto';
                    figcaption.style.flex = '1';
                    figcaption.style.marginTop = '0';
                    figcaption.style.marginBottom = '0';
                    figcaption.style.marginLeft = '0';
                    figcaption.style.marginRight = '0.5em';
                }
                break;
        }
        figure.setAttribute('data-caption-position', position);
    };

    /** Felirat hozzáadása a képhez.
     *  A képet egy <figure> elembe csomagolja, és hozzáad egy
     *  szerkeszthető <figcaption> elemet. */
    const handleAddCaption = () => {
        if (!imageNode) return;
        const parent = imageNode.parentElement;
        // Ha már figure-ben van, ne csináljunk semmit
        if (parent && parent.tagName === 'FIGURE') return;

        // Figure létrehozása
        const figure = document.createElement('figure');
        figure.style.margin = imageNode.style.margin || '1.5em auto';
        figure.style.maxWidth = '100%';

        // A kép margin-jét átörökítjük a figure-re, a képét töröljük
        const imgMargin = imageNode.style.margin;
        const imgFloat = imageNode.style.float;
        imageNode.style.margin = '0';
        imageNode.style.float = 'none';

        // Kép beszúrása a figure-be
        parent?.insertBefore(figure, imageNode);
        figure.appendChild(imageNode);

        // Figcaption létrehozása
        const figcaption = document.createElement('figcaption');
        figcaption.setAttribute('contenteditable', 'true');
        figcaption.setAttribute('data-placeholder', 'Ide írd a feliratot...');
        figcaption.textContent = 'Ide írd a feliratot...';
        figcaption.style.fontSize = '0.85em';
        figcaption.style.color = '#999';
        figcaption.style.fontStyle = 'italic';
        figcaption.style.padding = '0.25em 0.5em';
        figcaption.style.cursor = 'text';
        // Nincs outline alapértelmezésben — a keret opcionális.
        figcaption.style.borderRadius = '4px';

        // ── HIBA JAVÍTÁS (2026-10-12, "Ide írd a feliratot nem törlődik") ──
        // KORÁBBAN: a focus esemény csak egyszer futott le, és a React
        // újra renderelése törölhette az eseménykezelőket. Emellett a focus
        // nem biztos, hogy bekövetkezik (pl. tab nélküli kattintás).
        // MOSTANTÓL: az input esemény figyeli, hogy a felhasználó elkezdett
        // gépelni. Ha az első gépeléskor még a placeholder szöveg van,
        // töröljük. Ez sokkal megbízhatóbb, mint a focus.
        let placeholderCleared = false;
        figcaption.addEventListener('focus', () => {
            // Ha még a placeholder szöveg van és még nem töröltük,
            // jelöljük ki, hogy a felhasználó könnyen felülírhassa.
            if (!placeholderCleared && figcaption.textContent === 'Ide írd a feliratot...') {
                // Kijelöljük az egész szöveget, hogy az első gombnyomás felülírja
                const range = document.createRange();
                range.selectNodeContents(figcaption);
                const sel = window.getSelection();
                sel?.removeAllRanges();
                sel?.addRange(range);
            }
        });
        figcaption.addEventListener('input', () => {
            // Ha a felhasználó elkezdett gépelni és a placeholder még
            // nincs törölve, töröljük a jelzést.
            if (!placeholderCleared && figcaption.textContent !== 'Ide írd a feliratot...') {
                placeholderCleared = true;
                // A szöveg színe visszavált normálra (nem placeholder)
                figcaption.style.color = '';
                figcaption.style.fontStyle = '';
            }
            onUpdate();
        });
        figcaption.addEventListener('blur', () => {
            // Ha üres, tegyük vissza a placeholder szöveget
            if (!figcaption.textContent?.trim()) {
                figcaption.textContent = 'Ide írd a feliratot...';
                figcaption.style.color = '#999';
                figcaption.style.fontStyle = 'italic';
                placeholderCleared = false;
            }
        });
        figure.appendChild(figcaption);

        // Pozíció stílus beállítása
        applyCaptionPositionStyle(figure, captionPosition);

        // Ha a kép float-olt volt, a figure-t is float-oljuk
        if (imgFloat && imgFloat !== 'none') {
            figure.style.float = imgFloat;
            figure.style.margin = imgMargin;
        }

        setHasCaption(true);
        onUpdate();
    };

    /** Felirat pozíciójának módosítása. */
    const handleChangeCaptionPosition = (position: CaptionPosition) => {
        if (!imageNode) return;
        const figure = imageNode.parentElement;
        if (!figure || figure.tagName !== 'FIGURE') return;
        applyCaptionPositionStyle(figure, position);
        setCaptionPosition(position);
        onUpdate();
    };

    /** Felirat eltávolítása — a figure-t kibontjuk, a kép visszakerül
     *  a eredeti helyére, a figcaption törlődik. */
    const handleRemoveCaption = () => {
        if (!imageNode) return;
        // A kép referenciáját elmentjük, mert a DOM módosítás után
        // az imageNode state esetleg érvénytelenné válhat.
        const img = imageNode;
        const figure = img.parentElement;
        if (!figure || figure.tagName !== 'FIGURE') return;

        // A kép stílusainak visszaállítása (margin, float a figure-ből)
        const figureMargin = figure.style.margin;
        const figureFloat = figure.style.float;
        img.style.margin = figureMargin || '1.5em auto';
        if (figureFloat && figureFloat !== 'none') {
            img.style.float = figureFloat;
        }
        img.style.display = 'block';

        // A kép kihelyezése a figure-ből a figure elé,
        // majd a figure (a figcaption-nel) eltávolítása.
        // FONTOS: először insertBefore, utána remove — így a kép megmarad.
        const figureParent = figure.parentElement;
        if (figureParent) {
            figureParent.insertBefore(img, figure);
            figure.remove();
        }

        setHasCaption(false);
        onUpdate();
    };

    /** Opcionális keret be/ki kapcsolása a felirat körül. */
    const handleToggleBorder = () => {
        if (!imageNode) return;
        const figure = imageNode.parentElement;
        if (!figure || figure.tagName !== 'FIGURE') return;
        const figcaption = figure.querySelector('figcaption') as HTMLElement | null;
        if (!figcaption) return;
        const newBorder = !captionBorder;
        if (newBorder) {
            figcaption.style.border = '1px dashed #ccc';
            figcaption.style.padding = '0.5em 0.75em';
            figure.setAttribute('data-caption-border', 'true');
        } else {
            figcaption.style.border = '';
            figcaption.style.padding = '0.25em 0.5em';
            figure.removeAttribute('data-caption-border');
        }
        setCaptionBorder(newBorder);
        onUpdate();
    };

    const handleDelete = () => {
        if (!imageNode) return;
        if(confirm("Biztosan törlöd a képet?")) {
            onUpdate(); 
            // Ha a kép figure-ben van, a teljes figure-t töröljük
            const figure = imageNode.parentElement;
            if (figure && figure.tagName === 'FIGURE') {
                figure.remove();
            } else {
                imageNode.remove();
            }
            onUpdate();
            onClose();
        }
    };

    // ─── A4: AI ÚJRAGENERÁLÁS A KÉP HELYÉN ─────────────────────────────
    // A Kiro ImageEditPanel.handleAIRegenerate mintája: a kép <img src>-ját
    // cseréljük az újonnan generáltra, a többi beállítás (méret, igazítás,
    // felirat) érintetlen marad. A képarányt a meglévő kép természetes
    // méretéből származtatjuk (max 1024-es oldalbezetéssel).
    const handleAIRegenerate = async () => {
        if (!imageNode || !regenPrompt.trim() || regenerating) return;
        setRegenerating(true);
        try {
            const nw = imageNode.naturalWidth || 1024;
            const nh = imageNode.naturalHeight || 1024;
            const scale = Math.min(1, 1024 / Math.max(nw, nh));
            const dims = { width: Math.max(256, Math.round(nw * scale)), height: Math.max(256, Math.round(nh * scale)) };
            const finalPrompt = `${regenPrompt.trim()}, ${IMAGE_QUALITY_BOOSTERS}`;
            const settings = getProviderSettings();
            const modelId = settings.defaultImageModel || settings.imageModel || 'auto';
            logger.info(`[A4 kép-újragenerálás] ${dims.width}x${dims.height}, modell: ${modelId}`, "ImageTools");
            const newUrl = await generateIllustration(finalPrompt, '1:1' as any, undefined, modelId === 'auto' ? undefined : modelId, dims);
            if (newUrl && (newUrl.startsWith('http') || newUrl.startsWith('data:image'))) {
                imageNode.src = newUrl;
                imageNode.setAttribute('alt', regenPrompt.trim().substring(0, 100));
                onUpdate();
            }
        } catch (e: any) {
            logger.error(`A4 kép-újragenerálás hiba: ${e?.message || e}`, "ImageTools");
            alert('A kép újragenerálása sikertelen: ' + (e?.message || 'ismeretlen hiba'));
        } finally {
            setRegenerating(false);
        }
    };

    if (!imageNode) return null;

    return (
        <div className="absolute top-24 left-1/2 -translate-x-1/2 z-[200] bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-600 rounded-xl shadow-2xl p-4 animate-fade-in flex flex-col gap-4 w-72" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-center border-b border-zinc-100 dark:border-zinc-700 pb-2">
                <h3 className="font-bold text-zinc-800 dark:text-white text-sm">Kép Szerkesztése</h3>
                <button onClick={onClose} className="text-zinc-400 hover:text-zinc-600"><X className="w-4 h-4" /></button>
            </div>

            {/* Zoom / Méret */}
            <div className="space-y-1">
                <div className="flex justify-between text-[10px] uppercase font-bold text-zinc-500">
                    <span>Méret</span>
                    <span>{widthVal}%</span>
                </div>
                <div className="flex items-center gap-2">
                    <ZoomOut className="w-4 h-4 text-zinc-400" />
                    <input 
                        type="range" min="10" max="100" step="5" 
                        value={widthVal} onChange={handleWidth}
                        className="flex-1 h-1.5 bg-zinc-200 dark:bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-indigo-600"
                    />
                    <ZoomIn className="w-4 h-4 text-zinc-400" />
                </div>
            </div>

            {/* Igazítás */}
            <div className="bg-zinc-100 dark:bg-zinc-700/50 p-1 rounded-lg flex justify-between">
                <button onClick={() => handleAlign('left')} className="p-2 hover:bg-white dark:hover:bg-zinc-600 rounded flex-1 flex justify-center text-zinc-600 dark:text-zinc-300" title="Balra igazítás"><AlignLeft className="w-4 h-4" /></button>
                <button onClick={() => handleAlign('center')} className="p-2 hover:bg-white dark:hover:bg-zinc-600 rounded flex-1 flex justify-center text-zinc-600 dark:text-zinc-300" title="Középre igazítás"><AlignCenter className="w-4 h-4" /></button>
                <button onClick={() => handleAlign('right')} className="p-2 hover:bg-white dark:hover:bg-zinc-600 rounded flex-1 flex justify-center text-zinc-600 dark:text-zinc-300" title="Jobbra igazítás"><AlignRight className="w-4 h-4" /></button>
            </div>

            {/* Transzformáció */}
            <div className="flex gap-2">
                <button onClick={() => handleRotate(-90)} className="flex-1 py-2 bg-zinc-100 dark:bg-zinc-700 rounded hover:bg-zinc-200 dark:hover:bg-zinc-600 text-zinc-700 dark:text-zinc-200 text-xs font-bold flex items-center justify-center gap-1">
                    <RotateCw className="w-3 h-3 -scale-x-100" /> Balra
                </button>
                <button onClick={() => handleRotate(90)} className="flex-1 py-2 bg-zinc-100 dark:bg-zinc-700 rounded hover:bg-zinc-200 dark:hover:bg-zinc-600 text-zinc-700 dark:text-zinc-200 text-xs font-bold flex items-center justify-center gap-1">
                    <RotateCw className="w-3 h-3" /> Jobbra
                </button>
                <button onClick={handleMirror} className={`flex-1 py-2 rounded text-xs font-bold flex items-center justify-center gap-1 transition-colors ${isMirrored ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900 dark:text-indigo-300' : 'bg-zinc-100 dark:bg-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-zinc-600'}`}>
                    <RefreshCcw className="w-3 h-3" /> Tükör
                </button>
            </div>

            {/* ═════ FELIRAT (CAPTION) FUNKCIÓ ═════ */}
            <div className="border-t border-zinc-200 dark:border-zinc-700 pt-3 space-y-2">
                <div className="flex items-center gap-2 text-[10px] uppercase font-bold text-zinc-500">
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>Felirat</span>
                </div>

                {!hasCaption ? (
                    /* Nincs felirat — "Hozzáadás" gomb */
                    <button
                        onClick={handleAddCaption}
                        className="w-full py-2 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-900/30 dark:hover:bg-indigo-900/50 text-indigo-600 dark:text-indigo-300 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors border border-indigo-200 dark:border-indigo-800"
                    >
                        <Type className="w-3.5 h-3.5" />
                        Felirat hozzáadása
                    </button>
                ) : (
                    /* Van felirat — pozíció választó + eltávolítás */
                    <>
                        <div className="grid grid-cols-4 gap-1">
                            <button
                                onClick={() => handleChangeCaptionPosition('above')}
                                className={`py-1.5 px-1 text-[9px] rounded font-bold transition-colors ${captionPosition === 'above' ? 'bg-indigo-600 text-white' : 'bg-zinc-100 dark:bg-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-600'}`}
                                title="Felirat a kép felett"
                            >
                                ↑<br/>Felett
                            </button>
                            <button
                                onClick={() => handleChangeCaptionPosition('below')}
                                className={`py-1.5 px-1 text-[9px] rounded font-bold transition-colors ${captionPosition === 'below' ? 'bg-indigo-600 text-white' : 'bg-zinc-100 dark:bg-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-600'}`}
                                title="Felirat a kép alatt"
                            >
                                ↓<br/>Alatta
                            </button>
                            <button
                                onClick={() => handleChangeCaptionPosition('left')}
                                className={`py-1.5 px-1 text-[9px] rounded font-bold transition-colors ${captionPosition === 'left' ? 'bg-indigo-600 text-white' : 'bg-zinc-100 dark:bg-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-600'}`}
                                title="Felirat a kép bal oldalán"
                            >
                                ←<br/>Balra
                            </button>
                            <button
                                onClick={() => handleChangeCaptionPosition('right')}
                                className={`py-1.5 px-1 text-[9px] rounded font-bold transition-colors ${captionPosition === 'right' ? 'bg-indigo-600 text-white' : 'bg-zinc-100 dark:bg-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-600'}`}
                                title="Felirat a kép jobb oldalán"
                            >
                                →<br/>Jobbra
                            </button>
                        </div>
                        <p className="text-[9px] text-zinc-400 italic text-center">
                            Kattints a feliratra a szerkesztéséhez
                        </p>
                        {/* Opcionális keret a felirat körül */}
                        <label className="flex items-center justify-between cursor-pointer p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800">
                            <span className="text-[10px] font-bold text-zinc-600 dark:text-zinc-400">Keret a felirat körül</span>
                            <input
                                type="checkbox"
                                checked={captionBorder}
                                onChange={handleToggleBorder}
                                className="rounded text-indigo-600"
                            />
                        </label>
                        <button
                            onClick={handleRemoveCaption}
                            className="w-full py-1.5 bg-zinc-100 dark:bg-zinc-700 hover:bg-zinc-200 dark:hover:bg-zinc-600 text-zinc-600 dark:text-zinc-300 rounded text-[10px] font-bold transition-colors"
                        >
                            Felirat eltávolítása
                        </button>
                    </>
                )}
            </div>

            {/* ═══ A4: AI ÚJRAGENERÁLÁS ═══ */}
            <div className="border-t border-zinc-200 dark:border-zinc-700 pt-3 space-y-2">
                <div className="flex items-center gap-2 text-[10px] uppercase font-bold text-zinc-500">
                    <Wand2 className="w-3.5 h-3.5" />
                    <span>AI újragenerálás</span>
                </div>
                <textarea
                    value={regenPrompt}
                    onChange={(e) => setRegenPrompt(e.target.value)}
                    className="w-full h-16 p-2 border border-zinc-200 dark:border-zinc-600 rounded-lg bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 text-[11px] resize-none outline-none focus:border-indigo-500"
                    placeholder="Mit lásson a új kép? (az eredeti prompt szerkeszthető)…"
                />
                <button
                    onClick={handleAIRegenerate}
                    disabled={regenerating || !regenPrompt.trim()}
                    className="w-full py-2 bg-emerald-600 hover:bg-emerald-700 disabled:bg-zinc-400 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors shadow"
                    title="A kép ugyanitt, ugyanilyen méretben cserélődik az új AI-képre"
                >
                    {regenerating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
                    {regenerating ? 'Generálás…' : 'Új kép készítése'}
                </button>
                <p className="text-[9px] text-zinc-400 italic text-center">A kép helyben cserélődik — a méret, igazítás és felirat megmarad.</p>
            </div>

            <button onClick={handleDelete} className="w-full py-2.5 mt-2 bg-red-50 hover:bg-red-100 dark:bg-red-900/20 dark:hover:bg-red-900/40 text-red-600 dark:text-red-400 rounded-lg font-bold text-sm flex items-center justify-center gap-2 transition-colors border border-red-200 dark:border-red-900/50">
                <Trash2 className="w-4 h-4" /> {translate('common.delete')}
            </button>
        </div>
    );
};
