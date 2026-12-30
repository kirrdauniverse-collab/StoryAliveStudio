import React, { useState, useRef, useEffect, useCallback } from 'react';
import localforage from 'localforage';
import { AIFixSuggestion, AIEditSettings, Project } from '../../types.ts';
import { logger } from '../loggerService.ts';
import { beginNormalModeBudget, endNormalModeBudget, subscribeNormalModeBudget } from './normalModeBudget.ts';
import { getAICurrentRequestId, setAIProcessingStatus, getAIProcessingStatus, getProviderSettings, inferProviderFromModelId } from './aiBase.ts';
import { getAIEditSuggestions } from './aiText.ts';
import { attachSuggestionSourceAnchors, markSuggestionsInDom } from '../../components/editor/SearchManager.ts';
import {
    pendingWorkKey,
    stoppedFlagKey,
    shouldAutoResumeGeneration,
    shouldRestoreSuggestions,
    buildPendingWorkPayload
} from './nightShiftJobStore.ts';
import { loadRunCheckpoint, clearRunCheckpoint } from './runLog.ts';
import { getTrustedResumeCheckpoint } from './chunkProgress.ts';

const getMeaningfulHtmlTextLength = (html: string): number => String(html || '')
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ').trim().length;

const chooseStableAiSource = (editorHtml: string, savedHtml: string): string => {
    const editorLength = getMeaningfulHtmlTextLength(editorHtml);
    const savedLength = getMeaningfulHtmlTextLength(savedHtml);
    // A renderer remount can briefly expose an empty/partial DOM while the
    // persisted project still contains the manuscript. Never send that DOM
    // snapshot to an AI task when it is clearly only a fraction of the source.
    if (savedLength > 0 && (editorLength === 0 || (savedLength >= 1000 && editorLength * 4 < savedLength))) {
        logger.warn(`[STABILITY] A szerkesztő DOM-ja csonkának tűnik (${editorLength} szövegkarakter), a mentett projektforrás megőrzése/használata (${savedLength} karakter).`, 'useTextEditorAI');
        return savedHtml;
    }
    return editorHtml || savedHtml || '';
};

const hasValidSourceSnapshotOnly = (data: any): boolean =>
    !!data && data.completed !== true &&
    getMeaningfulHtmlTextLength(data.content || '') > 0 &&
    Array.isArray(data.suggestions) && data.suggestions.length === 0 &&
    !!data.mode && !!data.settings;

const shouldResumeSnapshotOnly = (data: any, stoppedFlag: string | null): boolean =>
    hasValidSourceSnapshotOnly(data) && !stoppedFlag &&
    (data.nightShift === true || data.settings?.nightShiftEnabled === true);

export interface AIProgress {
    current: number;
    total: number;
    status: string;
}

