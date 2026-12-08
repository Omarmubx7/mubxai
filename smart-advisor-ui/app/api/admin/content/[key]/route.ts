import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin, getAdminActor } from "@/lib/admin-auth";
import { isContentKey } from "@/lib/content-keys";
import { checkContent } from "@/lib/content-schemas";
import {
    ContentError,
    discardDraft,
    getContentWithVersion,
    getDraft,
    getRevision,
    listRevisions,
    publishContent,
    restoreContent,
    saveDraft,
} from "@/lib/content-server";

export const dynamic = "force-dynamic";

const versionNo = z.number().int().min(0).max(1_000_000);
const actionSchema = z.discriminatedUnion("action", [
    z.object({ action: z.literal("check"), value: z.unknown() }),
    z.object({ action: z.literal("draft"), value: z.unknown(), baseVersion: versionNo }),
    z.object({ action: z.literal("discard-draft") }),
    z.object({
        action: z.literal("publish"),
        value: z.unknown(),
        baseVersion: versionNo,
        note: z.string().trim().max(500).optional(),
        renames: z.array(z.object({ from: z.string().max(12), to: z.string().max(12) })).max(200).optional(),
    }),
    z.object({ action: z.literal("restore"), version: versionNo, baseVersion: versionNo }),
]);

function fail(error: unknown) {
    if (error instanceof ContentError) {
        return NextResponse.json({ error: error.message, check: error.check }, { status: error.status });
    }
    console.error("[admin/content] failed:", error);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
}

/**
 * GET                 → { value, version, draft, revisions }
 * GET ?version=N      → { value } of that saved version
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ key: string }> }) {
    const denied = await requireAdmin(request);
    if (denied) return denied;
    const { key } = await params;
    if (!isContentKey(key)) return NextResponse.json({ error: "Unknown item" }, { status: 404 });

    try {
        const v = new URL(request.url).searchParams.get("version");
        if (v !== null) {
            const n = Number(v);
            if (!Number.isInteger(n) || n < 0) return NextResponse.json({ error: "Bad version" }, { status: 400 });
            const value = await getRevision(key, n);
            if (value === null) return NextResponse.json({ error: "Not found" }, { status: 404 });
            return NextResponse.json({ value });
        }
        const [current, draft, revisions] = await Promise.all([
            getContentWithVersion(key),
            getDraft(key),
            listRevisions(key),
        ]);
        return NextResponse.json({
            value: current.value,
            version: current.version,
            draft: draft ? { value: draft.value, baseVersion: draft.base_version, updatedAt: draft.updated_at, updatedBy: draft.updated_by } : null,
            revisions,
        }, { headers: { "Cache-Control": "no-store" } });
    } catch (error) {
        return fail(error);
    }
}

/** POST { action: check | draft | discard-draft | publish | restore, ... } */
export async function POST(request: NextRequest, { params }: { params: Promise<{ key: string }> }) {
    const denied = await requireAdmin(request);
    if (denied) return denied;
    const { key } = await params;
    if (!isContentKey(key)) return NextResponse.json({ error: "Unknown item" }, { status: 404 });

    const len = Number(request.headers.get("content-length") ?? 0);
    if (len > 2_000_000) return NextResponse.json({ error: "Too large" }, { status: 413 });

    let body: unknown;
    try {
        body = await request.json();
    } catch {
        return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
    }
    const parsed = actionSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    const input = parsed.data;

    try {
        const actor = await getAdminActor();
        switch (input.action) {
            case "check":
                return NextResponse.json({ check: checkContent(key, input.value) });
            case "draft":
                await saveDraft(key, input.value, input.baseVersion, actor);
                return NextResponse.json({ ok: true });
            case "discard-draft":
                await discardDraft(key);
                return NextResponse.json({ ok: true });
            case "publish": {
                const result = await publishContent({
                    key,
                    value: input.value,
                    baseVersion: input.baseVersion,
                    note: input.note,
                    actor,
                    renames: input.renames,
                });
                return NextResponse.json({ ok: true, ...result });
            }
            case "restore": {
                const version = await restoreContent(key, input.version, input.baseVersion, actor);
                return NextResponse.json({ ok: true, version });
            }
        }
    } catch (error) {
        return fail(error);
    }
}
