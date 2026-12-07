/**
 * Server-only helpers for the 2008 study plans. See lib/study-plan.ts.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import legacyCurriculum from "@/public/data/curriculum.json";
import curriculum2008 from "@/public/data/curriculum-2008.json";
import legacyRules from "@/public/data/curriculum_rules.json";
import {
    activePlan,
    convertLegacyProgress,
    has2008Plan,
    PLAN_2008_SUFFIX,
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

const plan2008 = curriculum2008 as unknown as { majors: Record<string, Plan2008Major> };
const legacy = legacyCurriculum as unknown as {
    majors: Record<string, Record<string, unknown>>;
    shared: Record<string, CourseLike[]>;
};

/** The whole curriculum file for a plan (same top-level shape for both). */
export function getPlanCurriculum(plan: PlanId): Record<string, unknown> {
    return (plan === "2008" ? curriculum2008 : legacyCurriculum) as unknown as Record<string, unknown>;
}

export function get2008Major(major: string): Plan2008Major | null {
    return plan2008.majors[major] ?? null;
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
export function totalCreditsFor(major: string | null | undefined, cohort: string | null | undefined): number {
    if (major && activePlan(major, cohort) === "2008") {
        const m = get2008Major(major);
        if (m) return m.total_credits;
    }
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
    if (!has2008Plan(major)) return null;
    const plan = get2008Major(major);
    if (!plan) return null;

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

    try {
        await db.studentProgress.create({
            data: {
                student_id: legacyRow?.student_id ?? studentId,
                major: key,
                completed: JSON.stringify(result.completed),
                updated_at: BigInt(Math.floor(Date.now() / 1000)),
                user: { connect: { id: userId } },
            },
        });
    } catch (e) {
        // Another request created it first (unique key): nothing to do.
        if ((e as { code?: string })?.code === "P2002") return null;
        throw e;
    }
    return result;
}
