import { NextResponse } from 'next/server';
import { getSession } from "@/lib/session-server";
import { getIntegrationToken, createAdminLog } from "@/lib/database";
import { prisma } from "@/lib/prisma";
import { ammanDayKey, ammanInstant, addDays, dayKeyWeekday } from "@/lib/amman-day";
import { featureOff } from "@/lib/features-server";

type CourseDate = string | number | Date;
type SyncResult = {
    course: string;
    type: string;
    success: boolean;
    eventId?: string;
    error?: string;
    status?: "synced" | "skipped" | "failed"
};

type ExistingEvent = {
    id: number;
    course_id: number | null;
    type: string;
    google_event_id: string | null;
    title: string;
    start_datetime: Date;
    end_datetime: Date;
};

/** A fully-described event. Building tasks is pure; only syncTask does I/O. */
type SyncTask = {
    course: SyncCourse;
    type: string;
    title: string;
    start: Date;
    end: Date;
    eventData: Record<string, unknown>;
    existing?: ExistingEvent;
};

interface GoogleTokenMetadata {
    htu_calendar_id?: string;
    exam_reminders_days?: number;
    exam_reminders?: boolean;
    [key: string]: unknown;
}

interface GoogleToken {
    accessToken: string;
    metadata?: GoogleTokenMetadata | null;
    [key: string]: unknown;
}

interface SyncUser {
    id: number;
    email?: string | null;
    [key: string]: unknown;
}

interface SyncCourse {
    id: number;
    code: string;
    name: string;
    credits: number;
    midterm_date?: Date | string | null;
    final_date?: Date | string | null;
    location?: string | null;
    class_schedule?: unknown;
    semester_object?: Record<string, unknown>;
}

function getExamReminders(token: GoogleToken): { method: string; minutes: number }[] {
    const metadata = token.metadata;
    const prefDays = metadata?.exam_reminders_days ?? (metadata?.exam_reminders === false ? 0 : 7);
    return prefDays > 0 ? [{ method: "popup", minutes: prefDays * 24 * 60 }] : [];
}

async function updateTokenMetadata(userId: number, metadata: GoogleTokenMetadata) {
    await prisma.integrationToken.update({
        where: { user_id_provider: { user_id: userId, provider: "google_calendar" } },
        data: { metadata: JSON.parse(JSON.stringify(metadata)) }
    });
}

async function getOrCreateHtuCalendar(token: GoogleToken, userId: number): Promise<string> {
    try {
        if (token.metadata?.htu_calendar_id) return token.metadata.htu_calendar_id;

        const listRes = await fetch("https://www.googleapis.com/calendar/v3/users/me/calendarList", {
            headers: { Authorization: `Bearer ${token.accessToken}` }
        });

        if (listRes.ok) {
            const listData = await listRes.json() as { items?: { id: string; summary: string }[] };
            const existing = listData.items?.find(c => c.summary === "MUBXAI");
            if (existing) {
                await updateTokenMetadata(userId, { ...token.metadata, htu_calendar_id: existing.id });
                return existing.id;
            }
        }

        const createRes = await fetch("https://www.googleapis.com/calendar/v3/calendars", {
            method: "POST",
            headers: { Authorization: `Bearer ${token.accessToken}`, "Content-Type": "application/json" },
            body: JSON.stringify({ summary: "MUBXAI", timeZone: "Asia/Amman" })
        });

        if (createRes.ok) {
            const newCal = await createRes.json() as { id: string };
            const newId = newCal.id;

            await fetch("https://www.googleapis.com/calendar/v3/users/me/calendarList", {
                method: "POST",
                headers: { Authorization: `Bearer ${token.accessToken}`, "Content-Type": "application/json" },
                body: JSON.stringify({ id: newId, selected: true, colorId: "14" })
            });

            await updateTokenMetadata(userId, { ...token.metadata, htu_calendar_id: newId });
            return newId;
        }
    } catch (e) {
        console.error("Calendar creation failed", e);
    }
    return "primary";
}

