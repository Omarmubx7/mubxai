/**
 * Names of the admin-editable content items. Safe to import from client code.
 *
 * Each item has a bundled default (the files in public/data/ and the code)
 * and, once an admin publishes, a database version that replaces it.
 */
export const CONTENT_KEYS = [
    "curriculum.legacy",
    "curriculum.2008",
    "curriculum.rules",
    "curriculum.aliases",
    "majors",
    "pages.home",
    "pages.faq",
    "pages.about",
    "pages.terms",
    "pages.privacy",
    "site.footer",
    "academic.calendar",
    "site.announcements",
    "site.features",
] as const;

export type ContentKey = (typeof CONTENT_KEYS)[number];

/** Items anyone may read (the tracker loads them in the browser). */
export const PUBLIC_CONTENT_KEYS: readonly ContentKey[] = [
    "curriculum.legacy",
    "curriculum.2008",
    "curriculum.rules",
    "curriculum.aliases",
    "majors",
    "pages.home",
    "pages.faq",
    "pages.about",
    "pages.terms",
    "pages.privacy",
    "site.footer",
    "academic.calendar",
    "site.announcements",
    "site.features",
];

export const CONTENT_LABELS: Record<ContentKey, string> = {
    "curriculum.legacy": "Courses: 07 and earlier plan",
    "curriculum.2008": "Courses: 08 and later plan",
    "curriculum.rules": "Degree rules (credits, elective limits)",
    "curriculum.aliases": "Renamed course codes",
    majors: "Majors",
    "pages.home": "Home page text",
    "pages.faq": "FAQ",
    "pages.about": "About page",
    "pages.terms": "Terms of Service",
    "pages.privacy": "Privacy Policy",
    "site.footer": "Footer",
    "academic.calendar": "Academic calendar",
    "site.announcements": "Announcements",
    "site.features": "Feature switches",
};

export function isContentKey(value: unknown): value is ContentKey {
    return typeof value === "string" && (CONTENT_KEYS as readonly string[]).includes(value);
}

/** Browser URL of a public item (same JSON shape as the old /data files). */
export function contentUrl(key: ContentKey): string {
    return `/api/content/${encodeURIComponent(key)}`;
}

/** Old code → new code, per study plan. */
export interface CourseAliases {
    legacy: Record<string, string>;
    "2008": Record<string, string>;
}
