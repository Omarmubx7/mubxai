/**
 * What each content item must look like before it can be published.
 * Errors block publishing; warnings are shown but allowed.
 */
import { z } from "zod";
import type { ContentKey } from "@/lib/content-keys";
import { MAJOR_COLORS, MAJOR_KEY_PATTERN, SCHOOLS } from "@/lib/majors";
import { ANNOUNCEMENT_TONES, EVENT_KINDS, isDayKey, SEMESTER_TYPES } from "@/lib/academic-calendar";
import { FEATURE_KEYS } from "@/lib/features";
import { formatPageDate, isSafeHref, linksIn, PAGE_ICONS } from "@/lib/site-pages";

const MAX_BYTES = 1_000_000;

/** Extra course fields (framework, level, prereq, tier, theory, ...). */
const extraField = z.union([z.string().max(2000), z.number().finite(), z.boolean(), z.null(), z.array(z.string().max(100)).max(50)]);

export const courseSchema = z
    .object({
        code: z.string().trim().regex(/^\d{3,10}$/, "Course code must be 3–10 digits"),
        name: z.string().trim().min(1, "Course name is required").max(200),
        ch: z.number().finite().min(0).max(30),
    })
    .catchall(extraField);

const noteSchema = z
    .object({ name: z.string().trim().min(1).max(500) })
    .catchall(extraField);

const listOf = (item: z.ZodTypeAny) => z.array(item).max(500);

/** A major: course lists plus numbers/strings (total_credits, title, ...). */
const majorSchema = z.record(
    z.string().regex(/^[a-z][a-z0-9_]{0,60}$/),
    z.union([
        z.array(z.unknown()).max(500),
        z.number().finite(),
        z.string().max(1000),
        z.record(z.string(), z.unknown()),
    ])
);

const curriculumSchema = z
    .object({
        majors: z.record(z.string().regex(/^[a-z][a-z0-9_]{0,60}$/), majorSchema),
        shared: z.record(z.string(), listOf(courseSchema)).optional(),
    })
    .passthrough();

const rulesSchema = z
    .object({
        degree_types: z.record(
            z.string(),
            z
                .object({
                    total_credits: z.number().int().min(1).max(400),
                    max_dept_electives: z.number().int().min(0).max(50),
                    max_uni_electives: z.number().int().min(0).max(50),
                    level_count: z.number().int().min(1).max(10),
                    major_keys: z.array(z.string()).min(1),
                })
                .passthrough()
        ),
        logic_rules: z.record(z.string(), z.unknown()),
    })
    .passthrough();

const majorSchema2 = z
    .object({
        key: z.string().regex(MAJOR_KEY_PATTERN, "Key: lowercase letters, digits and _ (e.g. software_engineering)"),
        label: z.string().trim().min(2, "Name is required").max(80),
        description: z.string().trim().max(300),
        icon: z.string().trim().min(1, "Icon is required").max(16),
        color: z.string().refine((c) => MAJOR_COLORS.some((o) => o.value === c), "Pick a colour from the list"),
        school: z.string().refine((s) => (SCHOOLS as readonly string[]).includes(s), "Pick a school from the list"),
        hidden: z.boolean().optional(),
    })
    .strict();
const majorsSchema = z.object({ majors: z.array(majorSchema2).min(1).max(100) }).strict();

const codeMap = z.record(z.string().regex(/^\d{3,10}$/), z.string().regex(/^\d{3,10}$/));
const aliasesSchema = z.object({ legacy: codeMap, "2008": codeMap }).strict();

/* ---------------- Site pages ---------------- */

const line = (max: number, what = "Text") => z.string().trim().min(1, `${what} is required`).max(max);
const optLine = (max: number) => z.string().trim().max(max).optional();
const items = z.array(line(2000, "List item")).min(1, "A list needs at least one item").max(50);
const iconValues = PAGE_ICONS.map((i) => i.value).filter(Boolean) as [string, ...string[]];

