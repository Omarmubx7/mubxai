import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-auth';
import { createAdminLog } from '@/lib/database';
import { updateSiteSettings } from '@/lib/settings-server';

export const dynamic = 'force-dynamic';

/**
 * Gives every user a fresh daily AI allowance. Nothing is deleted: the usage
 * history stays for the stats, and the limit only counts calls made after
 * this moment (settings.ai.resetAt) for the rest of the day.
 */
export async function POST(request: NextRequest) {
    const adminCheck = await requireAdmin(request);
    if (adminCheck) return adminCheck;

    try {
        const resetAt = new Date().toISOString();
        await updateSiteSettings({ ai: { resetAt } });

        await createAdminLog({
            type: 'ai_usage_reset',
            message: `Reset today's AI allowance for all users (history kept)`,
            details: { resetAt },
            event_kind: 'ai_usage_reset',
            target_id: 'all',
        });

        return NextResponse.json({ ok: true, resetAt }, { headers: { 'Cache-Control': 'no-store, max-age=0' } });
    } catch (error) {
        console.error('Failed to reset AI usage:', error);
        return NextResponse.json({ error: 'Failed to reset AI usage' }, { status: 500, headers: { 'Cache-Control': 'no-store, max-age=0' } });
    }
}
