/**
 * StoryAlive -> ComfyUI HTTP client.
 *
 * The browser only talks to StoryAlive's own API. The ComfyUI host and any
 * gateway credential stay on the server (COMFYUI_BASE_URL / COMFYUI_API_KEY).
 * A workflow is supplied by the caller; this module does not invent or
 * silently download model workflows.
 */

export interface ComfyUIStatus {
  configured: boolean;
  reachable: boolean;
  message: string;
  system?: unknown;
  queue?: unknown;
}

export interface ComfyUIPromptResult {
  prompt_id: string;
  number?: number;
  node_errors?: Record<string, unknown>;
}

export interface ComfyUIHistory {
  [promptId: string]: {
    outputs?: Record<string, unknown>;
    status?: Record<string, unknown>;
    [key: string]: unknown;
  };
}

async function readJson<T>(response: Response): Promise<T> {
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = typeof payload?.error === 'string' ? payload.error : `HTTP ${response.status}`;
    throw new Error(detail);
  }
  return payload as T;
}

export async function getComfyUIStatus(signal?: AbortSignal): Promise<ComfyUIStatus> {
  return readJson<ComfyUIStatus>(await fetch('/api/comfyui/status', { signal }));
}

/** Submit a ComfyUI API-format workflow graph. */
export async function submitComfyUIWorkflow(
  workflow: Record<string, unknown>,
  signal?: AbortSignal
): Promise<ComfyUIPromptResult> {
  if (!workflow || typeof workflow !== 'object' || Array.isArray(workflow) || Object.keys(workflow).length === 0) {
    throw new Error('Érvénytelen vagy üres ComfyUI workflow.');
  }
  return readJson<ComfyUIPromptResult>(await fetch('/api/comfyui/prompt', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: workflow }),
    signal
  }));
}

export async function getComfyUIHistory(promptId: string, signal?: AbortSignal): Promise<ComfyUIHistory> {
  if (!/^[a-zA-Z0-9-]{8,80}$/.test(promptId)) throw new Error('Érvénytelen ComfyUI feladatazonosító.');
  return readJson<ComfyUIHistory>(await fetch(`/api/comfyui/history/${encodeURIComponent(promptId)}`, { signal }));
}

export async function cancelComfyUIPrompt(promptId: string, signal?: AbortSignal): Promise<{ success: boolean }> {
  if (!/^[a-zA-Z0-9-]{8,80}$/.test(promptId)) throw new Error('Érvénytelen ComfyUI feladatazonosító.');
  return readJson<{ success: boolean }>(await fetch(`/api/comfyui/queue/${encodeURIComponent(promptId)}`, {
    method: 'DELETE',
    signal
  }));
}

/** Fetch an output through the same-origin server proxy (avoids CORS). */
export async function fetchComfyUIOutput(
  file: { filename: string; subfolder?: string; type?: 'output' | 'input' | 'temp' },
  signal?: AbortSignal
): Promise<Blob> {
  if (!file.filename || file.filename.includes('..') || /[/\\]/.test(file.filename)) {
    throw new Error('Érvénytelen ComfyUI fájlnév.');
  }
  const params = new URLSearchParams({
    filename: file.filename,
    subfolder: file.subfolder || '',
    type: file.type || 'output'
  });
  const response = await fetch(`/api/comfyui/view?${params.toString()}`, { signal });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(payload?.error || `ComfyUI output HTTP ${response.status}`);
  }
  return response.blob();
}

/** Opens the native Windows folder picker through the local StoryAlive server. */
export async function browseComfyUIDirectory(): Promise<string | null> {
  const response = await fetch('/api/comfyui/browse', { method: 'POST' });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || !payload?.success) throw new Error(payload?.message || 'A ComfyUI mappájának kiválasztása nem sikerült.');
  return typeof payload.directory === 'string' && payload.directory ? payload.directory : null;
}
