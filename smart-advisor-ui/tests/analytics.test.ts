import { describe, expect, it } from "vitest";
import {
    FEATURES,
    SESSION_IDLE_SECONDS,
    isBot,
    isFeatureName,
    normalizePath,
    pageName,
    referrerHost,
} from "@/lib/analytics-shared";

describe("analytics: paths", () => {
    it("collapses IDs into route patterns", () => {
        expect(normalizePath("/resources/55")).toBe("/resources/[id]");
        expect(normalizePath("/planner/courses/12")).toBe("/planner/courses/[id]");
        expect(normalizePath("/planner/semesters/3/")).toBe("/planner/semesters/[id]");
        expect(normalizePath("/courses/40201201/notes")).toBe("/courses/[id]/notes");
    });
    it("keeps known pages and drops query strings", () => {
        expect(normalizePath("/planner?tab=x#y")).toBe("/planner");
        expect(normalizePath("/majors/computer-science")).toBe("/majors/computer-science");
    });
    it("never records admin, API or unknown pages", () => {
        expect(normalizePath("/admin/dashboard")).toBeNull();
        expect(normalizePath("/api/progress/1")).toBeNull();
        expect(normalizePath("/wp-login.php")).toBeNull();
    });
    it("names the screens of the single-page tracker", () => {
        expect(pageName("/", "tracker")).toBe("/ · tracker");
        expect(pageName("/", "bogus")).toBe("/");
        expect(pageName("/faq", "tracker")).toBe("/faq");
    });
});

describe("analytics: inputs", () => {
    it("accepts only listed features", () => {
        expect(isFeatureName("course_map_open")).toBe(true);
        expect(isFeatureName("drop_table")).toBe(false);
        expect(isFeatureName("toString")).toBe(false);
        expect(Object.keys(FEATURES).length).toBeGreaterThan(15);
    });
    it("keeps only the host of an outside referrer", () => {
        expect(referrerHost("https://www.google.com/search?q=htu", "ai.mubx.dev")).toBe("google.com");
        expect(referrerHost("https://ai.mubx.dev/planner", "ai.mubx.dev")).toBeNull();
        expect(referrerHost("not a url", "ai.mubx.dev")).toBeNull();
    });
    it("filters bots and empty user agents", () => {
        expect(isBot("Mozilla/5.0 (compatible; Googlebot/2.1)")).toBe(true);
        expect(isBot("")).toBe(true);
        expect(isBot("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0 Safari/537.36")).toBe(false);
    });
    it("a session ends after 30 idle minutes", () => {
        expect(SESSION_IDLE_SECONDS).toBe(1800);
    });
});
