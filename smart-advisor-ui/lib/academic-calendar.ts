/**
 * Admin-edited academic calendar and site announcements: shapes and helpers.
 * Client-safe. Dates are Amman calendar days, "YYYY-MM-DD".
 */

export const SEMESTER_TYPES = ["Fall", "Spring", "Summer"] as const;
export type SemesterType = (typeof SEMESTER_TYPES)[number];

export const EVENT_KINDS = [
    { value: "registration", label: "Registration" },
    { value: "add-drop", label: "Add / drop" },
    { value: "classes", label: "Classes start / end" },
    { value: "exams", label: "Exams" },
    { value: "holiday", label: "Holiday / no classes" },
    { value: "deadline", label: "Deadline" },
    { value: "results", label: "Results" },
    { value: "other", label: "Other" },
] as const;
export type EventKind = (typeof EVENT_KINDS)[number]["value"];

export interface CalendarEvent {
    title: string;
    /** First day. */
    date: string;
    /** Last day, for ranges (optional). */
    end?: string;
    kind: EventKind;
    note?: string;
}

export interface CalendarSemester {
    type: SemesterType;
    /** Year as students' semesters name it ("Fall 2026" starts in Oct 2026). */
    year: number;
    start: string;
    end: string;
    events: CalendarEvent[];
}

export interface CalendarDoc {
    semesters: CalendarSemester[];
}

export const DEFAULT_CALENDAR: CalendarDoc = { semesters: [] };

export const ANNOUNCEMENT_TONES = [
    { value: "info", label: "Info (blue)" },
    { value: "success", label: "Good news (green)" },
    { value: "warning", label: "Important (amber)" },
    { value: "urgent", label: "Urgent (red)" },
] as const;
export type AnnouncementTone = (typeof ANNOUNCEMENT_TONES)[number]["value"];

export interface Announcement {
    /** Stable id (dismissals are remembered per id + text). */
    id: string;
    text: string;
    tone: AnnouncementTone;
    linkLabel?: string;
    linkUrl?: string;
    /** First day shown (optional = from now). */
    start?: string;
    /** Last day shown (optional = until removed). */
    end?: string;
    /** Visitors may close it. */
    dismissible: boolean;
    /** Turned off without deleting. */
    off?: boolean;
}

export interface AnnouncementsDoc {
    items: Announcement[];
}

export const DEFAULT_ANNOUNCEMENTS: AnnouncementsDoc = { items: [] };

/* ---------------- helpers ---------------- */

/** A real calendar day "YYYY-MM-DD" between 2000 and 2100. */
export function isDayKey(value: unknown): value is string {
    if (typeof value !== "string" || !/^(20\d{2}|2100)-\d{2}-\d{2}$/.test(value)) return false;
    const d = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** "2026-10-01" → "1 Oct 2026" (or "Thu, 1 Oct 2026" with weekday). */
export function formatDay(key: string, withWeekday = false): string {
    if (!isDayKey(key)) return key;
    return new Date(`${key}T00:00:00Z`).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
        ...(withWeekday ? { weekday: "short" } : {}),
        timeZone: "UTC",
    });
}

export function formatRange(start: string, end?: string): string {
    return end && end !== start ? `${formatDay(start)} – ${formatDay(end)}` : formatDay(start);
}

export function semesterName(s: Pick<CalendarSemester, "type" | "year">): string {
    return `${s.type} ${s.year}`;
}

/** Rough dates when the calendar has none (what the planner always guessed). */
export function guessSemesterDates(type: SemesterType, year: number): { start: string; end: string } {
    if (type === "Fall") return { start: `${year}-10-01`, end: `${year + 1}-02-28` };
    if (type === "Spring") return { start: `${year}-03-01`, end: `${year}-06-30` };
    return { start: `${year}-07-01`, end: `${year}-09-30` };
}

/** The published dates of a semester, if the admin entered them. */
export function findSemester(doc: CalendarDoc | null | undefined, type: string, year: number): CalendarSemester | null {
    return doc?.semesters.find((s) => s.type === type && s.year === year) ?? null;
}

/** Semesters sorted by start date. */
export function sortedSemesters(doc: CalendarDoc | null | undefined): CalendarSemester[] {
    return [...(doc?.semesters ?? [])].sort((a, b) => a.start.localeCompare(b.start));
}

/** The semester running today, else the next one, else the latest. */
export function currentSemester(doc: CalendarDoc | null | undefined, today: string): CalendarSemester | null {
    const list = sortedSemesters(doc);
    return list.find((s) => s.start <= today && today <= s.end) ?? list.find((s) => s.start > today) ?? list.at(-1) ?? null;
}

/** Events that haven't finished yet, soonest first. */
export function upcomingEvents(doc: CalendarDoc | null | undefined, today: string, limit = 5): Array<CalendarEvent & { semester: string }> {
    return sortedSemesters(doc)
        .flatMap((s) => s.events.map((e) => ({ ...e, semester: semesterName(s) })))
        .filter((e) => (e.end ?? e.date) >= today)
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(0, limit);
}

/** Announcements to show on a given Amman day. */
export function activeAnnouncements(doc: AnnouncementsDoc | null | undefined, today: string): Announcement[] {
    return (doc?.items ?? []).filter((a) => !a.off && (!a.start || a.start <= today) && (!a.end || today <= a.end));
}

/** Key a dismissal is stored under: changes when the text changes, so edited news shows again. */
export function dismissKey(a: Pick<Announcement, "id" | "text">): string {
    let h = 0;
    for (const ch of a.text) h = (Math.imul(31, h) + ch.charCodeAt(0)) | 0;
    return `${a.id}:${(h >>> 0).toString(36)}`;
}

export function newAnnouncementId(): string {
    return `a${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
}