async function upsertGoogleEvent(calendarId: string, url: string, method: string, token: GoogleToken, eventData: Record<string, unknown>): Promise<Response> {
    const finalUrl = url.replace("primary", encodeURIComponent(calendarId));
    let res = await fetch(finalUrl, {
        method,
        headers: { Authorization: `Bearer ${token.accessToken}`, "Content-Type": "application/json" },
        body: JSON.stringify(eventData),
    });

    if (!res.ok && res.status === 404 && method === "PATCH") {
        const postUrl = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`;
        res = await fetch(postUrl, {
            method: "POST",
            headers: { Authorization: `Bearer ${token.accessToken}`, "Content-Type": "application/json" },
            body: JSON.stringify(eventData),
        });
    }
    return res;
}

function formatAmmanTime(date: Date) {
    // Build YYYY-MM-DDTHH:mm:ss with the real Asia/Amman offset for this date.
    const options: Intl.DateTimeFormatOptions = {
        timeZone: "Asia/Amman",
        year: "numeric", month: "2-digit", day: "2-digit",
        hour: "2-digit", minute: "2-digit", second: "2-digit",
        hour12: false
    };
    const formatter = new Intl.DateTimeFormat("en-US", options);
    const parts = formatter.formatToParts(date);
    const get = (type: string) => parts.find(p => p.type === type)?.value;

    const tzParts = new Intl.DateTimeFormat("en-US", {
        timeZone: "Asia/Amman",
        timeZoneName: "longOffset"
    }).formatToParts(date);
    const tzName = tzParts.find(p => p.type === "timeZoneName")?.value || "GMT+03:00";

    let offset = "+03:00";
    const hhmm = /^GMT([+-]\d{2}:\d{2})$/.exec(tzName);
    if (hhmm?.[1]) {
        offset = hhmm[1];
    } else {
        const hourOnly = /^GMT([+-]\d{1,2})$/.exec(tzName);
        if (hourOnly?.[1]) {
            const sign = hourOnly[1][0];
            const hours = hourOnly[1].slice(1).padStart(2, "0");
            offset = `${sign}${hours}:00`;
        }
    }

    return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}:${get("second")}${offset}`;
}

/** Pure: turns exam dates into sync tasks using the pre-loaded event map. */
function buildExamTasks(
    course: SyncCourse,
    token: GoogleToken,
    existingByKey: Map<string, ExistingEvent>,
    tasks: SyncTask[],
    results: SyncResult[]
) {
    const examTypes = [
        { field: "midterm_date" as const, type: "Midterm" },
        { field: "final_date" as const, type: "Final" }
    ] as const;

    for (const { field, type } of examTypes) {
        const dateVal = course[field];
        if (!dateVal) {
            results.push({ course: course.code, type, success: false, status: "skipped", error: "Date not set in planner" });
            continue;
        }

        const dateObj = new Date(dateVal as string | number | Date);
        if (Number.isNaN(dateObj.getTime())) {
            results.push({ course: course.code, type, success: false, status: "failed", error: "Invalid date format" });
            continue;
        }

        const end = new Date(dateObj.getTime() + 2 * 60 * 60 * 1000);
        const title = `${course.name} — ${type} Exam`;

        tasks.push({
            course,
            type,
            title,
            start: dateObj,
            end,
            existing: existingByKey.get(`${course.id}||${type}`),
            eventData: {
                summary: title,
                description: `${type} examination for ${course.name}. Automatically synced from MUBXAI.`,
                location: course.location || undefined,
                start: { dateTime: formatAmmanTime(dateObj), timeZone: "Asia/Amman" },
                end: { dateTime: formatAmmanTime(end), timeZone: "Asia/Amman" },
                reminders: { useDefault: false, overrides: getExamReminders(token) },
                colorId: type === "Midterm" ? "5" : "11",
            },
        });
    }
}

function parseSchedule(schedule: unknown): { days: string[]; startH: number; startM: number; endH: number; endM: number } | null {
    if (!schedule) return null;
    try {
        const parsed = typeof schedule === 'string' ? JSON.parse(schedule) : schedule;
        let strValue = "";
        if (Array.isArray(parsed) && parsed.length > 0) {
            strValue = parsed[0];
        } else if (typeof parsed === 'string') {
            strValue = parsed;
        }
        const parts = strValue.split(" ");
        if (parts.length < 2) return null;

        const days = parts[0].split("/").filter(Boolean);
        const times = parts[1].split("-");
        if (days.length === 0 || !times[0] || !times[1]) return null;

        const [startH, startM] = times[0].split(":").map(Number);
        const [endH, endM] = times[1].split(":").map(Number);
        return { days, startH, startM, endH, endM };
    } catch { return null; }
}

function calculateScheduleDates(schedule: { days: string[]; startH: number; startM: number; endH: number; endM: number }, semesterObj?: Record<string, unknown>) {
    const dayToNum: Record<string, number> = { "Sun": 0, "Mon": 1, "Tue": 2, "Wed": 3, "Thu": 4, "Fri": 5, "Sat": 6 };
    const targetDays = new Set(schedule.days.map(d => dayToNum[d]).filter(n => n !== undefined));

    // All wall-clock math is in Asia/Amman. (setHours/getDay use the
    // server's zone, which is UTC on Cloudflare: a 10:00 class became 13:00.)
    let baseDate = new Date();
    if (semesterObj?.start_date) {
        const d = new Date(semesterObj.start_date as CourseDate);
        if (!Number.isNaN(d.getTime())) baseDate = d;
    }

    let dayKey = ammanDayKey(baseDate);
    let attempts = 0;
    while (!targetDays.has(dayKeyWeekday(dayKey)) && attempts < 7) {
        dayKey = addDays(dayKey, 1);
        attempts++;
    }

    const start = ammanInstant(dayKey, schedule.startH, schedule.startM);
    const end = ammanInstant(dayKey, schedule.endH, schedule.endM);

    let untilKey = addDays(ammanDayKey(baseDate), 120);
    if (semesterObj?.end_date) {
        const d = new Date(semesterObj.end_date as CourseDate);
        if (!Number.isNaN(d.getTime())) untilKey = ammanDayKey(d);
    }

    const untilDate = ammanInstant(untilKey, 23, 59, 59);
    const untilStr = untilDate.toISOString().replaceAll("-", "").replaceAll(":", "").split(".")[0] + "Z";

    return { start, end, untilStr };
}

/** Pure: turns a class schedule into a sync task. */
function buildScheduleTask(
    course: SyncCourse,
    existingByKey: Map<string, ExistingEvent>,
    tasks: SyncTask[],
    results: SyncResult[]
) {
    const scheduleInfo = parseSchedule(course.class_schedule);
    if (!scheduleInfo) {
        results.push({ course: course.code, type: "Schedule", success: false, status: "skipped", error: "No valid class time set" });
        return;
    }

    try {
        const { start, end, untilStr } = calculateScheduleDates(scheduleInfo, course.semester_object);
        const dayMap: Record<string, string> = { "Sun": "SU", "Mon": "MO", "Tue": "TU", "Wed": "WE", "Thu": "TH", "Fri": "FR", "Sat": "SA" };
        const rruleDays = scheduleInfo.days.map(d => dayMap[d]).filter(Boolean).join(",");
        const title = `${course.name} (Class)`;

        tasks.push({
            course,
            type: "Schedule",
            title,
            start,
            end,
            existing: existingByKey.get(`${course.id}||Schedule`),
            eventData: {
                summary: title,
                location: course.location || undefined,
                description: `Weekly class schedule for ${course.name}. Automatically synced from MUBXAI.`,
                start: { dateTime: formatAmmanTime(start), timeZone: "Asia/Amman" },
                end: { dateTime: formatAmmanTime(end), timeZone: "Asia/Amman" },
                recurrence: [`RRULE:FREQ=WEEKLY;BYDAY=${rruleDays};UNTIL=${untilStr}`],
                reminders: { useDefault: false, overrides: [{ method: "popup", minutes: 30 }] },
                colorId: "1",
            },
        });
    } catch (err: unknown) {
        results.push({ course: course.code, type: "Schedule", success: false, status: "failed", error: String(err) });
    }
}

/**
 * An event is unchanged when its title and computed start/end still match.
 * Note: reminder-preference changes alone do not trigger a re-sync; those take
 * effect the next time the exam date or title changes.
 */
function isUnchanged(task: SyncTask): boolean {
    const ex = task.existing;
    if (!ex?.google_event_id) return false;
    return ex.title === task.title
        && new Date(ex.start_datetime).getTime() === task.start.getTime()
        && new Date(ex.end_datetime).getTime() === task.end.getTime();
}

async function syncTask(calendarId: string, task: SyncTask, token: GoogleToken, user: SyncUser, results: SyncResult[]) {
    try {
        const existing = task.existing;
        const method = existing?.google_event_id ? "PATCH" : "POST";
        const baseEventsUrl = "https://www.googleapis.com/calendar/v3/calendars/primary/events";
        const eventPath = existing?.google_event_id ? `/${existing.google_event_id}` : "";
        const url = `${baseEventsUrl}${eventPath}`;

        const googleRes = await upsertGoogleEvent(calendarId, url, method, token, task.eventData);
        if (!googleRes.ok) {
            const errText = await googleRes.text();
            results.push({ course: task.course.code, type: task.type, success: false, status: "failed", error: `Google API Error: ${errText}` });
            return;
        }

        const gEventId = (await googleRes.json() as { id: string }).id;
        await prisma.calendarEvent.upsert({
            where: { id: existing?.id || -1 },
            update: {
                google_event_id: gEventId,
                title: task.title,
                start_datetime: task.start,
                end_datetime: task.end,
                updated_at: new Date(),
            },
            create: {
                user_id: user.id,
                course_id: task.course.id,
                type: task.type,
                google_event_id: gEventId,
                title: task.title,
                start_datetime: task.start,
                end_datetime: task.end,
            },
        });

        results.push({ course: task.course.code, type: task.type, success: true, status: "synced", eventId: gEventId });
    } catch (err: unknown) {
        results.push({ course: task.course.code, type: task.type, success: false, status: "failed", error: String(err) });
    }
}

/** Bounded-concurrency runner: each worker catches its own errors. */
async function runWithConcurrency<T>(items: T[], limit: number, worker: (item: T) => Promise<void>): Promise<void> {
    if (items.length === 0) return;
    let cursor = 0;
    const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
        while (cursor < items.length) {
            const item = items[cursor++];
            await worker(item);
        }
    });
    await Promise.allSettled(runners);
}

