import { NextResponse, NextRequest } from 'next/server';
import { requireAdmin } from '@/lib/admin-auth';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export async function DELETE(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const adminCheck = await requireAdmin(request);
    if (adminCheck) return adminCheck;

    const { id } = await params;
    const resourceId = parseInt(id, 10);
    if (isNaN(resourceId)) {
        return NextResponse.json({ error: 'Invalid resource ID' }, { status: 400 });
    }

    try {
        const resource = await prisma.resource.findUnique({ where: { id: resourceId } });

        if (!resource) {
            return NextResponse.json({ error: 'Resource not found' }, { status: 404 });
        }

        // Keep a full copy of the row in the audit log first, so a mistaken
        // delete can be restored by hand. The uploaded file (R2 object at
        // file_path) is NOT deleted.
        // Backup and delete together: if the backup can't be written, nothing
        // is deleted.
        await prisma.$transaction(async (tx) => [
            await tx.adminLog.create({
                data: {
                    type: 'resource_deleted',
                    message: `Admin deleted resource #${resource.id}: ${resource.title}`,
                    details: JSON.parse(JSON.stringify(resource, (_k, v) => (typeof v === 'bigint' ? v.toString() : v))),
                    event_kind: 'resource_delete',
                    target_id: String(resource.id),
                },
            }),
            await tx.resource.delete({ where: { id: resourceId } }),
        ]);

        return NextResponse.json({ ok: true, deleted: resource.title });
    } catch {
        return NextResponse.json({ error: 'Failed to delete resource' }, { status: 500 });
    }
}
