import {
  cancelComfyUIPrompt,
  fetchComfyUIOutput,
  getComfyUIHistory,
  getComfyUIStatus,
  submitComfyUIWorkflow
} from './comfyUiClient';
import { logger } from './loggerService';

export type LocalComfyUIMediaKind = 'image' | 'video' | 'audio';
type WorkflowConfig = { enabled: boolean; workflow: Record<string, unknown> | null };
type WorkflowStore = Record<LocalComfyUIMediaKind, WorkflowConfig>;

const STORAGE_KEY = 'storyalive.comfyui.workflows.v1';
const EMPTY_STORE: WorkflowStore = {
  image: { enabled: false, workflow: null },
  video: { enabled: false, workflow: null },
  audio: { enabled: false, workflow: null }
};

function readStore(): WorkflowStore {
  if (typeof localStorage === 'undefined') return EMPTY_STORE;
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    return Object.fromEntries(
      (['image', 'video', 'audio'] as LocalComfyUIMediaKind[]).map(kind => [
        kind,
        {
          enabled: Boolean(saved?.[kind]?.enabled),
          workflow: saved?.[kind]?.workflow && typeof saved[kind].workflow === 'object'
            ? saved[kind].workflow
            : null
        }
      ])
    ) as WorkflowStore;
  } catch {
    return EMPTY_STORE;
  }
}

export function isLocalComfyUIEnabled(kind: LocalComfyUIMediaKind): boolean {
  return readStore()[kind].enabled;
}

export function getLocalComfyUIConfig(kind: LocalComfyUIMediaKind): WorkflowConfig {
  return readStore()[kind];
}

export function saveLocalComfyUIConfig(
  kind: LocalComfyUIMediaKind,
  config: WorkflowConfig
): void {
  if (typeof localStorage === 'undefined') throw new Error('A helyi tároló nem érhető el ebben a környezetben.');
  const store = readStore();
  localStorage.setItem(STORAGE_KEY, JSON.stringify({
    ...store,
    [kind]: config
  }));
}

function applyPrompt(value: unknown, prompt: string): { value: unknown; replaced: boolean } {
  if (typeof value === 'string') {
    return { value: value.replace(/\{\{prompt\}\}/g, prompt), replaced: value.includes('{{prompt}}') };
  }
  if (Array.isArray(value)) {
    let replaced = false;
    const result = value.map(item => {
      const updated = applyPrompt(item, prompt);
      replaced ||= updated.replaced;
      return updated.value;
    });
    return { value: result, replaced };
  }
  if (value && typeof value === 'object') {
    let replaced = false;
    const result: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      const updated = applyPrompt(item, prompt);
      replaced ||= updated.replaced;
      result[key] = updated.value;
    }
    return { value: result, replaced };
  }
  return { value, replaced: false };
}

function collectOutputs(outputs: Record<string, unknown>, kind: LocalComfyUIMediaKind) {
  const preferredKeys = kind === 'image' ? ['images'] : kind === 'video' ? ['videos', 'gifs'] : ['audio'];
  const files: Array<{ filename: string; subfolder?: string; type?: 'output' | 'input' | 'temp' }> = [];
  for (const [nodeId, raw] of Object.entries(outputs)) {
    if (!raw || typeof raw !== 'object') continue;
    const node = raw as Record<string, unknown>;
    for (const key of preferredKeys) {
      const entries = node[key];
      if (!Array.isArray(entries)) continue;
      for (const entry of entries) {
        if (!entry || typeof entry !== 'object') continue;
        const file = entry as Record<string, unknown>;
        if (typeof file.filename === 'string') {
          files.push({
            filename: file.filename,
            subfolder: typeof file.subfolder === 'string' ? file.subfolder : '',
            type: file.type === 'input' || file.type === 'temp' ? file.type : 'output'
          });
        }
      }
    }
  }
  return files;
}

function outputMimeType(blob: Blob, kind: LocalComfyUIMediaKind, filename: string): string {
  const extension = filename.split('.').pop()?.toLowerCase() || '';
  const byExtension: Record<string, string> = {
    png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp',
    wav: 'audio/wav', mp3: 'audio/mpeg', flac: 'audio/flac', ogg: 'audio/ogg',
    mp4: 'video/mp4', webm: 'video/webm', gif: 'image/gif'
  };
  if (blob.type && blob.type !== 'application/octet-stream') return blob.type;
  return byExtension[extension] || (kind === 'image' ? 'image/png' : kind === 'audio' ? 'audio/wav' : 'video/mp4');
}

