import { Course, PrerequisiteLogicRules } from '@/types';
import { matchPlanCode as matchCode } from '@/lib/course-code';

interface PrereqResult {
    isLocked: boolean;
    missing: string[];
    lockReason?: string;
}

/**
 * Check prerequisites for a course.
 * @param course            The course to check
 * @param completedCourses  Set of course codes the student has ticked
 * @param completedCredits  Total CH completed (for hour-based rules)
 * @param allCourseCodes    Set of all codes in the curriculum — anything NOT in here is treated as already satisfied
 */
function checkDepartmentApproval(prereqStr: string): PrereqResult | null {
    if (prereqStr.includes('APPROVAL')) {
        return { isLocked: true, missing: [], lockReason: 'Requires Department Approval' };
    }
    return null;
}

/** ">= N", "> N" or "N HRS / HOURS / CH / CREDITS / CR. HRS." (fresh RegExp: it is global). */
const CREDIT_HOURS_PATTERN = () =>
    /(?:>=\s*(\d+))|(?:>\s*(\d+))|(\d+)\s*(?:CR\.?\s*HRS?\.?|HRS?\b|HOURS?|CHS?\b|CREDITS?)/ig;

function checkCreditHours(prereqStr: string, completedCredits: number): PrereqResult | null {
    // Matches "90 credit hours", "30 CH", "60 credits completed", ">= 45",
    // "> 100 Cr. Hrs." (strictly more). "up to 12 hrs" is an allowance, not a
    // minimum, so it is skipped.
    const regex = CREDIT_HOURS_PATTERN();
    let match;
    let required = 0;
    while ((match = regex.exec(prereqStr)) !== null) {
        const before = prereqStr.slice(Math.max(0, match.index - 8), match.index);
        if (/UP\s+TO\s*$/i.test(before)) continue;
        if (match[1]) { required = Number.parseInt(match[1], 10); break; }
        if (match[2]) { required = Number.parseInt(match[2], 10) + 1; break; }
        if (match[3]) { required = Number.parseInt(match[3], 10); break; }
    }
    if (required > 0 && completedCredits < required) {
        return {
            isLocked: true,
            missing: [],
            lockReason: `Requires ${required} CH completed (you have ${completedCredits} CH)`,
        };
    }
    return null;
}

function checkPlacement(prereqStr: string, completed: Map<string, string> | Set<string>): PrereqResult | null {
    // If it contains PLACEMENT but NOT as a standalone logic code handled by evaluateLogic
    // (Actually, better to let evaluateLogic handle it if it matches code_regex)
    // But we keep this for backwards compatibility with complex strings.
    if ((prereqStr.includes('PLACEMENT') || prereqStr.includes('PASSED TEST')) && !prereqStr.includes(' OR ') && !prereqStr.includes(' AND ')) {
        if (completed.has('HTU_PLACEMENT') || completed.has('PLACEMENT')) {
            return { isLocked: false, missing: [] };
        }
        return { isLocked: true, missing: ['HTU_PLACEMENT'], lockReason: 'Requires HTU Placement Test' };
    }
    return null;
}

/**
 * Improved prerequisite parser that handles basic logical groups.
 */
interface LogicResult {
    isLocked: boolean;
    missing: string[];
    /** The requirement names a course outside this plan, so it can't be checked. */
    external?: boolean;
}

