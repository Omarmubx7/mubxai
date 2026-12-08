import { prisma } from "@/lib/prisma";
import { GRADE_MAP } from "@/lib/grading";

/** XP for completing (passing) a planner course. */
export const COMPLETION_XP = 150;

/** Grades that mean the course was passed. U / WF / X are not a completion. */
const PASSING_GRADES = new Set(["D", "M", "P", "TC"]);

export function isKnownGrade(letter: string): boolean {
    return Object.prototype.hasOwnProperty.call(GRADE_MAP, letter);
}

export function isPassingGrade(letter: string | null | undefined): boolean {
    return !!letter && PASSING_GRADES.has(letter);
}

/**
 * Takes XP back that the app itself granted (a completion bonus, study-session
 * minutes). Never goes below 0, and does nothing for a user with no profile.
 */
export async function revokeXP(userId: number, amount: number): Promise<void> {
    const xp = Math.floor(amount);
    if (xp <= 0) return;
    await prisma.$transaction(async (tx) => [
        await tx.gamificationProfile.updateMany({
            where: { user_id: userId, xp: { gte: xp } },
            data: { xp: { decrement: xp } },
        }),
        await tx.gamificationProfile.updateMany({
            where: { user_id: userId, xp: { lt: xp } },
            data: { xp: 0 },
        }),
    ]);
    await recalculateLevel(userId);
}

/** Level follows XP both ways (level = floor(xp / 500) + 1). */
export async function recalculateLevel(userId: number): Promise<void> {
    const profile = await prisma.gamificationProfile.findUnique({
        where: { user_id: userId },
        select: { xp: true, level: true },
    });
    if (!profile) return;
    const level = Math.floor((profile.xp ?? 0) / 500) + 1;
    if (level !== profile.level) {
        await prisma.gamificationProfile.update({ where: { user_id: userId }, data: { level } });
    }
}

/**
 * XP that disappears with these courses: the completion bonus of each
 * completed one plus 1 XP per minute of the study sessions deleted with them
 * (StudySession -> Course cascades). Read BEFORE deleting.
 */
export async function xpTiedToCourses(courseIds: number[]): Promise<number> {
    if (courseIds.length === 0) return 0;
    const [completed, minutes] = await Promise.all([
        prisma.course.count({ where: { id: { in: courseIds }, is_completed: true } }),
        prisma.studySession.aggregate({
            where: { course_id: { in: courseIds } },
            _sum: { duration_minutes: true },
        }),
    ]);
    return completed * COMPLETION_XP + Math.floor(minutes._sum.duration_minutes ?? 0);
}
