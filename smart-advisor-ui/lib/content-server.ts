/**
 * Admin-editable content: read, draft, publish, restore. Server only.
 *
 * Safety rules:
 * - Every published version is kept forever in content_revisions (the table
 *   refuses UPDATE/DELETE). Publishing or restoring always ADDS a version.
 * - Before the first publish of an item, the bundled original is saved as
 *   version 0, so "back to how it was" is always possible.
 * - If the database can't be read, the bundled original is served: the site
 *   never goes blank.
 * - Publishing checks the version the admin started from; if someone else
 *   published meanwhile, it is refused instead of overwriting their work.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { checkContent, type ContentCheck } from "@/lib/content-schemas";
import type { ContentKey, CourseAliases } from "@/lib/content-keys";
import { applyCourseAliases, type CompletedEntry } from "@/lib/study-plan";
import legacyCurriculum from "@/public/data/curriculum.json";
import curriculum2008 from "@/public/data/curriculum-2008.json";
import curriculumRules from "@/public/data/curriculum_rules.json";
import { MAJOR_LIST, type Major } from "@/lib/majors";
import { homeFaq, plainText, type FaqDoc } from "@/lib/site-pages";
import { getSiteSettings } from "@/lib/settings-server";
import { DEFAULT_ANNOUNCEMENTS, DEFAULT_CALENDAR } from "@/lib/academic-calendar";
import { DEFAULT_FEATURES } from "@/lib/features";
import { DEFAULT_ABOUT, DEFAULT_FAQ, DEFAULT_FOOTER, DEFAULT_HOME, DEFAULT_PRIVACY, DEFAULT_TERMS } from "@/lib/site-pages";

const BUNDLED: Record<ContentKey, unknown> = {
    "curriculum.legacy": legacyCurriculum,
    "curriculum.2008": curriculum2008,
    "curriculum.rules": curriculumRules,
    "curriculum.aliases": { legacy: {}, "2008": {} } satisfies CourseAliases,
    majors: { majors: MAJOR_LIST },
    "pages.home": DEFAULT_HOME,
    "pages.faq": DEFAULT_FAQ,
    "pages.about": DEFAULT_ABOUT,
    "pages.terms": DEFAULT_TERMS,
    "pages.privacy": DEFAULT_PRIVACY,
    "site.footer": DEFAULT_FOOTER,
    "academic.calendar": DEFAULT_CALENDAR,
    "site.announcements": DEFAULT_ANNOUNCEMENTS,
    "site.features": DEFAULT_FEATURES,
};

/** The original value shipped with the code. */
export function bundledContent(key: ContentKey): unknown {
    return BUNDLED[key];
}

const CACHE_MS = 15_000;
const cache = new Map<ContentKey, { at: number; value: unknown; version: number }>();

export function clearContentCache(key?: ContentKey) {
    if (key) cache.delete(key);
    else cache.clear();
}

/** Current published value (version 0 = the bundled original). */
export async function getContentWithVersion<T = unknown>(key: ContentKey): Promise<{ value: T; version: number }> {
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < CACHE_MS) return { value: hit.value as T, version: hit.version };
    try {
        const row = await prisma.contentDoc.findUnique({ where: { key }, select: { value: true, version: true } });
        const entry = row
            ? { at: Date.now(), value: row.value as unknown, version: row.version }
            : { at: Date.now(), value: BUNDLED[key], version: 0 };
        cache.set(key, entry);
        return { value: entry.value as T, version: entry.version };
    } catch (error) {
        console.error(`[content] read failed for ${key}, serving bundled copy:`, error instanceof Error ? error.message : error);
        // Serve the last good value if there is one, else the original.
        if (hit) return { value: hit.value as T, version: hit.version };
        return { value: BUNDLED[key] as T, version: 0 };
    }
}

export async function getContent<T = unknown>(key: ContentKey): Promise<T> {
    return (await getContentWithVersion<T>(key)).value;
}

export class ContentError extends Error {
    constructor(message: string, readonly status: number, readonly check?: ContentCheck) {
        super(message);
    }
}

type Tx = Prisma.TransactionClient;

