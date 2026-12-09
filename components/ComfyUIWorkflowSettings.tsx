import React, { useEffect, useState } from 'react';
import { browseComfyUIDirectory, getComfyUIStatus } from '../services/comfyUiClient';
import {
  getLocalComfyUIConfig,
  saveLocalComfyUIConfig
} from '../services/comfyUiGeneration';
import type { LocalComfyUIMediaKind } from '../services/comfyUiGeneration';

const COMFY_AUTOSTART_KEY = 'storyalive.comfyui.autostart.v1';
const COMFY_DIRECTORY_KEY = 'storyalive.comfyui.directory.v1';

const MEDIA_OPTIONS: Array<{ kind: LocalComfyUIMediaKind; label: string }> = [
  { kind: 'image', label: 'Kép' },
  { kind: 'video', label: 'Videó' },
  { kind: 'audio', label: 'Hangoskönyv / hang' }
];

const ComfyUIWorkflowSettings: React.FC = () => {
  const [revision, setRevision] = useState(0);
  const [connectionMessage, setConnectionMessage] = useState('');
  const [checking, setChecking] = useState(false);
  const [starting, setStarting] = useState(false);
  const [autoStart, setAutoStart] = useState(() => localStorage.getItem(COMFY_AUTOSTART_KEY) === 'true');
  const [directory, setDirectory] = useState(() => localStorage.getItem(COMFY_DIRECTORY_KEY) || '');

  useEffect(() => { localStorage.setItem(COMFY_AUTOSTART_KEY, String(autoStart)); }, [autoStart]);
  useEffect(() => { localStorage.setItem(COMFY_DIRECTORY_KEY, directory); }, [directory]);

  const handleImport = async (kind: LocalComfyUIMediaKind, file?: File) => {
    if (!file) return;
    if (file.size > 1024 * 1024) {
      setConnectionMessage('A workflow fájl legfeljebb 1 MB lehet.');
      return;
    }
    try {
      const workflow = JSON.parse(await file.text());
      if (!workflow || typeof workflow !== 'object' || Array.isArray(workflow) || !Object.keys(workflow).length) {
        throw new Error('A fájl nem ComfyUI API-formátumú workflow objektum.');
      }
      const serialized = JSON.stringify(workflow);
      if (!serialized.includes('{{prompt}}')) {
        throw new Error('Az API workflow prompt mezőjébe illeszd be a {{prompt}} jelölőt, majd exportáld újra.');
      }
      saveLocalComfyUIConfig(kind, { enabled: true, workflow });
      setConnectionMessage(`${kind} workflow importálva erre az eszközre.`);
      setRevision(value => value + 1);
    } catch (error) {
      setConnectionMessage(error instanceof Error ? error.message : 'A workflow importálása nem sikerült.');
    }
  };

  const handleEnabledChange = (kind: LocalComfyUIMediaKind, enabled: boolean) => {
    const current = getLocalComfyUIConfig(kind);
    saveLocalComfyUIConfig(kind, { ...current, enabled: enabled && !!current.workflow });
    setRevision(value => value + 1);
  };

  const handleStart = async () => {
    setStarting(true);
    setConnectionMessage('');
    try {
      const response = await fetch('/api/comfyui/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ directory })
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || 'A ComfyUI indítása nem sikerült.');
      setConnectionMessage(result.message || 'A ComfyUI indítása elindult.');
      await new Promise(resolve => setTimeout(resolve, 1800));
      await checkConnection();
    } catch (error) {
      setConnectionMessage(error instanceof Error ? error.message : 'A ComfyUI indítása nem sikerült.');
    } finally {
      setStarting(false);
    }
  };

  const handleBrowse = async () => {
    try {
      const selected = await browseComfyUIDirectory();
      if (selected) { setDirectory(selected); setConnectionMessage('ComfyUI mappa kiválasztva.'); }
    } catch (error) {
      setConnectionMessage(error instanceof Error ? error.message : 'A mappa kiválasztása nem sikerült.');
    }
  };

  const checkConnection = async () => {
    setChecking(true);
    try {
      const status = await getComfyUIStatus();
      setConnectionMessage(status.message || (status.reachable ? 'A ComfyUI elérhető.' : 'A ComfyUI nem érhető el.'));
    } catch (error) {
      setConnectionMessage(error instanceof Error ? error.message : 'A kapcsolat ellenőrzése sikertelen.');
    } finally {
      setChecking(false);
    }
  };

  return (
    <section className="bg-white dark:bg-slate-800 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-700 p-6">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 mb-5">
        <div>
          <h2 className="text-xl font-bold dark:text-white">Helyi AI-média (ComfyUI)</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-3xl">
            Importálj ComfyUI „Save (API Format)” workflow-t. A prompt mezőben használd a {'{{prompt}}'} jelölőt.
            A workflow ezen az eszközön, a böngésző helyi tárhelyén marad.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={handleStart} disabled={starting}
            className="px-4 py-2 rounded-lg bg-violet-600 text-white font-semibold disabled:opacity-50">
            {starting ? 'Indítás…' : 'ComfyUI indítása'}
          </button>
          <button type="button" onClick={checkConnection} disabled={checking}
            className="px-4 py-2 rounded-lg bg-indigo-600 text-white font-semibold disabled:opacity-50">
            {checking ? 'Ellenőrzés…' : 'Kapcsolat ellenőrzése'}
          </button>
        </div>
      </div>
      <div className="mb-5 rounded-xl border border-violet-200 dark:border-violet-900/50 bg-violet-50 dark:bg-violet-950/20 p-4 space-y-3">
        <label className="flex items-start gap-3 text-sm text-slate-700 dark:text-slate-200">
          <input type="checkbox" checked={autoStart} onChange={event => setAutoStart(event.target.checked)} className="mt-1 accent-violet-600" />
          <span><strong>ComfyUI indítása a StoryAlive megnyitásakor</strong><br />Csak akkor indul el, ha legalább egy helyi kép-, videó- vagy hangworkflow be van kapcsolva. Alapból kikapcsolva.</span>
        </label>
        <label className="block text-xs text-slate-600 dark:text-slate-300">
          ComfyUI_windows_portable mappa (opcionális; üresen hagyva automatikusan keresem)
          <div className="mt-1 flex gap-2">
            <input value={directory} onChange={event => setDirectory(event.target.value)} placeholder="Például: C:\\AI\\ComfyUI_windows_portable"
              className="min-w-0 flex-1 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2 text-sm" />
            <button type="button" onClick={handleBrowse} className="rounded-lg border border-slate-300 dark:border-slate-600 px-3 py-2 text-xs font-bold">Tallózás</button>
          </div>
        </label>
        <p className="text-[11px] text-slate-500 dark:text-slate-400">Az indítás külön ComfyUI parancsablakot nyit. A ComfyUI Portable Windows-kiadása támogatott; a modellek letöltését és betöltését nem végzi el.</p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {MEDIA_OPTIONS.map(({ kind, label }) => {
          const config = getLocalComfyUIConfig(kind);
          return (
            <div key={kind} className="rounded-xl border border-slate-200 dark:border-slate-700 p-4" data-revision={revision}>
              <div className="flex items-center justify-between gap-2 mb-3">
                <strong className="dark:text-white">{label}</strong>
                <label className="text-xs flex items-center gap-2 text-slate-600 dark:text-slate-300">
                  <input type="checkbox" checked={config.enabled} disabled={!config.workflow}
                    onChange={event => handleEnabledChange(kind, event.target.checked)} />
                  Helyi használat
                </label>
              </div>
              <label className="block text-xs text-slate-500 dark:text-slate-400 mb-2">
                {config.workflow ? 'Workflow importálva' : 'Nincs workflow importálva'}
              </label>
              <input type="file" accept=".json,application/json"
                onChange={event => { void handleImport(kind, event.target.files?.[0]); event.currentTarget.value = ''; }}
                className="block w-full text-xs text-slate-600 dark:text-slate-300" />
            </div>
          );
        })}
      </div>
      <p className="text-xs text-slate-500 dark:text-slate-400 mt-4">
        Automatikus indításkor a ComfyUI helyi címe http://127.0.0.1:8188. Távoli ComfyUI-kiszolgálóhoz továbbra is a szerver COMFYUI_BASE_URL beállítása szükséges.
        A helyi kódoló modell a „Kódolás (Játékgenerátor)” modellválasztójában állítható be.
      </p>
      {connectionMessage && <p role="status" className="text-sm text-indigo-600 dark:text-indigo-300 mt-3">{connectionMessage}</p>}
    </section>
  );
};

export default ComfyUIWorkflowSettings;
