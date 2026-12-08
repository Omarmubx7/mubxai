/**
 * Shared, side-effect-free academic computations plus the (write-heavy)
 * gamification rewards that used to run on every GET /api/planner/summary.
 *
 * GET now only computes and reads. The client calls POST /api/planner/rewards
 * once per Jordan day to apply daily XP / GPA-improvement rewards.
 */

import { prisma } from '@/lib/prisma';
import { evaluateAchievements } from '@/lib/gamification';
import {
    calculateSemesterGpa,
    getClassification,
    buildCourseCreditMap,
    getCompletedEntryCode,
} from '@/lib/grading';
import { matchPlanCode, normalizeCourseCode } from '@/lib/course-code';
import { ammanDayKey, dayKeyToDbDate } from '@/lib/amman-day';
import { getContent } from '@/lib/content-server';

export function getJordanDayKey(date: Date): string {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Amman' }).format(date);
}

/** The grade saved with a tracker entry, or null when none was given (never a guessed "M"). */
export function getCompletedEntryGrade(entry: unknown): string | null {
    if (typeof entry !== 'object' || entry === null) return null;
    const grade = (entry as { grade?: unknown }).grade;
    return typeof grade === 'string' && grade.trim() ? grade.trim().toUpperCase() : null;
}

/** The published 07-and-earlier curriculum (admin-editable). */
export async function getCurriculum(): Promise<Record<string, unknown> | null> {
    return getContent<Record<string, unknown>>('curriculum.legacy');
}

type CourseLike = {
    grade_letter: string | null;
    credits: number;
    code: string;
};

type SemesterLike = { courses: CourseLike[]; year?: number | null; type?: string | null; start_date?: Date | null };

type ProfileLike = {
    previous_gpa?: unknown;
    previous_credits?: unknown;
};

export interface AcademicInputs {
    semesters: SemesterLike[];
    progressCompleted: unknown;
    curriculum: Record<string, unknown> | null;
    profile: ProfileLike | null;
}

/** Grades that carry GPA points (U counts as 0 points). */
const SCORED = new Set(['D', 'M', 'P', 'U']);
/** Grades that mean the credits were earned. */
const PASSED = new Set(['D', 'M', 'P', 'TC']);

/** Oldest semester first, so a later attempt of the same course wins. */
function semesterSortKey(s: SemesterLike): number {
    if (s.start_date) {
        const t = new Date(s.start_date).getTime();
        if (!Number.isNaN(t)) return t;
    }
    // Same scale as start dates (ms), so dated and undated semesters
    // interleave. `year` is the calendar year the term starts in (as the
    // setup wizard sets it): Spring = March, Summer = July, Fall = October.
    const startMonth: Record<string, number> = { spring: 2, second: 2, summer: 6, fall: 9, first: 9 };
    const month = startMonth[(s.type ?? '').toLowerCase()] ?? 2;
    return Date.UTC(s.year ?? 0, month, 1);
}

/**
 * Pure computation, with no DB access, so it is safe on GET and POST.
 *
 * - A course retaken in several semesters counts once: its latest attempt.
 * - Only passed grades (D/M/P/TC) add completed credits; U/WF/X don't.
 * - GPA uses scored grades only (D/M/P/U). A tracker tick with no grade
 *   counts as completed but is not guessed into the GPA.
 * - Planner and tracker entries for the same course (also when spelled
 *   "106201" vs "00106201") are counted once; the planner grade wins.
 */
