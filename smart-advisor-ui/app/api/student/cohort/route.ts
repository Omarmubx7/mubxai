import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/session-server";
import { prisma } from "@/lib/prisma";
import { resolveAuthenticatedUser } from "@/lib/resolve-user";
import { createAdminLog } from "@/lib/database";
import { activePlan } from "@/lib/study-plan";
import { cohortSchema } from "@/lib/schemas/api";
import { validationErrorResponse } from "@/lib/validation";
import { ensure2008Progress } from "@/lib/study-plan-server";

/**
 * POST { cohort: "legacy" | "2008" }
 *
 * Saves the student's study plan generation. The first time a student moves
 * to "2008", their completed courses are converted into a separate 2008
 * progress record; the 07-and-earlier record is never changed, so switching
 * back restores it exactly.
 */
export async function POST(req: NextRequest) {
    const session = await getSession();
    if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    let body: unknown;
    try {
        body = await req.json();
    } catch {
        return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
    }
    const validation = cohortSchema.safeParse(body);
    if (!validation.success) return validationErrorResponse(validation.error.issues);
    const { cohort } = validation.data;

    try {
        const user = await resolveAuthenticatedUser(session);
        if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });

        const profile = await prisma.studentProfile.findUnique({ where: { user_id: user.id } });
        if (!profile) {
            return NextResponse.json({ error: "Choose a major first" }, { status: 409 });
        }

        // Saving the choice and creating the 2008 progress record succeed or fail together.
        const conversion = await prisma.$transaction(async (tx) => {
            if (profile.cohort !== cohort) {
                await tx.studentProfile.update({
                    where: { user_id: user.id },
                    data: { cohort, updated_at: BigInt(Math.floor(Date.now() / 1000)) },
                });
            }
            return cohort === "2008"
                ? ensure2008Progress(user.id, profile.student_id, profile.major, tx)
                : null;
        });

        createAdminLog({
            type: "cohort_change",
            message: `Student ${profile.student_id} set study plan to ${cohort}`,
            details: {
                student_id: profile.student_id,
                from: profile.cohort,
                to: cohort,
                major: profile.major,
                converted: conversion ? conversion.completed.length : null,
                not_carried: conversion ? conversion.notCarried.map((c) => c.code) : null,
            },
            event_kind: "cohort_change",
            target_id: profile.student_id,
        }).catch(() => {});

        return NextResponse.json({
            cohort,
            plan: activePlan(profile.major, cohort),
            conversion: conversion
                ? { carried: conversion.completed.length, notCarried: conversion.notCarried }
                : null,
        });
    } catch (e) {
        console.error("[Cohort POST] Error:", e);
        return NextResponse.json({ error: "Server error" }, { status: 500 });
    }
}
