import { getSession } from "@/lib/session-server";
import { prisma } from "@/lib/prisma";
import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { getClientIp } from "@/lib/rate-limit";

function secretsMatch(provided: string, expected: string) {
    const providedBuf = Buffer.from(provided);
    const expectedBuf = Buffer.from(expected);
    if (providedBuf.length !== expectedBuf.length) return false;
    return timingSafeEqual(providedBuf, expectedBuf);
}

const ADMIN_SECRET_MAX_FAILURES = 10;
const ADMIN_SECRET_WINDOW_MS = 10 * 60 * 1000;
const adminSecretFailureStore = new Map<string, { count: number; resetTime: number }>();

/**
 * "peek" returns the time the block lifts when this IP is over the limit
 * (0 when it isn't); "record" counts one more wrong secret.
 */
function adminSecretFailures(request: NextRequest | Request, mode: "peek" | "record"): number {
    const key = getClientIp(request) || "anonymous";
    const now = Date.now();
    let entry = adminSecretFailureStore.get(key);
    if (entry && now > entry.resetTime) {
        adminSecretFailureStore.delete(key);
        entry = undefined;
    }
    if (mode === "peek") {
        return entry && entry.count >= ADMIN_SECRET_MAX_FAILURES ? entry.resetTime : 0;
    }
    if (entry) {
        entry.count++;
    } else {
        if (adminSecretFailureStore.size > 10_000) adminSecretFailureStore.clear();
        adminSecretFailureStore.set(key, { count: 1, resetTime: now + ADMIN_SECRET_WINDOW_MS });
    }
    return 0;
}

export async function requireAdmin(request?: NextRequest | Request) {
    const adminSecret = process.env.ADMIN_SECRET?.trim();
    const providedSecret = request?.headers.get("x-admin-secret")?.trim();

    // Keep compatibility with secret-based admin access used by AdminGate.
    if (providedSecret && request) {
        // Wrong guesses are throttled per IP across every admin route, so the
        // secret can't be brute-forced through the API.
        // While an IP is blocked the secret isn't even compared; the request
        // still falls through to the session check, so a signed-in admin with
        // a stale secret in their tab is never locked out.
        const blocked = adminSecretFailures(request, "peek") > 0;
        if (!blocked) {
            if (adminSecret && secretsMatch(providedSecret, adminSecret)) {
                return null;
            }
            adminSecretFailures(request, "record");
        }
    }

    const session = await getSession();

    if (!session?.user) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const user = session.user.db_id
        ? await prisma.user.findUnique({
            where: { id: session.user.db_id },
            select: { role: true }
        })
        : await prisma.user.findFirst({
            where: {
                OR: [
                    session.user.email ? { email: session.user.email } : undefined,
                    session.user.student_id ? { student_id: session.user.student_id } : undefined,
                ].filter(Boolean) as Array<{ email?: string; student_id?: string }>,
            },
        select: { role: true }
        });

    if (user?.role !== "admin") {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    return null; // null means authorized
}

/**
 * Who is making an admin change, for history and logs. Call after
 * requireAdmin() succeeded. Never returns the admin secret.
 */
export async function getAdminActor(): Promise<string> {
    try {
        const session = await getSession();
        const u = session?.user;
        if (u?.email) return u.email;
        if (u?.student_id) return `student ${u.student_id}`;
    } catch {
        // fall through
    }
    return "admin (secret key)";
}
