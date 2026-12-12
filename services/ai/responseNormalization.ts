const TEXT_KEYS = ['text', 'content', 'output_text', 'code', 'result', 'response'];

export function normalizeModelText(value: unknown): string {
    if (typeof value === 'string') return value;
    if (Array.isArray(value)) return value.map(normalizeModelText).join('');
    if (!value || typeof value !== 'object') return '';

    const record = value as Record<string, unknown>;
    for (const key of TEXT_KEYS) {
        if (key in record) {
            const normalized = normalizeModelText(record[key]);
            if (normalized) return normalized;
        }
    }
    return '';
}

export function normalizeGeneratedCode(value: unknown): string {
    const source = normalizeModelText(value).trim();
    const fencedCode = source.match(/```[^\r\n]*\r?\n([\s\S]*?)\r?\n```/);
    if (fencedCode) return fencedCode[1].trim();

    return source
        .replace(/^```[a-zA-Z0-9_+-]*[ \t]*\r?\n/gm, '')
        .replace(/^```[ \t]*$/gm, '')
        .trim();
}

function pcmToWavDataUrl(base64: string, mimeType: string): string {
    const sampleRate = Number(mimeType.match(/rate=(\d+)/i)?.[1]) || 24000;
    const binary = atob(base64.replace(/\s/g, ''));
    const pcm = Uint8Array.from(binary, character => character.charCodeAt(0));
    const wav = new ArrayBuffer(44 + pcm.length);
    const view = new DataView(wav);
    const write = (offset: number, text: string) => {
        for (let index = 0; index < text.length; index++) view.setUint8(offset + index, text.charCodeAt(index));
    };
    write(0, 'RIFF');
    view.setUint32(4, 36 + pcm.length, true);
    write(8, 'WAVE');
    write(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    write(36, 'data');
    view.setUint32(40, pcm.length, true);
    new Uint8Array(wav, 44).set(pcm);
    const bytes = new Uint8Array(wav);
    let encoded = '';
    for (let index = 0; index < bytes.length; index++) encoded += String.fromCharCode(bytes[index]);
    return `data:audio/wav;base64,${btoa(encoded)}`;
}

export function normalizeAudioAsset(value: unknown): string {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
        const record = value as Record<string, unknown>;
        const data = record.data ?? record.audio ?? record.base64;
        const mimeType = typeof record.mimeType === 'string' && record.mimeType.startsWith('audio/')
            ? record.mimeType
            : 'audio/mpeg';
        if (typeof data === 'string') {
            const pcmData = /audio\/(?:l16|pcm)/i.test(mimeType);
            if (pcmData) return pcmToWavDataUrl(data, mimeType);
            return normalizeAudioAsset(data.startsWith('data:') ? data : `data:${mimeType};base64,${data}`);
        }
    }

    const source = normalizeModelText(value).trim();
    if (/^(data:audio\/|blob:|https?:\/\/)/i.test(source)) return source;
    const base64 = source.replace(/\s/g, '');
    if (base64.length >= 32 && /^[A-Za-z0-9+/]+={0,2}$/.test(base64) && base64.length % 4 !== 1) {
        const padded = base64.padEnd(base64.length + ((4 - base64.length % 4) % 4), '=');
        return `data:audio/mpeg;base64,${padded}`;
    }
    throw new Error('A TTS-modell nem adott vissza lejátszható hangfájlt vagy base64 audiót. Ellenőrizd a modell kimeneti formátumát.');
}
