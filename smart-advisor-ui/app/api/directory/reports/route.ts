import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createAdminLog } from "@/lib/database";
import { checkRateLimit } from "@/lib/rate-limit";
import { getSession } from "@/lib/session-server";
import { resolveAuthenticatedUser } from "@/lib/resolve-user";

const ALLOWED_REASONS = ["broken_link", "wrong_course", "inappropriate"];
const MAX_DETAIL_LENGTH = 1000;

/**
 * Report a resource. Reports auto-hide a resource once it reaches the admin's
 * threshold, so they must come from real accounts: the reporter is taken from
 * the session (never from the body), and each account counts once per
 * resource. Without this, anyone could hide any resource with a few requests.
 */
export async function POST(req: Request) {
    const rateLimit = checkRateLimit(req, { maxRequests: 5, windowMs: 60_000 });
    if (!rateLimit.allowed) {
        return NextResponse.json({ error: "Too many requests" }, { status: 429 });
    }

    const session = await getSession();
    if (!session?.user) {
        return NextResponse.json({ error: "Please sign in to report a resource." }, { status: 401 });
    }
    const user = await resolveAuthenticatedUser(session);
    if (!user) {
        return NextResponse.json({ error: "Please sign in to report a resource." }, { status: 401 });
    }

    try {
        const body = await req.json();
        const { reason, detail } = body ?? {};
        const resourceId = Number(body?.resource_id);

        if (!Number.isInteger(resourceId) || resourceId <= 0 || !reason) {
            return NextResponse.json(
                { error: "resource_id and reason are required" },
                { status: 400 }
            );
        }

        if (!ALLOWED_REASONS.includes(reason)) {
            return NextResponse.json(
                { error: `Invalid reason. Allowed: ${ALLOWED_REASONS.join(", ")}` },
                { status: 400 }
            );
        }

        const existingResource = await prisma.resource.findUnique({
            where: { id: resourceId },
            select: { id: true },
        });

        if (!existingResource) {
            return NextResponse.json({ error: "Resource not found" }, { status: 404 });
        }

        const reporter = user.student_id || user.email || `user:${user.id}`;

        const alreadyReported = await prisma.report.findFirst({
            where: { resource_id: resourceId, created_by: reporter },
            select: { id: true },
        });
        if (alreadyReported) {
            return NextResponse.json(
                { error: "You have already reported this resource." },
                { status: 409 }
            );
        }

        const detailText =
            typeof detail === "string" ? detail.trim().slice(0, MAX_DETAIL_LENGTH) || null : null;

        const report = await prisma.report.create({
            data: {
                resource_id: resourceId,
                reason,
                detail: detailText,
                created_by: reporter,
            },
            select: {
                id: true,
                resource_id: true,
                reason: true,
                detail: true,
                created_at: true,
            },
        });

        await prisma.resource.update({
            where: { id: resourceId },
            data: { report_count: { increment: 1 } },
        });

        createAdminLog({
            type: "resource_report",
            message: `Resource #${resourceId} reported (${reason})`,
            details: { resource_id: resourceId, reason },
            event_kind: "resource_report",
            target_id: String(resourceId),
        }).catch(() => {});

        return NextResponse.json(report, { status: 201 });
    } catch (error) {
        console.error("[directory] Failed to create report:", error);
        return NextResponse.json({ error: "Failed to create report" }, { status: 500 });
    }
}
