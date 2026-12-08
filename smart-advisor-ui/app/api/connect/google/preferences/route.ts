import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/session-server";
import { resolveAuthenticatedUser } from "@/lib/resolve-user";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { validationErrorResponse } from "@/lib/validation";
import { featureOff } from "@/lib/features-server";

export async function POST(req: NextRequest) {
    const featureGate = await featureOff("googleCalendar");
    if (featureGate) return featureGate;
    const session = await getSession();
    if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const user = await resolveAuthenticatedUser(session);
    if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });

    try {
        const body = await req.json();
        const schema = z.object({ preferences: z.record(z.unknown()).optional() });
        const validation = schema.safeParse(body);
        if (!validation.success) return validationErrorResponse(validation.error.issues);
        const { preferences } = validation.data;

        const where = { user_id_provider: { user_id: user.id, provider: "google_calendar" } };
        const token = await prisma.integrationToken.findUnique({ where, select: { metadata: true } });
        if (!token) return NextResponse.json({ error: "Google Calendar is not connected" }, { status: 404 });

        // Merge into the stored metadata: replacing it would drop keys the
        // app keeps there (htu_calendar_id), and the next sync would create a
        // second "MUBXAI" calendar.
        const current = token.metadata && typeof token.metadata === "object" && !Array.isArray(token.metadata)
            ? (token.metadata as Record<string, unknown>)
            : {};
        const incoming = { ...(preferences ?? {}) };
        delete incoming.htu_calendar_id; // only the server sets this
        await prisma.integrationToken.update({
            where,
            data: { metadata: JSON.parse(JSON.stringify({ ...current, ...incoming })) }
        });

        return NextResponse.json({ success: true });
    } catch (e) {
        console.error("Failed to update preferences", e);
        return NextResponse.json({ error: "Failed to update preferences" }, { status: 500 });
    }
}
