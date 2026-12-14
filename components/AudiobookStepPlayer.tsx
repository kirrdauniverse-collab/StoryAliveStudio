import React, { useState, useEffect, useRef, useMemo } from 'react';
import { t as translate } from '../services/i18n';
import { AudioSegment, VoiceSettings, VideoSettings } from '../types';
import { generateAudiobookChapterIllustrations, generateAudiobookIllustration, generateSpeech } from '../services/geminiService';
import { parseInlineMediaInstructions } from '../services/ai/mediaInstructions';
import { logger } from '../services/loggerService';
import { generateFullVideo, mergeAndExportAudio } from '../services/mediaExport';
import { saveFile } from '../services/fileService';
import { normalizeAudioAsset } from '../services/ai/responseNormalization';
import { NormalModeBudgetStatus } from './NormalModeBudgetStatus';
import { 
    Play, Pause, SkipBack, SkipForward, Loader2, Volume2, StopCircle,
    Download, RefreshCw, AlertCircle, Headphones, CheckCircle, Upload,
    ChevronLeft, Music, Waves, Sparkles, Mic2, User, Image as ImageIcon
} from './Icons';

interface AudiobookStepPlayerProps {
  segments: AudioSegment[];
  settings: VoiceSettings;
  videoSettings: VideoSettings;
  onUpdateSegment: (id: string, updates: Partial<AudioSegment>) => void;
  onBack: () => void;
  debugMode: boolean;
}

