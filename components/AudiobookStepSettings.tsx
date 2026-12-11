import React, { useState } from 'react';
import { t as translate } from '../services/i18n';
import { VoiceSettings, VideoSettings, ImageStyle } from '../types';
import { Headphones, Video, Play } from './Icons';

export const SUPPORTED_VOICES = [
    { id: 'Puck', label: 'Puck (Fiatal/Semleges)' },
    { id: 'Charon', label: 'Charon (Mély/Férfi)' },
    { id: 'Kore', label: 'Kore (Lágy/Nő)' },
    { id: 'Fenrir', label: 'Fenrir (Erős/Narrátor)' },
    { id: 'Zephyr', label: 'Zephyr (Kedves)' }
];

interface AudiobookStepSettingsProps {
    onStartProcessing: (voice: VoiceSettings, video: VideoSettings) => void;
    initialSettings: VoiceSettings;
    initialVideoSettings: VideoSettings;
    // JAVÍTÁS (cron-review #7): valós idejű beállítás-frissítés callback.
    // Korábban a settings csak lokális state volt a komponensben — a hangminta-
    // preview nem látta a módosított sebességet, csak a "Feldolgozás Indítása"
    // gomb megnyomása után. Most az onSettingsChange callback-en keresztül
    // valós időben frissül a szülő voiceSettings-e, így a preview azonnal
    // az új sebességet használja.
    onSettingsChange?: (voice: VoiceSettings) => void;
}

