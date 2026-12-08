import { NextResponse } from "next/server";
import { getSession } from "@/lib/session-server";
import { allCatalogCourses } from "@/lib/course-catalog";

/** Course autocomplete: every course in the legacy AND 2008 plans. */
export async function GET() {
    const session = await getSession();
    if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    try {
        return NextResponse.json(await allCatalogCourses());
    } catch (error: unknown) {
        console.error("Failed to load courses for autocomplete:", error);
        return NextResponse.json({ error: "Failed to load courses" }, { status: 500 });
    }
}
