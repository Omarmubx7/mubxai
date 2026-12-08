
import { NextRequest, NextResponse } from 'next/server';
import { saveProgress, logVisitor, createAdminLog, type ProgressEntry } from '@/lib/database';
import { getClientInfo } from '@/lib/client-info';
import { getSession } from "@/lib/session-server";
import { resolveAuthenticatedUser } from "@/lib/resolve-user";

/** The tracker sends {code, name, grade}; older clients sent bare codes. */
function isValidEntry(c: unknown): boolean {
    if (typeof c === 'string') return c.length > 0 && c.length <= 40;
    if (!c || typeof c !== 'object') return false;
    const { code, name, grade } = c as Record<string, unknown>;
    if (typeof code !== 'string' || code.length === 0 || code.length > 40) return false;
    if (name !== undefined && (typeof name !== 'string' || name.length > 300)) return false;
    if (grade !== undefined && !((typeof grade === 'string' && grade.length <= 10) || typeof grade === 'number')) return false;
    return true;
}

export async function POST(
    request: NextRequest,
    { params }: { params: Promise<{ studentId: string }> }
) {
    const session = await getSession();
    const { studentId: targetId } = await params;

    if (!targetId || targetId.length < 3) {
        return NextResponse.json({ error: 'Invalid student ID' }, { status: 400 });
    }

    if (!session?.user) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const user = await resolveAuthenticatedUser(session);
    if (!user || (user.student_id !== targetId && user.email !== targetId && String(user.id) !== targetId)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const body = await request.json();
        const { major, completed } = body as { major: unknown; completed: unknown };

        if (!major || !Array.isArray(completed)) {
            return NextResponse.json({ error: 'Missing fields' }, { status: 400 });
        }
        // Bound what one save can store (a plan has well under 200 courses).
        if (
            typeof major !== 'string' || major.length > 100 ||
            completed.length > 500 ||
            !completed.every(isValidEntry)
        ) {
            return NextResponse.json({ error: 'Invalid progress data' }, { status: 400 });
        }

        await saveProgress(user, targetId, major, completed as ProgressEntry[]);

        createAdminLog({
            type: 'progress_update',
            message: `Student ${targetId} updated progress for ${major} (${completed.length} courses completed)`,
            details: { student_id: targetId, major, courses_completed: completed.length },
            event_kind: 'progress_save',
            target_id: targetId,
        }).catch(() => {});

        // Silent logging linked to student
        const info = await getClientInfo();
        info.student_id = targetId;
        logVisitor(info).catch(e => console.error("Logging failed", e));

        return NextResponse.json({ success: true });
    } catch (e) {
        console.error("Save error:", e);
        return NextResponse.json({ error: 'Server error' }, { status: 500 });
    }
}
