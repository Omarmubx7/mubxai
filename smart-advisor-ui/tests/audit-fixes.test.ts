import { describe, expect, it } from "vitest";
import { checkPrerequisites } from "@/lib/advisor";
import { safeRelativePath } from "@/lib/safe-redirect";
import { isResourcePubliclyVisible, publicUploaderName, safeExternalUrl } from "@/lib/resource-visibility";
import { checkRateLimit } from "@/lib/rate-limit";
import type { Course } from "@/types";

const course = (prereq: string) => ({ code: "X", name: "X", ch: 3, prereq }) as unknown as Course;
const legacyRules = {
    code_regex: String.raw`\b(?:\d{6,10})\b`,
    separators: { and: ["AND", "&"], or: ["OR"] },
    stripping: { leading_zeros_if_length: 10, target_length: 8 },
};

describe("prerequisites", () => {
    it("an OR with an out-of-plan alternative still locks until the in-plan one is done", () => {
        const plan = new Set(["30302231"]);
        expect(checkPrerequisites(course("30302231 OR 40302231"), new Set(), 0, plan, legacyRules).isLocked).toBe(true);
        expect(checkPrerequisites(course("30302231 OR 40302231"), new Set(["30302231"]), 0, plan, legacyRules).isLocked).toBe(false);
    });

    it("an OR of only out-of-plan courses does not lock", () => {
        expect(checkPrerequisites(course("40302231 OR 50302231"), new Set(), 0, new Set(["11111111"]), legacyRules).isLocked).toBe(false);
    });

    it("matches a 6-digit prerequisite to the plan's zero-padded code", () => {
        const plan = new Set(["00102111"]);
        const locked = checkPrerequisites(course("102111"), new Set(), 0, plan, legacyRules);
        expect(locked).toMatchObject({ isLocked: true, missing: ["00102111"] });
        expect(checkPrerequisites(course("102111"), new Set(["00102111"]), 0, plan, legacyRules).isLocked).toBe(false);
    });

    it("reads 4-digit codes by default", () => {
        expect(checkPrerequisites(course("7102"), new Set(), 0, new Set(["7102"])).isLocked).toBe(true);
    });
});

describe("safeRelativePath", () => {
    it.each(["/planner", "/resources?x=1"])("keeps %s", (p) => expect(safeRelativePath(p)).toBe(p));
    it.each(["//evil.com", "/\\evil.com", "https://evil.com", "/\tevil", "", null])("rejects %s", (p) =>
        expect(safeRelativePath(p as string | null)).toBe("/")
    );
});

describe("resource visibility", () => {
    const settings = { enabled: true, reportHideThreshold: 5, hiddenResourceIds: [2], restoredResourceIds: [3] };
    it("hides admin-hidden and over-reported resources unless restored", () => {
        expect(isResourcePubliclyVisible({ id: 1, report_count: 0 }, settings)).toBe(true);
        expect(isResourcePubliclyVisible({ id: 2, report_count: 0 }, settings)).toBe(false);
        expect(isResourcePubliclyVisible({ id: 1, report_count: 5 }, settings)).toBe(false);
        expect(isResourcePubliclyVisible({ id: 3, report_count: 9 }, settings)).toBe(true);
    });
    it("never shows an email as the uploader", () => {
        expect(publicUploaderName("someone@example.com")).toBeNull();
        expect(publicUploaderName("Omar")).toBe("Omar");
    });
    it("only allows http(s) links", () => {
        expect(safeExternalUrl("javascript:alert(1)")).toBe("#");
        expect(safeExternalUrl("https://example.com/a")).toBe("https://example.com/a");
    });
});

describe("rate limit", () => {
    it("keeps a separate counter per route", () => {
        const headers = { "cf-connecting-ip": "203.0.113.9" };
        const a = new Request("https://x.test/api/directory/presign", { headers });
        const b = new Request("https://x.test/api/auth/signin/credentials", { headers });
        for (let i = 0; i < 5; i++) checkRateLimit(a, { maxRequests: 60, windowMs: 60_000 });
        expect(checkRateLimit(b, { maxRequests: 5, windowMs: 60_000 }).allowed).toBe(true);
    });
    it("can't be dodged with a fake X-Forwarded-For on Cloudflare", () => {
        const req = (xff: string) =>
            new Request("https://x.test/api/r", { headers: { "cf-connecting-ip": "203.0.113.10", "x-forwarded-for": xff } });
        for (let i = 0; i < 3; i++) checkRateLimit(req(`10.0.0.${i}`), { maxRequests: 3, windowMs: 60_000 });
        expect(checkRateLimit(req("10.0.0.99"), { maxRequests: 3, windowMs: 60_000 }).allowed).toBe(false);
    });
});