export const AudiobookStepPlayer: React.FC<AudiobookStepPlayerProps> = ({ 
    segments, settings, videoSettings, onUpdateSegment, onBack, debugMode 
}) => {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isProcessingAll, setIsProcessingAll] = useState(false);
  const [illustratingSegmentId, setIllustratingSegmentId] = useState<string | null>(null);
  const [illustratingChapterId, setIllustratingChapterId] = useState<string | null>(null);
  const [speechCaptureStream, setSpeechCaptureStream] = useState<MediaStream | null>(null);
  const [volume, setVolume] = useState(0.8);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const generationAbortRef = useRef<AbortController | null>(null);
  const batchStopRef = useRef(false);
  const [generationStatus, setGenerationStatus] = useState('');
  const beginGeneration = (label: string) => { const controller = new AbortController(); generationAbortRef.current = controller; setGenerationStatus(label); return controller; };
  const stopGeneration = () => { batchStopRef.current = true; generationAbortRef.current?.abort(); setIsPlaying(false); window.speechSynthesis?.cancel(); setGenerationStatus('Megszakítás elküldve — a szolgáltató oldali feladat még futhat.'); };

  const currentSegment = segments[currentIndex];

  // --- AUDIO LOGIC ---
  useEffect(() => {
    if (audioRef.current) {
        audioRef.current.volume = volume;
    }
  }, [volume]);

  useEffect(() => () => {
      speechCaptureStream?.getTracks().forEach(track => track.stop());
  }, [speechCaptureStream]);

  const handlePlayPause = () => {
    // JAVÍTÁS (cron-review #9): Ha nincs audioUrl, vagy a Web Speech API
    // "webspeech:live" jelzője van (élő beszéd volt, nem base64), akkor újra
    // generáljuk a beszédet — a speechSynthesis élő lejátszást végez.
    if (!currentSegment?.audioUrl || currentSegment.audioUrl === 'webspeech:live') {
        generateOneAudio(currentSegment.id);
        return;
    }
    if (isPlaying) {
        audioRef.current?.pause();
        setIsPlaying(false);
    } else {
        audioRef.current?.play();
        setIsPlaying(true);
    }
  };

  const generateOneAudio = async (id: string) => {
    const segment = segments.find(s => s.id === id);
    if (!segment || segment.status === 'loading') return;

    onUpdateSegment(id, { status: 'loading', errorMessage: undefined });
    logger.info(`Audio generálás: ${id}`, "AudiobookPlayer");
     const controller = beginGeneration("Hang generálása folyamatban…");

    try {
      const voice = segment.voiceOverride || settings.voiceName;
      // JAVÍTÁS (cron-review #9): A generateSpeech most a Web Speech API-t használja
      // (a Google TTS geo-blokkolt). A rate/pitch paraméterek átadása a settings.speed
      // és a karakterhang alapján, hogy a lejátszás a felhasználó beállításait használja.
      const VOICE_PITCH_MAP: Record<string, number> = {
          'Puck': 1.0, 'Charon': 0.7, 'Kore': 1.3, 'Fenrir': 0.85, 'Zephyr': 1.1,
      };
      const pitch = VOICE_PITCH_MAP[voice] ?? 1.0;
      const rate = settings.speed ?? 1.0;
      const data = await generateSpeech(segment.text, voice, controller.signal, { rate, pitch, captureStream: speechCaptureStream || undefined });

      // JAVÍTÁS (cron-review #9): A Web Speech API "webspeech:live" jelzőt ad vissza
      // (élő beszéd, nem base64 audió). Ebben az esetben NEM készítünk base64 URL-t
      // (az hibás lenne), hanem jelöljük a szegmenst és a speechSynthesis már lejátszotta.
      if (data === "webspeech:live") {
          onUpdateSegment(id, { audioUrl: 'webspeech:live', status: 'success' });
          if (id === currentSegment.id) {
              setIsPlaying(true);
              // A beszéd már lejátszott — jelöljük, hogy vége
              setTimeout(() => setIsPlaying(false), 1000);
          }
          return;
      }

      // Hagyományos base64 audió (ha a Web Speech API nem elérhető)
      const url = normalizeAudioAsset(data);
      onUpdateSegment(id, { audioUrl: url, status: 'success', errorMessage: undefined });

      if (id === currentSegment.id) {
          setTimeout(() => {
              if (audioRef.current) {
                  audioRef.current.src = url;
                  audioRef.current.play();
                  setIsPlaying(true);
              }
          }, 100);
      }
    } catch (e: any) {
      const message = e?.message || String(e);
      logger.error(`Audio hiba ${id}: ${message}`, "AudiobookPlayer");
      onUpdateSegment(id, { status: 'error', errorMessage: message });
    }
  };

  const generateIllustration = async (id: string) => {
      const segment = segments.find(item => item.id === id);
      if (!segment || illustratingSegmentId) return;
      setIllustratingSegmentId(id);
      onUpdateSegment(id, { illustrationError: undefined });
       const controller = beginGeneration('Illusztráció generálása folyamatban…');
      try {
          const imageUrl = await generateAudiobookIllustration(segment.text, segment.chapterTitle, controller.signal);
          onUpdateSegment(id, { imageUrl, illustrationError: undefined });
      } catch (error: any) {
          const message = error?.message || String(error);
          logger.error(`Hangoskönyv-illusztráció hiba (${id}): ${message}`, 'AudiobookPlayer');
          onUpdateSegment(id, { illustrationError: message });
      } finally {
          setIllustratingSegmentId(null);
      }
  };

  const illustrateChapter = async (chapterId: string) => {
      const chapter = chapterGroups.find(group => group.id === chapterId);
      if (!chapter || illustratingChapterId || illustratingSegmentId) return;
      setIllustratingChapterId(chapterId);
       const controller = beginGeneration('Fejezet-storyboard generálása folyamatban…');
      try {
          await generateAudiobookChapterIllustrations(chapter.segments, chapter.title, videoSettings, frame => {
              onUpdateSegment(frame.segmentId, {
                  imageUrl: frame.imageUrl,
                  illustrationScript: frame.miniScript,
                  illustrationError: undefined
              });
          });
      } catch (error: any) {
          const message = error?.message || String(error);
          logger.error(`Fejezet-storyboard hiba (${chapter.title}): ${message}`, 'AudiobookPlayer');
          window.alert(message);
      } finally {
          setIllustratingChapterId(null);
      }
  };

  const toggleSpeechCapture = async () => {
      if (speechCaptureStream) {
          speechCaptureStream.getTracks().forEach(track => track.stop());
          setSpeechCaptureStream(null);
          return;
      }
      if (!navigator.mediaDevices?.getDisplayMedia || typeof MediaRecorder === 'undefined') {
          window.alert('A böngésző nem támogatja a hangrögzítést. Próbáld meg Chrome vagy Edge böngészőben.');
          return;
      }
      try {
          const stream = await navigator.mediaDevices.getDisplayMedia({ audio: true, video: true });
          if (stream.getAudioTracks().length === 0) {
              stream.getTracks().forEach(track => track.stop());
              window.alert('A megosztás nem tartalmaz hangot. Válaszd ezt a böngészőlapot, és engedélyezd a lap hangjának megosztását.');
              return;
          }
          stream.getAudioTracks().forEach(track => track.addEventListener('ended', () => {
              setSpeechCaptureStream(current => current === stream ? null : current);
          }, { once: true }));
          setSpeechCaptureStream(stream);
      } catch (error: any) {
          if (error?.name !== 'NotAllowedError') window.alert(error?.message || 'A böngészőhang megosztása nem sikerült.');
      }
  };

  const importExternalIllustration = (segmentId: string, file?: File) => {
      if (!file) return;
      if (!file.type.startsWith('image/')) {
          window.alert('Csak képfájl illeszthető be illusztrációként.');
          return;
      }
      if (file.size > 20 * 1024 * 1024) {
          window.alert('A kiválasztott kép nagyobb 20 MB-nál. Válassz kisebb fájlt.');
          return;
      }
      const reader = new FileReader();
      reader.onerror = () => window.alert('A képfájl beolvasása nem sikerült.');
      reader.onload = () => {
          if (typeof reader.result === 'string') {
              onUpdateSegment(segmentId, { imageUrl: reader.result, illustrationScript: undefined, illustrationError: undefined });
          }
      };
      reader.readAsDataURL(file);
  };

  const processAll = async () => {
      setIsProcessingAll(true);
      const pending = segments.filter(s => s.status === 'pending' || s.status === 'error');
      for (const s of pending) {
          await generateOneAudio(s.id);
          // Small delay to prevent API flooding
          await new Promise(r => setTimeout(r, 1500));
      }
      setIsProcessingAll(false);
  };

  const exportAudio = async (items: AudioSegment[], filename: string) => {
      try {
          const blob = await mergeAndExportAudio(items, 'mp3');
          await saveFile(blob, filename, 'MP3 hangoskönyv');
      } catch (error: any) {
          logger.error(`Audio export hiba: ${error?.message || error}`, 'AudiobookPlayer');
          window.alert(error?.message || 'A hangfájl exportálása nem sikerült.');
      }
  };

  const exportVideo = async (items: AudioSegment[], filename: string) => {
      try {
          const exportable = items.filter(s => s.status === 'success' && s.audioUrl && s.audioUrl !== 'webspeech:live');
          const audio = await mergeAndExportAudio(exportable, 'wav');
          const video = await generateFullVideo(exportable, audio, videoSettings.aspectRatio || '16:9', videoSettings.burnSubtitles, 'mp4', videoSettings.transition || 'dissolve');
          await saveFile(video, filename, 'MP4 hangoskönyv');
      } catch (error: any) {
          logger.error(`MP4 export hiba: ${error?.message || error}`, 'AudiobookPlayer');
          window.alert(error?.message || 'A hangoskönyv MP4 exportja nem sikerült.');
      }
  };

  const chapterGroups = useMemo(() => {
      const groups = new Map<string, { title: string; segments: AudioSegment[] }>();
      segments.forEach((segment) => {
          if (!segment.chapterId || !segment.chapterTitle) return;
          const group = groups.get(segment.chapterId) || { title: segment.chapterTitle, segments: [] };
          group.segments.push(segment);
          groups.set(segment.chapterId, group);
      });
      return Array.from(groups.entries()).map(([id, group]) => ({ id, ...group }));
  }, [segments]);

  const handleNext = () => {
      if (currentIndex < segments.length - 1) {
          setCurrentIndex(prev => prev + 1);
          setIsPlaying(false);
      }
  };

  const handlePrev = () => {
      if (currentIndex > 0) {
          setCurrentIndex(prev => prev - 1);
          setIsPlaying(false);
      }
  };

  // --- UI HELPERS ---
  const progress = useMemo(() => {
      const ready = segments.filter(s => s.status === 'success').length;
      return (ready / segments.length) * 100;
  }, [segments]);

  return (
    <div className="flex flex-col h-full space-y-8 animate-fade-in pb-20">
        
        <div className="flex items-center justify-between">
            <button onClick={onBack} className="flex items-center gap-2 text-zinc-500 hover:text-white transition-colors group">
                <ChevronLeft className="w-5 h-5 group-hover:-translate-x-1 transition-transform" />
                <span className="text-xs font-black uppercase tracking-widest">Vissza a beállításokhoz</span>
            </button>
            <div className="flex flex-wrap items-center justify-end gap-3">
                <NormalModeBudgetStatus />
                {generationStatus && <div role="status" aria-live="polite" className="text-[10px] font-bold text-amber-300">{generationStatus}</div>}
                {generationAbortRef.current && <button type="button" onClick={stopGeneration} className="flex items-center gap-2 rounded-full bg-red-700 px-3 py-1.5 text-[10px] font-black uppercase tracking-wide text-white"><StopCircle className="h-3.5 w-3.5" /> Leállítás</button>}
                <button
                    type="button"
                    onClick={toggleSpeechCapture}
                    title="A megosztásnál válaszd ezt a böngészőlapot, és engedélyezd a lap hangját. A képtartalom nem kerül a hangfájlba."
                    className={`flex items-center gap-2 border border-white/5 px-3 py-1.5 rounded-full text-[10px] font-bold uppercase tracking-wide transition-all ${speechCaptureStream ? 'bg-emerald-700 text-white' : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800'}`}
                >
                    <Volume2 className="w-3.5 h-3.5" />
                    {speechCaptureStream ? 'Hangrögzítés aktív' : 'Böngészőhang mentése'}
                </button>
                <div className="px-4 py-1.5 bg-indigo-500/10 border border-indigo-500/20 rounded-full flex items-center gap-2">
                    <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
                    <span className="text-[10px] font-black text-indigo-400 uppercase tracking-widest">Smart Enhance Aktív</span>
                </div>
                <button
                    onClick={() => exportVideo(segments, 'hangoskonyv_teljes.mp4')}
                    disabled={segments.length === 0 || !segments.some(s => s.status === 'success' && s.audioUrl && s.audioUrl !== 'webspeech:live')}
                    title="Teljes hangoskönyv exportja MP4 videóként; kép nélkül automatikus címkártyával"
                    className="flex items-center gap-2 bg-indigo-700 hover:bg-indigo-600 border border-white/5 px-4 py-1.5 rounded-full text-[10px] font-black uppercase tracking-widest text-white transition-all disabled:opacity-40"
                >
                    <Download className="w-3.5 h-3.5" />
                    Teljes MP4 mentése
                </button>
                <button
                    onClick={() => exportAudio(segments, 'hangoskonyv_teljes.mp3')}
                    disabled={segments.length === 0 || !segments.some(s => s.status === 'success' && s.audioUrl && s.audioUrl !== 'webspeech:live')}
                    title="Az elkészült, letölthető részek mentése egy MP3 fájlba"
                    className="flex items-center gap-2 bg-emerald-700 hover:bg-emerald-600 border border-white/5 px-4 py-1.5 rounded-full text-[10px] font-black uppercase tracking-widest text-white transition-all disabled:opacity-40"
                >
                    <Download className="w-3.5 h-3.5" />
                    Teljes MP3 mentése
                </button>
                <button 
                    onClick={processAll} 
                    disabled={isProcessingAll || segments.every(s => s.status === 'success')}
                    className="flex items-center gap-2 bg-zinc-900 hover:bg-zinc-800 border border-white/5 px-4 py-1.5 rounded-full text-[10px] font-black uppercase tracking-widest text-zinc-300 transition-all disabled:opacity-50"
                >
                    {isProcessingAll ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                    Összes Generálása
                </button>
            </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
            
            {/* Player Main View */}
            <div className="lg:col-span-7 space-y-8">
                <div className="relative group aspect-square max-w-md mx-auto">
                    {/* Pulsing Aura */}
                    <div className={`absolute -inset-4 bg-indigo-500/20 rounded-[3rem] blur-3xl transition-opacity duration-1000 ${isPlaying ? 'opacity-100 animate-pulse' : 'opacity-0'}`}></div>
                    
                    {/* Cover Image Container */}
                    <div className="relative w-full h-full bg-zinc-900 rounded-[2.5rem] overflow-hidden border border-white/10 shadow-2xl flex flex-col items-center justify-center group">
                        {currentSegment?.imageUrl ? (
                            <img src={currentSegment.imageUrl} className="w-full h-full object-cover opacity-80 group-hover:scale-105 transition-transform duration-1000" alt="Cover" />
                        ) : (
                            <div className="text-center space-y-4">
                                <Headphones className="w-24 h-24 text-zinc-800" />
                                <p className="text-[10px] font-black text-zinc-700 uppercase tracking-[0.3em] italic">Audiobook Preview</p>
                            </div>
                        )}
                        
                        {/* Audio Waveform Overlay */}
                        <div className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-black to-transparent flex items-end justify-center gap-1 p-8 overflow-hidden pointer-events-none">
                            {[...Array(24)].map((_, i) => (
                                <div 
                                    key={i} 
                                    className={`w-1 bg-indigo-500/60 rounded-full transition-all duration-300 ${isPlaying ? 'animate-wave' : 'h-2'}`}
                                    style={{ 
                                        height: isPlaying ? `${Math.random() * 60 + 20}%` : '8px',
                                        animationDelay: `${i * 0.05}s` 
                                    }}
                                ></div>
                            ))}
                        </div>
                    </div>

                    {/* Floating Controls */}
                    <div className="absolute -bottom-6 left-1/2 -translate-x-1/2 w-4/5 bg-zinc-900/80 backdrop-blur-2xl border border-white/10 rounded-3xl p-6 shadow-2xl flex flex-col gap-4">
                        <div className="flex items-center justify-between gap-6">
                            <button onClick={handlePrev} className="p-2 text-zinc-500 hover:text-white transition-colors">
                                <SkipBack className="w-6 h-6" />
                            </button>
                            
                            <button 
                                onClick={handlePlayPause}
                                className="w-16 h-16 bg-white text-black rounded-full flex items-center justify-center hover:scale-110 active:scale-95 transition-all shadow-xl shadow-white/10"
                            >
                                {currentSegment?.status === 'loading' ? (
                                    <Loader2 className="w-8 h-8 animate-spin" />
                                ) : isPlaying ? (
                                    <Pause className="w-8 h-8 fill-current" />
                                ) : (
                                    <Play className="w-8 h-8 fill-current translate-x-0.5" />
                                )}
                            </button>

                            <button onClick={handleNext} className="p-2 text-zinc-500 hover:text-white transition-colors">
                                <SkipForward className="w-6 h-6" />
                            </button>
                        </div>

                        <div className="space-y-2">
                            <div className="flex justify-between text-[9px] font-black text-zinc-500 uppercase tracking-widest">
                                <span>00:00</span>
                                <span>Fejezet {currentIndex + 1} / {segments.length}</span>
                            </div>
                            <div className="h-1.5 bg-white/5 rounded-full overflow-hidden">
                                <div className="h-full bg-indigo-500 w-1/3 rounded-full"></div>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Current Segment Info */}
                <div className="pt-12 space-y-4">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-2xl bg-indigo-600/20 border border-indigo-500/20 flex items-center justify-center">
                            <Mic2 className="w-5 h-5 text-indigo-400" />
                        </div>
                        <div>
                            <h3 className="text-xl font-black text-white italic uppercase tracking-tight">
                                {currentSegment?.voiceOverride || settings.voiceName}
                            </h3>
                            <p className="text-[10px] text-zinc-500 font-bold uppercase tracking-widest">Aktuális Narrátor</p>
                        </div>
                    </div>
                    <div className="p-6 bg-zinc-900/30 border border-white/5 rounded-3xl relative">
                        <p className="text-zinc-300 leading-relaxed italic">
                            "{parseInlineMediaInstructions(currentSegment?.text || '').text}"
                        </p>
                        <p className="text-[10px] text-zinc-500 mt-3">
                            Beágyazott utasítások: <code>[[AUDIO: voice=Kore; speed=0.9; pitch=1.1]]</code> · <code>[[VIDEO: camera=close-up; mood=tense]]</code>
                        </p>
                        <div className="absolute -top-3 left-6 px-3 py-1 bg-zinc-900 border border-white/5 rounded-full text-[9px] font-black text-zinc-500 uppercase tracking-widest">
                            Tartalom
                        </div>
                    </div>
                </div>
            </div>

            {/* Playlist / Queue */}
            <div className="lg:col-span-5 space-y-6">
                <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                        <Music className="w-4 h-4 text-zinc-500" />
                        <h3 className="text-xs font-black text-white uppercase tracking-widest">Lejátszási Lista</h3>
                    </div>
                    <span className="text-[10px] font-bold text-zinc-600">{segments.length} Rész</span>
                </div>

                {chapterGroups.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                        {chapterGroups.map((chapter, index) => (
                            <React.Fragment key={chapter.id}>
                            <button
                                type="button"
                                disabled={illustratingChapterId !== null || illustratingSegmentId !== null}
                                onClick={() => illustrateChapter(chapter.id)}
                                title={`AI-mini forgatókönyv és illusztrációk készítése: ${chapter.title}`}
                                className="flex items-center gap-2 bg-indigo-950 hover:bg-indigo-900 border border-indigo-500/20 px-3 py-1.5 rounded-full text-[10px] font-bold text-indigo-200 transition-all disabled:opacity-40"
                            >{illustratingChapterId === chapter.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <ImageIcon className="w-3 h-3" />}{chapter.title} storyboard</button>
                            <button
                                type="button"
                                disabled={!chapter.segments.some(s => s.status === 'success' && s.audioUrl && s.audioUrl !== 'webspeech:live')}
                                onClick={() => exportVideo(chapter.segments, `hangoskonyv_${index + 1}_fejezet.mp4`)}
                                title={chapter.title}
                                className="flex items-center gap-2 bg-zinc-900 hover:bg-zinc-800 border border-white/5 px-3 py-1.5 rounded-full text-[10px] font-bold text-zinc-300 transition-all disabled:opacity-40"
                            ><Download className="w-3 h-3" />{chapter.title} MP4</button>
                            <button
                                type="button"
                                disabled={!chapter.segments.some(s => s.status === 'success' && s.audioUrl && s.audioUrl !== 'webspeech:live')}
                                onClick={() => exportAudio(chapter.segments, `hangoskonyv_${index + 1}_fejezet.mp3`)}
                                className="flex items-center gap-2 bg-zinc-900 hover:bg-zinc-800 border border-white/5 px-3 py-1.5 rounded-full text-[10px] font-bold text-zinc-300 transition-all disabled:opacity-40"
                            ><Download className="w-3 h-3" />{chapter.title} MP3</button>
                            </React.Fragment>
                        ))}
                    </div>
                )}

                <div className="space-y-3 max-h-[600px] overflow-y-auto pr-2 custom-scrollbar">
                    {segments.map((s, idx) => (
                        <div 
                            key={s.id} 
                            onClick={() => setCurrentIndex(idx)}
                            className={`p-4 rounded-2xl border transition-all cursor-pointer group flex items-center gap-4 ${currentIndex === idx ? 'bg-indigo-600/10 border-indigo-500/50' : 'bg-zinc-900/30 border-white/5 hover:border-white/10'}`}
                        >
                            <div className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs font-black ${currentIndex === idx ? 'bg-indigo-600 text-white' : 'bg-black/40 text-zinc-600'}`}>
                                {idx + 1}
                            </div>
                            
                            <div className="flex-1 min-w-0">
                                <p className={`text-xs truncate ${currentIndex === idx ? 'text-white font-bold' : 'text-zinc-400'}`}>
                                    {parseInlineMediaInstructions(s.text).text}
                                </p>
                                <div className="flex items-center gap-2 mt-1">
                                    <span className="text-[9px] font-black text-zinc-600 uppercase tracking-widest">
                                        {s.voiceOverride || settings.voiceName}
                                    </span>
                                    {s.status === 'success' && <CheckCircle className="w-2.5 h-2.5 text-emerald-500" />}
                                    {/* JAVÍTÁS (cron-review #10): "webspeech:live" szegmensek vizuális
                                        megkülönböztetése. A Web Speech API-val (élő beszéd) lejátszott
                                        szegmensek kis badge-et kapnak, hogy a felhasználó tudja, ezek
                                        nem letölthető base64 audiók, hanem élő beszédrek. */}
                                    {s.status === 'success' && s.audioUrl === 'webspeech:live' && (
                                        <span className="flex items-center gap-0.5 text-[8px] font-bold text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded-full border border-emerald-500/20" title="Web Speech API — élő beszéd (böngésző TTS, nem letölthető)">
                                            <span className="w-1 h-1 rounded-full bg-emerald-500 animate-pulse"></span>
                                            ÉLŐ
                                        </span>
                                    )}
                                    {s.status === 'error' && s.errorMessage && <span className="text-[9px] text-red-400 truncate" title={s.errorMessage}>{s.errorMessage}</span>}
                                    {s.illustrationError && <span className="text-[9px] text-amber-400 truncate" title={s.illustrationError}>{s.illustrationError}</span>}
                                </div>
                            </div>

                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={(event) => { event.stopPropagation(); generateIllustration(s.id); }}
                                    disabled={illustratingSegmentId !== null || illustratingChapterId !== null}
                                    title={s.illustrationScript || (s.imageUrl ? 'Illusztráció újragenerálása' : 'AI-illusztráció készítése ebből a részletből')}
                                    aria-label={`${s.chapterTitle || `Rész ${idx + 1}`} illusztrálása`}
                                    className="p-2 text-indigo-300 hover:text-white disabled:opacity-40"
                                >
                                    {illustratingSegmentId === s.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <ImageIcon className="w-4 h-4" />}
                                </button>
                                <label
                                    onClick={event => event.stopPropagation()}
                                    title="Külső illusztráció betöltése képfájlból"
                                    className="p-2 text-zinc-500 hover:text-white transition-colors cursor-pointer"
                                >
                                    <Upload className="w-4 h-4" />
                                    <input
                                        type="file"
                                        accept="image/*"
                                        className="hidden"
                                        onChange={event => {
                                            importExternalIllustration(s.id, event.currentTarget.files?.[0]);
                                            event.currentTarget.value = '';
                                        }}
                                    />
                                </label>
                                {s.status === 'loading' ? (
                                    <Loader2 className="w-4 h-4 animate-spin text-indigo-500" />
                                ) : s.status === 'error' ? (
                                    <AlertCircle className="w-4 h-4 text-red-500" />
                                ) : s.status === 'success' && s.audioUrl && s.audioUrl !== 'webspeech:live' ? (
                                    <button
                                        type="button"
                                        onClick={(e) => { e.stopPropagation(); exportAudio([s], `hangoskonyv_resz_${idx + 1}.mp3`); }}
                                        title={`Rész ${idx + 1} mentése MP3-ként`}
                                        aria-label={`Rész ${idx + 1} mentése MP3-ként`}
                                        className="p-2 text-zinc-500 hover:text-white transition-colors"
                                    ><Download className="w-4 h-4" /></button>
                                ) : s.status === 'success' ? (
                                    <span title="Az élő böngészős beszéd nem menthető hangfájlként" className="text-[9px] text-zinc-500">ÉLŐ</span>
                                ) : (
                                    <button onClick={(e) => { e.stopPropagation(); generateOneAudio(s.id); }} className="p-2 bg-white/5 rounded-lg opacity-0 group-hover:opacity-100 transition-opacity">
                                        <Play className="w-3 h-3 text-zinc-300" />
                                    </button>
                                )}
                            </div>
                        </div>
                    ))}
                </div>

                {/* Overall Progress Card */}
                <div className="p-6 bg-zinc-900 border border-white/5 rounded-[2rem] space-y-4">
                    <div className="flex justify-between items-end">
                        <div className="space-y-1">
                            <p className="text-[10px] font-black text-zinc-500 uppercase tracking-widest">Készültségi Szint</p>
                            <p className="text-2xl font-black text-white italic uppercase tracking-tighter">{Math.round(progress)}%</p>
                        </div>
                        <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center">
                            <CheckCircle className="w-6 h-6 text-emerald-500" />
                        </div>
                    </div>
                    <div className="h-2 bg-black/40 rounded-full overflow-hidden">
                        <div className="h-full bg-gradient-to-r from-indigo-500 to-emerald-500 transition-all duration-1000" style={{ width: `${progress}%` }}></div>
                    </div>
                </div>
            </div>
        </div>

        {/* Hidden Audio Element */}
        <audio 
            ref={audioRef} 
            onEnded={() => { setIsPlaying(false); handleNext(); }} 
            onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
        />
        
        <style dangerouslySetInnerHTML={{ __html: `
            @keyframes wave {
                0%, 100% { height: 10%; }
                50% { height: 70%; }
            }
            .animate-wave {
                animation: wave 1s ease-in-out infinite;
            }
        `}} />
    </div>
  );
};
