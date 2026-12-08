import { z } from "zod";
import { NextResponse } from "next/server";

/** A positive integer id from a route param or query, or null (never NaN). */
export function parseId(value: string | null | undefined): number | null {
    if (!value || !/^\d{1,10}$/.test(value)) return null;
    const n = Number(value);
    return n > 0 && n <= 2_147_483_647 ? n : null;
}

/** Prisma's "unique constraint failed" error. */
export function isUniqueViolation(error: unknown): boolean {
    return typeof error === "object" && error !== null && (error as { code?: string }).code === "P2002";
}

export function validationErrorResponse(errors: z.ZodIssue[] | string[]) {
    return NextResponse.json(
        { error: "Validation failed", details: errors },
        { status: 400 }
    );
}
