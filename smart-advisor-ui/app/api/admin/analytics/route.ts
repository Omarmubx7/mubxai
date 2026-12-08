import { NextResponse, type NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/admin-auth";
import { FEATURES } from "@/lib/analytics-shared";

export const dynamic = "force-dynamic";

const ALLOWED_DAYS = new Set([1, 7, 30, 90]);
/** created_at is stored as UTC without a zone; this is the same instant in Amman wall time. */
const LOCAL = Prisma.raw(`((created_at AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Amman')`);
/** Server-side success events from admin_logs shown next to the click counts. */
const SERVER_EVENTS = [
    "progress_save", "major_select", "cohort_change", "course_create", "course_update", "course_delete",
    "semester_create", "semester_delete", "note_create", "notes_update", "study_session", "ai_usage",
    "resource_upload", "resource_report", "calendar_connect", "calendar_sync", "login", "register",
];

const n = (v: unknown) => (typeof v === "bigint" ? Number(v) : Number(v ?? 0));

type Kpis = {
    visitors: number; sessions: number; students: number; pageViews: number;
    bounceRate: number; avgEngagedSec: number; pagesPerSession: number; newVisitors: number;
};

async function kpis(start: Date, end: Date): Promise<Kpis> {
    const [row] = await prisma.$queryRaw<Array<Record<string, unknown>>>`
        WITH ev AS (
            SELECT * FROM analytics_events WHERE created_at >= ${start} AND created_at < ${end}
        ), per_session AS (
            SELECT session_id,
                   COUNT(*) FILTER (WHERE event = 'page_view') AS views,
                   COUNT(*) FILTER (WHERE event = 'feature') AS features,
                   COALESCE(SUM(engaged_ms), 0) AS engaged
            FROM ev GROUP BY session_id
        ), first_seen AS (
            SELECT visitor_id, MIN(created_at) AS first_at FROM analytics_events
            WHERE visitor_id IN (SELECT DISTINCT visitor_id FROM ev) GROUP BY visitor_id
        )
        SELECT
            (SELECT COUNT(DISTINCT visitor_id) FROM ev) AS visitors,
            (SELECT COUNT(*) FROM per_session) AS sessions,
            (SELECT COUNT(DISTINCT user_id) FROM ev WHERE user_id IS NOT NULL) AS students,
            (SELECT COUNT(*) FROM ev WHERE event = 'page_view') AS page_views,
            (SELECT COUNT(*) FROM per_session WHERE views <= 1 AND features = 0) AS bounced,
            (SELECT COALESCE(AVG(engaged), 0) FROM per_session) AS avg_engaged_ms,
            (SELECT COUNT(*) FROM first_seen WHERE first_at >= ${start}) AS new_visitors
    `;
    const sessions = n(row.sessions);
    return {
        visitors: n(row.visitors),
        sessions,
        students: n(row.students),
        pageViews: n(row.page_views),
        bounceRate: sessions ? Math.round((n(row.bounced) / sessions) * 1000) / 10 : 0,
        avgEngagedSec: Math.round(n(row.avg_engaged_ms) / 1000),
        pagesPerSession: sessions ? Math.round((n(row.page_views) / sessions) * 10) / 10 : 0,
        newVisitors: n(row.new_visitors),
    };
}

/**
 * GET /api/admin/analytics?days=7
 * Real usage numbers from analytics_events (first-party cookie visitors),
 * plus server-side success counts from admin_logs. Amman time throughout.
 */
export async function GET(request: NextRequest) {
    const adminCheck = await requireAdmin(request);
    if (adminCheck) return adminCheck;

    const daysParam = Number(request.nextUrl.searchParams.get("days") ?? 7);
    const days = ALLOWED_DAYS.has(daysParam) ? daysParam : 7;
    const now = new Date();
    const start = new Date(now.getTime() - days * 86_400_000);
    const prevStart = new Date(start.getTime() - days * 86_400_000);
    const inRange = Prisma.sql`created_at >= ${start} AND created_at < ${now}`;

    try {
        const [
            current, previous, live, active, trend, heatmap, pages, entries, sources,
            devices, oses, browsers, countries, featureRows, featureLast, serverRows, funnel,
            retention, legacy, firstEvent,
        ] = await Promise.all([
            kpis(start, now),
            kpis(prevStart, start),
            prisma.$queryRaw<Array<{ c: bigint }>>`
                SELECT COUNT(DISTINCT visitor_id) c FROM analytics_events WHERE created_at >= ${new Date(now.getTime() - 5 * 60_000)}`,
            prisma.$queryRaw<Array<Record<string, bigint>>>`
                SELECT
                  COUNT(DISTINCT user_id) FILTER (WHERE created_at >= ${new Date(now.getTime() - 86_400_000)}) dau,
                  COUNT(DISTINCT user_id) FILTER (WHERE created_at >= ${new Date(now.getTime() - 7 * 86_400_000)}) wau,
                  COUNT(DISTINCT user_id) mau
                FROM analytics_events WHERE user_id IS NOT NULL AND created_at >= ${new Date(now.getTime() - 30 * 86_400_000)}`,
            prisma.$queryRaw<Array<{ day: string; visitors: bigint; sessions: bigint; students: bigint }>>`
                SELECT to_char(${LOCAL}, 'YYYY-MM-DD') AS day,
                       COUNT(DISTINCT visitor_id) visitors, COUNT(DISTINCT session_id) sessions,
                       COUNT(DISTINCT user_id) students
                FROM analytics_events WHERE ${inRange} GROUP BY 1 ORDER BY 1`,
            prisma.$queryRaw<Array<{ day: number; hour: number; count: bigint }>>`
                SELECT EXTRACT(DOW FROM ${LOCAL})::int AS day, EXTRACT(HOUR FROM ${LOCAL})::int AS hour,
                       COUNT(DISTINCT visitor_id) AS count
                FROM analytics_events WHERE ${inRange} GROUP BY 1, 2`,
            prisma.$queryRaw<Array<{ name: string; views: bigint; visitors: bigint; avg_engaged_ms: number | null }>>`
                WITH v AS (
                    SELECT name, COUNT(*) views, COUNT(DISTINCT visitor_id) visitors
                    FROM analytics_events WHERE event = 'page_view' AND ${inRange} GROUP BY name
                ), e AS (
                    SELECT name, AVG(total) avg_engaged_ms FROM (
                        SELECT name, session_id, SUM(engaged_ms) total FROM analytics_events
                        WHERE event = 'page_leave' AND ${inRange} GROUP BY name, session_id
                    ) t GROUP BY name
                )
                SELECT v.name, v.views, v.visitors, e.avg_engaged_ms
                FROM v LEFT JOIN e ON e.name = v.name ORDER BY v.visitors DESC, v.views DESC LIMIT 30`,
            prisma.$queryRaw<Array<{ name: string; sessions: bigint }>>`
                SELECT name, COUNT(*) sessions FROM (
                    SELECT DISTINCT ON (session_id) session_id, name FROM analytics_events
                    WHERE event = 'page_view' AND ${inRange} ORDER BY session_id, created_at
                ) f GROUP BY name ORDER BY sessions DESC LIMIT 15`,
            prisma.$queryRaw<Array<{ source: string; sessions: bigint }>>`
                SELECT COALESCE(utm_source, referrer_host, 'direct') AS source, COUNT(*) sessions FROM (
                    SELECT DISTINCT ON (session_id) session_id, utm_source, referrer_host FROM analytics_events
                    WHERE event = 'page_view' AND ${inRange} ORDER BY session_id, created_at
                ) f GROUP BY 1 ORDER BY sessions DESC LIMIT 15`,
            prisma.$queryRaw<Array<{ label: string; visitors: bigint }>>`
                SELECT COALESCE(device, 'unknown') label, COUNT(DISTINCT visitor_id) visitors FROM analytics_events WHERE ${inRange} GROUP BY 1 ORDER BY 2 DESC`,
            prisma.$queryRaw<Array<{ label: string; visitors: bigint }>>`
                SELECT COALESCE(os, 'unknown') label, COUNT(DISTINCT visitor_id) visitors FROM analytics_events WHERE ${inRange} GROUP BY 1 ORDER BY 2 DESC LIMIT 10`,
            prisma.$queryRaw<Array<{ label: string; visitors: bigint }>>`
                SELECT COALESCE(browser, 'unknown') label, COUNT(DISTINCT visitor_id) visitors FROM analytics_events WHERE ${inRange} GROUP BY 1 ORDER BY 2 DESC LIMIT 10`,
            prisma.$queryRaw<Array<{ label: string; visitors: bigint }>>`
                SELECT COALESCE(country, '??') label, COUNT(DISTINCT visitor_id) visitors FROM analytics_events WHERE ${inRange} GROUP BY 1 ORDER BY 2 DESC LIMIT 10`,
            prisma.$queryRaw<Array<{ name: string; events: bigint; users: bigint }>>`
                SELECT name, COUNT(*) events, COUNT(DISTINCT COALESCE(user_id::text, visitor_id)) users
                FROM analytics_events WHERE event = 'feature' AND ${inRange} GROUP BY name`,
            prisma.$queryRaw<Array<{ name: string; last: Date }>>`
                SELECT name, MAX(created_at) AS last FROM analytics_events WHERE event = 'feature' GROUP BY name`,
            prisma.$queryRaw<Array<{ kind: string; events: bigint; users: bigint; last: Date }>>`
                SELECT event_kind AS kind, COUNT(*) events, COUNT(DISTINCT target_id) users, MAX(created_at) last
                FROM admin_logs WHERE event_kind IN (${Prisma.join(SERVER_EVENTS)}) AND ${inRange} GROUP BY 1`,
            prisma.$queryRaw<Array<Record<string, bigint>>>`
                SELECT
                  COUNT(DISTINCT visitor_id) FILTER (WHERE event = 'page_view') AS visited,
                  COUNT(DISTINCT visitor_id) FILTER (WHERE name IN ('/ · login', '/login') OR user_id IS NOT NULL) AS login,
                  COUNT(DISTINCT visitor_id) FILTER (WHERE user_id IS NOT NULL) AS signed_in,
                  COUNT(DISTINCT visitor_id) FILTER (WHERE name = '/ · tracker') AS tracker,
                  COUNT(DISTINCT visitor_id) FILTER (WHERE name = 'course_tick') AS ticked,
                  COUNT(DISTINCT visitor_id) FILTER (WHERE path LIKE '/planner%') AS planner
                FROM analytics_events WHERE ${inRange}`,
            prisma.$queryRaw<Array<{ week: string; size: bigint; w1: bigint; w2: bigint; w3: bigint; w4: bigint }>>`
                WITH firsts AS (
                    SELECT visitor_id, date_trunc('week', MIN(${LOCAL})) AS week
                    FROM analytics_events GROUP BY visitor_id
                ), seen AS (
                    SELECT DISTINCT visitor_id, date_trunc('week', ${LOCAL}) AS week FROM analytics_events
                )
                SELECT to_char(f.week, 'YYYY-MM-DD') AS week, COUNT(*) size,
                    COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM seen s WHERE s.visitor_id = f.visitor_id AND s.week = f.week + interval '1 week')) w1,
                    COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM seen s WHERE s.visitor_id = f.visitor_id AND s.week = f.week + interval '2 week')) w2,
                    COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM seen s WHERE s.visitor_id = f.visitor_id AND s.week = f.week + interval '3 week')) w3,
                    COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM seen s WHERE s.visitor_id = f.visitor_id AND s.week = f.week + interval '4 week')) w4
                FROM firsts f WHERE f.week >= date_trunc('week', (now() AT TIME ZONE 'Asia/Amman')) - interval '8 week'
                GROUP BY f.week ORDER BY f.week`,
            prisma.$queryRaw<Array<{ total: bigint; last: Date | null }>>`SELECT COUNT(*) total, MAX(visited_at) last FROM visitor_logs`,
            prisma.$queryRaw<Array<{ first: Date | null }>>`SELECT MIN(created_at) AS first FROM analytics_events`,
        ]);

        const pct = (a: number, b: number) => (b === 0 ? (a === 0 ? 0 : null) : Math.round(((a - b) / b) * 1000) / 10);
        const featureMap = new Map(featureRows.map((r) => [r.name, r]));
        const lastMap = new Map(featureLast.map((r) => [r.name, r.last]));

        return NextResponse.json({
            days,
            trackingSince: firstEvent[0]?.first ?? null,
            kpis: current,
            previous,
            change: Object.fromEntries(
                (Object.keys(current) as Array<keyof Kpis>).map((k) => [k, pct(current[k], previous[k])])
            ),
            live: n(live[0]?.c),
            activeStudents: { dau: n(active[0]?.dau), wau: n(active[0]?.wau), mau: n(active[0]?.mau) },
            trend: trend.map((r) => ({ date: r.day, visitors: n(r.visitors), sessions: n(r.sessions), students: n(r.students) })),
            heatmap: heatmap.map((r) => ({ day: n(r.day), hour: n(r.hour), count: n(r.count) })),
            topPages: pages.map((r) => ({
                name: r.name, views: n(r.views), visitors: n(r.visitors),
                avgEngagedSec: r.avg_engaged_ms == null ? null : Math.round(n(r.avg_engaged_ms) / 1000),
            })),
            entryPages: entries.map((r) => ({ name: r.name, sessions: n(r.sessions) })),
            sources: sources.map((r) => ({ source: r.source, sessions: n(r.sessions) })),
            breakdown: {
                device: devices.map((r) => ({ label: r.label, visitors: n(r.visitors) })),
                os: oses.map((r) => ({ label: r.label, visitors: n(r.visitors) })),
                browser: browsers.map((r) => ({ label: r.label, visitors: n(r.visitors) })),
                country: countries.map((r) => ({ label: r.label, visitors: n(r.visitors) })),
            },
            features: (Object.keys(FEATURES) as Array<keyof typeof FEATURES>).map((key) => ({
                key,
                label: FEATURES[key],
                users: n(featureMap.get(key)?.users),
                events: n(featureMap.get(key)?.events),
                lastUsed: lastMap.get(key) ?? null,
            })).sort((a, b) => b.users - a.users || b.events - a.events),
            serverEvents: serverRows.map((r) => ({ kind: r.kind, events: n(r.events), users: n(r.users), last: r.last }))
                .sort((a, b) => b.events - a.events),
            funnel: [
                { step: "Visited the site", visitors: n(funnel[0]?.visited) },
                { step: "Reached sign-in", visitors: n(funnel[0]?.login) },
                { step: "Signed in", visitors: n(funnel[0]?.signed_in) },
                { step: "Opened the tracker", visitors: n(funnel[0]?.tracker) },
                { step: "Ticked a course", visitors: n(funnel[0]?.ticked) },
                { step: "Used the planner", visitors: n(funnel[0]?.planner) },
            ],
            retention: retention.map((r) => ({ week: r.week, size: n(r.size), w1: n(r.w1), w2: n(r.w2), w3: n(r.w3), w4: n(r.w4) })),
            legacyVisits: { total: n(legacy[0]?.total), last: legacy[0]?.last ?? null },
        }, { headers: { "Cache-Control": "no-store" } });
    } catch (error) {
        console.error("[admin/analytics] failed:", error);
        return NextResponse.json({ error: "Failed to load analytics" }, { status: 500 });
    }
}
