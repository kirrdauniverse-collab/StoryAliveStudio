import { getAIResponse } from './aiBase.ts';
import { CalendarEventCategory } from '../../types';
import { logger } from '../loggerService';

export interface CalendarEvent {
    date: string; // ISO format or just "MM-DD"
    title: string;
    description: string;
    category: CalendarEventCategory;
}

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

    const prompt = `
    Find important events for the year ${year} in ${country === 'hu' ? 'Hungary' : country} for the following categories: ${categories.join(', ')}.
    
    Categories and specific requirements:
    - EXHIBITIONS: Major art, tech or history exhibitions.
    - TOURS: Famous organized hikes, city tours, or pilgrimage events.
    - FESTIVALS: Music, gastro, or cultural festivals.
    - CONCERTS: Major world tours or local concert series.
    - SPORTS: Major tournaments, races (e.g. F1, Marathons).
    - HISTORY: Important anniversaries or historical commemorations.
    - TECH: Key tech conferences or product launches.
    - GASTRO: Food festivals, wine weeks.
    - NATURE: Meteor showers, solstice events, or natural flowerings (e.g. cherry blossom).
    - ASTRONOMY: Eclipses, planetary alignments.
    - CAR_MOTO: Car meets, vintage rallies, motorsports.
    - ART: Gallery openings, film festivals.
    - NAMEDAYS: The complete list of Hungarian name days (névnapok) for each month — return the most common Hungarian first names per day, at least 2-4 names per day where applicable, following the traditional Hungarian name day calendar.
    - MOON: Moon phases for the year — new moon, first quarter, full moon, last quarter dates (calculate astronomical approximations).
    - SCHOOL: Hungarian school calendar — first day of school, autumn/winter/spring/summer breaks, national school competitions and exam periods (írásbeli/szóbeli érettségi dates).
    - FILM: Major film festivals and cinema events (e.g. Budapest Film Marathon, Oscar ceremony, Cannes, Berlinale, Venice — with Hungarian screening/festival dates where applicable).

    Return the result as a JSON array of objects:
    {
      "date": "YYYY-MM-DD",
      "title": "Short descriptive title",
      "description": "Short explanation (1 sentence)",
      "category": "One of the category IDs listed above"
    }

    Return ONLY the JSON array. Do not include any other text.
    Return at least 2-3 events for each requested category across the year.
    For NAMEDAYS and MOON, return the most important dates (for name days: focus on the most commonly celebrated names, max 2 per day).
    If exact dates for ${year} are not yet fixed, use the most likely date or typical timing.
    `;

    try {
        const response = await getAIResponse(prompt, { 
            modelId: modelId || 'auto', 
            signal,
            systemPrompt: "You are a specialized calendar event researcher. You provide accurate, verified event dates and titles in JSON format."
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
