/** Strukturált futásnapló (2026-12-15, Kör C): mindig aktív, kapcsolótól
 *  függetlenül. Kéziratszöveget NEM tárol — csak hossz + hash. */
export interface RunChunkRecord {
  index: number; model: string; status: 'ok' | 'failed' | 'refused' | 'warning';
  startedAt: number; finishedAt: number; inputLength: number; inputHash: string;
  suggestionCount: number; reason?: string;
}
export interface RunRecord {
  id: string; mode: string; model: string; startedAt: number; finishedAt?: number;
  totalChunks: number; chunks: RunChunkRecord[];
  summary?: string;
}
export function hashText(text: string): string {
  let h = 0x811c9dc5;
  const s = String(text ?? '');
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}
let current: RunRecord | null = null;
const KEY = 'sa_run_log';
function persist(run: RunRecord): void {
  try {
    const prev: RunRecord[] = JSON.parse(localStorage.getItem(KEY) || '[]');
    const next = [...prev.filter(r => r.id !== run.id), run].slice(-20);
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch { /* naplóhiba sosem állíthatja meg a munkát */ }
}
export function startRun(mode: string, model: string, totalChunks: number): RunRecord {
  current = { id: `run-${Date.now()}`, mode, model, startedAt: Date.now(), totalChunks, chunks: [] };
  persist(current);
  return current;
}
export function recordRunChunk(rec: Omit<RunChunkRecord, 'inputHash'> & { inputText?: string }): void {
  if (!current) return;
  const { inputText, ...rest } = rec as any;
  current.chunks.push({ ...rest, inputHash: hashText(inputText ?? '') });
  persist(current);
}
export function summarizeRun(run: RunRecord): string {
  const ok = run.chunks.filter(c => c.status === 'ok').length;
  const warn = run.chunks.filter(c => c.status === 'warning').length;
  const failed = run.chunks.filter(c => c.status === 'failed' || c.status === 'refused').length;
  const sugg = run.chunks.reduce((a, c) => a + (c.suggestionCount || 0), 0);
  const reasons = [...new Set(run.chunks.filter(c => c.reason).map(c => c.reason))].join(', ');
  return `${run.totalChunks} csomag: ${ok} rendben, ${warn} figyelmeztetéssel, ${failed} elutasítva/sikertelen${reasons ? ` (ok: ${reasons})` : ''} · ${sugg} javaslat`;
}
export function finishRun(): RunRecord | null {
  if (!current) return null;
  current.finishedAt = Date.now();
  current.summary = summarizeRun(current);
  persist(current);
  try { localStorage.setItem('sa_last_run_summary', current.summary); } catch {}
  const done = current; current = null;
  return done;
}
export function getRunLog(): RunRecord[] {
  try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; }
}
export function exportRunLogJson(): string {
  return JSON.stringify(getRunLog(), null, 2);
}
/** Project-scoped emergency checkpoint storage. */
const checkpointKey = (projectId?: string): string => projectId ? 'sa_run_checkpoint_' + encodeURIComponent(projectId) : 'sa_run_checkpoint';
export function saveRunCheckpoint(suggestions: unknown[], completedCount: number, totalChunks: number, projectId?: string): void {
  // Temporary diagnostics contain full model responses/manuscript chunks.
  // Keep them only in the live suggestion/pending-work state, never in this
  // small localStorage emergency checkpoint where they could exhaust quota.
  const checkpointSuggestions = suggestions.map(suggestion => {
    if (!suggestion || typeof suggestion !== 'object') return suggestion;
    const { diagnosticExport: _diagnosticExport, ...rest } = suggestion as Record<string, unknown>;
    return rest;
  });
  try { localStorage.setItem(checkpointKey(projectId), JSON.stringify({ projectId: projectId || null, suggestions: checkpointSuggestions, completedCount, totalChunks, checkpointVersion: 2, savedAt: Date.now() })); }
  catch { /* kv?tahiba eset?n a fut?s folytat?dik */ }
}
export function loadRunCheckpoint(projectId?: string): { projectId?: string | null; suggestions: any[]; completedCount: number; totalChunks: number; checkpointVersion?: number; savedAt: number } | null {
  try { const raw = localStorage.getItem(checkpointKey(projectId)); const parsed = raw ? JSON.parse(raw) : null; if (!parsed || (projectId && parsed.projectId !== projectId)) return null; return parsed; }
  catch { return null; }
}
export function clearRunCheckpoint(projectId?: string): void {
  try { localStorage.removeItem(checkpointKey(projectId)); } catch { /* nem blokkol */ }
}
