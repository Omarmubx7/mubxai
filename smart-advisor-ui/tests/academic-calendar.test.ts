import { describe, expect, it } from "vitest";
import { checkContent } from "@/lib/content-schemas";
import {
    activeAnnouncements,
    currentSemester,
    dismissKey,
    findSemester,
    guessSemesterDates,
    isDayKey,
    upcomingEvents,
    type AnnouncementsDoc,
    type CalendarDoc,
} from "@/lib/academic-calendar";

const cal: CalendarDoc = {
    semesters: [
        {
            type: "Fall", year: 2026, start: "2026-09-27", end: "2027-01-28",
            events: [
                { title: "Midterms", date: "2026-11-15", end: "2026-11-22", kind: "exams" },
                { title: "Add/drop ends", date: "2026-10-08", kind: "add-drop" },
            ],
        },
        { type: "Spring", year: 2027, start: "2027-02-14", end: "2027-06-10", events: [{ title: "Registration", date: "2027-02-01", kind: "registration" }] },
    ],
};

describe("calendar checks", () => {
    it("empty calendar and a normal one pass", () => {
        expect(checkContent("academic.calendar", { semesters: [] }).errors).toEqual([]);
        const r = checkContent("academic.calendar", cal);
        expect(r.errors).toEqual([]);
        // Registration before the semester starts: allowed, but flagged.
        expect(r.warnings.join(" ")).toMatch(/Registration: falls outside/);
    });
    it("refuses end before start, impossible dates and duplicates", () => {
        const bad = structuredClone(cal);
        bad.semesters[0].end = "2026-09-01";
        expect(checkContent("academic.calendar", bad).errors.join(" ")).toMatch(/end date must be after/);
        const bad2 = structuredClone(cal);
        bad2.semesters[0].start = "2026-02-30";
        expect(checkContent("academic.calendar", bad2).errors.join(" ")).toMatch(/Semester 1 › First day: Pick a date between 2000 and 2100/);
        const dup = structuredClone(cal);
        dup.semesters.push(structuredClone(cal.semesters[0]));
        expect(checkContent("academic.calendar", dup).errors.join(" ")).toMatch(/listed twice/);
        const ev = structuredClone(cal);
        ev.semesters[0].events[0].end = "2026-11-01";
        expect(checkContent("academic.calendar", ev).errors.join(" ")).toMatch(/last day is before/);
    });
});

describe("calendar helpers", () => {
    it("finds semesters and the current one", () => {
        expect(findSemester(cal, "Fall", 2026)?.start).toBe("2026-09-27");
        expect(findSemester(cal, "Summer", 2026)).toBeNull();
        expect(currentSemester(cal, "2026-12-01")?.type).toBe("Fall");
        expect(currentSemester(cal, "2027-02-01")?.type).toBe("Spring");
    });
    it("upcoming events skip finished ones and include running ranges", () => {
        expect(upcomingEvents(cal, "2026-11-20").map((e) => e.title)).toEqual(["Midterms", "Registration"]);
    });
    it("guess dates match what the planner always used", () => {
        expect(guessSemesterDates("Fall", 2026)).toEqual({ start: "2026-10-01", end: "2027-02-28" });
        expect(guessSemesterDates("Summer", 2026)).toEqual({ start: "2026-07-01", end: "2026-09-30" });
    });
    it("isDayKey", () => {
        expect(isDayKey("2026-02-28")).toBe(true);
        expect(isDayKey("2026-02-29")).toBe(false);
        expect(isDayKey("26-2-1")).toBe(false);
    });
});

describe("announcements", () => {
    const doc: AnnouncementsDoc = {
        items: [
            { id: "a1", text: "Always on", tone: "info", dismissible: true },
            { id: "a2", text: "Later", tone: "info", dismissible: true, start: "2026-12-20" },
            { id: "a3", text: "Over", tone: "info", dismissible: true, end: "2026-12-01" },
            { id: "a4", text: "Off", tone: "info", dismissible: true, off: true },
            { id: "a5", text: "Today only", tone: "urgent", dismissible: false, start: "2026-12-08", end: "2026-12-08" },
        ],
    };
    it("shows only live ones on a given day", () => {
        expect(activeAnnouncements(doc, "2026-12-08").map((a) => a.id)).toEqual(["a1", "a5"]);
    });
    it("passes checks; refuses bad links, reversed dates and {email}", () => {
        expect(checkContent("site.announcements", doc).errors).toEqual([]);
        const bad = structuredClone(doc);
        bad.items[0].linkUrl = "javascript:alert(1)";
        bad.items[0].linkLabel = "x";
        bad.items[1].end = "2026-12-01";
        bad.items[2].text = "Mail {email}";
        const errors = checkContent("site.announcements", bad).errors.join(" ");
        expect(errors).toMatch(/link must be/);
        expect(errors).toMatch(/last day is before/);
        expect(errors).toMatch(/\{email\}/);
    });
    it("a dismissal stops matching once the text is edited", () => {
        expect(dismissKey({ id: "a1", text: "Hello" })).toBe(dismissKey({ id: "a1", text: "Hello" }));
        expect(dismissKey({ id: "a1", text: "Hello" })).not.toBe(dismissKey({ id: "a1", text: "Hello!" }));
    });
});

describe("date limits", () => {
    it("refuses years outside 2000–2100 (e.g. a mistyped 0001)", () => {
        expect(isDayKey("0001-01-01")).toBe(false);
        expect(isDayKey("2101-01-01")).toBe(false);
        expect(isDayKey("2000-01-01")).toBe(true);
    });
describe("announcement dates", () => {
    it("a year-0001 start is refused with a readable message", () => {
        const r = checkContent("site.announcements", { items: [{ id: "a1", text: "Hi", tone: "urgent", start: "0001-01-01", dismissible: true }] });
        expect(r.errors).toEqual(["Announcement 1 › First day: Pick a date between 2000 and 2100"]);
    });
});
});