const pageBlock = z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("text"), text: line(5000) }).strict(),
    z.object({ kind: z.literal("list"), items }).strict(),
    z
        .object({
            kind: z.literal("box"),
            tone: z.enum(["plain", "accent"]).optional(),
            title: optLine(200),
            text: optLine(5000),
            items: items.optional(),
        })
        .strict(),
    z
        .object({
            kind: z.literal("cards"),
            cards: z.array(z.object({ title: line(120, "Card title"), body: line(1000, "Card text") }).strict()).min(1).max(12),
        })
        .strict(),
]).superRefine((b, ctx) => {
    if (b.kind === "box" && !b.text && !b.items?.length) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "A box needs text or a list" });
});

const pageSchema = z
    .object({
        eyebrow: optLine(60),
        title: line(120, "Title"),
        lede: optLine(600),
        updated: z.string().refine((d) => !d || formatPageDate(d) !== null, "Pick a real date").optional(),
        sections: z
            .array(
                z
                    .object({
                        heading: line(160, "Heading"),
                        icon: z.enum(iconValues).optional(),
                        anchor: z.string().regex(/^[a-z][a-z0-9-]{0,40}$/, "Link name: lowercase letters, digits and -").optional(),
                        blocks: z.array(pageBlock).min(1, "A section needs at least one paragraph, list or box").max(30),
                    })
                    .strict()
            )
            .min(1)
            .max(40),
        contact: optLine(1000),
    })
    .strict();

const faqDocSchema = z
    .object({
        title: line(120, "Title"),
        lede: z.string().trim().max(600),
        groups: z
            .array(
                z
                    .object({
                        title: line(120, "Group title"),
                        items: z
                            .array(z.object({ question: line(300, "Question"), answer: line(3000, "Answer"), home: z.boolean().optional() }).strict())
                            .min(1, "A group needs at least one question")
                            .max(60),
                    })
                    .strict()
            )
            .min(1)
            .max(20),
    })
    .strict();

const titled = (a: number, b: number) => z.object({ title: line(a, "Title"), body: line(b, "Text") }).strict();
const homeSchema = z
    .object({
        badge: z.string().trim().max(60),
        tagline: line(400, "Tagline"),
        poweredBy: z.string().trim().max(60),
        features: z
            .array(z.object({ title: line(60, "Feature title"), description: line(300, "Feature text") }).strict())
            .length(3, "The home page has exactly 3 feature cards"),
        whatIs: z.object({ eyebrow: z.string().trim().max(60), heading: line(160, "Heading"), paragraphs: z.array(line(2000, "Paragraph")).min(1).max(4) }).strict(),
        steps: z.object({ eyebrow: z.string().trim().max(60), heading: line(160, "Heading"), items: z.array(titled(80, 600)).min(1).max(6) }).strict(),
        majors: z.object({ eyebrow: z.string().trim().max(60), heading: line(160, "Heading") }).strict(),
        faq: z.object({ eyebrow: z.string().trim().max(60), heading: line(160, "Heading") }).strict(),
        about: z.object({ heading: line(160, "Heading"), text: line(2000, "Text") }).strict(),
    })
    .strict();

const footerSchema = z
    .object({
        tagline: z.string().trim().max(200),
        creditText: z.string().trim().max(60),
        creditLabel: z.string().trim().max(60),
        creditUrl: z.string().trim().max(300).refine((u) => !u || /^https?:\/\/\S+$/.test(u), "Must start with https://"),
    })
    .strict();

/* ---------------- Calendar and announcements ---------------- */

const day = z.string().refine(isDayKey, "Pick a date between 2000 and 2100");
const kinds = EVENT_KINDS.map((k) => k.value) as unknown as [string, ...string[]];
const tones = ANNOUNCEMENT_TONES.map((t) => t.value) as unknown as [string, ...string[]];

