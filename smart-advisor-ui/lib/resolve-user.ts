import { prisma } from "@/lib/prisma";
import type { AppSession as Session } from "@/lib/session";

/**
 * Centrally resolves the authenticated user from the session.
 * Uses the database ID if available, otherwise falls back to email or student_id.
 *
 * Returns null when no matching account exists, and also when the account has
 * been banned: a ban takes effect immediately, even on a session cookie that
 * was issued before the ban.
 */
export async function resolveAuthenticatedUser(session: Session | null) {
    if (!session?.user) return null;

    // 1. Primary lookup by database ID (fastest, most reliable)
    if (session.user.db_id) {
        const user = await prisma.user.findUnique({ where: { id: Number(session.user.db_id) } });
        if (user) return user.role === "banned" ? null : user;
    }

    // 2. Fallback lookup by email or student_id. Only build conditions from
    //    values that are really present: `{ email: undefined }` is an empty
    //    filter in Prisma and would match an arbitrary user.
    const email = session.user.email?.trim();
    const studentId = session.user.student_id?.trim();

    const or: Array<{ email: string } | { student_id: string }> = [];
    if (email) or.push({ email });
    if (studentId) or.push({ student_id: studentId });
    if (or.length === 0) return null;

    const user = await prisma.user.findFirst({ where: { OR: or } });
    if (!user || user.role === "banned") return null;
    return user;
}
