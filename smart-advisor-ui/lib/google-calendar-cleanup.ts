/**
 * When courses (or the whole planner) are deleted, their synced events would
 * stay in the student's Google Calendar forever: the rows that remember the
 * Google event IDs are deleted with the course. Call this BEFORE deleting,
 * with the rows' event IDs; it removes those events from Google.
 *
 * Best-effort: a missing/expired token or a Google error never blocks the
 * delete in the app.
 */
import { prisma } from "@/lib/prisma";
import { getIntegrationToken } from "@/lib/database";

type EventFilter = { user_id: number; course_id?: { in: number[] } };

/** Reads the synced Google event IDs to clean up (call before the DB delete). */
export async function collectGoogleEventIds(filter: EventFilter): Promise<string[]> {
    try {
        const rows = await prisma.calendarEvent.findMany({
            where: { ...filter, google_event_id: { not: null } },
            select: { google_event_id: true },
        });
        return rows.map((r) => r.google_event_id).filter((id): id is string => !!id);
    } catch (error) {
        console.error("[calendar-cleanup] could not read synced events:", error);
        return [];
    }
}

/** Deletes the given events from the student's Google Calendar. */
export async function deleteGoogleEvents(userId: number, eventIds: string[]): Promise<void> {
    if (eventIds.length === 0) return;
    try {
        const token = await getIntegrationToken(String(userId), "google_calendar");
        if (!token?.accessToken) return;
        const calendarId = typeof token.metadata?.htu_calendar_id === "string" ? token.metadata.htu_calendar_id : "primary";

        await Promise.all(eventIds.slice(0, 200).map(async (eventId) => {
            const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`;
            const res = await fetch(url, { method: "DELETE", headers: { Authorization: `Bearer ${token.accessToken}` } });
            // 404/410: already gone in Google, which is fine.
            if (!res.ok && res.status !== 404 && res.status !== 410) {
                console.error("[calendar-cleanup] Google delete failed:", res.status);
            }
        }));
    } catch (error) {
        console.error("[calendar-cleanup] failed:", error);
    }
}
