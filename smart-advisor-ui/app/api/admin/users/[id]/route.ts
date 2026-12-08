import { NextResponse, NextRequest } from 'next/server';
import { z } from 'zod';
import { requireAdmin } from '@/lib/admin-auth';
import { prisma } from '@/lib/prisma';
import { createAdminLog } from '@/lib/database';
import { writeCohort } from '@/lib/study-plan-server';

export const dynamic = 'force-dynamic';

const ROLE_VALUES = ['student', 'admin', 'banned'] as const;

const patchSchema = z.union([
    z.object({ role: z.enum(ROLE_VALUES) }).strict(),
    // null = "not set": the student is asked to choose again.
    z.object({ cohort: z.enum(['legacy', '2008']).nullable() }).strict(),
]);

/**
 * Update a single user's role, or their study plan (2007 / 2008).
 *
 * Students choose their study plan once and can't change it; this is the
 * only way to change it afterwards. Every change is reversible and logged —
 * no rows are ever deleted (each plan keeps its own progress record).
 */
export async function PATCH(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const adminCheck = await requireAdmin(request);
    if (adminCheck) return adminCheck;

    const { id } = await params;
    const userId = Number.parseInt(id, 10);
    if (!Number.isFinite(userId)) {
        return NextResponse.json({ error: 'Invalid user ID' }, { status: 400 });
    }

    let body: unknown;
    try {
        body = await request.json();
    } catch {
        return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }

    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
        return NextResponse.json(
            { error: 'Invalid request', details: parsed.error.flatten() },
            { status: 400 }
        );
    }

    if ('cohort' in parsed.data) {
        return setCohort(userId, parsed.data.cohort);
    }
    const nextRole = parsed.data.role;

    try {
        const user = await prisma.user.findUnique({
            where: { id: userId },
            select: { id: true, role: true, email: true, student_id: true },
        });

        if (!user) {
            return NextResponse.json({ error: 'User not found' }, { status: 404 });
        }

        // Never lock the platform out of its own admin: refuse to demote the
        // last remaining admin account. Count and update run in ONE
        // serializable transaction, so two admins demoting each other at the
        // same moment can't both pass the check.
        const LAST_ADMIN = 'LAST_ADMIN';
        let updated;
        try {
            updated = await prisma.$transaction(async (tx) => {
                if (user.role === 'admin' && nextRole !== 'admin') {
                    const adminCount = await tx.user.count({ where: { role: 'admin' } });
                    if (adminCount <= 1) throw new Error(LAST_ADMIN);
                }
                return tx.user.update({
                    where: { id: userId },
                    data: { role: nextRole },
                    select: { id: true, role: true, name: true, email: true, student_id: true },
                });
            }, { isolationLevel: 'Serializable' });
        } catch (txError) {
            if (txError instanceof Error && txError.message === LAST_ADMIN) {
                return NextResponse.json(
                    { error: 'This is the last admin account — promote another admin first.' },
                    { status: 409 }
                );
            }
            if ((txError as { code?: string })?.code === 'P2034') {
                return NextResponse.json({ error: 'Another change happened at the same time. Try again.' }, { status: 409 });
            }
            throw txError;
        }

        // Append-only audit trail (best-effort; never blocks the change).
        await prisma.adminLog
            .create({
                data: {
                    type: 'user_role_change',
                    message: `Role for ${updated.email ?? updated.student_id ?? `#${updated.id}`} set to ${nextRole}`,
                    target_id: String(updated.id),
                    details: { from: user.role, to: nextRole },
                },
            })
            .catch(() => undefined);

        return NextResponse.json({ ok: true, user: updated });
    } catch (error) {
        console.error('[admin/users] Failed to update role:', error);
        return NextResponse.json({ error: 'Failed to update user' }, { status: 500 });
    }
}

async function setCohort(userId: number, cohort: 'legacy' | '2008' | null) {
    try {
        const profile = await prisma.studentProfile.findUnique({ where: { user_id: userId } });
        if (!profile) {
            return NextResponse.json({ error: 'This user has not chosen a major yet.' }, { status: 409 });
        }
        const result = await prisma.$transaction((tx) => writeCohort(tx, profile, cohort, { byAdmin: true }));
        if (result.status === 'saved') {
            await createAdminLog({
                type: 'cohort_change',
                message: `Admin set study plan for ${profile.student_id} to ${cohort ?? 'not set'}`,
                details: {
                    by: 'admin',
                    student_id: profile.student_id,
                    from: profile.cohort,
                    to: cohort,
                    major: profile.major,
                    converted: result.conversion ? result.conversion.completed.length : null,
                },
                event_kind: 'cohort_change',
                target_id: profile.student_id,
            }).catch(() => undefined);
        }
        return NextResponse.json({ ok: true, cohort });
    } catch (error) {
        console.error('[admin/users] Failed to update study plan:', error);
        return NextResponse.json({ error: 'Failed to update study plan' }, { status: 500 });
    }
}