/** Serialize writers of one key (transaction-scoped lock). */
async function lockKey(tx: Tx, key: string) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"content:" + key}))`;
}

async function writeVersion(
    tx: Tx,
    key: ContentKey,
    value: unknown,
    opts: { baseVersion: number; actor: string; note?: string | null; action: "publish" | "restore" }
): Promise<number> {
    await lockKey(tx, key);
    const current = await tx.contentDoc.findUnique({ where: { key }, select: { version: true } });
    const currentVersion = current?.version ?? 0;
    if (currentVersion !== opts.baseVersion) {
        throw new ContentError(
            `Someone published a newer version (v${currentVersion}) after you started. Reload to see it, then make your change again.`,
            409
        );
    }
    if (!current) {
        // Keep the shipped original as version 0 (only once).
        const hasOriginal = await tx.contentRevision.findUnique({ where: { key_version: { key, version: 0 } }, select: { id: true } });
        if (!hasOriginal) {
            await tx.contentRevision.create({
                data: { key, version: 0, value: BUNDLED[key] as Prisma.InputJsonValue, action: "original", note: "Original from the code", created_by: "system" },
            });
        }
    }
    const version = currentVersion + 1;
    const json = value as Prisma.InputJsonValue;
    await tx.contentRevision.create({
        data: { key, version, value: json, action: opts.action, note: opts.note ?? null, created_by: opts.actor },
    });
    await tx.contentDoc.upsert({
        where: { key },
        create: { key, value: json, version, updated_by: opts.actor },
        update: { value: json, version, updated_by: opts.actor, updated_at: new Date() },
    });
    return version;
}

async function logChange(actor: string, key: ContentKey, message: string, details: Record<string, unknown>) {
    await prisma.adminLog
        .create({
            data: {
                type: "content_change",
                event_kind: "content_change",
                message,
                target_id: key,
                details: { by: actor, key, ...details } as Prisma.InputJsonValue,
            },
        })
        .catch(() => undefined);
}

export interface PublishInput {
    key: ContentKey;
    value: unknown;
    baseVersion: number;
    note?: string | null;
    actor: string;
    /** Course codes changed in this edit: old → new (curriculum items only). */
    renames?: Array<{ from: string; to: string }>;
}

/** Merge renames into an alias map, flattening chains (a→b, b→c ⇒ a→c). */
export function mergeAliases(map: Record<string, string>, renames: Array<{ from: string; to: string }>): Record<string, string> {
    const next = { ...map };
    for (const { from, to } of renames) {
        if (!from || !to || from === to) continue;
        for (const [k, v] of Object.entries(next)) if (v === from) next[k] = to;
        next[from] = to;
        // Renamed back to an old code: that code is current again.
        delete next[to];
        for (const [k, v] of Object.entries(next)) if (k === v) delete next[k];
    }
    return next;
}

export async function publishContent(input: PublishInput): Promise<{ version: number; check: ContentCheck }> {
    const check = checkContent(input.key, input.value);
    if (check.errors.length) throw new ContentError("Fix the errors before publishing.", 422, check);

    const plan = input.key === "curriculum.legacy" ? "legacy" : input.key === "curriculum.2008" ? "2008" : null;
    const renames = plan ? (input.renames ?? []).filter((r) => /^\d{3,10}$/.test(r.from) && /^\d{3,10}$/.test(r.to)) : [];

    const version = await prisma.$transaction(
        async (tx) => {
            const v = await writeVersion(tx, input.key, input.value, { ...input, action: "publish" });
            if (plan && renames.length) {
                await lockKey(tx, "curriculum.aliases");
                const doc = await tx.contentDoc.findUnique({ where: { key: "curriculum.aliases" } });
                const aliases = (doc?.value as unknown as CourseAliases) ?? { legacy: {}, "2008": {} };
                const next: CourseAliases = { ...aliases, [plan]: mergeAliases(aliases[plan] ?? {}, renames) };
                await writeVersion(tx, "curriculum.aliases", next, {
                    baseVersion: doc?.version ?? 0,
                    actor: input.actor,
                    note: `Renamed codes in ${plan} plan: ${renames.map((r) => `${r.from}→${r.to}`).join(", ")}`,
                    action: "publish",
                });
            }
            await tx.contentDraft.deleteMany({ where: { key: input.key } });
            return v;
        },
        { timeout: 20_000 }
    );
    clearContentCache(input.key);
    if (renames.length) clearContentCache("curriculum.aliases");
    await logChange(input.actor, input.key, `Published ${input.key} v${version}`, {
        version,
        note: input.note ?? null,
        renames: renames.length ? renames : undefined,
    });
    return { version, check };
}

/** Publish an earlier version again, as a NEW version (history is kept). */
export async function restoreContent(key: ContentKey, fromVersion: number, baseVersion: number, actor: string): Promise<number> {
    const rev = await prisma.contentRevision.findUnique({ where: { key_version: { key, version: fromVersion } } });
    if (!rev) throw new ContentError("That version does not exist.", 404);
    const check = checkContent(key, rev.value);
    if (check.errors.length) throw new ContentError("That version no longer passes the checks.", 422, check);
    const version = await prisma.$transaction(
        (tx) => writeVersion(tx, key, rev.value, { baseVersion, actor, note: `Restored v${fromVersion}`, action: "restore" }),
        { timeout: 20_000 }
    );
    clearContentCache(key);
    await logChange(actor, key, `Restored ${key} v${fromVersion} as v${version}`, { version, from_version: fromVersion });
    return version;
}

export async function listRevisions(key: ContentKey, limit = 100) {
    const rows = await prisma.contentRevision.findMany({
        where: { key },
        orderBy: { version: "desc" },
        take: Math.min(Math.max(limit, 1), 500),
        select: { version: true, action: true, note: true, created_by: true, created_at: true },
    });
    return rows;
}

export async function getRevision(key: ContentKey, version: number) {
    if (version === 0) {
        const rev = await prisma.contentRevision.findUnique({ where: { key_version: { key, version: 0 } } });
        return rev?.value ?? BUNDLED[key];
    }
    const rev = await prisma.contentRevision.findUnique({ where: { key_version: { key, version } } });
    return rev?.value ?? null;
}

export async function getDraft(key: ContentKey) {
    return prisma.contentDraft.findUnique({ where: { key } });
}

export async function saveDraft(key: ContentKey, value: unknown, baseVersion: number, actor: string) {
    const size = JSON.stringify(value)?.length ?? 0;
    if (size > 1_000_000) throw new ContentError("Draft too large.", 413);
    const json = value as Prisma.InputJsonValue;
    await prisma.contentDraft.upsert({
        where: { key },
        create: { key, value: json, base_version: baseVersion, updated_by: actor },
        update: { value: json, base_version: baseVersion, updated_by: actor, updated_at: new Date() },
    });
}

/** Throw away unpublished edits. Published versions are not affected. */
export async function discardDraft(key: ContentKey) {
    await prisma.contentDraft.deleteMany({ where: { key } });
}

/** Renamed course codes for the plan a progress row belongs to. */
export async function aliasesForProgressKey(progressMajorKey: string): Promise<Record<string, string>> {
    const all = await getContent<CourseAliases>("curriculum.aliases");
    return (progressMajorKey.endsWith("@2008") ? all?.["2008"] : all?.legacy) ?? {};
}

/** Saved progress (JSON text or array) with renamed codes mapped to their new code. */
export async function progressWithAliases(raw: unknown, progressMajorKey: string): Promise<unknown> {
    let list: unknown = raw;
    try {
        list = typeof raw === "string" ? JSON.parse(raw) : raw;
    } catch {
        return raw;
    }
    if (!Array.isArray(list)) return raw;
    return applyCourseAliases(list as CompletedEntry[], await aliasesForProgressKey(progressMajorKey));
}

/** The published list of majors (including hidden ones). */
export async function getMajors(): Promise<Major[]> {
    const doc = await getContent<{ majors?: Major[] }>("majors");
    return Array.isArray(doc?.majors) && doc.majors.length ? doc.majors : MAJOR_LIST;
}

/** Majors that have an 08-and-later study plan (the majors of the 2008 plan). */
export async function getPlan2008Majors(): Promise<string[]> {
    const plan = await getContent<{ majors?: Record<string, unknown> }>("curriculum.2008");
    return Object.keys(plan?.majors ?? {});
}

/** FAQ items marked for the home page, as plain text (search engines, AI tools). */
export async function getHomeFaqPlain(): Promise<Array<{ question: string; answer: string }>> {
    const [faq, settings] = await Promise.all([getContent<FaqDoc>("pages.faq"), getSiteSettings()]);
    const email = settings.content.contactEmail;
    return homeFaq(faq).map((i) => ({ question: i.question, answer: plainText(i.answer, email) }));
}
