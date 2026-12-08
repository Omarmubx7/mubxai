import { NextResponse } from "next/server";
import { getContentWithVersion } from "@/lib/content-server";
import { isContentKey, PUBLIC_CONTENT_KEYS } from "@/lib/content-keys";

export const dynamic = "force-dynamic";

/**
 * Public, read-only: the published version of a site content item (same JSON
 * shape as the old /data/*.json files). Only allow-listed items.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ key: string }> }) {
    const { key } = await params;
    if (!isContentKey(key) || !PUBLIC_CONTENT_KEYS.includes(key)) {
        return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    const { value, version } = await getContentWithVersion(key);
    return NextResponse.json(value, {
        headers: {
            "Cache-Control": "public, max-age=15, s-maxage=15, stale-while-revalidate=60",
            "X-Content-Version": String(version),
        },
    });
}
