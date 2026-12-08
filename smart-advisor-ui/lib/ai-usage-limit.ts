import { prisma } from "./prisma";
import { getSiteSettings } from "./settings-server";
import { ammanDayStart } from "./amman-day";

export interface DailyAiUsageLimit {
    allowed: boolean;
    usedToday: number;
    remaining: number;
    limit: number;
    resetAt: Date;
}

// Dev email gets unlimited AI access (never in production).
const DEV_EMAIL = "omarmubaidincs@gmail.com";

/** Statuses that use up a daily slot: finished calls and calls in flight. Failed calls don't. */
export const COUNTED_STATUSES = ["success", "pending"];

/** The AI buttons that each get their own daily limit. */
export const AI_ENDPOINTS = ["suggest-courses", "generate-schedule"] as const;

/** Start of the counting window: the Amman day start, or the admin's last reset if later. */
export async function getAiUsageWindow(now = new Date()): Promise<{ start: Date; limit: number }> {
    const settings = await getSiteSettings();
    const dayStart = ammanDayStart(now);
    const reset = settings.ai.resetAt ? new Date(settings.ai.resetAt) : null;
    const start = reset && !Number.isNaN(reset.getTime()) && reset > dayStart ? reset : dayStart;
    const limit = Number.isFinite(settings.ai.dailyLimit) && settings.ai.dailyLimit > 0 ? settings.ai.dailyLimit : 2;
    return { start, limit };
}

function nextReset(now = new Date()): Date {
    return ammanDayStart(new Date(ammanDayStart(now).getTime() + 26 * 60 * 60 * 1000));
}

/** Kept for older callers: the start of the current Amman day. */
export function getStartOfToday(date = new Date()): Date {
    return ammanDayStart(date);
}

/** Throws on a database error (callers must not treat "unknown" as "0 used"). */
export async function getDailyAiUsageCount(userId: number, since: Date, endpoint?: string): Promise<number> {
    return prisma.aIUsageLog.count({
        where: {
            user_id: userId,
            created_at: { gte: since },
            status: { in: COUNTED_STATUSES },
            ...(endpoint ? { endpoint } : {}),
        },
    });
}

/**
 * Read-only view of today's usage (for the usage badge). The limit comes from
 * the admin setting. If the count can't be read, it reports "not allowed".
 */
export async function checkDailyAiUsageLimit(
    userId: number,
    endpoint?: string,
    userEmail?: string
): Promise<DailyAiUsageLimit> {
    if (process.env.NODE_ENV !== "production" && userEmail === DEV_EMAIL) {
        return { allowed: true, usedToday: 0, remaining: 999, limit: 999, resetAt: new Date() };
    }
    try {
        const { start, limit } = await getAiUsageWindow();
        const usedToday = await getDailyAiUsageCount(userId, start, endpoint);
        return {
            allowed: usedToday < limit,
            usedToday,
            remaining: Math.max(limit - usedToday, 0),
            limit,
            resetAt: nextReset(),
        };
    } catch (error) {
        console.error("[AI Usage Limit] Could not read usage; refusing until it can.", error);
        return { allowed: false, usedToday: 0, remaining: 0, limit: 0, resetAt: nextReset() };
    }
}

export interface AiReservation extends DailyAiUsageLimit {
    /** The pending row holding this slot; release it when the call ends. */
    reservationId: number | null;
}

/**
 * Takes one of today's slots BEFORE calling the model. The pending row is
 * written first and the count taken after, so parallel requests can't all
 * see "0 used" and slip past the limit. Over the limit, the row is removed
 * again and the request refused. Fails closed on database errors.
 */
export async function reserveDailyAiUse(
    userId: number,
    endpoint: string,
    userEmail?: string
): Promise<AiReservation> {
    if (process.env.NODE_ENV !== "production" && userEmail === DEV_EMAIL) {
        return { allowed: true, usedToday: 0, remaining: 999, limit: 999, resetAt: new Date(), reservationId: null };
    }
    try {
        const { start, limit } = await getAiUsageWindow();
        const row = await prisma.aIUsageLog.create({
            data: { user_id: userId, endpoint, status: "pending", feature_name: "reservation" },
            select: { id: true },
        });
        const used = await getDailyAiUsageCount(userId, start, endpoint);
        if (used > limit) {
            await prisma.aIUsageLog.deleteMany({ where: { id: row.id, status: "pending" } });
            return { allowed: false, usedToday: used - 1, remaining: 0, limit, resetAt: nextReset(), reservationId: null };
        }
        return { allowed: true, usedToday: used, remaining: Math.max(limit - used, 0), limit, resetAt: nextReset(), reservationId: row.id };
    } catch (error) {
        console.error("[AI Usage Limit] Could not reserve a slot; refusing.", error);
        return { allowed: false, usedToday: 0, remaining: 0, limit: 0, resetAt: nextReset(), reservationId: null };
    }
}

/**
 * Ends a reservation. The real result is logged separately by logAIUsage, so
 * the placeholder row is removed (it only ever held the slot).
 */
export async function releaseAiReservation(reservationId: number | null): Promise<void> {
    if (!reservationId) return;
    try {
        await prisma.aIUsageLog.deleteMany({ where: { id: reservationId, status: "pending" } });
    } catch (error) {
        console.error("[AI Usage Limit] Could not release reservation", reservationId, error);
    }
}
