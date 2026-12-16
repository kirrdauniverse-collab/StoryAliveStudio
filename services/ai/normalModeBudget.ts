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

/** Run a direct provider/media call through the shared foreground budget.
 * Night shift deliberately bypasses this wrapper. The supplied signal is linked
 * to an internal controller so a deadline can stop local polling/fetch work too.
 */
export async function runDirectNormalModeOperation<T>(
  modelId: string,
  operation: (signal: AbortSignal) => Promise<T>,
  options: { nightShift?: boolean; signal?: AbortSignal } = {}
): Promise<T> {
  const externalSignal = options.signal;
  const controller = new AbortController();
  const abortFromCaller = () => controller.abort();
  if (externalSignal?.aborted) controller.abort(); else externalSignal?.addEventListener('abort', abortFromCaller, { once: true });
  const unregister = registerActiveGeneration(controller, modelId, options.nightShift === true);
  let scopeId: string | null = null;
  try {
    if (controller.signal.aborted) throw new DOMException('A feladat megszakadt.', 'AbortError');
    const operationPromise = Promise.resolve().then(() => {
      if (controller.signal.aborted) throw new DOMException('A feladat megszakadt.', 'AbortError');
      return operation(controller.signal);
    });
    if (options.nightShift) return await raceWithAbort(operationPromise, controller.signal);
    scopeId = beginNormalModeBudget();
    const current = recordNormalModeAttempt(modelId);
    if (!current) throw new NormalModeBudgetExceededError(getNormalModeBudgetSnapshot());
    return await raceWithNormalModeDeadline(raceWithAbort(operationPromise, controller.signal));
  } catch (error) {
    if (isNormalModeBudgetExceeded(error)) controller.abort();
    else if ((error as any)?.name !== 'AbortError') recordNormalModeError((error as any)?.message || String(error));
    throw error;
  } finally {
    externalSignal?.removeEventListener('abort', abortFromCaller);
    if (scopeId) endNormalModeBudget(scopeId);
    unregister();
  }
}


export interface ActiveGenerationSnapshot { activeCount: number; models: string[]; nightShift: boolean; }
type ActiveGenerationListener = (snapshot: ActiveGenerationSnapshot) => void;
const activeGenerationControllers = new Map<AbortController, { modelId: string; nightShift: boolean }>();
const activeGenerationListeners = new Set<ActiveGenerationListener>();
function activeGenerationSnapshot(): ActiveGenerationSnapshot {
 const values = Array.from(activeGenerationControllers.values());
 return { activeCount: values.length, models: Array.from(new Set(values.map(v => v.modelId).filter(Boolean))), nightShift: values.some(v => v.nightShift) };
}
function notifyActiveGenerations(): void { const current = activeGenerationSnapshot(); activeGenerationListeners.forEach(listener => { try { listener(current); } catch {} }); }
export function registerActiveGeneration(controller: AbortController, modelId: string, nightShift: boolean): () => void {
 activeGenerationControllers.set(controller, { modelId: modelId || 'ismeretlen modell', nightShift }); notifyActiveGenerations();
 return () => { if (activeGenerationControllers.delete(controller)) notifyActiveGenerations(); };
}
export function getActiveGenerationSnapshot(): ActiveGenerationSnapshot { return activeGenerationSnapshot(); }
export function subscribeActiveGenerations(listener: ActiveGenerationListener): () => void {
 activeGenerationListeners.add(listener); listener(activeGenerationSnapshot()); return () => activeGenerationListeners.delete(listener);
}
let userAbortRequested = false;
export function isUserAbortRequested(): boolean { return userAbortRequested; }
export function clearUserAbortRequest(): void { userAbortRequested = false; }
export function abortAllActiveGenerations(): number {
 // A felhasználó kifejezett megszakítása az egész munkára vonatkozik,
 // nem csak az éppen regisztrált részfeladatokra: a jelzőt az ütemező
 // és az éjjeli újrapróbálkozó ciklus is figyeli, így nem indul új
 // köteg, és a várakozási sáv is eltűnik. Az éjjeli mód korlátlan
 // újrapróbálkozása ettől változatlan marad — csak a felhasználó
 // kifejezett leállítása hat.
 userAbortRequested = true;
 const controllers = Array.from(activeGenerationControllers.keys()); controllers.forEach(c => { try { c.abort(); } catch {} });
 clearNightShiftStatus();
 return controllers.length;
}


/** Resolve promptly when the user aborts, even if a remote SDK ignores AbortSignal. */
export function raceWithAbort<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(new DOMException('A feladat megszakadt.', 'AbortError'));
  return new Promise<T>((resolve, reject) => {
    const cleanup = () => signal.removeEventListener('abort', onAbort);
    const onAbort = () => { cleanup(); reject(new DOMException('A feladat megszakadt. A szolgáltató oldali kérés még futhat.', 'AbortError')); };
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(value => { cleanup(); resolve(value); }, error => { cleanup(); reject(error); });
  });
}

/** Night-shift status: unlimited retries stay, but the user must see model/attempt/error. */
export interface NightShiftStatusSnapshot { active: boolean; model: string | null; attempts: number; lastError: string | null; startedAt: number; status: string; }
let nightActive=false, nightModel: string|null=null, nightAttempts=0, nightLastError: string|null=null, nightStartedAt=0;
const nightListeners=new Set<(s:NightShiftStatusSnapshot)=>void>();
function nightSnapshot(): NightShiftStatusSnapshot {
  const mins = nightActive ? Math.ceil((Date.now()-nightStartedAt)/60000) : 0;
  return { active:nightActive, model:nightModel, attempts:nightAttempts, lastError:nightLastError, startedAt:nightStartedAt,
    status: nightActive ? `Éjjeli mód: ${nightModel||'modell kiválasztása'} · ${nightAttempts}. próbálkozás · ${mins} perc · ${nightLastError?'utolsó hiba: '+nightLastError:'nincs hiba'}` : 'Éjjeli mód: nincs aktív generálás' };
}
function notifyNight(){ const v=nightSnapshot(); nightListeners.forEach(l=>{try{l(v)}catch{}}); }
export function recordNightShiftAttempt(modelId:string, error?:string): void {
  if(!nightActive){ nightActive=true; nightStartedAt=Date.now(); nightAttempts=0; nightLastError=null; }
  if(error){ nightLastError=String(error).slice(0,180); }
  else { nightAttempts++; nightModel=modelId; }
  notifyNight();
}
export function clearNightShiftStatus(): void { nightActive=false; nightModel=null; nightAttempts=0; nightLastError=null; notifyNight(); }
export function getNightShiftStatusSnapshot(): NightShiftStatusSnapshot { return nightSnapshot(); }
export function subscribeNightShiftStatus(listener:(s:NightShiftStatusSnapshot)=>void): ()=>void {
  nightListeners.add(listener); listener(nightSnapshot()); return ()=>{nightListeners.delete(listener);};
}
/** Single source of truth for the night-shift default (missing = enabled). */
export const NIGHT_SHIFT_DEFAULT_ENABLED = true;
export function resolveNightShiftEnabled(value: boolean|undefined|null): boolean {
  return value === undefined || value === null ? NIGHT_SHIFT_DEFAULT_ENABLED : value === true;
}
