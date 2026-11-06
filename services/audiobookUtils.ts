import { Anomaly } from '../types';

export const findAnomalies = (text: string): Anomaly[] => {
    const anomalies: Anomaly[] = [];

    // Check for straight quotes which are considered anomalies in Hungarian typsetting
    const matches = [...text.matchAll(/(")/g)];
    for (const match of matches.slice(0, 5)) { 
        const index = match.index!;
        const context = text.substring(Math.max(0, index - 20), Math.min(text.length, index + 20));
        anomalies.push({
            char: '"',
            context,
            action: 'replace'
        });
    }

    return anomalies;
};

export const applyAnomalyCorrections = (text: string, anomalies: Anomaly[]): string => {
    let processed = text;

    // Simple heuristic for Hungarian quotes
    let open = false;
    processed = processed.replace(/"/g, () => {
        open = !open;
        return open ? '„' : '”';
    });

    return processed;
};

export const chunkText = (text: string, limit: number = 700): string[] => {
    // Robust chunking that doesn't lose the end
    const sentences = text.match(/[^.!?]+[.!?]+[""']?|[^.!?]+$/g) || [text];
    const chunks: string[] = [];
    let currentChunk = "";

    for (const sentence of sentences) {
        if ((currentChunk + sentence).length > limit && currentChunk.length > 0) {
            chunks.push(currentChunk.trim());
            currentChunk = sentence;
        } else {
            currentChunk += sentence;
        }
    }
    if (currentChunk.trim().length > 0) {
        chunks.push(currentChunk.trim());
    }

    return chunks;
};
