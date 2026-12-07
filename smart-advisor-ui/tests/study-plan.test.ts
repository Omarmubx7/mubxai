import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";
import plan2008 from "@/public/data/curriculum-2008.json";
import legacy from "@/public/data/curriculum.json";
import {
    activePlan,
    convertLegacyProgress,
    has2008Plan,
    PLAN_2008_MAJORS,
    progressKey,
} from "@/lib/study-plan";

type C = { code: string; name: string; ch: number };
type M = Record<string, unknown> & {
    total_credits: number;
    summary: Record<string, { mandatory: number; elective: number; total: number }>;
    legacy_conversion: Record<string, string[]>;
};
const majors = (plan2008 as unknown as { majors: Record<string, M> }).majors;
const list = (m: M, key: string) => (m[key] as C[]) ?? [];
const sum = (l: C[]) => l.reduce((s, c) => s + c.ch, 0);

/** Parse the course rows of a source .md file: [code, name, ch]. */
function mdRows(file: string): Array<[string, string, number]> {
    const text = fs.readFileSync(path.join(__dirname, "..", "study plan for each major", "2008", file), "utf8");
    return text.split(/\r?\n/)
        .filter((l) => l.startsWith("| ") && !l.includes("**"))
        .map((l) => l.split("|").slice(1, -1).map((c) => c.trim()))
        .filter((c) => c.length === 8 && c[0])
        .map((c) => [c[0], c[1], Number(c[6] || 0)]);
}

describe("2008 study plan data", () => {
    it("has exactly the majors listed in PLAN_2008_MAJORS", () => {
        expect(Object.keys(majors).sort()).toEqual([...PLAN_2008_MAJORS].sort());
    });

    it.each(Object.entries({
        computer_science: "cs 2008.md",
        cybersecurity: "cyber security 2008.md",
        data_science: "ai 2008.md",
    }))("%s matches its .md file course for course", (key, file) => {
        const m = majors[key];
        const all = [
            "university_requirements", "university_elective_options", "college_requirements",
            "apprenticeship_requirements", "department_requirements", "electives", "remedial",
        ].flatMap((k) => list(m, k));
        const fromJson = all.map((c) => [c.code, c.name, c.ch]).sort();
        expect(fromJson).toEqual(mdRows(file).sort());
    });

    it.each(Object.keys(majors))("%s section totals add up to 139", (key) => {
        const m = majors[key];
        expect(m.total_credits).toBe(139);
        expect(sum(list(m, "university_requirements"))).toBe(m.summary.University.mandatory);
        expect(sum(list(m, "college_requirements"))).toBe(m.summary.College.mandatory);
        expect(sum(list(m, "apprenticeship_requirements"))).toBe(18);
        expect(sum(list(m, "department_requirements"))).toBe(58);
    });

    it.each(Object.keys(majors))("%s converts HNC/HND Training to Apprenticeship 1-3", (key) => {
        const m = majors[key];
        const legacyMajor = (legacy as unknown as { majors: Record<string, { department_requirements: C[] }> }).majors[key];
        const hnc = legacyMajor.department_requirements.find((c) => c.name === "HNC Training")!;
        const hnd = legacyMajor.department_requirements.find((c) => c.name === "HND Training")!;
        const appr = list(m, "apprenticeship_requirements").filter((c) => c.name.startsWith("Apprenticeship"));
        expect(m.legacy_conversion[hnc.code]).toEqual([appr[0].code, appr[1].code]);
        expect(m.legacy_conversion[hnd.code]).toEqual([appr[2].code]);
    });

    it.each(Object.keys(majors))("%s shows university electives as the same slots as the 07-and-earlier plan", (key) => {
        const slots = (legacy as unknown as { shared: { university_electives: C[] } }).shared.university_electives
            .filter((c) => c.name.startsWith("University Elective"));
        const shown = list(majors[key], "university_electives");
        expect(shown.map((c) => [c.code, c.name, c.ch])).toEqual(slots.map((c) => [c.code, c.name, c.ch]));
        // 3 CH of university electives in the plan = 3 one-credit slots.
        expect(sum(shown)).toBe(majors[key].summary.University.elective);
        expect(list(majors[key], "university_elective_options").length).toBeGreaterThan(shown.length);
    });

    it("only maps to courses that exist in the 2008 plan", () => {
        for (const m of Object.values(majors)) {
            const codes = new Set(Object.values(m).filter(Array.isArray).flat().map((c) => (c as C).code));
            for (const targets of Object.values(m.legacy_conversion)) {
                for (const t of targets) expect(codes.has(t)).toBe(true);
            }
        }
    });
});

describe("study plan helpers", () => {
    it("keeps legacy students and majors without a 2008 plan on the old plan", () => {
        expect(activePlan("computer_science", "legacy")).toBe("legacy");
        expect(activePlan("computer_science", null)).toBe("legacy");
        expect(activePlan("mechanical_engineering", "2008")).toBe("legacy");
        expect(activePlan("cybersecurity", "2008")).toBe("2008");
        expect(has2008Plan("game_design")).toBe(false);
    });

    it("stores 2008 progress under its own key and leaves legacy keys unchanged", () => {
        expect(progressKey("data_science", "2008")).toBe("data_science@2008");
        expect(progressKey("data_science", "legacy")).toBe("data_science");
        expect(progressKey("data_science", null)).toBe("data_science");
        expect(progressKey("game_design", "2008")).toBe("game_design");
    });

    it("converts completed courses, keeps grades, and reports what was not carried", () => {
        const m = majors.computer_science;
        const names = new Map(Object.values(m).filter(Array.isArray).flat().map((c) => [(c as C).code, (c as C).name]));
        const result = convertLegacyProgress(
            [
                { code: "40201100", grade: "D" },      // Programming → 201181
                { code: "40201390", grade: "M" },      // HNC Training → Apprenticeship 1 + 2
                "40201201",                            // Data Structures & Algorithms, same code
                { code: "40201261", name: "Prototyping", grade: "P" }, // no 2008 equivalent
            ],
            m.legacy_conversion,
            names
        );
        expect(result.completed).toEqual([
            { code: "201181", name: "Programming", grade: "D" },
            { code: "201291", name: "Apprenticeship for Computer Science 1", grade: "M" },
            { code: "201292", name: "Apprenticeship for Computer Science 2", grade: "M" },
            { code: "40201201", name: "Data Structures & Algorithms", grade: "M" },
        ]);
        expect(result.notCarried).toEqual([{ code: "40201261", name: "Prototyping" }]);
    });

    it("does not merge courses that only have similar names", () => {
        // Software Development Lifecycle (old) vs Software Development Lifecycles (2008)
        expect(majors.computer_science.legacy_conversion["40201220"]).toBeUndefined();
        // Natural Language Processing (old) vs NLP and LLMs (2008)
        expect(majors.data_science.legacy_conversion["10204351"]).toBeUndefined();
    });
});
