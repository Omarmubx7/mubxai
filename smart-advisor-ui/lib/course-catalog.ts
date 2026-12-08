/**
 * Every course the app knows about, across BOTH study plans (legacy and
 * 2008), for features that aren't tied to one plan: resource lists and the
 * course autocomplete. A shared course with `major_keys` only belongs to
 * those majors.
 */
import { getContent } from "@/lib/content-server";

type RawCourse = { code?: string; name?: string; ch?: number; major_keys?: string[] };
type RawPlan = {
    shared?: Record<string, RawCourse[] | undefined>;
    majors?: Record<string, Record<string, unknown>>;
};

/** Both published plans (admin-editable). */
async function loadPlans(): Promise<RawPlan[]> {
    return Promise.all([getContent<RawPlan>("curriculum.legacy"), getContent<RawPlan>("curriculum.2008")]);
}

const SHARED_LISTS = ["university_requirements", "college_requirements", "university_electives"];
const MAJOR_LISTS = [
    ...SHARED_LISTS,
    "department_requirements",
    "electives",
    "work_market_requirements",
    "apprenticeship_requirements",
];

/** Same rule as curriculum_rules: a 10-digit code starting with "00" is stored as 8 digits. */
export function catalogCode(raw: string): string {
    const code = raw.trim();
    return code.startsWith("00") && code.length === 10 ? code.substring(2) : code;
}

function asList(value: unknown): RawCourse[] {
    return Array.isArray(value) ? (value as RawCourse[]) : [];
}

function appliesTo(course: RawCourse, majorKey: string | null): boolean {
    if (!majorKey || !course.major_keys || course.major_keys.length === 0) return true;
    return course.major_keys.includes(majorKey);
}

/** Courses of one major (null = every major), from both plans. */
function* coursesOf(plans: RawPlan[], majorKey: string | null): Generator<RawCourse> {
    for (const plan of plans) {
        const majors = plan.majors ?? {};
        if (majorKey && !majors[majorKey]) continue;
        for (const list of SHARED_LISTS) {
            for (const c of asList(plan.shared?.[list])) if (appliesTo(c, majorKey)) yield c;
        }
        const keys = majorKey ? [majorKey] : Object.keys(majors);
        for (const key of keys) {
            for (const list of MAJOR_LISTS) yield* asList(majors[key]?.[list]);
        }
    }
}

/** Course codes of a major in either plan, or null if no plan has that major. */
export async function courseCodesForMajor(majorKey: string): Promise<string[] | null> {
    const plans = await loadPlans();
    if (!plans.some((p) => p.majors?.[majorKey])) return null;
    const codes = new Set<string>();
    for (const c of coursesOf(plans, majorKey)) if (c.code) codes.add(catalogCode(c.code));
    return [...codes];
}

/** One entry per code (the longest name wins), sorted by name then code. */
export async function allCatalogCourses(): Promise<Array<{ code: string; name: string; ch: number }>> {
    const map = new Map<string, { code: string; name: string; ch: number }>();
    for (const c of coursesOf(await loadPlans(), null)) {
        if (!c.code || !c.name) continue;
        const code = catalogCode(c.code);
        const existing = map.get(code);
        if (!existing || c.name.length > existing.name.length) {
            map.set(code, { code, name: c.name.trim(), ch: c.ch ?? 3 });
        }
    }
    return [...map.values()].sort((a, b) =>
        a.name < b.name ? -1 : a.name > b.name ? 1 : a.code < b.code ? -1 : a.code > b.code ? 1 : 0
    );
}