const calendarSchema = z
    .object({
        semesters: z
            .array(
                z
                    .object({
                        type: z.enum(SEMESTER_TYPES),
                        year: z.number().int().min(2015).max(2100),
                        start: day,
                        end: day,
                        events: z
                            .array(
                                z
                                    .object({
                                        title: line(160, "Event name"),
                                        date: day,
                                        end: day.optional(),
                                        kind: z.enum(kinds),
                                        note: optLine(300),
                                    })
                                    .strict()
                            )
                            .max(100),
                    })
                    .strict()
            )
            .max(40),
    })
    .strict();

const announcementsSchema = z
    .object({
        items: z
            .array(
                z
                    .object({
                        id: z.string().regex(/^[a-z0-9]{2,40}$/),
                        text: line(500, "Announcement text"),
                        tone: z.enum(tones),
                        linkLabel: optLine(60),
                        linkUrl: optLine(500),
                        start: day.optional(),
                        end: day.optional(),
                        dismissible: z.boolean(),
                        off: z.boolean().optional(),
                    })
                    .strict()
            )
            .max(20),
    })
    .strict();

const featuresSchema = z
    .object({
        features: z.record(
            z.string().refine((k) => (FEATURE_KEYS as string[]).includes(k), "Unknown feature"),
            z.object({ on: z.boolean(), message: optLine(300) }).strict()
        ),
    })
    .strict();

/** Every text string in a value (for link checks). */
function allStrings(value: unknown, out: string[] = []): string[] {
    if (typeof value === "string") out.push(value);
    else if (Array.isArray(value)) value.forEach((v) => allStrings(v, out));
    else if (value && typeof value === "object") Object.values(value).forEach((v) => allStrings(v, out));
    return out;
}

function checkPageText(value: unknown, out: ContentCheck) {
    for (const text of allStrings(value)) {
        for (const href of linksIn(text)) {
            if (!isSafeHref(href)) out.errors.push(`Link "${href}" is not allowed: use https://…, mailto:… or a path like /faq`);
        }
        const stray = text.match(/\{(?!email\})[a-z]+\}/gi);
        if (stray) out.warnings.push(`Unknown placeholder ${stray[0]} (only {email} is replaced)`);
        if ((text.match(/\*\*/g)?.length ?? 0) % 2) out.warnings.push(`Unclosed ** in: "${text.slice(0, 60)}…"`);
    }
}

export interface ContentCheck {
    errors: string[];
    warnings: string[];
}

function zodErrors(error: z.ZodError): string[] {
    // List positions read as "#1" (people count from 1).
    return error.issues
        .slice(0, 20)
        .map((i) => `${readablePath(i.path)}: ${i.message}`);
}

/** Names the editors use, so errors point at the box on screen. */
const FIELD_NAMES: Record<string, string> = {
    items: "Announcement",
    semesters: "Semester",
    events: "Key date",
    start: "First day",
    end: "Last day",
    date: "First day",
    text: "Text",
    linkUrl: "Button link",
    linkLabel: "Button text",
    updated: "Last updated",
    title: "Title",
};

function readablePath(path: (string | number)[]): string {
    const parts: string[] = [];
    for (const p of path) {
        if (typeof p === "number" && parts.length) parts[parts.length - 1] += ` ${p + 1}`;
        else if (typeof p === "number") parts.push(`#${p + 1}`);
        else parts.push(FIELD_NAMES[p] ?? p);
    }
    return parts.join(" › ") || "value";
}

const NOTE_LISTS = new Set(["notes"]);
/** Lists of plain codes, not course objects. */
const CODE_LISTS = new Set(["major_keys"]);

