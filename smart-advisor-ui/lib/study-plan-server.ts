/**
 * Server-only helpers for the 2008 study plans. See lib/study-plan.ts.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getContent, getPlan2008Majors } from "@/lib/content-server";
import {
    activePlan,
    convertLegacyProgress,
    has2008Plan,
    PLAN_2008_SUFFIX,
    type Cohort,
    type CompletedEntry,
    type ConversionResult,
    type PlanId,
} from "@/lib/study-plan";

type CourseLike = { code?: string; name?: string; ch?: number };

export interface Plan2008Major {
    total_credits: number;
    legacy_conversion: Record<string, string[]>;
    [list: string]: unknown;
}

type LegacyPlan = {
    majors: Record<string, Record<string, unknown>>;
    shared: Record<string, CourseLike[]>;
};

/** The whole published curriculum of a plan (same top-level shape for both). */
export async function getPlanCurriculum(plan: PlanId): Promise<Record<string, unknown>> {
    return getContent<Record<string, unknown>>(plan === "2008" ? "curriculum.2008" : "curriculum.legacy");
}

export async function get2008Major(major: string): Promise<Plan2008Major | null> {
    const plan = await getContent<{ majors: Record<string, Plan2008Major> }>("curriculum.2008");
    return plan.majors?.[major] ?? null;
}

function collectNames(lists: unknown[]): Map<string, string> {
    const map = new Map<string, string>();
    for (const list of lists) {
        if (!Array.isArray(list)) continue;
        for (const c of list as CourseLike[]) {
            if (c?.code && c?.name && !map.has(String(c.code))) map.set(String(c.code), c.name);
        }
    }
    return map;
}

/** Total credit hours of the degree the student is on. */
export async function totalCreditsFor(major: string | null | undefined, cohort: string | null | undefined): Promise<number> {
    if (major && activePlan(major, cohort, await getPlan2008Majors()) === "2008") {
        const m = await get2008Major(major);
        if (m) return m.total_credits;
    }
    const legacyRules = await getContent("curriculum.rules");
    const types = (legacyRules as unknown as { degree_types: Record<string, { major_keys: string[]; total_credits: number }> }).degree_types;
    for (const t of Object.values(types)) {
        if (t.major_keys.includes(major || "")) return t.total_credits;
    }
    return 135;
}

function parseCompleted(raw: unknown): CompletedEntry[] {
    try {
        const v = typeof raw === "string" ? JSON.parse(raw) : raw;
        return Array.isArray(v) ? (v as CompletedEntry[]) : [];
    } catch {
        return [];
    }
}

/**
 * Make sure a 2008 progress row exists for this student and major. The first
 * time, it is created from the legacy row (which is left untouched). Later
 * calls do nothing, so this writes at most once per student and major.
 *
 * Returns what was converted, or null if the row already existed / no 2008 plan.
 */
export async function ensure2008Progress(
    userId: number,
    studentId: string,
    major: string,
    db: Prisma.TransactionClient = prisma
): Promise<ConversionResult | null> {
    if (!has2008Plan(major, await getPlan2008Majors())) return null;
    const plan = await get2008Major(major);
    if (!plan) return null;
    const legacy = await getContent<LegacyPlan>("curriculum.legacy");

    const key = `${major}${PLAN_2008_SUFFIX}`;
    const existing = await db.studentProgress.findFirst({ where: { user_id: userId, major: key } });
    if (existing) return null;

    const legacyRow = await db.studentProgress.findFirst({ where: { user_id: userId, major } });
    const newNames = collectNames(Object.values(plan));
    const legacyMajor = legacy.majors[major] ?? {};
    const legacyNames = collectNames([...Object.values(legacy.shared), ...Object.values(legacyMajor)]);

    const result = convertLegacyProgress(
        parseCompleted(legacyRow?.completed),
        plan.legacy_conversion,
        newNames,
        legacyNames
    );

    // ON CONFLICT DO NOTHING: if another request created the row first, this
    // writes nothing. (Catching a P2002 instead would leave the surrounding
    // Postgres transaction aborted, so the cohort switch would fail.)
    const created = await db.studentProgress.createMany({
        data: [{
            student_id: legacyRow?.student_id ?? studentId,
            major: key,
            completed: JSON.stringify(result.completed),
            updated_at: BigInt(Math.floor(Date.now() / 1000)),
            user_id: userId,
        }],
        skipDuplicates: true,
    });
    return created.count > 0 ? result : null;
}

export type CohortWriteResult =
    | { status: "saved"; conversion: ConversionResult | null }
    | { status: "unchanged"; conversion: null }
    | { status: "locked"; current: string };

/**
 * Save a student's study plan. A student may choose only once: the update
 * matches rows whose cohort is still NULL, so two requests racing with
 * different answers can't both win. With `byAdmin`, any value (including
 * NULL, to ask the student again) is written.
 *
 * Moving to "2008" creates the 2008 progress row the first time; the legacy
 * row is never changed, so switching back loses nothing.
 */
export async function writeCohort(
    tx: Prisma.TransactionClient,
    profile: { user_id: number; student_id: string; major: string; cohort: string | null },
    cohort: Cohort | null,
    opts: { byAdmin?: boolean } = {}
): Promise<CohortWriteResult> {
    if (profile.cohort === cohort) return { status: "unchanged", conversion: null };

    const now = BigInt(Math.floor(Date.now() / 1000));
    if (opts.byAdmin) {
        await tx.studentProfile.update({ where: { user_id: profile.user_id }, data: { cohort, updated_at: now } });
    } else {
        if (profile.cohort !== null || cohort === null) return { status: "locked", current: profile.cohort ?? "" };
        const res = await tx.studentProfile.updateMany({
            where: { user_id: profile.user_id, cohort: null },
            data: { cohort, updated_at: now },
        });
        if (res.count === 0) {
            const fresh = await tx.studentProfile.findUnique({ where: { user_id: profile.user_id }, select: { cohort: true } });
            if (fresh?.cohort === cohort) return { status: "unchanged", conversion: null };
            return { status: "locked", current: fresh?.cohort ?? "" };
        }
    }

    const conversion = cohort === "2008"
        ? await ensure2008Progress(profile.user_id, profile.student_id, profile.major, tx)
        : null;
    return { status: "saved", conversion };
}
