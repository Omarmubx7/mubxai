import { NextRequest, NextResponse } from 'next/server';
import { getSession } from "@/lib/session-server";
import { jsonResponse } from "@/lib/json-response";
import { prisma } from "@/lib/prisma";
import { evaluateAchievements } from "@/lib/gamification";
import { createAdminLog } from "@/lib/database";
import { resolveAuthenticatedUser } from "@/lib/resolve-user";
import { parseId, validationErrorResponse } from "@/lib/validation";
import { ammanDayKey, computeStreak, dayKeyToDbDate, dbDateToDayKey } from "@/lib/amman-day";
import { z } from "zod";
import { featureOff } from "@/lib/features-server";

const studySessionSchema = z.object({
    course_id: z.number().int().positive().optional().nullable(),
    duration_minutes: z.number().int().min(1).max(1440),
    type: z.enum(["study", "assignment", "exam_prep", "project", "reading", "other"]),
    notes: z.string().max(2000).optional().nullable(),
    date: z.string().max(64).optional().nullable()
});

export async function POST(req: NextRequest) {
    const featureGate = await featureOff("studyLog");
    if (featureGate) return featureGate;
    const session = await getSession();
    if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    try {
        const user = await resolveAuthenticatedUser(session);
        if (!user) return NextResponse.json({ error: 'User not found' }, { status: 404 });

        const body = await req.json();
        const validation = studySessionSchema.safeParse(body);
        
        if (!validation.success) {
            return validationErrorResponse(validation.error.issues);
        }

        const { course_id, duration_minutes, type, notes, date } = validation.data;

        const requested = date ? new Date(date) : new Date();
        if (Number.isNaN(requested.getTime())) {
            return NextResponse.json({ error: 'Invalid date' }, { status: 400 });
        }
        // Everything below works in Amman calendar days.
        const todayKey = ammanDayKey(new Date());
        // A date-only value ("2026-12-08") is that day; a full time is the
        // Amman day it falls on.
        const dayKey = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : ammanDayKey(requested);
        if (dayKey > todayKey) {
            return NextResponse.json({ error: 'Study sessions cannot be logged in the future' }, { status: 400 });
        }
        const sessionDay = dayKeyToDbDate(dayKey);
        const minutes = Math.floor(duration_minutes);

        if (course_id) {
            const ownsCourse = await prisma.course.findFirst({
                where: { id: Number(course_id), semester: { user_id: user.id } },
                select: { id: true },
            });
            if (!ownsCourse) {
                return NextResponse.json({ error: 'Course not found' }, { status: 404 });
            }
        }

        // A day has 1440 minutes: cap what one day can hold, so XP and
        // streaks can't be farmed by posting the same session over and over.
        const loggedThatDay = await prisma.studySession.aggregate({
            where: { user_id: user.id, date: sessionDay },
            _sum: { duration_minutes: true },
        });
        if ((loggedThatDay._sum.duration_minutes ?? 0) + minutes > 1440) {
            return NextResponse.json(
                { error: 'That day already has 24 hours of study logged' },
                { status: 400 }
            );
        }

        const newSession = await prisma.studySession.create({
            data: {
                user_id: user.id,
                course_id: course_id ? Number(course_id) : null,
                duration_minutes: minutes,
                type,
                notes: notes || null,
                date: sessionDay
            }
        });

        // Update gamification XP (Spec: 1 XP per 1 minute)
        const earnedXP = minutes;

        // The streak comes from the days actually studied (the session's own
        // day, so back-dating fills that day, not today). It no longer shares
        // last_activity_date with the daily login reward, which used to stop
        // the streak from ever growing on days the dashboard was opened first.
        const recentSessions = await prisma.studySession.findMany({
            where: { user_id: user.id, date: { gte: dayKeyToDbDate(ammanDayKey(new Date(Date.now() - 400 * 24 * 60 * 60 * 1000))) } },
            select: { date: true },
        });
        const streak = computeStreak(
            recentSessions.flatMap((s) => (s.date ? [dbDateToDayKey(s.date)] : [])),
            todayKey
        );

        const currentProfile = await prisma.gamificationProfile.findUnique({
            where: { user_id: user.id },
            select: { longest_streak_days: true },
        });
        const newCurrentStreak = Math.max(1, streak.current);
        const newLongestStreak = Math.max(currentProfile?.longest_streak_days ?? 0, streak.longest, newCurrentStreak);

        const gamificationUpdate = await prisma.gamificationProfile.upsert({
            where: { user_id: user.id },
            update: {
                xp: { increment: earnedXP },
                current_streak_days: newCurrentStreak,
                longest_streak_days: newLongestStreak
            },
            create: {
                user_id: user.id,
                xp: earnedXP,
                level: 1,
                current_streak_days: newCurrentStreak,
                longest_streak_days: newLongestStreak
            }
        });

        // Trigger dynamic achievements evaluation
        await evaluateAchievements(user.id, minutes);

        createAdminLog({
            type: 'study_session',
            message: `Student ${user.student_id || user.email} logged ${minutes}min study session (${type})`,
            details: { student_id: user.student_id, duration_minutes: minutes, type, course_id: course_id || null, earned_xp: earnedXP, new_total_xp: gamificationUpdate.xp, streak: newCurrentStreak },
            event_kind: 'study_session',
            target_id: user.student_id || String(user.id),
        }).catch(() => {});

        return jsonResponse({ session: newSession, earnedXP, newTotalXP: gamificationUpdate.xp });
    } catch (error) {
        console.error("POST StudySession Error:", error);
        return NextResponse.json({ error: "Server Error" }, { status: 500 });
    }
}

export async function GET(req: NextRequest) {
    const featureGate = await featureOff("studyLog");
    if (featureGate) return featureGate;
    const session = await getSession();
    if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    try {
        const user = await resolveAuthenticatedUser(session);
        if (!user) return NextResponse.json({ error: 'User not found' }, { status: 404 });

        const searchParams = req.nextUrl.searchParams;
        const courseIdStr = searchParams.get("courseId");
        const courseId = courseIdStr ? parseId(courseIdStr) : null;
        if (courseIdStr && !courseId) {
            return NextResponse.json({ error: 'Invalid course ID' }, { status: 400 });
        }

        const sessions = await prisma.studySession.findMany({
            where: courseId ? { user_id: user.id, course_id: courseId } : { user_id: user.id },
            orderBy: { date: 'desc' },
            take: 50
        });

        return jsonResponse({ sessions });
    } catch (error) {
        console.error("GET StudySession Error:", error);
        return NextResponse.json({ error: "Server Error" }, { status: 500 });
    }
}