// ── Round 2 ────────────────────────────────────────────────────────────────
import { vi } from "vitest";
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
import { semesterUpdateSchema, updateCourseSchema } from "@/lib/schemas/api";
import { matchPlanCode, normalizeCourseCode } from "@/lib/course-code";
import { computeAcademicMetrics } from "@/lib/planner-academics";
import { ammanDayKey, ammanDayStart, ammanInstant, computeStreak } from "@/lib/amman-day";
import { isPassingGrade } from "@/lib/xp";
import { courseCodesForMajor } from "@/lib/course-catalog";

describe("schemas", () => {
    it("a semester edit may send only the dates", () => {
        expect(semesterUpdateSchema.safeParse({ start_date: "2026-03-01", end_date: "2026-06-30" }).success).toBe(true);
        expect(semesterUpdateSchema.safeParse({ start_date: "not a date" }).success).toBe(false);
    });
    it("a class schedule may be a string", () => {
        expect(updateCourseSchema.safeParse({ class_schedule: "Sun/Tue 10:00-11:30" }).success).toBe(true);
    });
    it("grade_point is bounded", () => {
        expect(updateCourseSchema.safeParse({ grade_point: 9 }).success).toBe(false);
    });
});

describe("course codes", () => {
    it("pads 6-digit codes to the plan's 8 digits", () => {
        expect(matchPlanCode("102111", new Set(["00102111"]))).toBe("00102111");
        expect(normalizeCourseCode(" 0010211100 ".trim())).toBeTypeOf("string");
    });
    it("the catalog respects major_keys and includes 2008 plans", async () => {
        // No database in tests: the catalog falls back to the bundled files.
        expect(await courseCodesForMajor("game_design")).toContain("30303121");
        expect((await courseCodesForMajor("industrial_engineering")) ?? []).not.toContain("30303121");
        expect(await courseCodesForMajor("no_such_major")).toBeNull();
    });
});

describe("prerequisites (round 2)", () => {
    it("a comma list needs every course", () => {
        const plan = new Set(["11111111", "22222222"]);
        expect(checkPrerequisites(course("11111111, 22222222"), new Set(["11111111"]), 0, plan, legacyRules).isLocked).toBe(true);
        expect(checkPrerequisites(course("11111111, 22222222"), new Set(["11111111", "22222222"]), 0, plan, legacyRules).isLocked).toBe(false);
    });
    it("'>100 Cr. Hrs.' needs 101 credit hours", () => {
        expect(checkPrerequisites(course(">100 Cr. Hrs."), new Set(), 100, new Set(), legacyRules).isLocked).toBe(true);
        expect(checkPrerequisites(course(">100 Cr. Hrs."), new Set(), 101, new Set(), legacyRules).isLocked).toBe(false);
    });
});

describe("GPA and credits", () => {
    const sem = (year: number, type: string, courses: Array<{ code: string; credits: number; grade_letter: string | null }>) =>
        ({ year, type, start_date: null, courses });
    it("a retaken course counts once, with its latest grade", () => {
        const r = computeAcademicMetrics({
            semesters: [
                sem(2025, "Fall", [{ code: "101", credits: 3, grade_letter: "U" }]),
                sem(2026, "Spring", [{ code: "101", credits: 3, grade_letter: "M" }]),
            ],
            progressCompleted: null, curriculum: null, profile: null,
        });
        expect(r.completedCredits).toBe(3);
        expect(r.gpaCredits).toBe(3);
    });
    it("a U counts in GPA but not in completed credits", () => {
        const r = computeAcademicMetrics({
            semesters: [sem(2025, "Fall", [{ code: "101", credits: 3, grade_letter: "U" }])],
            progressCompleted: null, curriculum: null, profile: null,
        });
        expect(r.completedCredits).toBe(0);
        expect(r.gpaCredits).toBe(3);
    });
    it("passing grades", () => {
        expect(isPassingGrade("U")).toBe(false);
        expect(isPassingGrade("M")).toBe(true);
    });
});

describe("Amman days", () => {
    it("23:30 UTC is already the next day in Amman", () => {
        expect(ammanDayKey(new Date("2026-12-08T22:30:00Z"))).toBe("2026-12-09");
        expect(ammanDayStart(new Date("2026-12-08T22:30:00Z")).toISOString()).toBe("2026-12-08T21:00:00.000Z");
    });
    it("a 10:00 class is 07:00 UTC", () => {
        expect(ammanInstant("2026-02-15", 10, 0).toISOString()).toBe("2026-02-15T07:00:00.000Z");
    });
    it("the streak survives until the end of the next day", () => {
        expect(computeStreak(["2026-12-05", "2026-12-06", "2026-12-07"], "2026-12-08")).toEqual({ current: 3, longest: 3 });
        expect(computeStreak(["2026-12-05", "2026-12-06"], "2026-12-08").current).toBe(0);
    });
});
