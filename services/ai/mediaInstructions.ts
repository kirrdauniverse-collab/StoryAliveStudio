export interface ParsedMediaInstructions {
    text: string;
    audioInstructions: string[];
    videoInstructions: string[];
    voiceName?: string;
    rate?: number;
    pitch?: number;
}

const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));

export function parseInlineMediaInstructions(source: string): ParsedMediaInstructions {
    const audioInstructions: string[] = [];
    const videoInstructions: string[] = [];
    let voiceName: string | undefined;
    let rate: number | undefined;
    let pitch: number | undefined;

    const text = source.replace(/\[\[(AUDIO|VIDEO):([\s\S]*?)\]\]/gi, (_match, kind: string, instruction: string) => {
        const normalizedKind = kind.toUpperCase();
        const target = normalizedKind === 'AUDIO' ? audioInstructions : videoInstructions;
        target.push(instruction.trim());

        if (normalizedKind === 'AUDIO') {
            for (const setting of instruction.split(';')) {
                const separator = setting.indexOf('=');
                if (separator < 0) continue;
                const key = setting.slice(0, separator).trim().toLowerCase();
                const value = setting.slice(separator + 1).trim();
                if (!value) continue;
                if (key === 'voice') voiceName = value.slice(0, 40);
                if (key === 'speed' || key === 'rate') {
                    const parsed = Number(value);
                    if (Number.isFinite(parsed)) rate = clamp(parsed, 0.5, 2);
                }
                if (key === 'pitch') {
                    const parsed = Number(value);
                    if (Number.isFinite(parsed)) pitch = clamp(parsed, 0.5, 2);
                }
            }
        }
        return '\n';
    }).replace(/[ \t]*\n[ \t]*/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

    return { text, audioInstructions, videoInstructions, voiceName, rate, pitch };
}
