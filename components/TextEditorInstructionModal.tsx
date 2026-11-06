import React from 'react';
import { Zap, X, Trash2, Film } from './Icons';
import { t as translate } from '../services/i18n';

interface TextEditorInstructionModalProps {
    show: boolean;
    onClose: () => void;
    currentInstruction: string;
    setCurrentInstruction: (v: string) => void;
    editingInstructionNode: HTMLElement | null;
    saveInstruction: () => void;
    removeInstruction: () => void;
    instructionType: 'audio' | 'video';
    setInstructionType: (v: 'audio' | 'video') => void;
}

export const TextEditorInstructionModal: React.FC<TextEditorInstructionModalProps> = ({
    show, onClose, currentInstruction, setCurrentInstruction, editingInstructionNode, saveInstruction, removeInstruction, instructionType, setInstructionType
}) => {
    if (!show) return null;

    return (
        <div className="fixed inset-0 z-[9999] bg-black/60 flex items-center justify-center p-2 backdrop-blur-sm animate-fade-in" onClick={(e) => e.stopPropagation()}>
            <div className="bg-[var(--ui-bg)] rounded-xl shadow-2xl w-80 border border-[var(--ui-border)] p-4">
                <div className="flex justify-between items-center mb-4">
                    <h3 className="font-bold text-zinc-800 dark:text-white flex items-center gap-2">
                        <Zap className="w-5 h-5 text-yellow-500" />
                        AI Utasítás
                    </h3>
                    <button onClick={onClose} className="text-zinc-400 hover:text-zinc-600"><X className="w-5 h-5" /></button>
                </div>
                <div className="flex gap-1.5 mb-3">
                    <button
                        onClick={() => setInstructionType('audio')}
                        className={`flex-1 px-2 py-1.5 rounded-md text-xs font-bold border ${instructionType === 'audio' ? 'bg-yellow-100 dark:bg-yellow-900/40 border-yellow-400 text-yellow-700 dark:text-yellow-300' : 'border-zinc-200 dark:border-zinc-700 text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'}`}
                    >
                        {translate('editor.ai.instructions.type.audio')}
                    </button>
                    <button
                        onClick={() => setInstructionType('video')}
                        className={`flex-1 px-2 py-1.5 rounded-md text-xs font-bold border flex items-center justify-center gap-1 ${instructionType === 'video' ? 'bg-indigo-100 dark:bg-indigo-900/40 border-indigo-400 text-indigo-700 dark:text-indigo-300' : 'border-zinc-200 dark:border-zinc-700 text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'}`}
                    >
                        <Film className="w-3 h-3" /> {translate('editor.ai.instructions.type.video')}
                    </button>
                </div>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mb-2">
                    {instructionType === 'video'
                        ? 'Háttér utasítás a jövőbeli videó-készítéshez (a belívben nem jelenik meg):'
                        : 'Írd le az utasítást ehhez a szövegrészhez (pl. hangulat, hangszín):'}
                </p>
                <textarea
                    autoFocus
                    className="w-full h-24 p-3 border border-zinc-300 dark:border-zinc-600 rounded-lg bg-zinc-50 dark:bg-zinc-800 text-sm focus:ring-2 focus:ring-yellow-500 outline-none dark:text-white"
                    placeholder={instructionType === 'video' ? 'Pl.: Kamera zoom a szereplőre, háttérzene felerősítése...' : 'Pl.: Suttogva, ijedten mondja...'}
                    value={currentInstruction}
                    onChange={(e) => setCurrentInstruction(e.target.value)}
                />
                <div className="mt-4 flex justify-between">
                    {editingInstructionNode ? (
                        <button onClick={removeInstruction} className="text-red-500 hover:text-red-600 text-sm font-bold flex items-center gap-1"><Trash2 className="w-4 h-4" /> {translate('common.delete')}</button>
                    ) : <div></div>}
                    <div className="flex gap-2">
                        <button onClick={onClose} className="px-3 py-1.5 text-zinc-500 hover:text-zinc-800 text-sm font-bold">{translate('common.cancel')}</button>
                        <button onClick={saveInstruction} className="px-4 py-1.5 bg-yellow-500 hover:bg-yellow-400 text-zinc-900 rounded-lg text-sm font-bold shadow-md">{translate('common.save')}</button>
                    </div>
                </div>
            </div>
        </div>
    );
};
