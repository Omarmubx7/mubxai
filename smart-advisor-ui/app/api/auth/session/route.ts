import { NextResponse } from "next/server";
import { SESSION_MAX_AGE } from "@/lib/session";
import { getSession } from "@/lib/session-server";
import { resolveAuthenticatedUser } from "@/lib/resolve-user";

export const dynamic = "force-dynamic";

/**
 * Returns the current session in the shape the client `useSession()` expects.
 * Always 200 with `{ user: null }` when signed out so clients never have to
 * special-case a 401.
 */
export async function GET() {
    const session = await getSession();

    if (!session) {
        return NextResponse.json(
            { user: null },
            { headers: { "Cache-Control": "no-store" } }
        );
    }

    // The cookie's role/student ID were frozen at sign-in. Re-read them so a
    // ban, a promotion/demotion or a newly claimed student ID shows at once.
    // If the database can't be reached, fall back to the cookie as before.
    let user = session.user;
    try {
        const dbUser = await resolveAuthenticatedUser(session);
        if (!dbUser) {
            // Banned, or the account is gone: report signed out.
            if (session.user.db_id) {
                return NextResponse.json({ user: null }, { headers: { "Cache-Control": "no-store" } });
            }
        } else {
            user = {
                ...session.user,
                db_id: dbUser.id,
                role: dbUser.role ?? session.user.role,
                student_id: dbUser.student_id ?? session.user.student_id ?? null,
            };
        }
    } catch (error) {
        console.error("[session] could not refresh user from database:", error);
    }

    return NextResponse.json(
        {
            user,
            expires: new Date(session.expires).toISOString(),
            maxAge: SESSION_MAX_AGE,
        },
        { headers: { "Cache-Control": "no-store" } }
    );
}
