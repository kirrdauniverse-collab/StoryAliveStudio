import { getAIResponse, getProviderSettings } from './aiBase.ts';
import { CalendarEventCategory, CalendarEventEntry } from '../../types';
import { logger } from '../loggerService';
import { buildPromptLanguagePolicy, getLanguageName } from './promptLanguagePolicy';

export interface CalendarEvent extends CalendarEventEntry {}

export async function discoverCalendarEvents(
    year: number, 
    categories: CalendarEventCategory[], 
    country: string = 'hu',
    /** A felhasználó által választott AI modell (2026-11-09, ModelManager a
     * CalendarBinderSettings-ben). Üres string → 'auto' fallback. */
    modelId: string = 'auto',
    signal?: AbortSignal
): Promise<CalendarEvent[]> {
    if (categories.length === 0) return [];

    logger.info(`AI Naptár Események keresése: ${year}, Ország: ${country}, Kategóriák: ${categories.join(', ')}`, "AICalendar");

    const settings = getProviderSettings();
    const uiLang = settings.uiLanguage || 'hu';
    const contentLang = settings.contentLanguage || 'hu';
    const uiLanguageName = getLanguageName(uiLang);
    const contentLanguageName = getLanguageName(contentLang);
    const languagePolicy = buildPromptLanguagePolicy(uiLang, contentLang);
    const prompt = `
${languagePolicy}
TASK: Find calendar events for year ${year} in ${country === 'hu' ? 'Hungary' : country} for these category IDs: ${categories.join(', ')}.

Return only plausible candidate events with a clear date basis. Do not invent venues, official schedules or unsupported facts. This model call does not perform live web verification: every returned item is an UNVERIFIED SUGGESTION that a human must confirm before publication. If a date is uncertain, omit the event instead of guessing. Clearly distinguish recurring calendar dates from one-off event dates.

Category requirements:
- EXHIBITIONS: major art, technology or history exhibitions.
- TOURS: organized hikes, city tours or pilgrimage events.
- FESTIVALS: music, food or cultural festivals.
- CONCERTS: major tours or established local concert series.
- SPORTS: major tournaments, races and championships.
- HISTORY: important anniversaries or historical commemorations.
- TECH: established technology conferences or product launches.
- GASTRO: established food festivals and gastronomic events.
- NATURE: meteor showers, solstices and seasonal natural events.
- ASTRONOMY: eclipses, planetary alignments and major astronomical events.
- CAR_MOTO: car meets, classic rallies and motorsport events.
- ART: gallery openings, art events and film festivals.
- NAMEDAYS: commonly celebrated Hungarian name days from the traditional calendar. Use only a date/name pairing supported by that calendar.
- MOON: new moon, first quarter, full moon and last quarter dates. Use reliable astronomical calculations or omit uncertain dates.
- SCHOOL: official Hungarian school-year dates and breaks only when published by an authoritative source; do not guess unpublished dates.
- FILM: major film festivals and cinema events with confirmed dates.

All event titles and descriptions must be written in CONTENT_LANGUAGE (${contentLanguageName}). Category values must be one of the supplied category IDs. Do not add status, source, color or symbol fields; the application marks every result as an unverified AI suggestion.
Return ONLY a JSON array with objects shaped as:
{
  "date": "YYYY-MM-DD",
  "title": "Short event title in CONTENT_LANGUAGE",
  "description": "One-sentence description in CONTENT_LANGUAGE",
  "category": "One of the requested category IDs"
}
Return no prose, markdown fences or commentary.
`;

    try {
        const response = await getAIResponse(prompt, { 
            modelId: modelId || 'auto', 
            signal,
            systemPrompt: `${languagePolicy}\nYou are a careful calendar event researcher. Return only reliably dated events in the requested JSON schema. Keep event titles and descriptions in CONTENT_LANGUAGE (${contentLanguageName}); any explanation or UI-facing metadata must use UI_LANGUAGE (${uiLanguageName}).`
        });

        // Clean JSON response (remove markdown if present)
        const jsonStr = response.replace(/```json/g, '').replace(/```/g, '').trim();
        const events: CalendarEvent[] = JSON.parse(jsonStr);
        
        logger.info(`AI sikeresen talált ${events.length} eseményt.`, "AICalendar");
        return events;
    } catch (e) {
        logger.error(`Hiba a naptár események keresése során: ${e}`, "AICalendar");
        return [];
    }
}
