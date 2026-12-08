import { collectGoogleEventIds, deleteGoogleEvents } from "@/lib/google-calendar-cleanup";
import { NextRequest, NextResponse } from 'next/server';
import { getSession } from "@/lib/session-server";
import { prisma } from "@/lib/prisma";
import { createAdminLog } from "@/lib/database";
import { resolveAuthenticatedUser } from "@/lib/resolve-user";
import { updateCourseSchema } from "@/lib/schemas/api";
import { isUniqueViolation, parseId, validationErrorResponse } from "@/lib/validation";
import { GRADE_MAP } from "@/lib/grading";
import { COMPLETION_XP, isKnownGrade, isPassingGrade, revokeXP, xpTiedToCourses } from "@/lib/xp";
import { featureOff } from "@/lib/features-server";

async function verifyAccess(_req: NextRequest) {
    const session = await getSession();
    if (!session?.user) return { error: 'Unauthorized', status: 401 };

    const user = await resolveAuthenticatedUser(session);
    if (!user) return { error: 'User not found', status: 404 };
    return { user };
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const featureGate = await featureOff("planner");
    if (featureGate) return featureGate;
    const auth = await verifyAccess(req);
    if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status });

    try {
        const { id } = await params;
        const courseId = parseId(id);
        if (!courseId) return NextResponse.json({ error: 'Invalid course ID' }, { status: 400 });

        // Ensure course belongs to user via semester
        const existing = await prisma.course.findFirst({
            where: { id: courseId },
            include: { semester: true }
        });

        if (!existing || existing.semester?.user_id !== auth.user!.id) {
            return NextResponse.json({ error: 'Course not found' }, { status: 404 });
        }

        const body = await req.json();
        const validation = updateCourseSchema.safeParse(body);
        if (!validation.success) {
            return validationErrorResponse(validation.error.issues);
        }
        const parsedBody = validation.data;

        const metadataFields: Array<keyof typeof parsedBody> = [
            'instructor_name',
            'location',
            'class_schedule',
            'final_mark',
            'status'
        ];
        const isMetadataUpdate = metadataFields.some((field) => parsedBody[field] !== undefined);
        const semesterHasDateRange = Boolean(existing.semester?.start_date) && Boolean(existing.semester?.end_date);

        if (isMetadataUpdate && !semesterHasDateRange) {
            return NextResponse.json(
                { error: 'Set semester start and end dates first before editing course metadata.' },
                { status: 400 }
            );
        }

        // Grades: only HTU letters, and the points always come from the letter
        // (a client could send grade_point 4.0 with grade "U" before).
        const gradeLetter = parsedBody.grade_letter === undefined
            ? undefined
            : (parsedBody.grade_letter?.trim().toUpperCase() || null);
        if (gradeLetter && !isKnownGrade(gradeLetter)) {
            return NextResponse.json({ error: 'Unknown grade. Use D, M, P, U, WF, TC or X.' }, { status: 400 });
        }

        // Allow updates of attributes
        const updatedInfo: Parameters<typeof prisma.course.update>[0]["data"] = { updated_at: new Date() };

        // Core course fields
        if (parsedBody.code !== undefined) updatedInfo.code = parsedBody.code.trim().toUpperCase();
        if (parsedBody.name !== undefined) updatedInfo.name = parsedBody.name.trim();
        if (parsedBody.credits !== undefined) updatedInfo.credits = parsedBody.credits;

        // Status and grade fields. null stays null (String(null) used to save
        // the text "null", and Number(null) saved a 0 mark).
        if (parsedBody.status !== undefined) updatedInfo.status = parsedBody.status;
        if (gradeLetter !== undefined) {
            updatedInfo.grade_letter = gradeLetter;
            updatedInfo.grade_point = gradeLetter ? GRADE_MAP[gradeLetter].points : null;
        } else if (parsedBody.grade_point !== undefined) {
            updatedInfo.grade_point = parsedBody.grade_point;
        }
        if (parsedBody.final_mark !== undefined) updatedInfo.final_mark = parsedBody.final_mark;

        // Completion: a grade decides it (a failing grade is not a completion);
        // otherwise an explicit is_completed does.
        let nextCompleted: boolean | undefined = parsedBody.is_completed;
        if (gradeLetter !== undefined) {
            nextCompleted = isPassingGrade(gradeLetter);
            if (parsedBody.status === undefined && gradeLetter && gradeLetter !== 'X') {
                updatedInfo.status = nextCompleted ? 'completed' : 'failed';
            }
        }

        // Metadata fields
        if (parsedBody.instructor_name !== undefined) updatedInfo.instructor_name = parsedBody.instructor_name;
        if (parsedBody.location !== undefined) updatedInfo.location = parsedBody.location;
        if (parsedBody.class_schedule !== undefined) {
            updatedInfo.class_schedule = parsedBody.class_schedule === null ? [] : (parsedBody.class_schedule as object);
        }
        if (parsedBody.midterm_date !== undefined) updatedInfo.midterm_date = parsedBody.midterm_date ? new Date(parsedBody.midterm_date) : null;
        if (parsedBody.final_date !== undefined) updatedInfo.final_date = parsedBody.final_date ? new Date(parsedBody.final_date) : null;

        await prisma.course.update({
            where: { id: courseId },
            data: updatedInfo
        });

        // Flip is_completed with a guarded write: only the request that really
        // changes it gets (or loses) the bonus, so parallel saves can't double it.
        let earnedXP = 0;
        if (nextCompleted !== undefined && nextCompleted !== existing.is_completed) {
            const flip = await prisma.course.updateMany({
                where: { id: courseId, is_completed: !nextCompleted },
                data: { is_completed: nextCompleted },
            });
            if (flip.count === 1) {
                if (nextCompleted) {
                    earnedXP = COMPLETION_XP;
                    const { evaluateAchievements } = await import("@/lib/gamification");
                    await prisma.gamificationProfile.upsert({
                        where: { user_id: auth.user!.id },
                        update: { xp: { increment: COMPLETION_XP } },
                        create: { user_id: auth.user!.id, xp: COMPLETION_XP + 10, level: 1 } // 10 base + bonus if creating new
                    });
                    await evaluateAchievements(auth.user!.id);
                } else {
                    // Un-completing takes the completion bonus back.
                    earnedXP = -COMPLETION_XP;
                    await revokeXP(auth.user!.id, COMPLETION_XP);
                }
            }
        }

        const updated = await prisma.course.findUniqueOrThrow({ where: { id: courseId } });

        const changedFields = Object.keys(parsedBody).filter(k => k !== 'updated_at');
        createAdminLog({
            type: 'course_update',
            message: `Student ${auth.user!.student_id || auth.user!.email} updated course ${existing.code} (${changedFields.join(', ')})`,
            details: { student_id: auth.user!.student_id, email: auth.user!.email, course_code: existing.code, course_id: courseId, changed_fields: changedFields, is_completed: updated.is_completed, grade_letter: updated.grade_letter },
            event_kind: 'course_update',
            target_id: String(courseId),
            course_id: courseId,
        }).catch(() => {});

        return NextResponse.json({ course: updated, xpEarned: earnedXP });
    } catch (e) {
        if (isUniqueViolation(e)) {
            return NextResponse.json({ error: 'This semester already has a course with that code.' }, { status: 409 });
        }
        console.error("PUT Course Error:", e);
        return NextResponse.json({ error: "Server Error" }, { status: 500 });
    }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const featureGate = await featureOff("planner");
    if (featureGate) return featureGate;
    const auth = await verifyAccess(req);
    if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status });

    try {
        const { id } = await params;
        const courseId = parseId(id);
        if (!courseId) return NextResponse.json({ error: 'Invalid course ID' }, { status: 400 });

        const existing = await prisma.course.findFirst({
            where: { id: courseId },
            include: { semester: true }
        });

        if (!existing || existing.semester?.user_id !== auth.user!.id) {
            return NextResponse.json({ error: 'Course not found' }, { status: 404 });
        }

        const courseCode = existing.code;
        // XP that goes away with this course: its completion bonus and its
        // study sessions (deleted with it). Without this, add -> study ->
        // complete -> delete could be repeated forever for XP.
        const tiedXP = await xpTiedToCourses([courseId]);
        const googleEventIds = await collectGoogleEventIds({ user_id: auth.user!.id, course_id: { in: [courseId] } });
        const removed = await prisma.course.deleteMany({
            where: { id: courseId }
        });
        if (removed.count === 1) {
            await revokeXP(auth.user!.id, tiedXP);
            // Its synced class/exam events would otherwise stay in Google forever.
            await deleteGoogleEvents(auth.user!.id, googleEventIds);
        }

        createAdminLog({
            type: 'course_delete',
            message: `Student ${auth.user!.student_id || auth.user!.email} deleted course ${courseCode}`,
            details: { student_id: auth.user!.student_id, email: auth.user!.email, course_code: courseCode, course_id: courseId },
            event_kind: 'course_delete',
            target_id: String(courseId),
            course_id: courseId,
        }).catch(() => {});

        return NextResponse.json({ success: true });
    } catch (e) {
        console.error("DELETE Course Error:", e);
        return NextResponse.json({ error: "Server Error" }, { status: 500 });
    }
}