function checkCurriculum(value: z.infer<typeof curriculumSchema>, out: ContentCheck) {
    const allCodes = new Set<string>();
    const visit = (where: string, listName: string, list: unknown[]) => {
        if (CODE_LISTS.has(listName)) return;
        const schema = NOTE_LISTS.has(listName) ? noteSchema : courseSchema;
        const seen = new Set<string>();
        list.forEach((item, i) => {
            const r = schema.safeParse(item);
            if (!r.success) {
                out.errors.push(...zodErrors(r.error).map((e) => `${where} › ${listName} #${i + 1}: ${e}`));
                return;
            }
            const code = (r.data as { code?: string }).code;
            if (!code) return;
            if (seen.has(code)) out.errors.push(`${where} › ${listName}: course code ${code} appears twice`);
            seen.add(code);
            allCodes.add(code);
        });
    };
    for (const [list, items] of Object.entries(value.shared ?? {})) visit("Shared", list, items);
    for (const [major, fields] of Object.entries(value.majors)) {
        for (const [list, items] of Object.entries(fields)) {
            if (Array.isArray(items)) visit(major, list, items);
        }
    }
    // Prerequisites naming a code no list has: allowed (external courses), but worth a look.
    const prereqCode = /\b\d{6,10}\b/g;
    const unknown = new Set<string>();
    const scan = (list: unknown[]) => {
        for (const item of list) {
            const prereq = (item as { prereq?: unknown })?.prereq;
            if (typeof prereq !== "string") continue;
            for (const m of prereq.match(prereqCode) ?? []) {
                const short = m.length === 10 && m.startsWith("00") ? m.slice(2) : m;
                if (!allCodes.has(m) && !allCodes.has(short)) unknown.add(m);
            }
        }
    };
    for (const items of Object.values(value.shared ?? {})) scan(items);
    for (const fields of Object.values(value.majors)) {
        for (const items of Object.values(fields)) if (Array.isArray(items)) scan(items);
    }
    if (unknown.size) {
        out.warnings.push(`Prerequisites mention codes that are not in this plan: ${[...unknown].slice(0, 15).join(", ")}${unknown.size > 15 ? " …" : ""}`);
    }
}

