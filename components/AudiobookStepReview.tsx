import React from 'react';
import { t as translate } from '../services/i18n';
import { Anomaly } from '../types';
import { AlertTriangle, Check, X } from './Icons';

interface AudiobookStepReviewProps {
    anomalies: Anomaly[];
    onResolve: (resolved: Anomaly[]) => void;
}

export const AudiobookStepReview: React.FC<AudiobookStepReviewProps> = ({ anomalies, onResolve }) => {
    const handleResolve = () => {
        // Just proceed, assuming user reviewed
        onResolve(anomalies); 
    };

    if (anomalies.length === 0) {
        return (
            <div className="flex flex-col items-center justify-center h-full space-y-6">
                <Check className="w-20 h-20 text-green-500" />
                <h2 className="text-2xl font-bold text-white">Nincs hiba a szövegben!</h2>
                <button onClick={() => onResolve([])} className="bg-indigo-600 hover:bg-indigo-500 text-white px-8 py-3 rounded-xl font-bold">
                    Tovább a Beállításokhoz
                </button>
            </div>
        )
    }

    return (
        <div className="space-y-6">
            <div className="bg-yellow-900/20 border border-yellow-700/50 p-4 rounded-xl flex items-start gap-3">
                <AlertTriangle className="w-6 h-6 text-yellow-500 flex-shrink-0" />
                <div>
                    <h3 className="font-bold text-yellow-500">Karakterhibák észlelve</h3>
                    <p className="text-sm text-yellow-200/80">
                        A szövegben olyan karakterek vannak (pl. egyenes idézőjel), amelyek ronthatják a hangminőséget.
                        A rendszer automatikusan javítja őket.
                    </p>
                </div>
            </div>

            <div className="bg-zinc-900 rounded-xl overflow-hidden border border-zinc-800">
                <table className="w-full text-sm text-left">
                    <thead className="bg-zinc-800 text-zinc-400 uppercase font-bold text-xs">
                        <tr>
                            <th className="p-4">{translate('audiobook.voices.character')}</th>
                            <th className="p-4">Környezet</th>
                            <th className="p-4">Művelet</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800">
                        {anomalies.map((a, i) => (
                            <tr key={i} className="hover:bg-zinc-800/50">
                                <td className="p-4 font-mono text-red-400">{a.char}</td>
                                <td className="p-4 text-zinc-300">...{a.context}...</td>
                                <td className="p-4 text-green-400 font-bold">Csere: {a.replacement || '„”'}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            <div className="flex justify-end">
                <button onClick={handleResolve} className="bg-indigo-600 hover:bg-indigo-500 text-white px-8 py-3 rounded-xl font-bold flex items-center gap-2">
                    <Check className="w-5 h-5" /> Javítás és Tovább
                </button>
            </div>
        </div>
    );
};
