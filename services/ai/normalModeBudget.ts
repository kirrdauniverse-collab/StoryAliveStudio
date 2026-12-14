/** Shared foreground AI retry/time budget. Night shift bypasses this module. */
export const NORMAL_MODE_MAX_ATTEMPTS = 25;
export const NORMAL_MODE_MAX_DURATION_MS = 30 * 60 * 1000;
export interface NormalModeBudgetSnapshot {
  active: boolean; attempts: number; maxAttempts: number; elapsedMs: number;
  maxDurationMs: number; currentModel: string | null; lastError: string | null; status: string;
}
type Listener = (snapshot: NormalModeBudgetSnapshot) => void;
let startedAt = 0, attempts = 0, currentModel: string | null = null, lastError: string | null = null;
let active = false, scopeDepth = 0;
const listeners = new Set<Listener>();
function snapshot(): NormalModeBudgetSnapshot {
  return { active, attempts, maxAttempts: NORMAL_MODE_MAX_ATTEMPTS,
    elapsedMs: active ? Date.now() - startedAt : 0, maxDurationMs: NORMAL_MODE_MAX_DURATION_MS,
    currentModel, lastError,
    status: active ? `Normál mód: ${attempts}/${NORMAL_MODE_MAX_ATTEMPTS} próbálkozás · ${Math.ceil((Date.now() - startedAt) / 60000)} perc · ${currentModel || 'modell kiválasztása'} · ${lastError ? 'utolsó hiba: ' + lastError : 'nincs hiba'}` : 'Normál mód: nincs aktív generálás' };
}
function notify(): void { const value = snapshot(); listeners.forEach(listener => { try { listener(value); } catch {} }); }
export function beginNormalModeBudget(): string {
  if (!active) { active = true; startedAt = Date.now(); attempts = 0; currentModel = null; lastError = null; }
  scopeDepth++; notify(); return String(startedAt);
}
export function endNormalModeBudget(scopeId: string): void {
  if (!active || scopeId !== String(startedAt)) return;
  scopeDepth = Math.max(0, scopeDepth - 1);
  if (scopeDepth === 0) { active = false; currentModel = null; }
  notify();
}
export function ensureNormalModeBudget(): { scopeId: string; ownsScope: boolean } {
  const ownsScope = !active; return { scopeId: beginNormalModeBudget(), ownsScope };
}
export function recordNormalModeAttempt(modelId: string): NormalModeBudgetSnapshot | null {
  if (!active || Date.now() - startedAt >= NORMAL_MODE_MAX_DURATION_MS || attempts >= NORMAL_MODE_MAX_ATTEMPTS) return null;
  attempts++; currentModel = modelId; notify(); return snapshot();
}
export function recordNormalModeError(message: string): void {
  if (!active) return; lastError = String(message || 'ismeretlen hiba').slice(0, 180); notify();
}
export function getNormalModeBudgetSnapshot(): NormalModeBudgetSnapshot { return snapshot(); }
export function subscribeNormalModeBudget(listener: Listener): () => void {
  listeners.add(listener); listener(snapshot()); return () => listeners.delete(listener);
}
export class NormalModeBudgetExceededError extends Error {
  readonly code = 'NORMAL_MODE_BUDGET_EXCEEDED';
  constructor(value: NormalModeBudgetSnapshot) {
    super(`A normál mód kerete elfogyott (${value.attempts}/${value.maxAttempts} próbálkozás vagy 30 perc). Utolsó modell: ${value.currentModel || 'nincs'}; utolsó hiba: ${value.lastError || 'nincs'}. A szolgáltatóhoz már eljutott kérés még futhat.`);
    this.name = 'NormalModeBudgetExceededError';
  }
}
export function isNormalModeBudgetExceeded(error: unknown): boolean {
  return !!error && typeof error === 'object' && (error as any).code === 'NORMAL_MODE_BUDGET_EXCEEDED';
}
export function raceWithNormalModeDeadline<T>(promise: Promise<T>): Promise<T> {
  if (!active) return promise;
  const remainingMs = NORMAL_MODE_MAX_DURATION_MS - (Date.now() - startedAt);
  if (remainingMs <= 0) return Promise.reject(new NormalModeBudgetExceededError(snapshot()));
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new NormalModeBudgetExceededError(snapshot())), remainingMs);
    promise.then(value => { clearTimeout(timer); resolve(value); }, error => { clearTimeout(timer); reject(error); });
  });
}