/** Validate a value for a content item. */
export function checkContent(key: ContentKey, value: unknown): ContentCheck {
    const out: ContentCheck = { errors: [], warnings: [] };
    let size = 0;
    try {
        size = JSON.stringify(value).length;
    } catch {
        return { errors: ["Value is not valid JSON"], warnings: [] };
    }
    if (size > MAX_BYTES) return { errors: [`Too large (${size} bytes, max ${MAX_BYTES})`], warnings: [] };

    switch (key) {
        case "curriculum.legacy":
        case "curriculum.2008": {
            const r = curriculumSchema.safeParse(value);
            if (!r.success) return { errors: zodErrors(r.error), warnings: [] };
            if (Object.keys(r.data.majors).length === 0) out.errors.push("At least one major is required");
            checkCurriculum(r.data, out);
            break;
        }
        case "curriculum.rules": {
            const r = rulesSchema.safeParse(value);
            if (!r.success) return { errors: zodErrors(r.error), warnings: [] };
            break;
        }
        case "majors": {
            const r = majorsSchema.safeParse(value);
            if (!r.success) return { errors: zodErrors(r.error), warnings: [] };
            const seen = new Set<string>();
            for (const m of r.data.majors) {
                if (seen.has(m.key)) out.errors.push(`Major key "${m.key}" is used twice`);
                seen.add(m.key);
            }
            if (r.data.majors.every((m) => m.hidden)) out.errors.push("At least one major must be visible");
            break;
        }
        case "pages.about":
        case "pages.terms":
        case "pages.privacy": {
            const r = pageSchema.safeParse(value);
            if (!r.success) return { errors: zodErrors(r.error), warnings: [] };
            const anchors = new Set<string>();
            for (const s of r.data.sections) {
                if (!s.anchor) continue;
                if (anchors.has(s.anchor)) out.errors.push(`Link name "${s.anchor}" is used twice`);
                anchors.add(s.anchor);
            }
            if (key === "pages.privacy" && !anchors.has("analytics")) {
                out.warnings.push('No section has the link name "analytics": the cookie banner links to /privacy#analytics');
            }
            checkPageText(r.data, out);
            break;
        }
        case "pages.faq": {
            const r = faqDocSchema.safeParse(value);
            if (!r.success) return { errors: zodErrors(r.error), warnings: [] };
            const seen = new Set<string>();
            for (const g of r.data.groups) {
                for (const i of g.items) {
                    const q = i.question.toLowerCase();
                    if (seen.has(q)) out.errors.push(`Question "${i.question}" appears twice`);
                    seen.add(q);
                }
            }
            if (![...r.data.groups.flatMap((g) => g.items)].some((i) => i.home)) {
                out.warnings.push("No question is marked for the home page, so the home page FAQ will be empty");
            }
            checkPageText(r.data, out);
            break;
        }
        case "pages.home": {
            const r = homeSchema.safeParse(value);
            if (!r.success) return { errors: zodErrors(r.error), warnings: [] };
            checkPageText(r.data, out);
            break;
        }
        case "academic.calendar": {
            const r = calendarSchema.safeParse(value);
            if (!r.success) return { errors: zodErrors(r.error), warnings: [] };
            const seen = new Set<string>();
            for (const sem of r.data.semesters) {
                const name = `${sem.type} ${sem.year}`;
                if (seen.has(name)) out.errors.push(`${name} is listed twice`);
                seen.add(name);
                if (sem.end <= sem.start) out.errors.push(`${name}: the end date must be after the start date`);
                for (const e of sem.events) {
                    if (e.end && e.end < e.date) out.errors.push(`${name} › ${e.title}: the last day is before the first day`);
                    if (e.date < sem.start || (e.end ?? e.date) > sem.end) {
                        out.warnings.push(`${name} › ${e.title}: falls outside the semester dates`);
                    }
                }
            }
            break;
        }
        case "site.announcements": {
            const r = announcementsSchema.safeParse(value);
            if (!r.success) return { errors: zodErrors(r.error), warnings: [] };
            const ids = new Set<string>();
            for (const [i, a] of r.data.items.entries()) {
                const name = `Announcement ${i + 1}`;
                if (ids.has(a.id)) out.errors.push(`${name}: duplicate id`);
                ids.add(a.id);
                if (a.start && a.end && a.end < a.start) out.errors.push(`${name}: the last day is before the first day`);
                if (a.linkUrl && !isSafeHref(a.linkUrl)) out.errors.push(`${name}: link must be https://…, mailto:… or a path like /faq`);
                if (a.linkLabel && !a.linkUrl) out.errors.push(`${name}: the link has text but no address`);
                if (a.text.includes("{email}")) out.errors.push(`${name}: {email} only works on pages; type the address instead`);
            }
            checkPageText(r.data, out);
            break;
        }
        case "site.features": {
            const r = featuresSchema.safeParse(value);
            if (!r.success) return { errors: zodErrors(r.error), warnings: [] };
            const off = Object.entries(r.data.features).filter(([, f]) => !f.on).map(([k]) => k);
            if (off.length) out.warnings.push(`Turned off: ${off.join(", ")}. Students can't use these until you turn them back on (their data is kept).`);
            checkPageText(r.data, out);
            break;
        }
        case "site.footer": {
            const r = footerSchema.safeParse(value);
            if (!r.success) return { errors: zodErrors(r.error), warnings: [] };
            break;
        }
        case "curriculum.aliases": {
            const r = aliasesSchema.safeParse(value);
            if (!r.success) return { errors: zodErrors(r.error), warnings: [] };
            for (const plan of ["legacy", "2008"] as const) {
                for (const [from, to] of Object.entries(r.data[plan])) {
                    if (from === to) out.errors.push(`${plan}: ${from} is renamed to itself`);
                    if (r.data[plan][to]) out.errors.push(`${plan}: ${from} → ${to} → ${r.data[plan][to]} is a chain`);
                }
            }
            break;
        }
    }
    return out;
}