function buildSyncStatusMessage(
    successCount: number,
    failCount: number,
    skipCount: number,
    calendarId: string,
    googleAccountEmail: string
) {
    if (successCount > 0) {
        const calendarName = calendarId === "primary" ? "Primary" : "MUBXAI";
        return `Successfully synced ${successCount} items to your '${calendarName}' calendar on ${googleAccountEmail}.`;
    }

    if (failCount > 0) {
        return `Failed to sync. Google API returned errors for ${failCount} items.`;
    }

    return `Nothing synced. Found ${skipCount} courses with missing dates or class times.`;
}

export async function POST() {
    const featureGate = await featureOff("googleCalendar");
    if (featureGate) return featureGate;
    const session = await getSession();
    if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const userId = session.user.db_id;
    if (!userId) return NextResponse.json({ error: "Unauthorized: No database user found" }, { status: 401 });
    const studentId = userId.toString();

    const token = await getIntegrationToken(studentId, "google_calendar");
    if (!token) {
        return NextResponse.json({ error: "Unauthorized: Google Calendar disconnected" }, { status: 401 });
    }

    let googleAccountEmail: string;
    try {
        const checkRes = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
            headers: { Authorization: `Bearer ${token.accessToken}` }
        });
        if (checkRes.ok) {
            const userData = await checkRes.json() as { email: string };
            googleAccountEmail = userData.email;
        } else {
            return NextResponse.json({ error: "Unauthorized: Google connection expired. Please reconnect in settings." }, { status: 401 });
        }
    } catch {
        return NextResponse.json({ error: "Connection to Google failed." }, { status: 503 });
    }

    const htuCalendarId = await getOrCreateHtuCalendar(token, userId);

    try {
        const user = await prisma.user.findUnique({
            where: { id: userId }
        });

        if (!user) return NextResponse.json({ error: 'User not found' }, { status: 404 });

        // One DB query for semesters + one for all existing calendar events,
        // instead of a findFirst per course/event.
        const [activeSemesters, existingRows] = await Promise.all([
            prisma.semester.findMany({
                where: { user_id: user.id },
                include: { courses: true }
            }),
            prisma.calendarEvent.findMany({
                where: { user_id: user.id },
                select: {
                    id: true,
                    course_id: true,
                    type: true,
                    google_event_id: true,
                    title: true,
                    start_datetime: true,
                    end_datetime: true,
                },
            }),
        ]);

        const existingByKey = new Map<string, ExistingEvent>();
        for (const row of existingRows) {
            if (row.course_id == null) continue;
            existingByKey.set(`${row.course_id}||${row.type}`, row);
        }

        const results: SyncResult[] = [];
        const tasks: SyncTask[] = [];
        const upcomingClasses = activeSemesters.flatMap(sem => sem.courses.map(c => ({ ...c, semester_object: sem })));

        // Describe every event first (pure) — no Google or DB calls yet.
        for (const course of upcomingClasses) {
            buildExamTasks(course as SyncCourse, token, existingByKey, tasks, results);
            buildScheduleTask(course as SyncCourse, existingByKey, tasks, results);
        }

        // Skip unchanged events — the common case on repeat syncs. This removes
        // almost all Google API subrequests and calendar_events writes.
        const changed: SyncTask[] = [];
        for (const task of tasks) {
            if (isUnchanged(task)) {
                results.push({ course: task.course.code, type: task.type, success: true, status: "skipped", error: "Unchanged" });
            } else {
                changed.push(task);
            }
        }

        // Bounded concurrency keeps subrequest latency low without hammering
        // the Google Calendar API or the DB connection pool.
        await runWithConcurrency(changed, 4, task => syncTask(htuCalendarId, task, token, user, results));

        const successCount = results.filter(r => r.success).length;
        const skipCount = results.filter(r => r.status === "skipped").length;
        const failCount = results.filter(r => r.status === "failed").length;
        const statusMessage = buildSyncStatusMessage(
            successCount,
            failCount,
            skipCount,
            htuCalendarId,
            googleAccountEmail
        );

        createAdminLog({
            type: "calendar_sync",
            message: `User ${user.id} synced Google Calendar (${successCount} ok, ${failCount} failed, ${skipCount} skipped)`,
            details: { synced: successCount, failed: failCount, skipped: skipCount },
            event_kind: "calendar_sync",
            target_id: String(user.id),
        }).catch(() => {});

        return NextResponse.json({
            success: true,
            message: statusMessage,
            syncedItems: successCount,
            googleAccount: googleAccountEmail,
            details: results
        });

    } catch (e: unknown) {
        console.error("Calendar Sync Error:", e instanceof Error ? e.message : String(e));
        return NextResponse.json({ error: "Sync failed" }, { status: 500 });
    }
}
