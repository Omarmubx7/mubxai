/**
 * Shared definitions for first-party usage analytics (client, server, tests).
 * Nothing here touches the network or the database.
 */

/** Every feature the app can report. The collector rejects anything else. */
export const FEATURES = {
    // Course tracker (/)
    tracker_view_level: "Tracker: by year view",
    tracker_view_category: "Tracker: by category view",
    tracker_view_tree: "Tracker: tree view",
    course_map_open: "Course map (tree → map)",
    course_tick: "Tick a course as done",
    course_grade_set: "Set a grade in the tracker",
    gpa_modal_open: "GPA calculator (dashboard modal)",
    gpa_calculator_use: "GPA calculator page (/gpa-calculator)",
    ai_suggest_click: "AI: suggest courses",
    ai_schedule_click: "AI: generate schedule",
    tracker_planner_open: "Semester planner inside the tracker",
    cohort_switch: "Choose study plan (old / 2008, once)",
    major_change: "Change major",
    // Planner
    semester_wizard_done: "Planner: set up a semester",
    study_session_log_open: "Planner: log a study session",
    course_notes_open: "Planner: course notes",
    gamification_open: "Planner: XP & badges page",
    calendar_connect_click: "Google Calendar: connect",
    calendar_sync_click: "Google Calendar: sync",
    planner_reset: "Planner: reset everything",
    // Resources
    resources_search: "Resources: search / filter",
    resource_open: "Resources: open a file or link",
    resource_upload_start: "Resources: start an upload",
    resource_report_open: "Resources: report dialog",
} as const;

export type FeatureName = keyof typeof FEATURES;

export function isFeatureName(name: unknown): name is FeatureName {
    return typeof name === "string" && Object.prototype.hasOwnProperty.call(FEATURES, name);
}

/** Screens of the single-page tracker at "/", reported as virtual pages. */
export const HOME_SCREENS = ["landing", "login", "major-select", "tracker"] as const;
export type HomeScreen = (typeof HOME_SCREENS)[number];

const STATIC_ROUTES = new Set([
    "/", "/about", "/ai-transparency", "/courses", "/faq", "/for-ai", "/gpa-calculator",
    "/how-it-works", "/login", "/majors", "/planner", "/planner/gamification",
    "/planner/semesters", "/planner/settings", "/planner/study-log", "/privacy",
    "/resources", "/terms", "/dashboard",
]);

const DYNAMIC_ROUTES: Array<[RegExp, string]> = [
    [/^\/planner\/courses\/[^/]+$/, "/planner/courses/[id]"],
    [/^\/planner\/semesters\/[^/]+$/, "/planner/semesters/[id]"],
    [/^\/resources\/[^/]+$/, "/resources/[id]"],
    [/^\/courses\/[^/]+\/notes$/, "/courses/[id]/notes"],
];

/**
 * The page a path belongs to, with IDs collapsed ("/resources/55" →
 * "/resources/[id]"). Unknown paths (and admin pages) return null and are not
 * recorded. Major pages keep their slug: it's a fixed public list.
 */
export function normalizePath(raw: string): string | null {
    if (typeof raw !== "string" || raw.length > 300) return null;
    let path = raw.split(/[?#]/)[0] || "/";
    if (path.length > 1) path = path.replace(/\/+$/, "");
    if (path.startsWith("/admin") || path.startsWith("/api")) return null;
    if (STATIC_ROUTES.has(path)) return path;
    const major = /^\/majors\/([a-z0-9-_]{1,60})$/.exec(path);
    if (major) return path;
    for (const [re, name] of DYNAMIC_ROUTES) if (re.test(path)) return name;
    return null;
}

/** The page name stored for a page view: a route, or "/ · tracker" for a home screen. */
export function pageName(path: string, screen?: string | null): string | null {
    const normalized = normalizePath(path);
    if (!normalized) return null;
    if (normalized === "/" && screen && (HOME_SCREENS as readonly string[]).includes(screen)) {
        return `/ · ${screen}`;
    }
    return normalized;
}

const BOT_RE = /bot|crawl|spider|slurp|headless|lighthouse|pagespeed|preview|monitor|uptime|curl|wget|python-requests|axios|node-fetch/i;

export function isBot(userAgent: string | null | undefined): boolean {
    return !userAgent || BOT_RE.test(userAgent);
}

/** Only the host of an external referrer; our own site and junk return null. */
export function referrerHost(referrer: string | null | undefined, ownHost: string): string | null {
    if (!referrer) return null;
    try {
        const host = new URL(referrer).hostname.replace(/^www\./, "").toLowerCase();
        if (!host || host === ownHost.replace(/^www\./, "").toLowerCase()) return null;
        return host.slice(0, 100);
    } catch {
        return null;
    }
}

/** Session cookie lifetime: a session ends after 30 minutes without activity. */
export const SESSION_IDLE_SECONDS = 30 * 60;
/** Visitor cookie lifetime. */
export const VISITOR_MAX_AGE_SECONDS = 365 * 24 * 60 * 60;
/** Engaged time per page is capped (a tab left open all night isn't usage). */
export const MAX_ENGAGED_MS = 30 * 60 * 1000;

export const VISITOR_COOKIE = "mubx_vid";
export const SESSION_COOKIE = "mubx_sid";
export const CONSENT_KEY = "mubx_consent";
