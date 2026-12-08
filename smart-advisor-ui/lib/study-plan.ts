/**
 * Study plan generations ("cohorts").
 *
 * - "legacy": students from 07 and earlier → content "curriculum.legacy" (bundled default: public/data/curriculum.json)
 * - "2008":   students from 08 and later  → content "curriculum.2008" (bundled default: public/data/curriculum-2008.json)
 *
 * A student's cohort is stored once in StudentProfile.cohort (null = not asked
 * yet). Majors without a 2008 plan keep using the legacy plan even for 08
 * students, until their 2008 plan is added.
 *
 * Progress for each plan is kept in its own StudentProgress row, so switching
 * back and forth only changes the cohort value: the 2008 row uses the major key
 * with an "@2008" suffix (e.g. "computer_science@2008") and the legacy row is
 * never modified.
 *
 * No React or JSON imports here, so it is safe for both client and server.
 */

export type Cohort = "legacy" | "2008";
export type PlanId = "legacy" | "2008";

export const COHORT_LABELS: Record<Cohort, string> = {
    legacy: "07 and earlier",
    "2008": "08 and later",
};

/**
 * Majors that have a 2008 study plan. Must match the keys of
 * curriculum-2008.json (checked by tests/study-plan.test.ts).
 */
export const PLAN_2008_MAJORS: readonly string[] = ["computer_science", "cybersecurity", "data_science"];

export const PLAN_2008_SUFFIX = "@2008";

/** Browser storage key for the signed-in student's cohort (used by planner autocomplete). */
export const COHORT_STORAGE_KEY = "mubxai-cohort";

/**
 * Curriculum files a planner course search should read: always the legacy
 * catalog, plus the 2008 catalog for 08-and-later students (read last so its
 * names and credits win for shared codes).
 */
export function curriculumFilesFor(cohort: string | null | undefined): string[] {
    return cohort === "2008"
        ? ["/api/content/curriculum.legacy", "/api/content/curriculum.2008"]
        : ["/api/content/curriculum.legacy"];
}

export function isCohort(value: unknown): value is Cohort {
    return value === "legacy" || value === "2008";
}

/**
 * Whether a major has a 2008 plan. Pass the live list (server: getPlan2008Majors(),
 * client: usePlan2008Majors()); the default is the bundled list.
 */
export function has2008Plan(major: string | null | undefined, plan2008Majors: readonly string[] = PLAN_2008_MAJORS): boolean {
    return !!major && plan2008Majors.includes(major);
}

/** Which study plan this student actually sees for this major. */
export function activePlan(
    major: string | null | undefined,
    cohort: string | null | undefined,
    plan2008Majors: readonly string[] = PLAN_2008_MAJORS
): PlanId {
    return cohort === "2008" && has2008Plan(major, plan2008Majors) ? "2008" : "legacy";
}

/** The StudentProgress.major value used to store progress for this plan. */
export function progressKey(major: string, cohort: string | null | undefined): string {
    return activePlan(major, cohort) === "2008" ? `${major}${PLAN_2008_SUFFIX}` : major;
}

export type CompletedEntry = string | { code: string; name?: string; grade?: string | number };

export interface ConversionResult {
    /** Entries for the 2008 plan, grades kept. */
    completed: Array<{ code: string; name: string; grade: string | number }>;
    /** Completed legacy courses with no equivalent in the 2008 plan. */
    notCarried: Array<{ code: string; name: string }>;
}

/**
 * Convert legacy completed courses to the 2008 plan using the plan's
 * `legacy_conversion` map (built from the .md files by
 * scripts/build-curriculum-2008.js). Pure function.
 */
export function convertLegacyProgress(
    legacyCompleted: CompletedEntry[],
    conversion: Record<string, string[]>,
    newCourseNames: Map<string, string>,
    legacyCourseNames: Map<string, string> = new Map()
): ConversionResult {
    const completed: ConversionResult["completed"] = [];
    const notCarried: ConversionResult["notCarried"] = [];
    const added = new Set<string>();

    for (const entry of legacyCompleted) {
        const code = typeof entry === "string" ? entry : entry?.code;
        if (!code) continue;
        const grade = typeof entry === "object" && entry.grade !== undefined ? entry.grade : "M";
        const targets = conversion[code];

        if (!targets || targets.length === 0) {
            const name = (typeof entry === "object" && entry.name) || legacyCourseNames.get(code) || "";
            notCarried.push({ code, name });
            continue;
        }
        for (const target of targets) {
            if (added.has(target)) continue;
            added.add(target);
            completed.push({ code: target, name: newCourseNames.get(target) ?? "", grade });
        }
    }
    return { completed, notCarried };
}

function entryCode(e: CompletedEntry): string {
    return typeof e === "string" ? e : String(e?.code ?? "");
}

function hasGrade(e: CompletedEntry): boolean {
    return typeof e === "object" && e !== null && e.grade !== undefined && e.grade !== null && e.grade !== "";
}

/**
 * Map saved course codes that an admin renamed (old → new) to their new code.
 * Only the copy sent to the page changes; the stored row is untouched until
 * the student saves again. If both the old and the new code are present, one
 * entry is kept (the one with a grade, else the newer code).
 */
export function applyCourseAliases<T extends CompletedEntry>(entries: T[], aliases: Record<string, string> | null | undefined): T[] {
    if (!aliases || Object.keys(aliases).length === 0 || !Array.isArray(entries)) return entries;
    const out = new Map<string, T>();
    for (const e of entries) {
        const code = entryCode(e);
        const to = aliases[code];
        const mapped = (to ? (typeof e === "string" ? to : { ...(e as object), code: to }) : e) as T;
        const key = to ?? code;
        const existing = out.get(key);
        const better = !existing
            || (hasGrade(mapped) && !hasGrade(existing))
            // Same grade status: prefer the entry already saved under the new code.
            || (hasGrade(mapped) === hasGrade(existing) && !to);
        if (better) out.set(key, mapped);
    }
    return [...out.values()];
}
