import { NextResponse, type NextRequest } from "next/server";
import { clearSessionOnResponse } from "@/lib/session-server";
import { safeRelativePath } from "@/lib/safe-redirect";

export const dynamic = "force-dynamic";

function isSecure(req: NextRequest): boolean {
    const proto = req.headers.get("x-forwarded-proto") ?? new URL(req.url).protocol;
    return proto.replace(":", "") === "https";
}

async function signOut(req: NextRequest) {
    const { origin, searchParams } = new URL(req.url);
    const callbackUrl = searchParams.get("callbackUrl");
    const wantsJson =
        req.method === "POST" &&
        (req.headers.get("accept") ?? "").includes("application/json");

    const response = wantsJson
        ? NextResponse.json({ ok: true })
        : NextResponse.redirect(
            new URL(safeRelativePath(callbackUrl), origin)
        );

    clearSessionOnResponse(response, isSecure(req));
    return response;
}

export async function POST(req: NextRequest) {
    return signOut(req);
}

// GET no longer signs out: any page could embed <img src="/api/auth/signout">
// and log people out. The app signs out with POST.
export async function GET() {
    return NextResponse.json({ error: "Use POST to sign out" }, { status: 405, headers: { Allow: "POST" } });
}
