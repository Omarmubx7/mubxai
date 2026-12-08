/**
 * One place that decides whether two spellings of a course code are the same
 * course. The plans write the same course as "102111", "00102111" or
 * "0000102111"; the tracker, the course map and the course cards must agree.
 */

export function normalizeCourseCode(code: string): string {
    return code.trim().toUpperCase();
}

/**
 * The plan's spelling of `code`, or null when the plan has no such course.
 * A code that isn't in the plan as written is also tried zero-padded to the
 * plan's length (default 8) and without its leading zeros.
 */
export function matchPlanCode(
    code: string,
    planCodes: { has(code: string): boolean },
    targetLength?: number
): string | null {
    const c = normalizeCourseCode(code);
    if (planCodes.has(c)) return c;
    if (!/^\d+$/.test(c)) return null;

    const candidates: string[] = [];
    if (targetLength && c.length < targetLength) candidates.push(c.padStart(targetLength, "0"));
    if (c.length < 8) candidates.push(c.padStart(8, "0"));
    const bare = c.replace(/^0+/, "");
    if (bare && bare !== c) {
        candidates.push(bare);
        if (targetLength && bare.length < targetLength) candidates.push(bare.padStart(targetLength, "0"));
        if (bare.length < 8) candidates.push(bare.padStart(8, "0"));
    }
    for (const candidate of candidates) {
        if (planCodes.has(candidate)) return candidate;
    }
    return null;
}
