import React, { useState, useEffect } from 'react';
import { X, Upload, ArrowUp, ArrowDown, FileText, Calendar, FileType, Alphabet } from './Icons';
import { t as translate } from '../services/i18n';

// ─────────────────────────────────────────────────────────────────────────
// MultiImportModal — Több dokumentum importálásának modalja
// ─────────────────────────────────────────────────────────────────────────
// Lehetőségek:
//   1. Több fájl kijelölése importáláskor
//   2. Sorrend kiválasztása: ABC, méret, dátum szerint (csökkenő/növekvő)
//   3. Formázás kiválasztása: melyik fájl formázását alkalmazza az összefűzött tartalomra
//   4. Opcionális: fájlonkénti formázás megtartása (ha a formátumok kompatibilisek)
// ─────────────────────────────────────────────────────────────────────────

type SortOrder = 'name-asc' | 'name-desc' | 'size-asc' | 'size-desc' | 'date-asc' | 'date-desc';

interface MultiImportModalProps {
    show: boolean;
    files: File[];
    onClose: () => void;
    onConfirm: (sortedFiles: File[], formatIndex: number, keepFormats: boolean) => void;
}

export const MultiImportModal: React.FC<MultiImportModalProps> = ({
    show, files, onClose, onConfirm
}) => {
    const [sortOrder, setSortOrder] = useState<SortOrder>('name-asc');
    const [sortedFiles, setSortedFiles] = useState<File[]>(files);
    const [formatIndex, setFormatIndex] = useState(0);
    const [keepFormats, setKeepFormats] = useState(false);

    useEffect(() => {
        if (files.length > 0) {
            setSortedFiles([...files]);
            setFormatIndex(0);
        }
    }, [files]);

    // Fájlok sorrendezése a kiválasztott szempont szerint
    const sortFiles = (order: SortOrder) => {
        setSortOrder(order);
        const sorted = [...files];
        switch (order) {
            case 'name-asc':
                sorted.sort((a, b) => a.name.localeCompare(b.name));
                break;
            case 'name-desc':
                sorted.sort((a, b) => b.name.localeCompare(a.name));
                break;
            case 'size-asc':
                sorted.sort((a, b) => a.size - b.size);
                break;
            case 'size-desc':
                sorted.sort((a, b) => b.size - a.size);
                break;
            case 'date-asc':
                sorted.sort((a, b) => a.lastModified - b.lastModified);
                break;
            case 'date-desc':
                sorted.sort((a, b) => b.lastModified - a.lastModified);
                break;
        }
        setSortedFiles(sorted);
    };

    // Egy fájl mozgatása felfelé
    const moveUp = (index: number) => {
        if (index === 0) return;
        const newFiles = [...sortedFiles];
        [newFiles[index - 1], newFiles[index]] = [newFiles[index], newFiles[index - 1]];
        setSortedFiles(newFiles);
    };

    // Egy fájl mozgatása lefelé
    const moveDown = (index: number) => {
        if (index === sortedFiles.length - 1) return;
        const newFiles = [...sortedFiles];
        [newFiles[index], newFiles[index + 1]] = [newFiles[index + 1], newFiles[index]];
        setSortedFiles(newFiles);
    };

    // Fájlméret formázása (KB, MB)
    const formatSize = (bytes: number): string => {
        if (bytes < 1024) return bytes + ' B';
        if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
        return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
    };

    // Dátum formázása
    const formatDate = (timestamp: number): string => {
        const d = new Date(timestamp);
        return d.toLocaleDateString('hu-HU') + ' ' + d.toLocaleTimeString('hu-HU', { hour: '2-digit', minute: '2-digit' });
    };

    // Fájlkiterjesztés kinyerése
    const getExtension = (filename: string): string => {
        return filename.split('.').pop()?.toUpperCase() || '';
    };

    // Ellenőrizzük, hogy a fájlok kompatibilisek-e (ugyanaz a formátum)
    const areCompatible = (): boolean => {
        if (files.length < 2) return true;
        const exts = files.map(f => f.name.split('.').pop()?.toLowerCase());
        return exts.every(e => e === exts[0]);
    };

    if (!show || files.length === 0) return null;

    return (
        <div className="fixed inset-0 z-[300] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
            <div
                className="bg-[var(--ui-bg)] rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto border border-[var(--ui-border)] p-5"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Header */}
                <div className="flex justify-between items-center mb-4 border-b border-zinc-200 dark:border-zinc-700 pb-3">
                    <h2 className="text-lg font-bold text-zinc-800 dark:text-white flex items-center gap-2">
                        <Upload className="w-5 h-5 text-indigo-600" />
                        Több dokumentum importálása
                    </h2>
                    <button onClick={onClose} className="text-zinc-400 hover:text-red-500 transition-colors">
                        <X className="w-5 h-5" />
                    </button>
                </div>

                <p className="text-xs text-zinc-500 dark:text-zinc-400 mb-4">
                    {files.length} fájl kiválasztva. Állítsd be a sorrendet és a formázást, majd kattints az "Importálás" gombra.
                </p>

                {/* Sorrendezés */}
                <div className="mb-4">
                    <label className="text-xs font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider mb-2 block">
                        Sorrend
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                        <button
                            onClick={() => sortFiles('name-asc')}
                            className={`py-2 px-2 text-[10px] rounded font-bold transition-colors ${
                                sortOrder === 'name-asc'
                                    ? 'bg-indigo-600 text-white'
                                    : 'bg-zinc-100 dark:bg-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-600'
                            }`}
                        >
                            Név ↑ (A→Z)
                        </button>
                        <button
                            onClick={() => sortFiles('name-desc')}
                            className={`py-2 px-2 text-[10px] rounded font-bold transition-colors ${
                                sortOrder === 'name-desc'
                                    ? 'bg-indigo-600 text-white'
                                    : 'bg-zinc-100 dark:bg-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-600'
                            }`}
                        >
                            Név ↓ (Z→A)
                        </button>
                        <button
                            onClick={() => sortFiles('size-asc')}
                            className={`py-2 px-2 text-[10px] rounded font-bold transition-colors ${
                                sortOrder === 'size-asc'
                                    ? 'bg-indigo-600 text-white'
                                    : 'bg-zinc-100 dark:bg-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-600'
                            }`}
                        >
                            Méret ↑ (kicsi→nagy)
                        </button>
                        <button
                            onClick={() => sortFiles('size-desc')}
                            className={`py-2 px-2 text-[10px] rounded font-bold transition-colors ${
                                sortOrder === 'size-desc'
                                    ? 'bg-indigo-600 text-white'
                                    : 'bg-zinc-100 dark:bg-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-600'
                            }`}
                        >
                            Méret ↓ (nagy→kicsi)
                        </button>
                        <button
                            onClick={() => sortFiles('date-asc')}
                            className={`py-2 px-2 text-[10px] rounded font-bold transition-colors ${
                                sortOrder === 'date-asc'
                                    ? 'bg-indigo-600 text-white'
                                    : 'bg-zinc-100 dark:bg-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-600'
                            }`}
                        >
                            Dátum ↑ (régi→új)
                        </button>
                        <button
                            onClick={() => sortFiles('date-desc')}
                            className={`py-2 px-2 text-[10px] rounded font-bold transition-colors ${
                                sortOrder === 'date-desc'
                                    ? 'bg-indigo-600 text-white'
                                    : 'bg-zinc-100 dark:bg-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-600'
                            }`}
                        >
                            Dátum ↓ (új→régi)
                        </button>
                    </div>
                </div>

                {/* Fájllista — sorrend módosítható */}
                <div className="mb-4">
                    <label className="text-xs font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider mb-2 block">
                        Fájlok sorrendje
                    </label>
                    <div className="space-y-1 max-h-[200px] overflow-y-auto pr-1">
                        {sortedFiles.map((file, idx) => (
                            <div
                                key={idx}
                                className={`flex items-center gap-2 p-2 rounded-lg border transition-colors ${
                                    formatIndex === idx
                                        ? 'bg-indigo-50 dark:bg-indigo-900/30 border-indigo-300 dark:border-indigo-700'
                                        : 'bg-zinc-50 dark:bg-zinc-900/30 border-zinc-200 dark:border-zinc-700'
                                }`}
                            >
                                {/* Sorszám */}
                                <span className="text-[10px] font-mono font-bold text-zinc-400 w-6 text-center">
                                    {idx + 1}.
                                </span>
                                {/* Fájlinfó */}
                                <div className="flex-1 min-w-0">
                                    <div className="text-xs font-bold text-zinc-700 dark:text-zinc-300 truncate">
                                        {file.name}
                                    </div>
                                    <div className="text-[9px] text-zinc-400 flex gap-2">
                                        <span className="px-1 py-0.5 bg-zinc-200 dark:bg-zinc-700 rounded text-zinc-600 dark:text-zinc-400 font-bold">
                                            {getExtension(file.name)}
                                        </span>
                                        <span>{formatSize(file.size)}</span>
                                        <span>{formatDate(file.lastModified)}</span>
                                    </div>
                                </div>
                                {/* Mozgatás gombok */}
                                <div className="flex gap-0.5">
                                    <button
                                        onClick={() => moveUp(idx)}
                                        disabled={idx === 0}
                                        className="p-1 rounded hover:bg-zinc-200 dark:hover:bg-zinc-600 text-zinc-500 disabled:opacity-30 disabled:cursor-not-allowed"
                                        title="Felfelé"
                                    >
                                        <ArrowUp className="w-3 h-3" />
                                    </button>
                                    <button
                                        onClick={() => moveDown(idx)}
                                        disabled={idx === sortedFiles.length - 1}
                                        className="p-1 rounded hover:bg-zinc-200 dark:hover:bg-zinc-600 text-zinc-500 disabled:opacity-30 disabled:cursor-not-allowed"
                                        title="Lefelé"
                                    >
                                        <ArrowDown className="w-3 h-3" />
                                    </button>
                                </div>
                                {/* Formázás kiválasztása — rádiógomb */}
                                <button
                                    onClick={() => setFormatIndex(idx)}
                                    className={`p-1.5 rounded transition-colors ${
                                        formatIndex === idx
                                            ? 'bg-indigo-600 text-white'
                                            : 'bg-zinc-200 dark:bg-zinc-700 text-zinc-500 hover:bg-indigo-100 dark:hover:bg-indigo-900/30'
                                    }`}
                                    title="Ezen fájl formázását alkalmazza az összes tartalomra"
                                >
                                    <FileType className="w-3.5 h-3.5" />
                                </button>
                            </div>
                        ))}
                    </div>
                    <p className="text-[9px] text-zinc-400 mt-1 italic">
                        A <FileType className="w-2.5 h-2.5 inline" /> ikonnal jelölt fájl formázását alkalmazzuk az összefűzött tartalomra.
                        A nyilakkal egyéni sorrend is beállítható.
                    </p>
                </div>

                {/* Formázás opciók */}
                <div className="mb-4 space-y-2">
                    <label className="text-xs font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider mb-2 block">
                        Formázás
                    </label>
                    <p className="text-[10px] text-zinc-600 dark:text-zinc-400 mb-1">
                        Az összefűzött tartalom a(z) <strong className="text-indigo-600 dark:text-indigo-400">{sortedFiles[formatIndex]?.name}</strong> fájl formázását fogja használni.
                    </p>
                    {/* Opcionális: fájlonkénti formázás megtartása */}
                    <label className={`flex items-center justify-between cursor-pointer p-2 rounded-lg transition-colors ${
                        areCompatible()
                            ? 'hover:bg-zinc-100 dark:hover:bg-zinc-800'
                            : 'opacity-50 cursor-not-allowed'
                    }`}>
                        <div>
                            <div className="text-xs font-bold text-zinc-700 dark:text-zinc-300">Fájlonkénti formázás megtartása</div>
                            <div className="text-[9px] text-zinc-400">
                                {areCompatible()
                                    ? 'Minden fájl megtartja a saját formázását (csak azonos formátumú fájloknál)'
                                    : 'Csak azonos formátumú fájloknál érhető el'}
                            </div>
                        </div>
                        <input
                            type="checkbox"
                            checked={keepFormats && areCompatible()}
                            disabled={!areCompatible()}
                            onChange={(e) => setKeepFormats(e.target.checked)}
                            className="rounded text-indigo-600"
                        />
                    </label>
                    {!areCompatible() && (
                        <p className="text-[9px] text-amber-600 dark:text-amber-400 italic">
                            ⚠️ A fájlok különböző formátumúak — a fájlonkénti formázás nem érhető el. Az összefűzött tartalom a kijelölt fájl formázását fogja használni.
                        </p>
                    )}
                </div>

                {/* Művelet gombok */}
                <div className="flex gap-2 pt-2 border-t border-zinc-200 dark:border-zinc-700">
                    <button
                        onClick={() => onConfirm(sortedFiles, formatIndex, keepFormats && areCompatible())}
                        className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg font-bold text-sm flex items-center justify-center gap-2 transition-colors"
                    >
                        <Upload className="w-4 h-4" />
                        Importálás ({sortedFiles.length} fájl)
                    </button>
                    <button
                        onClick={onClose}
                        className="px-4 py-2.5 bg-zinc-200 dark:bg-zinc-700 hover:bg-zinc-300 dark:hover:bg-zinc-600 text-zinc-700 dark:text-zinc-300 rounded-lg font-bold text-sm transition-colors"
                    >
                        Mégse
                    </button>
                </div>
            </div>
        </div>
    );
};