export function computeAcademicMetrics({ semesters, progressCompleted, curriculum, profile }: AcademicInputs) {
    const latestAttempt = new Map<string, { grade: string; credits: number }>();
    const ordered = [...semesters].sort((a, b) => semesterSortKey(a) - semesterSortKey(b));
    for (const semester of ordered) {
        for (const c of semester.courses) {
            const grade = c.grade_letter?.trim().toUpperCase();
            if (!grade || !(SCORED.has(grade) || PASSED.has(grade))) continue;
            latestAttempt.set(normalizeCourseCode(c.code), { grade, credits: Math.max(0, c.credits) });
        }
    }

    let totalQualityPoints = 0;
    let gpaCredits = 0;
    let completedCredits = 0;
    const add = (grade: string | null, credits: number) => {
        if (grade && SCORED.has(grade)) {
            totalQualityPoints += calculateSemesterGpa([{ grade, credits }]) * credits;
            gpaCredits += credits;
        }
        if (grade === null || PASSED.has(grade)) completedCredits += credits;
    };
    for (const { grade, credits } of latestAttempt.values()) add(grade, credits);

    // Tracker entries not already graded in the planner.
    if (progressCompleted && curriculum) {
        let completedList: unknown[] = [];
        try {
            const raw = progressCompleted;
            const parsed: unknown = typeof raw === 'string' ? JSON.parse(raw) : raw;
            if (Array.isArray(parsed)) completedList = parsed;
        } catch { /* unreadable progress: count nothing from it */ }

        const creditMap = buildCourseCreditMap(curriculum);
        const seen = new Set(latestAttempt.keys());

        for (const entry of completedList) {
            const rawCode = getCompletedEntryCode(entry);
            if (!rawCode) continue;
            const code = normalizeCourseCode(rawCode);
            if (seen.has(code) || matchPlanCode(code, seen)) continue;
            seen.add(code);

            const credits = creditMap.get(code) ?? creditMap.get(matchPlanCode(code, creditMap) ?? '') ?? 3;
            const grade = getCompletedEntryGrade(entry);
            if (grade === 'X') continue;
            add(grade, credits);
        }
    }

    const previousCredits = Number(profile?.previous_credits);
    const previousGpa = Number(profile?.previous_gpa);
    if (profile?.previous_gpa != null && profile?.previous_credits != null && previousCredits > 0 && Number.isFinite(previousGpa)) {
        totalQualityPoints += previousGpa * previousCredits;
        gpaCredits += previousCredits;
        completedCredits += previousCredits;
    }

    const cgpa = gpaCredits > 0 ? Math.round((totalQualityPoints / gpaCredits) * 100) / 100 : 0;
    const classification = getClassification(cgpa).label;

    return { cgpa, classification, completedCredits, gpaCredits };
}

type GamificationLike = { last_activity_date: Date | null };
type UserWithGamification = { id: number; gamification_profile: GamificationLike | null };

/**
 * +10 XP once per Amman day. last_activity_date (a DATE column) is the day the
 * reward was last paid; the guarded updateMany means two parallel calls can't
 * both pay it.
 */
async function handleDailyGamificationXP(user: UserWithGamification, today: Date): Promise<boolean> {
    const todayDb = dayKeyToDbDate(ammanDayKey(today));
    if (user.gamification_profile == null) {
        await prisma.gamificationProfile.upsert({
            where: { user_id: user.id },
            update: {},
            create: { user_id: user.id, xp: 10, level: 1, last_activity_date: todayDb },
        });
        return true;
    }
    const paid = await prisma.gamificationProfile.updateMany({
        where: {
            user_id: user.id,
            OR: [{ last_activity_date: null }, { last_activity_date: { lt: todayDb } }],
        },
        data: { xp: { increment: 10 }, last_activity_date: todayDb },
    });
    if (paid.count > 0) await evaluateAchievements(user.id);
    return paid.count > 0;
}

async function handleGpaImprovement(userId: number, cgpa: number, classification: string) {
    try {
        const lastHistory = await prisma.gPAHistory.findFirst({
            where: { user_id: userId },
            orderBy: { created_at: 'desc' },
        });

        if (cgpa > 0 && (lastHistory === null || cgpa > lastHistory.cumulative_gpa)) {
            const diff = lastHistory ? cgpa - lastHistory.cumulative_gpa : cgpa;
            if (diff >= 0.1) {
                const xpAward = Math.floor(diff / 0.1) * 50;
                await prisma.gamificationProfile.updateMany({
                    where: { user_id: userId },
                    data: { xp: { increment: 10 + xpAward } },
                });
                await prisma.gPAHistory.create({
                    data: { user_id: userId, cumulative_gpa: cgpa, classification },
                });
                await evaluateAchievements(userId);
            }
        }
    } catch (e) {
        console.error('GPA Improvement handler error:', e);
    }
}

/** Applies all gamification writes that used to happen inside the GET request. */
export async function applyPlannerRewards(
    user: UserWithGamification,
    inputs: AcademicInputs,
    today: Date
): Promise<void> {
    const { cgpa, classification } = computeAcademicMetrics(inputs);
    // Only the call that wins today's daily reward checks the GPA bonus, so
    // parallel calls can't both read the same history and pay it twice.
    const firstToday = await handleDailyGamificationXP(user, today);
    if (firstToday) await handleGpaImprovement(user.id, cgpa, classification);
}