export const useTextEditorAI = (
    contentRef: React.RefObject<HTMLDivElement>,
    project: Project,
    updateProject: (p: Project) => void,
    showToast: (msg: string, type: 'success' | 'error' | 'info') => void,
    triggerLayout: () => void
) => {
    const [loading, setLoading] = useState(false);
    const [pausedFormatWork, setPausedFormatWork] = useState<any>(null);
    const [suggestions, setSuggestions] = useState<AIFixSuggestion[]>([]);
    const [progress, setProgress] = useState<AIProgress | null>(null);
    const [activeAiMode, setActiveAiMode] = useState<'fix' | 'expand' | 'continue' | 'proofread' | 'format' | null>(null);

    useEffect(() => subscribeNormalModeBudget(snapshot => {
        if (!snapshot.active) return;
        setProgress(previous => previous ? { ...previous, status: snapshot.status } : previous);
    }), []);
    const abortControllerRef = useRef<AbortController | null>(null);

    // HIBA 3 JAVÍTÁS: A jelenleg aktív mód ref-je, hogy az abort után a
    // részeredményeket a megfelelő móddal (mode) együtt tudjuk menteni.
    const currentModeRef = useRef<'fix' | 'expand' | 'continue' | 'proofread' | 'format' | null>(null);
    // HIBA 4 JAVÍTÁS: Jelzi, ha éppen egy új feladat indítása folyamatban van,
    // hogy a setSuggestions([]) NE váltsa ki a "munka befejezve" takarítást.
    const isStartingNewTaskRef = useRef(false);

    const loadStateGenerationRef = useRef(0);
    // HIBA JAVÍTÁS (2026-10-03): A tényleges settings és completedCount ref-ek —
    // ezek szükségesek ahhoz, hogy a stopAI a HELYES értékeket mentse el.
    // Korábban a stopAI `settings: {}` és `completedCount: 0`-t mentett,
    // ami miatt:
    // 1. Újraindítás után az auto-resume üres settings-szel indult, tehát
    //    a forcedModel üres volt → a default modellt használta → a modellek
    //    FELCSERÉLŐDTEK.
    // 2. A completedCount 0 volt → a folytatás ablak "4/0"-t mutatott
    //    ahelyett, hogy "5/13"-at mutatott volna.
    const lastSettingsRef = useRef<AIEditSettings | null>(null);
    const lastCompletedCountRef = useRef<number>(0);
    const lastTotalCountRef = useRef<number>(0);
    // HIBA JAVÍTÁS (2026-10-05): A currentSuggestionsRef — a jelenlegi
    // javaslatok listája ref-ként. Ez szükséges, hogy a stopAI a HELYES
    // javaslatokat mentse el azonnal (nem a setSuggestions callback-en
    // belül, ami React-ben nem garantált, hogy azonnal lefut).
    const currentSuggestionsRef = useRef<AIFixSuggestion[]>([]);
    // HIBA JAVÍTÁS (2026-10-05): useEffect figyeli a suggestions state-et
    // és frissíti a currentSuggestionsRef-et. Így a stopAI mindig a
    // legfrissebb javaslatokat látja.
    useEffect(() => {
        currentSuggestionsRef.current = suggestions;
    }, [suggestions]);

    // 2026-12-17 (Sanyi kérése): a kész javaslatok böngésző bezárása és
    // újranyitása után is megőrződnek, amíg el nem fogadja/el nem utasítja
    // őket. Amíg ez a jelző aktív és nem fut generálás, minden
    // javaslatlista-változás (elfogadás/elutasítás) tartósan mentődik
    // completed=true (áttekintésre vár, NEM auto-folytatás) állapotban;
    // üres lista esetén a mentés törlődik.
    const reviewPersistRef = useRef(false);
    const reviewMetaRef = useRef<{ mode: string; settings: any; completedCount: number; totalCount: number }>(
        { mode: '', settings: {}, completedCount: 0, totalCount: 0 }
    );

    useEffect(() => {
        const loadState = async () => {
            const loadGeneration = ++loadStateGenerationRef.current;

            try {
                // ─────────────────────────────────────────────────────────────
                // HIBA JAVÍTÁS (2026-10-05, STOP vs Éjjeli műszak):
                // A felhasználó panasza: ha a STOP gombbal szakítja meg az AI
                // munkát, újraindítás után a rendszer mégis folytatja — még
                // akkor is, ha az összes adatot törölte a fájl menüben.
                //
                // Gyökérok: a STOP gomb (stopAI) aszinkron módon írja be a
                // `completed: true` jelölőt a localforage-be (IndexedDB). Ha a
                // böngésző bezárul az írás befejezése előtt, a régi
                // `completed: false` bejegyzés marad → az auto-resume
                // (Éjjeli műszak) tévesen folytatja a munkát.
                //
                // MEGOLDÁS: egy SZINKRON localStorage flag
                // (`storyalive_stopped_<projectId>`), amelyet a stopAI AZONNAL
                // beállít (a localforage írás előtt). A localStorage szinkron
                // és azonnal perzisztens — nincs race condition.
                //
                // Ez a flag:)
                //   • STOP gomb → BEÁLLÍTVA → auto-resume KIKAPCSOLVA
                //   • Új munka indítása → TÖRÖLVE (handleAIAction, !resumeState)
                //   • Crashe/összeomlás → NEM ÁLLÍTÓDIK BE (stopAI nem fut)
                //     → auto-resume BEKAPCSOLVA (ez az Éjjeli műszak feladata)
                //   • „Minden adat törlése" → TÖRÖLVE (localStorage.clear())
                // ─────────────────────────────────────────────────────────────
                const stoppedFlag = (() => {
                    try { return localStorage.getItem(stoppedFlagKey(project.id)); }
                    catch { return null; }
                })();

                // Szigorúan projekt-specifikus tárolás
                const data: any = await localforage.getItem(pendingWorkKey(project.id));
                if (loadGeneration !== loadStateGenerationRef.current) return;
                if (data?.manualInterventionRequired === true && data.mode === 'format' && Array.isArray(data.suggestions)) {
                    setPausedFormatWork(data);
                    lastSettingsRef.current = data.settings || null;
                    lastCompletedCountRef.current = getTrustedResumeCheckpoint(data.completedCount, data.checkpointVersion, Number(data.totalCount) || 0);
                    lastTotalCountRef.current = Number(data.totalCount) || 0;
                    logger.warn('[RESUME] A formázás emberi beavatkozásra vár; a részjavaslatok rejtve maradnak.', 'useTextEditorAI');
                } else if (data && data.suggestions && data.suggestions.length > 0 && shouldRestoreSuggestions(data, stoppedFlag)) {
                    const dataAge = Date.now() - (data.timestamp || 0);
                    // 2026-12-17: nincs 24 órás lejárat és nincs STOP/completed
                    // miatti eldobás — a javaslatok elfogadásig/elutasításig
                    // megőrződnek. A STOP/completed csak az automatikus
                    // generálás-folytatást tiltja (lentebb).
                    logger.info(`[RESUME] Várakozó AI munka detektálva a(z) ${project.id} projekthez: ${data.suggestions.length} javaslat. (completed=${data.completed}, age=${Math.round(dataAge / 1000)}mp, stopped=${!!stoppedFlag})`, "useTextEditorAI");
                    lastSettingsRef.current = data.settings || null;
                    const restoredCheckpointCount = getTrustedResumeCheckpoint(
                        data.completedCount,
                        data.checkpointVersion,
                        Number(data.totalCount) || 0
                    );
                    lastCompletedCountRef.current = restoredCheckpointCount;
                    lastTotalCountRef.current = data.totalCount || 0;
                    currentModeRef.current = data.mode || null;
                    reviewMetaRef.current = {
                        mode: data.mode || '',
                        settings: data.settings || {},
                        completedCount: restoredCheckpointCount,
                        totalCount: data.totalCount || 0
                    };
                    // Ha nem indul automatikus folytatás (befejezett, STOP-olt
                    // vagy normál módú munka), a lista áttekintésre vár:
                    // minden elfogadás/elutasítás után a maradék mentődik.
                    // Éjjeli, félbeszakadt munkánál a folytatás dönt — addig
                    // nem írjuk completed=true-ra, különben megölnénk a
                    // korlátlan újrapróbálkozású éjjeli folytatást.
                    reviewPersistRef.current = !shouldAutoResumeGeneration(data, stoppedFlag);

                    setSuggestions(data.suggestions);

                    if (contentRef.current) {
                        setTimeout(() => { if (loadGeneration === loadStateGenerationRef.current && contentRef.current) markSuggestionsInDom(contentRef.current, data.suggestions); }, 500);
                    }

                    // Befejezett vagy STOP-olt munka: javaslatok áttekintésre
                    // visszatöltve, automatikus generálás-folytatás NINCS.
                    // Éjjeli, félbeszakadt munka (STOP nélkül): folytatás,
                    // változatlan korlátlan újrapróbálkozással.
                    if (data.completed === true || stoppedFlag) {
                        logger.info(`[RESUME] ${data.suggestions.length} javaslat áttekintésre visszatöltve — automatikus újraindítás nincs, a javaslatok elfogadásig/elutasításig megmaradnak.`, "useTextEditorAI");
                    } else if (shouldAutoResumeGeneration(data, stoppedFlag) && !loading && !getAIProcessingStatus()) {
                        logger.info(`[RESUME] Művelet újraindítása (${data.mode})...`, "useTextEditorAI");
                        setTimeout(() => {
                            handleAIAction(data.mode, data.settings, data);
                        }, 1500);
                    }
                } else if (hasValidSourceSnapshotOnly(data)) {
                    // A crash can happen before the first completed chunk has
                    // produced suggestions. Keep/restore the manuscript snapshot
                    // independently from the suggestion list.
                    if (getMeaningfulHtmlTextLength(project.content || '') === 0) {
                        logger.warn('[RESUME] A projekt tartalma üres, de érvényes AI-forráspillanatkép maradt. A kézirat visszaállítása a projektbe.', 'useTextEditorAI');
                        updateProject({ ...project, content: data.content });
                    }
                    if (shouldResumeSnapshotOnly(data, stoppedFlag) && !loading && !getAIProcessingStatus()) {
                        logger.warn('[RESUME] Kézirat-pillanatkép visszaállítva javaslat nélkül; az éjjeli AI-feladat biztonságos újraindítása következik.', 'useTextEditorAI');
                        setTimeout(() => {
                            if (loadGeneration === loadStateGenerationRef.current) handleAIAction(data.mode, data.settings, data);
                        }, 1500);
                    }
                } else if (project.suggestions && project.suggestions.length > 0) {
                    reviewPersistRef.current = true;
                    setSuggestions(project.suggestions);
                    if (contentRef.current) {
                        setTimeout(() => { if (loadGeneration === loadStateGenerationRef.current && contentRef.current) markSuggestionsInDom(contentRef.current, project.suggestions!); }, 500);
                    }
                } else if (loadRunCheckpoint(project.id)?.suggestions?.length) {
                    // Vészhelyzeti visszanyerés: a csomag-checkpoint eddig
                    // sehol nem töltődött vissza, ezért a befejezett futás
                    // javaslatai újraindítás után elvesztek. Most visszatöltjük,
                    // tartós pending mentéssé alakítjuk, és a checkpointot
                    // töröljük, hogy ne éledjen fel újra döntés után.
                    const checkpoint = loadRunCheckpoint(project.id)!;
                    const trustedCheckpointCount = getTrustedResumeCheckpoint(
                        checkpoint.completedCount,
                        checkpoint.checkpointVersion,
                        checkpoint.totalChunks
                    );
                    reviewMetaRef.current = {
                        mode: '', settings: {},
                        completedCount: trustedCheckpointCount,
                        totalCount: checkpoint.totalChunks || 0
                    };
                    reviewPersistRef.current = true;
                    const previousPending: any = await localforage.getItem(pendingWorkKey(project.id));
                    const recoveryContent = getMeaningfulHtmlTextLength(project.content || '') > 0
                        ? project.content
                        : (getMeaningfulHtmlTextLength(previousPending?.content || '') > 0 ? previousPending.content : '');
                    if (getMeaningfulHtmlTextLength(recoveryContent) > 0) {
                        await localforage.setItem(
                            pendingWorkKey(project.id),
                            buildPendingWorkPayload(project.id, recoveryContent, checkpoint.suggestions, '', {}, trustedCheckpointCount, true, checkpoint.totalChunks || 0)
                        );
                        if (loadGeneration !== loadStateGenerationRef.current) return;
                        clearRunCheckpoint(project.id);
                    } else {
                        // The emergency checkpoint contains suggestions but no manuscript.
                        // Keep it intact; never convert an empty project state into the
                        // authoritative recovery snapshot or delete the only checkpoint.
                        logger.error('[RESUME] A javaslat-checkpoint megmaradt, de nincs hiteles kéziratforrás. Üres tartalommal nem készül pending mentés.', 'useTextEditorAI');
                    }
                    logger.info(`[RESUME] ${checkpoint.suggestions.length} javaslat visszanyerve a futás-checkpointból — áttekintésre vár, elfogadásig/elutasításig megmarad.`, "useTextEditorAI");
                    setSuggestions(checkpoint.suggestions);
                    if (contentRef.current) {
                        setTimeout(() => { if (loadGeneration === loadStateGenerationRef.current && contentRef.current) markSuggestionsInDom(contentRef.current, checkpoint.suggestions); }, 500);
                    }
                } else {
                    // Ha nincs semmi, ürítsük a lokális state-et is (biztonsági játék)
                    setSuggestions([]);
                }
            } catch (e) { 
                logger.error("Hiba a mentett AI állapot betöltésekor: " + e, "useTextEditorAI");
            }
        };
        loadState();
    }, [project.id]);

    // HIBA 3 / HIBA 4 JAVÍTÁS: A "completed" flag jelzi, hogy a munka befejeződött
    // (megszakítás vagy az összes javaslat elfogadása/elutasítása után). Ilyenkor
    // az auto-resume logika nem próbálja meg újraindítani a feladatot.
    // HIBA JAVÍTÁS (2026-10-03): A `totalCount` paraméter hozzáadva, hogy a
    // folytatás ablak a HELYES total értéket mutassa (pl. "5/13" ne "4/0").
    const savePendingWork = useCallback(async (content: string, suggestions: AIFixSuggestion[], mode: string, settings: any, completedCount: number, completed: boolean = false, totalCount?: number) => {
        // HIBA JAVÍTÁS (2026-10-03): A totalCount-ot is elmentjük, hogy a
        // folytatás ablak a HELYES total értéket mutassa.
        let safeContent = content || '';
        if (getMeaningfulHtmlTextLength(safeContent) === 0) {
            // A transient empty editor DOM must not overwrite a previously
            // saved manuscript snapshot in the crash-recovery record.
            const previous: any = await localforage.getItem(pendingWorkKey(project.id));
            if (getMeaningfulHtmlTextLength(previous?.content || '') > 0) safeContent = previous.content;
            else if (getMeaningfulHtmlTextLength(project.content || '') > 0) safeContent = project.content;
            logger.warn(`[STABILITY] Üres AI-mentési tartalom elutasítva; biztonságos forrás használata (${getMeaningfulHtmlTextLength(safeContent)} szövegkarakter).`, 'useTextEditorAI');
            if (getMeaningfulHtmlTextLength(safeContent) === 0) {
                logger.error('[STABILITY] A pending mentés kihagyva: nincs hiteles, nem üres kéziratforrás. A meglévő checkpointot nem írjuk felül üres tartalommal.', 'useTextEditorAI');
                return;
            }
        }
        const data = buildPendingWorkPayload(project.id, safeContent, suggestions, mode, settings, completedCount, completed, totalCount ?? lastTotalCountRef.current);
        data.nightShift = data.nightShift === true || settings?.nightShift === true || getProviderSettings().nightShiftEnabled === true;
        await localforage.setItem(pendingWorkKey(project.id), data);
        logger.system(`[STABILITY] Részbeni munka mentve (${project.id}) - Kész: ${completedCount}/${data.totalCount}, Befejezett: ${completed}, forcedModel: ${(settings as any)?.forcedModel || 'auto'}`, "useTextEditorAI");
    }, [project.id]);

    const clearPendingWork = useCallback(async () => {
        reviewPersistRef.current = false;
        setPausedFormatWork(null);
        await localforage.removeItem(pendingWorkKey(project.id));
        // Biztonság kedvéért a régi globális kulcsot is töröljük egyszer, ha létezik
        await localforage.removeItem('pending_ai_work');
        // A vészhelyzeti checkpoint sem élhet tovább döntés/új munka után,
        // különben az elutasított javaslatok feltámadnának.
        clearRunCheckpoint(project.id);
        logger.debug(`Várakozó AI munka törölve (${project.id}).`, "useTextEditorAI");
    }, [project.id]);

    const stopAI = useCallback(() => {
        if (abortControllerRef.current) {
            logger.warn("AI művelet megszakítása kérésre...", "useTextEditorAI");
            abortControllerRef.current.abort();
            abortControllerRef.current = null;
        }
        setLoading(false);
        setAIProcessingStatus(false);
        setActiveAiMode(null);
        setProgress(null);

        // ─────────────────────────────────────────────────────────────────
        // HIBA JAVÍTÁS (2026-10-05, STOP vs Éjjeli műszak — SZINKRON flag):
        // A felhasználó panasza: ha a STOP gombbal szakítja meg a munkát,
        // újraindítás után a rendszer mégis folytatja (még adattörlés után is).
        //
        // Gyökérok: a `savePendingWork(completed=true)` lent ASZINKRON — ha a
        // böngésző bezárul az IndexedDB írás befejezése előtt, a régi
        // `completed=false` bejegyzés marad → az auto-resume folytatja.
        //
        // MEGOLDÁS: AZONNAL, SZINKRONON beállítunk egy localStorage flag-et
        // (`storyalive_stopped_<projectId>`). A localStorage szinkron és
        // azonnal perzisztens — nincs race condition. A `loadState` és az
        // `App.tsx checkPending` is ellenőrzi ezt a flag-et, és ha be van
        // állítva, NEM folytatja a munkát.
        //
        // Fontos: ez a flag NEM akadályozza meg az Éjjeli műszakot crash
        // esetén — ha a böngésző összeomlik, a `stopAI` nem fut le, tehát a
        // flag sem áll be, és az auto-resume (Éjjeli műszak) működik.
        // ─────────────────────────────────────────────────────────────────
        try {
            localStorage.setItem(`storyalive_stopped_${project.id}`, String(Date.now()));
            logger.info(`[STOP] Szinkron „stopped" flag beállítva: storyalive_stopped_${project.id}`, "useTextEditorAI");
        } catch (e) {
            logger.warn(`[STOP] Nem sikerült a stopped flag-et beállítani: ${e}`, "useTextEditorAI");
        }

        // HIBA JAVÍTÁS (2026-10-05, VÉGLEGES): A felhasználó panasza:
        // "ha én szakítom meg a munkát akkor ne akarja folytatni"
        //
        // MANUÁLIS Stop = completed=true — az auto-resume logika
        // (lent, a loadState-ben) ezt látva NEM indítja újra a munkát.
        // A részeredmények MEGMARADNAK a UI-ban, de a rendszer nem
        // erőlteti a folytatást.
        //
        // Ez különbözik a CRASH/ÚJRAINDÍTÁS esettől: ha a böngésző
        // összeomlik vagy az oldalt bezárják, a `stopAI` nem fut le,
        // tehát a mentett munka `completed=false` marad — ilyenkor
        // az auto-resume folytatja a munkát.
        //
        // HIBA JAVÍTÁS (2026-10-05): A currentSuggestionsRef.current-ből
        // olvassuk a javaslatokat, és a savePendingWork-öt KÖZVETLENÜL
        // hívjuk (nem a setSuggestions callback-en belül). Ez biztosítja,
        // hogy a completed=true azonnal beírásra kerüljön a localforage-be,
        // mielőtt a böngésző bezáródna. Korábban a setSuggestions callback
        // nem mindig futott le időben, így a completed=true nem mentődött el.
        const currentMode = currentModeRef.current;
        const currentSettings = lastSettingsRef.current;
        const currentCompletedCount = lastCompletedCountRef.current;
        const currentTotalCount = lastTotalCountRef.current;
        const currentSuggestions = currentMode === 'format' ? [] : currentSuggestionsRef.current;

        if (currentSuggestions.length > 0 && currentMode) {
            const html = contentRef.current?.innerHTML || "";
            // completed=true: manuális stop — NEM folytatódik újraindítás után.
            // (A stopped flag-et fent már szinkron beállítottuk — ez egy dupla
            //  biztosíték: ha a localforage írás sikerül, a completed=true is
            //  megakadályozza az auto-resume-t; ha nem sikerül, a stopped flag
            //  akkor is megvédi a felhasználót.)
            savePendingWork(
                html,
                currentSuggestions,
                currentMode,
                currentSettings || {},
                currentCompletedCount,
                true, // completed=TRUE — auto-resume kikapcsolva
                currentTotalCount
            ).catch(() => {}); // Csendes hiba — nem blokkoljuk a UI-t
            reviewMetaRef.current = {
                mode: currentMode, settings: currentSettings || {},
                completedCount: currentCompletedCount, totalCount: currentTotalCount
            };
            reviewPersistRef.current = true;
            logger.info(
                `[STOP] ${currentSuggestions.length} részeredmény mentve "completed=true" státuszsal — manuális stop, NEM folytatódik újraindítás után, de áttekintésre megmarad elfogadásig/elutasításig. ` +
                `completedCount=${currentCompletedCount}/${currentTotalCount}`,
                "useTextEditorAI"
            );
        } else {
            clearPendingWork().catch(() => {});
        }
        currentModeRef.current = null;

        const stoppedModel = String(currentSettings?.forcedModel || getProviderSettings().textModel || "").toLowerCase();
        const remoteMayContinue = inferProviderFromModelId(stoppedModel) === 'puter' || stoppedModel.startsWith("puter:") || stoppedModel.startsWith("claude");
        showToast(remoteMayContinue ? "A StoryAlive megszakította a várakozást; a Puter oldalon a már átvett feladat még futhat. A részeredmények megmaradtak." : "AI művelet megszakítva. A részeredmények megmaradtak; a szolgáltató a már átvett kérést még befejezheti.", "info");
    }, [showToast, clearPendingWork, savePendingWork]);

    const handleAIAction = async (mode: 'fix' | 'expand' | 'continue' | 'proofread' | 'format', settings: AIEditSettings, resumeState?: any) => {
        // A kijelölést az esemény pillanatában rögzítjük, még bármilyen await,
        // állapotfrissítés vagy fókuszváltás előtt. A régi kód később olvasta ki,
        // amikor a toolbar kattintása miatt a böngésző már elveszíthette.
        let selectedHtmlAtStart: string | null = null;
        if (!resumeState && contentRef.current) {
            const selectionAtStart = window.getSelection();
            const selectedRange = selectionAtStart && selectionAtStart.rangeCount > 0
                ? selectionAtStart.getRangeAt(0)
                : null;
            const editorRoot = contentRef.current;
            if (selectionAtStart && !selectionAtStart.isCollapsed && selectedRange
                && editorRoot.contains(selectedRange.startContainer)
                && editorRoot.contains(selectedRange.endContainer)) {
                const selectedContainer = document.createElement('div');
                selectedContainer.appendChild(selectedRange.cloneContents());
                if (selectedContainer.innerHTML.trim()) selectedHtmlAtStart = selectedContainer.innerHTML;
            }
        }
        const scopeLabel = resumeState ? 'Folytatott munka'
            : selectedHtmlAtStart ? 'Kijelölt szövegrész'
            : 'Teljes dokumentum';

        // Ha manuálisan indítunk újat, állítsuk le a korábbi (pl. auto-resume) folyamatot
        if (!resumeState && loading) {
            logger.info("Új munka indítása: korábbi folyamat leállítása...", "useTextEditorAI");
            stopAI();
            // Várunk egy kicsit a leállásra
            await new Promise(r => setTimeout(r, 400));
        }

        if (loading && !resumeState) {
            logger.warn("AI művelet már folyamatban (leállás alatt?), kérés elutasítva.", "useTextEditorAI");
            return;
        }

        // HIBA 4 JAVÍTÁS: Jelöljük, hogy új feladat indul, így a setSuggestions([])
        // NE váltsa ki a "munka befejezve" takarítást (ami loading=false-t állítana).
        isStartingNewTaskRef.current = true;
        reviewPersistRef.current = false;
        // HIBA 3: az aktuális mód ref-je — később az abort-nál mentjük vele
        currentModeRef.current = mode;
        // HIBA JAVÍTÁS (2026-10-03): A settings-et is elmentjük ref-be, hogy
        // a stopAI a HELYES settings-szel mentse el a munkát. Korábban a stopAI
        // `settings: {}`-t mentett, ami miatt újraindítás után az auto-resume
        // üres settings-szel indult és a default modellt használta.
        lastSettingsRef.current = settings;
        if (resumeState?.manualInterventionRequired === true && mode === 'format') setPausedFormatWork(null);
        const trustedResumeCount = getTrustedResumeCheckpoint(
            resumeState?.completedCount,
            resumeState?.checkpointVersion,
            Number(resumeState?.totalCount) || 0
        );
        lastCompletedCountRef.current = trustedResumeCount;
        lastTotalCountRef.current = 0;

        // A try blokkon KÍVÜL deklaráljuk, hogy a finally is lássa (ha a try korán hibázik).
        const abortController = new AbortController();
        abortControllerRef.current = abortController;
        const normalBudgetScope = (settings.nightShift === true || getProviderSettings().nightShiftEnabled === true) ? null : beginNormalModeBudget();

        try {
            // ÚJ MUNKA INDÍTÁSA - Teljes alaphelyzetbe állítás
            if (!resumeState) {
                await clearPendingWork(); // Szigorú törlés az indításkor is
                // HIBA JAVÍTÁS (2026-10-05, STOP vs Éjjeli műszak): Új munka
                // indításakor töröljük a „stopped" flag-et, mert a felhasználó
                // most explicit új munkát indít — a korábbi STOP már nem
                // releváns. Ha ezt nem tennénk, egy korábbi STOP miatt soha
                // nem indulna el az új (crash-utáni) auto-resume.
                try { localStorage.removeItem(stoppedFlagKey(project.id)); } catch {}
                currentSuggestionsRef.current = [];
                setSuggestions([]); // Régi javaslatok törlése
            }

            setLoading(true);
            setProgress(null);
            setActiveAiMode(mode as any);
            setAIProcessingStatus(true);

            const editorHtmlAtRunStart = contentRef.current?.innerHTML || '';
            let html = resumeState?.content || chooseStableAiSource(editorHtmlAtRunStart, project.content || '');
            if (getMeaningfulHtmlTextLength(html) === 0) {
                throw new Error('A kéziratforrás üres vagy nem olvasható. Az AI-feladat biztonsági okból nem indult el; a projekt tartalma nem módosult.');
            }
            
            if (!resumeState) {
                logger.info(`[NEW] Új AI munka indítása: ${mode}`, "useTextEditorAI");
                setSuggestions([]); // Régi eredmények törlése
                await clearPendingWork(); // Régi mentett állapot törlése
                // Persist the immutable full-manuscript source before the first
                // model request. A selected-text task must not be used as a full
                // project recovery snapshot.
                if (!selectedHtmlAtStart) {
                    await savePendingWork(html, [], mode, settings, trustedResumeCount, false, 0);
                }

                if (selectedHtmlAtStart) {
                    html = selectedHtmlAtStart;
                    logger.info('AI futtatása a kijelölt részre; a forrás HTML tartalmazhat médiaadatokat, a modell csak védett, tisztított szöveges bemenetet kap.', "useTextEditorAI");
                } else {
                    logger.info('AI futtatása a teljes dokumentumon; a forrás HTML a médiaadatokat és formázási metaadatokat is tartalmazhatja, a modell csak védett, tisztított szöveges bemenetet kap.', "useTextEditorAI");
                }
            } else {
                logger.info(`[RESUME] Munka folytatása: ${mode} a ${trustedResumeCount}. megbízhatóan kész csomagtól${trustedResumeCount === 0 && Number(resumeState?.completedCount) > 0 ? ' (régi, nem hitelesített számláló miatt teljes újraellenőrzéssel)' : ''}`, "useTextEditorAI");
            }

            setLoading(true);
            setActiveAiMode(mode as any);
            setProgress({
                current: trustedResumeCount,
                // HIBA JAVÍTÁS (2026-10-03): A total értéket a mentett
                // totalCount-ból vesszük, hogy a folytatás ablak a HELYES
                // értéket mutassa (pl. "5/13" ne "4/0").
                total: resumeState?.totalCount || 0,
                status: `${scopeLabel} · ${resumeState ? "Folytatás előkészítése..." : "Feldolgozás előkészítése..."}`
            });

            const rejectedKey = 'sa_rejected_suggestions_' + encodeURIComponent(project.id);
            const preexistingRejectedIds = new Set<string>();
            try {
                const previousRejected = JSON.parse(localStorage.getItem(rejectedKey) || '[]');
                if (Array.isArray(previousRejected)) previousRejected.forEach((item: any) => { if (item?.id) preexistingRejectedIds.add(String(item.id)); });
            } catch { /* malformed legacy storage must not block the AI run */ }
            const generatedResults = await getAIEditSuggestions(
                html,
                mode as any,
                settings,
                (cur, tot, stat, _requestId, resumeCheckpoint) => {
                    // HIBA 3 JAVÍTÁS: A progress callback-ben kapott státusz
                    // (amely most már tartalmazza a sikeres/sikertelen/megtagadva
                    // számlálókat is) továbbítjuk a UI-nak, ÉS naplózzuk.
                    const scopedStatus = `${scopeLabel} · ${stat || "Feldolgozás..."}`;
                    setProgress({ current: cur, total: tot, status: scopedStatus });
                    logger.info(`[AI Haladás] ${scopedStatus}`, "useTextEditorAI");
                    // HIBA JAVÍTÁS (2026-10-03): Frissítjük a ref-eket, hogy a
                    // stopAI a HELYES completedCount és totalCount értékeket
                    // mentse el. Korábban a stopAI mindig 0-t mentett, ami
                    // miatt a folytatás ablak "4/0"-t mutatott "5/13" helyett.
                    // A látható feldolgozási kísérletszám nem folytatási
                    // checkpoint: sikertelen csomag is lezárhat egy próbálkozást,
                    // de azt folytatáskor újra kell küldeni a modellnek.
                    lastCompletedCountRef.current = Number.isFinite(resumeCheckpoint)
                        ? Number(resumeCheckpoint)
                        : cur;
                    lastTotalCountRef.current = tot;
                },
                async (partialSuggestions, count, actualChunkSize) => {
                    // Formatting is a whole-document transaction: never expose or
                    // persist partial chunk suggestions that could be accepted alone.
                    if (mode === 'format') {
                        const safeFormatSuggestions = attachSuggestionSourceAnchors(
                            html,
                            partialSuggestions.filter(suggestion => Number.isInteger(suggestion.chunkIndex) && (suggestion.chunkIndex as number) < count)
                        );
                        currentSuggestionsRef.current = [...safeFormatSuggestions];
                        const pending = buildPendingWorkPayload(project.id, html, safeFormatSuggestions, mode, settings, count, false, lastTotalCountRef.current);
                        pending.manualInterventionRequired = false;
                        pending.chunkSize = Number(actualChunkSize) || getProviderSettings().aiChunkSize || 4000;
                        await localforage.setItem(pendingWorkKey(project.id), pending);
                        return;
                    }
                    const anchoredSuggestions = attachSuggestionSourceAnchors(html, partialSuggestions);
                    if (contentRef.current) {
                        const scrollTop = contentRef.current.scrollTop;
                        setSuggestions([...anchoredSuggestions]);
                        markSuggestionsInDom(contentRef.current, anchoredSuggestions);
                        triggerLayout();
                        // Restore scroll after layout reflow
                        requestAnimationFrame(() => {
                            if (contentRef.current) contentRef.current.scrollTop = scrollTop;
                        });
                    } else {
                        setSuggestions([...partialSuggestions]);
                    }

                    // HIBA JAVÍTÁS (2026-10-03): Frissítjük a completedCount
                    // ref-et, hogy a stopAI a HELYES értéket mentse el.
                    lastCompletedCountRef.current = count;

                    // Mentés minden csomagnál ha éjjeli műszak vagy megszakítás-biztosítás kell
                    // HIBA JAVÍTÁS (2026-10-03): A HELYES settings-et és completedCount-ot
                    // mentjük — korábban a savePendingWork a `settings` paramétert kapta,
                    // ami a handleAIAction-ból érkezik (nem üres), DE a stopAI `settings: {}`-t
                    // mentett. Itt a savePendingWork már helyes értékeket ment.
                    if (count % 1 === 0 || settings.nightShift) {
                        await savePendingWork(html, anchoredSuggestions, mode, settings, count, false, lastTotalCountRef.current);
                    }
                },
                abortController.signal,
                resumeState,
                undefined,
                project.id
            );
            const results = attachSuggestionSourceAnchors(html, generatedResults);
            // Rejected proposals are stored separately for explicit author review.
            // Give them the same immutable-run source anchors before the panel restores them.
            try {
                const rejectedRaw = localStorage.getItem(rejectedKey);
                if (rejectedRaw) {
                    const rejectedItems = JSON.parse(rejectedRaw);
                    if (Array.isArray(rejectedItems)) {
                        const currentRunRejected = rejectedItems.filter((item: any) => item?.id && !preexistingRejectedIds.has(String(item.id)));
                        const anchoredCurrentRun = attachSuggestionSourceAnchors(html, currentRunRejected);
                        const anchoredById = new Map(anchoredCurrentRun.map((item: any) => [item.id, item]));
                        localStorage.setItem(rejectedKey, JSON.stringify(rejectedItems.map((item: any) => anchoredById.get(item.id) || item)));
                        window.dispatchEvent(new CustomEvent('sa-rejected-suggestions-updated'));
                    }
                }
            } catch (error) {
                logger.warn('[AI] Could not persist source-mirror anchors for held suggestions: ' + String(error), 'useTextEditorAI');
            }

            if (abortController.signal.aborted) {
                // HIBA 3 JAVÍTÁS: Megszakított munka = BEFEJEZETT. Az eddigi eredményeket
                // a stopAI() már elmentette completed=true flag-gel. Itt csak jelezzük.
                logger.warn("[SYNC] Megszakítva. A részeredmények megmaradtak és 'completed' státuszsal mentve.", "useTextEditorAI");
                return;
            }

            setSuggestions(results);
            if (contentRef.current) {
                markSuggestionsInDom(contentRef.current, results);
                setTimeout(triggerLayout, 100);
            }
            
            if (results.length > 0) {
                showToast(`Az AI ${results.length} javaslatot készített.`, "success");
                logger.info(`[DONE] AI munka befejezve. Összesen ${results.length} javaslat.`, "useTextEditorAI");
            } else {
                showToast("Az AI nem talált javítani valót ebben a részben.", "info");
            }
            
            // 2026-12-17: sikeres befejezés után a javaslatok tartósan
            // mentődnek completed=true állapotban (áttekintésre vár,
            // auto-folytatás nélkül), hogy böngésző bezárása/újraindítás
            // után is megmaradjanak elfogadásig/elutasításig. Korábban itt
            // clearPendingWork() törölte a mentést, és a javaslatok csak
            // az oldal memóriájában éltek — újraindításkor elvesztek.
            if (results.length > 0) {
                reviewMetaRef.current = {
                    mode, settings,
                    completedCount: lastCompletedCountRef.current,
                    totalCount: lastTotalCountRef.current
                };
                reviewPersistRef.current = true;
                await savePendingWork(html, results, mode, settings, lastCompletedCountRef.current, true, lastTotalCountRef.current);
                logger.info(`[DONE] ${results.length} javaslat tartósan mentve áttekintésre — újraindítás után is megmarad elfogadásig/elutasításig.`, "useTextEditorAI");
            } else {
                await clearPendingWork();
            }
            
        } catch (err: any) {
            const errorMsg = String(err);
            if (err.message === 'ABORTED' || errorMsg.includes("ABORTED")) {
                // HIBA 3: Megszakítás — a stopAI() már mentette a részeredményeket.
                logger.info("AI sikeresen megszakítva, részeredmények 'completed' státuszsal mentve.", "useTextEditorAI");
            } else if (errorMsg.includes("AI_REFUSAL:")) {
                const refusalReason = errorMsg.split("AI_REFUSAL:")[1].trim();
                alert(`⚠️ AZ AI ELUTASÍTOTTA A KÉRÉST!\n\nAz AI szolgáltató nem hajlandó feldolgozni ezt a szövegrészt.\n\nIndoklás:\n"${refusalReason}"\n\nJavaslat: Próbálkozz más szöveggel, vagy engedélyezd a 18+ módot az AI beállításoknál.`);
            } else if (errorMsg.includes("PUTER_AUTH_REQUIRED")) {
                alert("Bejelentkezés szükséges a Puter.js használatához! Kattints a Puter ikonra a bejelentkezéshez.");
            } else if (mode === 'format' && settings.formatRecoveryEnabled === true && getProviderSettings().nightShiftEnabled !== false && getProviderSettings().enableAutoFallback === false) {
                try {
                    const saved: any = await localforage.getItem(pendingWorkKey(project.id));
                    const checkpoint = saved && saved.mode === 'format'
                        ? { ...saved, manualInterventionRequired: true, completed: false, settings }
                        : { ...buildPendingWorkPayload(project.id, contentRef.current?.innerHTML || project.content || '', currentSuggestionsRef.current, mode, settings, lastCompletedCountRef.current, false, lastTotalCountRef.current), manualInterventionRequired: true, chunkSize: getProviderSettings().aiChunkSize || 4000 };
                    if (checkpoint) {
                        await localforage.setItem(pendingWorkKey(project.id), checkpoint);
                        setPausedFormatWork(checkpoint);
                        logger.warn('[FORMAT RECOVERY] Minden automatikus helyreállítás kimerült. Részjavaslatok mentve; emberi beavatkozásra vár.', 'useTextEditorAI');
                        showToast('A formázás megállt. A részfeladatok mentve; módosítsd a beállításokat, majd folytasd.', 'info');
                    } else { logger.error('AI hiba: ' + err.message, 'useTextEditorAI'); showToast('AI Hiba: ' + err.message, 'error'); }
                } catch (checkpointError) { logger.error('[FORMAT RECOVERY] Checkpoint mentési hiba: ' + (checkpointError?.message || checkpointError), 'useTextEditorAI'); showToast('A folytatási pont mentése nem sikerült. Ne zárd be az oldalt.', 'error'); }
            } else {
                logger.error('AI hiba: ' + err.message, 'useTextEditorAI');
                showToast('AI Hiba: ' + err.message, 'error');
            }
        } finally {
            // HIBA 4 JAVÍTÁS: Új feladat indítása befejeződött — jöhet a takarítás trigger.
            isStartingNewTaskRef.current = false;
            // Csak akkor állítsuk le a loading-ot, ha ez a kérés volt az aktív
            if (normalBudgetScope) endNormalModeBudget(normalBudgetScope);
            if (abortControllerRef.current === abortController) {
                setLoading(false);
                setAIProcessingStatus(false);
                setActiveAiMode(null);
                setProgress(null);
                abortControllerRef.current = null;
            }
        }
    };

    // HIBA 4 JAVÍTÁS: Ha a felhasználó elfogadja vagy elutasítja az ÖSSZES javaslatot,
    // a feladat státusza legyen "completed" (loading=false, activeAiMode=null, stb.),
    // és töröljük a várakozó munkát — nehogy a rendszer újra próbálkozzon.
    // Ez automata módon történik az alábbi useEffect-ben, ami figyeli a suggestions hosszát.

    // HIBA 4 JAVÍTÁS: A markWorkCompleted függvény explicit módon jelzi, hogy
    // a feladat befejeződött (pl. az összes javaslat elutasítása/elfogadása után).
    // Használható külső hívókból (pl. a TextEditor.tsx-ből).
    const markWorkCompleted = useCallback(async () => {
        logger.info("[COMPLETED] AI munka befejezve (elfogadás/elutasítás után).", "useTextEditorAI");
        setLoading(false);
        setAIProcessingStatus(false);
        setActiveAiMode(null);
        setProgress(null);
        currentModeRef.current = null;
        await clearPendingWork();
    }, [clearPendingWork]);

    // HIBA 4 JAVÍTÁS: Figyeljük a suggestions state változásait. Ha 0-ra csökken
    // ÉS nem új feladat indult ÉS volt korábban aktív mód, takarítsunk.
    const prevSuggestionsLenRef = useRef(0);
    useEffect(() => {
        const prevLen = prevSuggestionsLenRef.current;
        const currentLen = suggestions.length;
        prevSuggestionsLenRef.current = currentLen;

        // Csak akkor takarítunk, ha 0-ra csökkent (volt > 0, most 0),
        // és nem új feladat indulása miatt (isStartingNewTaskRef).
        if (prevLen > 0 && currentLen === 0 && !isStartingNewTaskRef.current) {
            // HIBA 4: az összes javaslat elfogadva/elutasítva — feladat befejezve.
            logger.info("[COMPLETED] Az összes javaslat feldolgozva (0 javaslat maradt). Munka státusz: completed.", "useTextEditorAI");
            // HIBA 4: Ha az AI feladat még fut a háttérben, leállítjuk —
            // nehogy újabb javaslatokkal írja felül a felhasználó döntését.
            if (abortControllerRef.current) {
                logger.info("[COMPLETED] Háttérben futó AI feladat abortálása...", "useTextEditorAI");
                abortControllerRef.current.abort();
                abortControllerRef.current = null;
            }
            // Minden állapotot visszaállítunk alaphelyzetbe
            setLoading(false);
            setAIProcessingStatus(false);
            setActiveAiMode(null);
            setProgress(null);
            currentModeRef.current = null;
            // Töröljük a várakozó munkát, nehogy a rendszer újra próbálkozzon
            clearPendingWork();
        }
    }, [suggestions, clearPendingWork]);

    // 2026-12-17: áttekintésre váró javaslatok tartós szinkronja. Minden
    // elfogadás/elutasítás után a MARADÉK lista mentődik (így a már
    // eldöntött javaslat nem támad fel újraindításkor, a még eldöntetlen
    // viszont megmarad); üres listánál a mentés törlődik. Generálás
    // közben nem fut — akkor a csomagonkénti completed=false mentés él,
    // az éjjeli folytatás változatlan.
    useEffect(() => {
        if (!reviewPersistRef.current || loading || isStartingNewTaskRef.current) return;
        if (suggestions.length === 0) {
            clearPendingWork().catch(() => {});
            return;
        }
        const meta = reviewMetaRef.current;
        savePendingWork(
            contentRef.current?.innerHTML || project.content || '',
            suggestions,
            meta.mode,
            meta.settings,
            meta.completedCount,
            true,
            meta.totalCount
        ).catch(() => {});
    }, [suggestions, loading, clearPendingWork, savePendingWork]);

    return {
        loading, setLoading,
        suggestions, setSuggestions,
        progress, setProgress,
        activeAiMode, setActiveAiMode,
        handleAIAction, stopAI, clearPendingWork,
        pausedFormatWork,
        markWorkCompleted,
        abortControllerRef
    };
};