function evaluateLogic(
    str: string,
    completed: Set<string> | Map<string, string>,
    rules: PrerequisiteLogicRules,
    allCodes: Set<string>
): LogicResult {
    const s = str.trim();
    if (!s) return { isLocked: false, missing: [] };

    // 0. Handle NOT
    if (s.startsWith('NOT ')) {
        const sub = s.substring(4).trim();
        const res = evaluateLogic(sub, completed, rules, allCodes);
        // If the sub-expression is UNLOCKED (satisfied), NOT makes it LOCKED.
        return { isLocked: !res.isLocked, missing: [] };
    }

    // 1. Handle "OR" first (lowest precedence)
    if (s.includes(' OR ')) {
        const parts = s.split(/\s+OR\s+/i);
        const codeRegex = new RegExp(rules.code_regex);
        // A branch with no course code ("Placement test", "(up to 12 hrs
        // Concurrent)") can't be checked, so it counts as external: it must not
        // unlock an OR that also offers an in-plan course.
        const results = parts.map(p => codeRegex.test(p)
            ? evaluateLogic(p, completed, rules, allCodes)
            : { isLocked: false, missing: [], external: true });
        
        // Unlocked when a branch is actually met. An external (not-in-plan)
        // alternative only counts when no in-plan alternative exists;
        // otherwise "A OR external-B" would never lock at all.
        if (results.some(r => !r.isLocked && !r.external)) {
            return { isLocked: false, missing: [] };
        }
        if (results.every(r => r.external)) {
            return { isLocked: false, missing: [], external: true };
        }
        // Still locked: list every in-plan option (student can pick any)
        return { isLocked: true, missing: results.filter(r => !r.external).flatMap(r => r.missing) };
    }

    // 2. Handle "AND" (higher precedence). A comma list ("A, B") means all
    // of them, as the course map reads it.
    if (s.includes(' AND ') || s.includes(' & ') || s.includes(',')) {
        const parts = s.split(/\s+(?:AND|&)\s+|\s*,\s*/i);
        const results = parts.map(p => evaluateLogic(p, completed, rules, allCodes));
        
        const locked = results.filter(r => r.isLocked);
        const missing = locked.flatMap(r => r.missing);
        return { isLocked: locked.length > 0, missing };
    }

    // 3. Leaf node: extract code
    const code = extractCode(s, rules);
    if (code) {
        // If it's a special code like HTU_PLACEMENT
        if (code === 'HTU_PLACEMENT') {
            if (completed.has(code)) return { isLocked: false, missing: [] };
            return { isLocked: true, missing: [code] };
        }
        // If it's a real course code in our curriculum (allowing for the
        // same code written with or without its leading zeros)
        const planCode = matchCode(code, allCodes, rules.stripping?.target_length);
        if (planCode) {
            if (completed.has(planCode) || completed.has(code)) return { isLocked: false, missing: [] };
            return { isLocked: true, missing: [planCode] };
        }
        // If not in curriculum, treat as external/satisfied (don't lock)
        return { isLocked: false, missing: [], external: true };
    }

    return { isLocked: false, missing: [] };
}

export function checkPrerequisites(
    course: Course,
    completedCourses: Map<string, string> | Set<string>,
    completedCredits: number = 0,
    allCourseCodes: Set<string> = new Set(),
    logicRules?: PrerequisiteLogicRules
): PrereqResult {
    const rules: PrerequisiteLogicRules = logicRules || {
        code_regex: String.raw`\b\d{4,10}\b`,
        separators: { and: ["AND", "&"], or: ["OR"] }
    };

    if (!course.prereq || course.prereq.trim() === '') {
        return { isLocked: false, missing: [] };
    }

    const prereqStr = course.prereq.toUpperCase().trim();

    // const approvalResult = checkDepartmentApproval(prereqStr);
    // if (approvalResult) return approvalResult;

    // A credit-hour rule locks on its own, but the course list is still
    // evaluated so the card can show which prerequisite courses are missing.
    const hoursResult = checkCreditHours(prereqStr, completedCredits);

    const placementResult = checkPlacement(prereqStr, completedCourses);
    if (placementResult && placementResult.isLocked) return placementResult;

    // Clean credit hour rules from string to focus on course codes
    const hourPattern = /(?:>=?\s*\d+)|(?:\d+\s*(?:CR\.?\s*HRS?\.?|HRS?\b|HOURS?|CHS?\b|CREDITS?))/gi;
    const includePattern = /(?:\d+\s*INCLUDING[^)]*)/gi;
    const logicOnlyStr = prereqStr.replaceAll(hourPattern, '').replaceAll(includePattern, '').trim();

    const codeRegex = new RegExp(rules.code_regex);
    if (!codeRegex.exec(logicOnlyStr)) {
        // No course codes: only the credit-hour rule (if any) applies.
        return hoursResult ?? { isLocked: false, missing: [] };
    }

    // CRITICAL: Ensure allCourseCodes is not empty if we want strict checking
    if (allCourseCodes.size === 0) {
        console.warn("[Advisor] allCourseCodes is empty, prerequisite check may be unreliable.");
    }

    const result = evaluateLogic(logicOnlyStr, completedCourses, rules, allCourseCodes);
    if (hoursResult) return { ...hoursResult, missing: result.missing };
    return { isLocked: result.isLocked, missing: result.missing };
}

function extractCode(str: string, rules: PrerequisiteLogicRules): string | null {
    const regexStr = rules.code_regex;
    const match = new RegExp(regexStr).exec(str);
    if (match) {
        const code = match[0];
        const { leading_zeros_if_length } = rules.stripping || {};

        if (leading_zeros_if_length && code.length === leading_zeros_if_length && code.startsWith('00')) {
            const stripped = code.substring(2);
            return stripped;
        }
        return code;
    }
    return null;
}
