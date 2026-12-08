/**
 * Calendar days as students live them: in Amman, not UTC (UTC midnight is
 * 02:00/03:00 in Jordan, so UTC days split one evening of study in two).
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/** "YYYY-MM-DD" of the Amman calendar day `date` falls on. */
export function ammanDayKey(date: Date): string {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Amman" }).format(date);
}

/**
 * The value stored in a `@db.Date` column for an Amman day. Postgres DATE has
 * no time zone and Prisma writes the UTC date, so use UTC midnight of the key.
 */
export function dayKeyToDbDate(key: string): Date {
    return new Date(`${key}T00:00:00Z`);
}

/** Reads a `@db.Date` value back as its day key. */
export function dbDateToDayKey(date: Date): string {
    return date.toISOString().slice(0, 10);
}

/** Whole days from key `a` to key `b` (b - a). */
export function daysBetween(a: string, b: string): number {
    return Math.round((dayKeyToDbDate(b).getTime() - dayKeyToDbDate(a).getTime()) / DAY_MS);
}

/**
 * Current and longest run of consecutive study days. The current streak is
 * still alive when the last study day was yesterday (today isn't over yet).
 */
export function computeStreak(studyDayKeys: Iterable<string>, todayKey: string): { current: number; longest: number } {
    const days = [...new Set(studyDayKeys)].filter((d) => d <= todayKey).sort();
    if (days.length === 0) return { current: 0, longest: 0 };

    let longest = 1;
    let run = 1;
    for (let i = 1; i < days.length; i++) {
        run = daysBetween(days[i - 1], days[i]) === 1 ? run + 1 : 1;
        longest = Math.max(longest, run);
    }

    const last = days[days.length - 1];
    const current = daysBetween(last, todayKey) <= 1 ? run : 0;
    return { current, longest };
}

/** The instant the Amman day containing `date` began (for timestamp columns). */
export function ammanDayStart(date: Date): Date {
    const key = ammanDayKey(date);
    try {
        const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Amman", timeZoneName: "longOffset" })
            .formatToParts(dayKeyToDbDate(key));
        const tz = parts.find((p) => p.type === "timeZoneName")?.value ?? "GMT+03:00";
        const m = /GMT([+-])(\d{1,2})(?::(\d{2}))?/.exec(tz);
        const offset = m ? `${m[1]}${m[2].padStart(2, "0")}:${m[3] ?? "00"}` : "+03:00";
        const start = new Date(`${key}T00:00:00${offset}`);
        if (!Number.isNaN(start.getTime())) return start;
    } catch { /* fall through */ }
    return new Date(`${key}T00:00:00+03:00`);
}

/** Asia/Amman UTC offset ("+03:00") in effect around `instant`. */
function ammanOffset(instant: Date): string {
    try {
        const tz = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Amman", timeZoneName: "longOffset" })
            .formatToParts(instant).find((p) => p.type === "timeZoneName")?.value ?? "GMT+03:00";
        const m = /GMT([+-])(\d{1,2})(?::(\d{2}))?/.exec(tz);
        if (m) return `${m[1]}${m[2].padStart(2, "0")}:${m[3] ?? "00"}`;
    } catch { /* fall through */ }
    return "+03:00";
}

/** The instant of wall-clock time hh:mm:ss on Amman day `key` (independent of the server's zone). */
export function ammanInstant(key: string, hours: number, minutes: number, seconds = 0): Date {
    const pad = (n: number) => String(n).padStart(2, "0");
    const local = `${key}T${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
    // Use the offset at noon UTC of that day (Jordan has no DST changes since 2022;
    // this stays right on transition days for any time after 03:00).
    return new Date(`${local}${ammanOffset(new Date(`${key}T12:00:00Z`))}`);
}

/** Day of week (0 = Sunday) of an Amman day key. */
export function dayKeyWeekday(key: string): number {
    return new Date(`${key}T12:00:00Z`).getUTCDay();
}

/** The day key `n` days after `key`. */
export function addDays(key: string, n: number): string {
    return new Date(dayKeyToDbDate(key).getTime() + n * DAY_MS).toISOString().slice(0, 10);
}