function blobAsDataUrl(blob: Blob, mimeType: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('A helyi AI kimenet beolvasása nem sikerült.'));
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(new Blob([blob], { type: mimeType }));
  });
}

export async function generateLocalComfyUIAsset(
  kind: LocalComfyUIMediaKind,
  prompt: string,
  signal?: AbortSignal
): Promise<string> {
  const config = getLocalComfyUIConfig(kind);
  if (!config.enabled) throw new Error('A helyi ComfyUI workflow nincs bekapcsolva.');
  if (!config.workflow) throw new Error(`Nincs ${kind} workflow importálva. Nyisd meg a ComfyUI beállítást.`);

  const replaced = applyPrompt(config.workflow, prompt);
  if (!replaced.replaced) {
    throw new Error('A workflow nem tartalmaz {{prompt}} mezőt. Az API workflow prompt mezőjébe illeszd be ezt a jelölőt, majd importáld újra.');
  }

  const connection = await getComfyUIStatus(signal);
  if (!connection.configured || !connection.reachable) {
    throw new Error(connection.message || 'A ComfyUI nem érhető el. Ellenőrizd a szerver COMFYUI_BASE_URL beállítását.');
  }

  const submitted = await submitComfyUIWorkflow(replaced.value as Record<string, unknown>, signal);
  const startedAt = Date.now();
  let outputFile: ReturnType<typeof collectOutputs>[number] | undefined;
  try {
    while (Date.now() - startedAt < 15 * 60 * 1000) {
      if (signal?.aborted) throw new DOMException('A feladat megszakadt.', 'AbortError');
      const history = await getComfyUIHistory(submitted.prompt_id, signal);
      const entry = history[submitted.prompt_id];
      if (entry?.status?.status_str === 'error') {
        throw new Error('A ComfyUI workflow hibával állt le.');
      }
      if (entry?.outputs) {
        outputFile = collectOutputs(entry.outputs, kind)[0];
        if (outputFile) break;
      }
      await new Promise<void>((resolve, reject) => {
        const onAbort = () => {
          clearTimeout(timer);
          reject(new DOMException('A feladat megszakadt.', 'AbortError'));
        };
        const timer = setTimeout(() => {
          signal?.removeEventListener('abort', onAbort);
          resolve();
        }, 1500);
        signal?.addEventListener('abort', onAbort, { once: true });
      });
    }
  } catch (error) {
    let cancelAccepted = false;
    try { const cancellation = await cancelComfyUIPrompt(submitted.prompt_id); cancelAccepted = cancellation?.success === true; }
    catch (cancelError) { logger.warn(`ComfyUI megszakítás: a törlési kérés nem igazolható (${String(cancelError)}). A szerveroldali workflow még futhat: ${submitted.prompt_id}`, 'ComfyUI'); }
    if ((error as any)?.name === 'AbortError') {
      const detail = cancelAccepted ? 'A StoryAlive megszakította a várakozást, és a ComfyUI elfogadta a törlési kérést; egy már futó node még befejeződhet.' : 'A StoryAlive megszakította a várakozást, de a ComfyUI szerveroldali feladatának leállása nem igazolt; még futhat.';
      logger.warn(`${detail} Feladatazonosító: ${submitted.prompt_id}`, 'ComfyUI');
      throw new DOMException(detail, 'AbortError');
    }
    throw error;
  }
  if (!outputFile) {
    try { await cancelComfyUIPrompt(submitted.prompt_id); } catch { /* best-effort cancellation */ }
    throw new Error('A ComfyUI nem adott vissza megfelelő kimenetet 15 percen belül.');
  }

  const blob = await fetchComfyUIOutput(outputFile, signal);
  const mimeType = outputMimeType(blob, kind, outputFile.filename);
  const matchesRequestedKind = kind === 'image'
    ? mimeType.startsWith('image/')
    : kind === 'audio'
      ? mimeType.startsWith('audio/')
      : mimeType.startsWith('video/') || mimeType === 'image/gif';
  if (!blob.size || !matchesRequestedKind) {
    throw new Error(`A ComfyUI ${kind} workflow nem megfelelő kimenetet adott vissza (${mimeType}, ${blob.size} bájt). Ellenőrizd a workflow utolsó mentési/kimeneti node-ját.`);
  }
  const typedBlob = new Blob([blob], { type: mimeType });
  if (kind === 'video' && mimeType !== 'image/gif') return URL.createObjectURL(typedBlob);
  return blobAsDataUrl(typedBlob, mimeType);
}