export const AudiobookStepSettings: React.FC<AudiobookStepSettingsProps> = ({ onStartProcessing, initialSettings, initialVideoSettings, onSettingsChange }) => {
    const [settings, setSettings] = useState<VoiceSettings>(initialSettings);
    const [videoSettings, setVideoSettings] = useState<VideoSettings>(initialVideoSettings);

    const handleVideoChange = (key: keyof VideoSettings, value: any) => {
        setVideoSettings(prev => ({ ...prev, [key]: value }));
    };

    // JAVÍTÁS (cron-review #7): hangbeállítás módosítása — a setSettings mellett
    // meghívjuk az onSettingsChange callback-et is, hogy a szülő voiceSettings-e
    // valós időben frissüljön. Így a karakterhang-preview azonnal az új
    // sebességet és hangot használja.
    const handleVoiceChange = (newSettings: VoiceSettings) => {
        setSettings(newSettings);
        if (onSettingsChange) onSettingsChange(newSettings);
    };

    return (
        <div className="max-w-3xl mx-auto space-y-8">
            <div className="bg-zinc-900 p-6 rounded-xl border border-zinc-800 space-y-6">
                <div className="flex items-center gap-3 border-b border-zinc-800 pb-4">
                    <Headphones className="w-6 h-6 text-emerald-500" />
                    <h2 className="text-xl font-bold text-white">Alapértelmezett Hang</h2>
                </div>
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div>
                        <label className="block text-sm font-bold text-zinc-400 mb-2">Karakterhang</label>
                        <select 
                            value={settings.voiceName}
                            onChange={(e) => handleVoiceChange({...settings, voiceName: e.target.value})}
                            className="w-full p-3 bg-zinc-950 border border-zinc-700 rounded-xl text-white outline-none focus:border-emerald-500"
                        >
                            {SUPPORTED_VOICES.map(v => (
                                <option key={v.id} value={v.id}>{v.label}</option>
                            ))}
                        </select>
                    </div>
                    <div>
                        {/* JAVÍTÁS (cron-review #7): A Beszédsebesség slider most
                            valós időben frissíti a szülő voiceSettings.speed-et,
                            így a karakterhang-preview azonnal az új sebességet használja.
                            UI polish: színkódolt sebesség-címke és ikon. */}
                        <div className="flex items-center justify-between mb-2">
                            <label className="block text-sm font-bold text-zinc-400">{translate('audiobook.voices.speed')}</label>
                            <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${
                                settings.speed < 0.9 ? 'bg-blue-500/20 text-blue-400' :
                                settings.speed > 1.1 ? 'bg-red-500/20 text-red-400' :
                                'bg-emerald-500/20 text-emerald-400'
                            }`}>
                                {settings.speed < 0.9 ? '🐢 Lassú' : settings.speed > 1.1 ? '⚡ Gyors' : '🚶 Normál'} ({settings.speed}x)
                            </span>
                        </div>
                        <input 
                            type="range" min="0.5" max="2.0" step="0.1"
                            value={settings.speed}
                            onChange={(e) => handleVoiceChange({...settings, speed: parseFloat(e.target.value)})}
                            className="w-full h-2 bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-emerald-500"
                        />
                        <div className="flex justify-between text-[10px] text-zinc-500 mt-1">
                            <span>0.5x</span>
                            <span>1.0x</span>
                            <span>2.0x</span>
                        </div>
                    </div>
                </div>
            </div>

            <div className="bg-zinc-900 p-6 rounded-xl border border-zinc-800 space-y-6">
                <div className="flex items-center justify-between border-b border-zinc-800 pb-4">
                    <div className="flex items-center gap-3">
                        <Video className="w-6 h-6 text-pink-500" />
                        <h2 className="text-xl font-bold text-white">Videó Generálás (Opcionális)</h2>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer">
                        <input type="checkbox" checked={videoSettings.enabled} onChange={(e) => handleVideoChange('enabled', e.target.checked)} className="sr-only peer"/>
                        <div className="w-11 h-6 bg-zinc-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-pink-600"></div>
                    </label>
                </div>

                {videoSettings.enabled && (
                    <div className="space-y-6 animate-fade-in">
                        <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
                            <div>
                                <label className="block text-sm font-bold text-zinc-400 mb-2">Képarány</label>
                                <select value={videoSettings.aspectRatio} onChange={(e) => handleVideoChange('aspectRatio', e.target.value as any)} className="w-full p-3 bg-zinc-950 border border-zinc-700 rounded-xl text-white outline-none focus:border-pink-500">
                                    <option value="16:9">16:9 (Youtube)</option>
                                    <option value="9:16">9:16 (TikTok/Shorts)</option>
                                    <option value="1:1">1:1 (Instagram)</option>
                                </select>
                            </div>
                            <div>
                                <label className="block text-sm font-bold text-zinc-400 mb-2">Képi Stílus</label>
                                <select value={videoSettings.style} onChange={(e) => handleVideoChange('style', e.target.value as ImageStyle)} className="w-full p-3 bg-zinc-950 border border-zinc-700 rounded-xl text-white outline-none focus:border-pink-500">
                                    <option value="realistic">Realisztikus</option>
                                    <option value="cinematic">Filmszerű</option>
                                    <option value="comic">Képregény</option>
                                    <option value="cartoon">Rajzfilm</option>
                                </select>
                            </div>
                            <div>
                                <label className="block text-sm font-bold text-zinc-400 mb-2">Fejezetátmenet</label>
                                <select value={videoSettings.transition || 'dissolve'} onChange={(e) => handleVideoChange('transition', e.target.value)} className="w-full p-3 bg-zinc-950 border border-zinc-700 rounded-xl text-white outline-none focus:border-pink-500">
                                    <option value="cut">Vágás</option>
                                    <option value="fade">Fekete áttűnés</option>
                                    <option value="dissolve">Keresztoldás</option>
                                </select>
                            </div>
                            <div className="flex flex-col gap-2 pt-1">
                                <label className="flex items-center gap-3 cursor-pointer p-3 bg-zinc-950 border border-zinc-700 rounded-xl h-full">
                                    <input type="checkbox" checked={videoSettings.burnSubtitles} onChange={(e) => handleVideoChange('burnSubtitles', e.target.checked)} className="accent-pink-500 w-4 h-4"/>
                                    <span className="text-white text-sm">Égetett felirat</span>
                                </label>
                            </div>
                        </div>
                        <div className="space-y-4 pt-4 border-t border-zinc-800">
                             <h4 className="text-sm font-bold text-zinc-300">AI Kép Prompt Finomhangolása</h4>
                             <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div>
                                    <label className="text-xs font-bold text-zinc-500 mb-1 block">Vizuális kontextus (pl. helyszín)</label>
                                    <input type="text" value={videoSettings.visualContext} onChange={e => handleVideoChange('visualContext', e.target.value)} className="w-full p-2 bg-zinc-800 border border-zinc-700 rounded text-white" />
                                </div>
                                <div>
                                    <label className="text-xs font-bold text-zinc-500 mb-1 block">Stílus részletei (pl. sötét tónus)</label>
                                    <input type="text" value={videoSettings.settingDetails} onChange={e => handleVideoChange('settingDetails', e.target.value)} className="w-full p-2 bg-zinc-800 border border-zinc-700 rounded text-white" />
                                </div>
                                <div className="md:col-span-2">
                                    <label className="text-xs font-bold text-zinc-500 mb-1 block">Főszereplő leírása (kinézet, ruha)</label>
                                    <input type="text" value={videoSettings.mainCharacter} onChange={e => handleVideoChange('mainCharacter', e.target.value)} className="w-full p-2 bg-zinc-800 border border-zinc-700 rounded text-white" />
                                </div>
                             </div>
                        </div>
                    </div>
                )}
            </div>

            <button 
                onClick={() => onStartProcessing(settings, videoSettings)}
                className="w-full py-4 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl font-bold text-lg shadow-lg flex items-center justify-center gap-2 transition-transform active:scale-[0.98]"
            >
                <Play className="w-6 h-6" /> Feldolgozás Indítása
            </button>
        </div>
    );
};
