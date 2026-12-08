import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));
import { checkContent } from "@/lib/content-schemas";
import { bundledContent, mergeAliases } from "@/lib/content-server";
import { CONTENT_KEYS } from "@/lib/content-keys";

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

describe("content checks", () => {
    it("today's bundled files pass every check", () => {
        for (const key of CONTENT_KEYS) {
            const r = checkContent(key, bundledContent(key));
            expect(r.errors, key).toEqual([]);
        }
    });
    it("rejects a duplicate course code in one list", () => {
        const v = clone(bundledContent("curriculum.legacy")) as { majors: Record<string, Record<string, unknown[]>> };
        const list = v.majors.computer_science.department_requirements;
        list.push(clone(list[0]));
        expect(checkContent("curriculum.legacy", v).errors.join()).toMatch(/appears twice/);
    });
    it("rejects bad codes, empty names and odd credit hours", () => {
        const v = clone(bundledContent("curriculum.2008")) as { majors: Record<string, Record<string, unknown[]>> };
        const list = v.majors.computer_science.department_requirements as Array<Record<string, unknown>>;
        list[0].code = "CS101";
        list[1].name = "  ";
        list[2].ch = 99;
        const errors = checkContent("curriculum.2008", v).errors.join("\n");
        expect(errors).toMatch(/3–10 digits/);
        expect(errors).toMatch(/name is required/);
        expect(errors).toMatch(/ch/);
    });
    it("rejects anything that isn't a curriculum", () => {
        expect(checkContent("curriculum.legacy", { hello: 1 }).errors.length).toBeGreaterThan(0);
        expect(checkContent("curriculum.legacy", { majors: {} }).errors.length).toBeGreaterThan(0);
        expect(checkContent("curriculum.rules", { degree_types: {} }).errors.length).toBeGreaterThan(0);
    });
});

describe("renamed course codes", () => {
    it("records a rename", () => {
        expect(mergeAliases({}, [{ from: "111", to: "222" }])).toEqual({ "111": "222" });
    });
    it("flattens chains so old progress still resolves", () => {
        expect(mergeAliases({ "111": "222" }, [{ from: "222", to: "333" }])).toEqual({ "111": "333", "222": "333" });
    });
    it("renaming back to an old code makes that code current again", () => {
        expect(mergeAliases({ "111": "222" }, [{ from: "222", to: "111" }])).toEqual({ "222": "111" });
    });
});

import { applyCourseAliases } from "@/lib/study-plan";

describe("saved progress after a code rename", () => {
    const aliases = { "111": "222" };
    it("shows a tick saved under the old code under the new code", () => {
        expect(applyCourseAliases(["111", "333"], aliases)).toEqual(["222", "333"]);
        expect(applyCourseAliases([{ code: "111", grade: "M" }], aliases)).toEqual([{ code: "111".replace("111", "222"), grade: "M" }]);
    });
    it("keeps one entry when both codes were saved, preferring the graded one", () => {
        const r = applyCourseAliases([{ code: "222" }, { code: "111", grade: "D" }], aliases);
        expect(r).toEqual([{ code: "222", grade: "D" }]);
    });
    it("does nothing without renames", () => {
        const list = ["111"];
        expect(applyCourseAliases(list, {})).toBe(list);
    });
});

import { has2008Plan, activePlan } from "@/lib/study-plan";

describe("majors", () => {
    const base = () => clone(bundledContent("majors")) as { majors: Array<Record<string, unknown>> };
    it("rejects a duplicate key, an unknown school and a bad key", () => {
        const v = base();
        v.majors.push({ ...v.majors[0] });
        expect(checkContent("majors", v).errors.join()).toMatch(/used twice/);
        const w = base(); w.majors[0].school = "Medicine";
        expect(checkContent("majors", w).errors.join()).toMatch(/school/);
        const x = base(); x.majors[0].key = "Bad Key";
        expect(checkContent("majors", x).errors.length).toBeGreaterThan(0);
    });
    it("needs at least one visible major", () => {
        const v = base();
        for (const m of v.majors) m.hidden = true;
        expect(checkContent("majors", v).errors.join()).toMatch(/visible/);
    });
    it("a major added to the 2008 plan gets the 2008 plan", () => {
        expect(has2008Plan("software_engineering")).toBe(false);
        expect(has2008Plan("software_engineering", ["software_engineering"])).toBe(true);
        expect(activePlan("software_engineering", "2008", ["software_engineering"])).toBe("2008");
        expect(activePlan("software_engineering", "legacy", ["software_engineering"])).toBe("legacy");
    });
});
