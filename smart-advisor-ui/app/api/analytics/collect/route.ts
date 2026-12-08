import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { UAParser } from "ua-parser-js";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session-server";
import { checkRateLimit } from "@/lib/rate-limit";
import {
    FEATURES,
    MAX_ENGAGED_MS,
    SESSION_COOKIE,
    SESSION_IDLE_SECONDS,
    VISITOR_COOKIE,
    VISITOR_MAX_AGE_SECONDS,
    isBot,
    pageName,
    referrerHost,
} from "@/lib/analytics-shared";

export const dynamic = "force-dynamic";

const featureNames = Object.keys(FEATURES) as [keyof typeof FEATURES, ...Array<keyof typeof FEATURES>];

const bodySchema = z.discriminatedUnion("type", [
    z.object({
        type: z.literal("page_view"),
        path: z.string().max(300),
        screen: z.string().max(30).optional(),
        referrer: z.string().max(500).optional(),
        utm_source: z.string().max(60).optional(),
    }),
    z.object({
        type: z.literal("feature"),
        name: z.enum(featureNames),
        path: z.string().max(300),
        screen: z.string().max(30).optional(),
    }),
    z.object({
        type: z.literal("page_leave"),
        path: z.string().max(300),
        screen: z.string().max(30).optional(),
        engaged_ms: z.number().int().min(0).max(24 * 60 * 60 * 1000),
    }),
]);

const ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function deviceType(type: string | undefined): string {
    if (type === "mobile" || type === "wearable") return "mobile";
    if (type === "tablet") return "tablet";
    return "desktop";
}

/**
 * POST /api/analytics/collect
 *
 * First-party usage analytics. Identifies a browser with a random cookie
 * (mubx_vid) and a visit with a rolling 30-minute cookie (mubx_sid). Stores
 * no IP address. Always answers 204: analytics must never break a page.
 */
export async function POST(req: NextRequest) {
    const done = new NextResponse(null, { status: 204 });
    try {
        const ua = req.headers.get("user-agent");
        if (isBot(ua)) return done;

        let raw: unknown;
        try {
            raw = await req.json();
        } catch {
            return done;
        }
        const parsed = bodySchema.safeParse(raw);
        if (!parsed.success) return done;
        const body = parsed.data;

        const name = body.type === "feature" ? body.name : pageName(body.path, body.screen);
        const page = pageName(body.path, body.screen);
        if (!name || !page) return done; // admin pages and unknown paths are not recorded

        const existingVid = req.cookies.get(VISITOR_COOKIE)?.value;
        const existingSid = req.cookies.get(SESSION_COOKIE)?.value;
        const visitorId = existingVid && ID_RE.test(existingVid) ? existingVid : crypto.randomUUID();
        const sessionId = existingSid && ID_RE.test(existingSid) ? existingSid : crypto.randomUUID();

        // Per visitor: generous for real browsing, stops a script flooding the table.
        const limit = checkRateLimit(req, {
            maxRequests: 120,
            windowMs: 60_000,
            bucket: "analytics",
            keyGenerator: () => visitorId,
        });

        if (limit.allowed) {
            const session = await getSession().catch(() => null);
            const dbId = Number(session?.user?.db_id);
            const device = new UAParser(ua ?? "").getResult();

            await prisma.analyticsEvent.create({
                data: {
                    visitor_id: visitorId,
                    session_id: sessionId,
                    user_id: Number.isInteger(dbId) && dbId > 0 ? dbId : null,
                    event: body.type,
                    name,
                    path: page,
                    referrer_host: body.type === "page_view" ? referrerHost(body.referrer, req.nextUrl.hostname) : null,
                    utm_source: body.type === "page_view" ? body.utm_source?.toLowerCase().replace(/[^a-z0-9_.-]/g, "").slice(0, 60) || null : null,
                    country: req.headers.get("cf-ipcountry")?.slice(0, 2).toUpperCase() || null,
                    device: deviceType(device.device.type),
                    os: device.os.name?.slice(0, 40) || null,
                    browser: device.browser.name?.slice(0, 40) || null,
                    engaged_ms: body.type === "page_leave" ? Math.min(body.engaged_ms, MAX_ENGAGED_MS) : null,
                },
            });
        }

        // Refresh both cookies on every event: the session cookie's 30-minute
        // lifetime restarts with each activity, so it expires only when idle.
        const secure = process.env.NODE_ENV === "production";
        done.cookies.set(VISITOR_COOKIE, visitorId, {
            httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: VISITOR_MAX_AGE_SECONDS,
        });
        done.cookies.set(SESSION_COOKIE, sessionId, {
            httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: SESSION_IDLE_SECONDS,
        });
    } catch (error) {
        console.error("[analytics] collect failed:", error);
    }
    return done;
}
