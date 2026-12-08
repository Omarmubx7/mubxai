import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/session-server";
import { prisma } from "@/lib/prisma";
import { resolveAuthenticatedUser } from "@/lib/resolve-user";
import { createAdminLog } from "@/lib/database";
import { activePlan } from "@/lib/study-plan";
import { cohortSchema } from "@/lib/schemas/api";
import { validationErrorResponse } from "@/lib/validation";
import { writeCohort } from "@/lib/study-plan-server";
import { getPlan2008Majors } from "@/lib/content-server";

/**
 * POST { cohort: "legacy" | "2008" }
 *
 * Saves the student's study plan generation. A student chooses ONCE: after
 * that the choice is locked and only an admin can change it (409 here).
 * Sending the same value again is harmless.
 *
 * Choosing "2008" converts the completed courses into a separate 2008
 * progress record; the 07-and-earlier record is never changed.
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
        const result = await prisma.$transaction((tx) => writeCohort(tx, profile, cohort));

        if (result.status === "locked") {
            return NextResponse.json(
                { error: "Your study plan is locked. Ask an admin to change it.", locked: true, cohort: result.current },
                { status: 409 }
            );
        }
        if (result.status === "unchanged") {
            return NextResponse.json({ cohort, plan: activePlan(profile.major, cohort, await getPlan2008Majors()), conversion: null });
        }
        const conversion = result.conversion;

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
            plan: activePlan(profile.major, cohort, await getPlan2008Majors()),
            conversion: conversion
                ? { carried: conversion.completed.length, notCarried: conversion.notCarried }
                : null,
        });
    } catch (e) {
        console.error("[Cohort POST] Error:", e);
        return NextResponse.json({ error: "Server error" }, { status: 500 });
    }
}
