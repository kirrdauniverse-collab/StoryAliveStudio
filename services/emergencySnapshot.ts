/**
 * services/emergencySnapshot.ts
 *
 * 2. kör (2026-12-12): a bezárás előtti vészhelyzeti mentés VALÓDI
 * visszaállíthatósága.
 *
 * KORÁBBI PROBLÉMA: az App.tsx `beforeunload`/`pagehide`/`visibilitychange`
 * eseményre elmentette a projektet a localStorage-ba, de az induláskori
 * ellenőrzés csak logolt, majd TÖRÖLTE a snapshotot, ha volt mentett projekt —
 * a felhasználó sosem kapott visszaállítási lehetőséget (dead code).
 *
 * Ezek a tiszta segédfüggvények kezelik a sorosítást, az érvényesítést és a
 * „felajánljuk-e?” döntést. Nincs bennük DOM/localStorage hozzáférés, ezért
 * egységtesztelhetők.
 */

export const EMERGENCY_PROJECT_KEY = 'storyalive_emergency_project';
export const EMERGENCY_TS_KEY = 'storyalive_emergency_ts';

/** A localStorage gyakorlati korlátja (~5 MB); ennél nagyobb snapshot nem fér el. */
export const EMERGENCY_MAX_LENGTH = 4_500_000;

export interface EmergencySnapshot {
    project: any;
    timestamp: number;
}

/**
 * Sorosítja a projektet vészhelyzeti snapshotba. `null`, ha a projekt nem
 * sorosítható vagy nem fér bele a localStorage keretbe (ilyenkor a
 * szerveroldali best-effort mentés még mindig lefut).
 */
export function buildEmergencySnapshot(project: any, now: number = Date.now()): { raw: string; timestamp: number } | null {
    try {
        const raw = JSON.stringify(project);
        if (typeof raw !== 'string' || raw.length === 0 || raw.length >= EMERGENCY_MAX_LENGTH) return null;
        return { raw, timestamp: now };
    } catch {
        return null;
    }
}

/**
 * Érvényesíti és parse-olja a localStorage-ból visszaolvasott snapshotot.
 * `null`, ha hiányos, sérült, nem projekt alakú, vagy a tartalma üres
 * (üres projektet nem érdemes felajánlani visszaállításra).
 */
export function parseEmergencySnapshot(
    raw: string | null | undefined,
    ts: string | null | undefined
): EmergencySnapshot | null {
    if (!raw || !ts) return null;
    const timestamp = Number.parseInt(ts, 10);
    if (!Number.isFinite(timestamp) || timestamp <= 0) return null;

    let project: any;
    try {
        project = JSON.parse(raw);
    } catch {
        return null;
    }
    if (!project || typeof project !== 'object') return null;
    if (typeof project.id !== 'string' || project.id.length === 0) return null;
    if (typeof project.content !== 'string') return null;

    const plainText = project.content.replace(/<[^>]*>/g, '').trim();
    if (plainText.length === 0) return null;

    return { project, timestamp };
}

/**
 * Felajánljuk-e a visszaállítást? Csak akkor, ha a vészhelyzeti mentés
 * ÚJABB, mint a legutóbb elmentett projekt (`lastModified`). Ha nincs mentett
 * projekt, a snapshot mindig felajánlható.
 */
export function shouldOfferEmergencyRestore(
    emergencyTimestamp: number,
    storedLastModified: number | null | undefined
): boolean {
    if (!Number.isFinite(emergencyTimestamp) || emergencyTimestamp <= 0) return false;
    const stored = typeof storedLastModified === 'number' && Number.isFinite(storedLastModified)
        ? storedLastModified
        : 0;
    return emergencyTimestamp > stored;
}
