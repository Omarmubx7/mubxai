"use client";

import { useState, useEffect, memo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { CheckCircle, Circle, Lock, AlertCircle, Sparkles, ChevronDown, Target, Copy, Check } from "lucide-react";
import { Course } from "../../types";
import { useToast } from "./Toast";
import { matchPlanCode } from "@/lib/course-code";
import { useFeature } from "@/components/SiteDataProvider";

interface CourseCardProps {
    course: Course;
    isCompleted: boolean;
    isInProgress?: boolean;
    grade?: string;
    isLocked: boolean;
    hasPrereqWarning?: boolean;
    lockReason?: string;
    missingPrereqs?: string[];
    courseMap?: Record<string, string>;
    completedCredits?: number;
    onToggle: () => void;
    onOpenNotes?: () => void;
    isSandboxSelected?: boolean;
    isDimmed?: boolean;
}

/**
 * Prerequisite codes in the plan's own spelling ("106201" -> "00106201"), so
 * the chip's name lookup and its missing/met colour match the tracker.
 * 4-digit codes are the 2008 plans' format.
 */
function parsePrereqCodes(prereq: string, planCodes: { has(code: string): boolean }): string[] {
    const matches = prereq.matchAll(/\b\d{4,10}\b/g);
    return [...new Set([...matches].map((m) => matchPlanCode(m[0], planCodes) ?? m[0]))];
}

/** Framework accent colours — light mode */
const fw: Record<string, { badge: string; dot: string }> = {
    HTU: { badge: "text-[#c249a8] border-[#c249a8]/20 bg-[#c249a8]/5", dot: "bg-[#c249a8]" },
    HNC: { badge: "text-[#0da55a] border-[#0da55a]/20 bg-[#0da55a]/5", dot: "bg-[#0da55a]" },
    HND: { badge: "text-[#43aad7] border-[#43aad7]/20 bg-[#43aad7]/5", dot: "bg-[#43aad7]" },
};

/**
 * The credit-hour minimum in a prerequisite: ">= 90", "> 100 Cr. Hrs.",
 * "+ 80 Credit Hours", "Completion of 90 CHs". "up to 12 hrs" is not a minimum.
 */
function extractRequiredCH(prereq: string): number | null {
    const re = /(?:>=\s*(\d+))|(?:>\s*(\d+))|(\d+)\s*(?:CR\.?\s*HRS?\.?|HRS?\b|HOURS?|CHS?\b|CREDITS?)/gi;
    let m: RegExpExecArray | null;
    while ((m = re.exec(prereq)) !== null) {
        if (/UP\s+TO\s*$/i.test(prereq.slice(Math.max(0, m.index - 8), m.index))) continue;
        if (m[1]) return Number.parseInt(m[1], 10);
        if (m[2]) return Number.parseInt(m[2], 10) + 1;
        if (m[3]) return Number.parseInt(m[3], 10);
    }
    return null;
}

function StatusIcon({ isLocked, hasPrereqWarning, isCompleted, isInProgress, isSandboxSelected }: Readonly<{ isLocked: boolean; hasPrereqWarning?: boolean; isCompleted: boolean; isInProgress?: boolean; isSandboxSelected?: boolean }>) {
    if (isSandboxSelected) return <Target className="w-4 h-4" style={{ color: '#f39c14' }} />;
    if (isCompleted) return <CheckCircle className="w-4 h-4" style={{ color: '#0da55a' }} />;
    if (isInProgress) return <Circle className="w-4 h-4" style={{ fill: 'rgba(243,156,20,0.2)', color: '#f39c14' }} />;
    if (isLocked) return <Lock className="w-4 h-4 text-[#dde3ec]" />;
    if (hasPrereqWarning) return <AlertCircle className="w-4 h-4" style={{ color: '#f39c14', opacity: 0.7 }} />;
    return <Circle className="w-4 h-4 text-[#dde3ec]" />;
}

function PrerequisiteSection({
    isMobile,
    isExpanded,
    setIsExpanded,
    shouldShowPrereqs,
    prereqCodes,
    hasCHRule,
    hasOtherText,
    completedCredits,
    requiredCH,
    courseMap,
    missingPrereqs,
    fullPrereq
}: Readonly<{
    isMobile: boolean;
    isExpanded: boolean;
    setIsExpanded: (v: boolean) => void;
    shouldShowPrereqs: boolean;
    prereqCodes: string[];
    hasCHRule: boolean;
    hasOtherText: boolean;
    completedCredits: number;
    requiredCH: number | null;
    courseMap: Record<string, string>;
    missingPrereqs: string[];
    fullPrereq?: string;
}>) {
    if (!prereqCodes.length && !hasCHRule && !hasOtherText) return null;

    return (
        <div className="mt-4 pt-4 border-t border-[#dde3ec] relative z-10 transition-colors">
            {isMobile ? (
                <button
                    onClick={(e) => { e.stopPropagation(); setIsExpanded(!isExpanded); }}
                    className="w-full flex items-center justify-between text-xs text-[#5a6472] hover:text-[#222d32] transition-colors uppercase font-black tracking-[0.2em] mb-2"
                >
                    <span>Prerequisites ({prereqCodes.length + (hasCHRule ? 1 : 0) + (hasOtherText ? 1 : 0)})</span>
                    <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-300 ${isExpanded ? "rotate-180" : ""}`} />
                </button>
            ) : (
                <div className="flex items-center justify-between mb-3">
                    <p className="text-xs text-[#5a6472] uppercase tracking-[0.2em] font-black">Prerequisites</p>
                    {hasCHRule && <span className="text-xs font-bold text-[#92604c]">{completedCredits}/{requiredCH} CH</span>}
                </div>
            )}

            <AnimatePresence initial={false}>
                {shouldShowPrereqs && (
                    <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
                        className="space-y-3 overflow-hidden"
                    >
                        {isMobile && hasCHRule && requiredCH !== null && (
                            <div className="flex items-center justify-between mb-1.5 mt-2">
                                <span className="text-[11px] text-[#5a6472] font-bold tracking-widest uppercase">Credit Req</span>
                                <span className="text-[11px] font-bold text-[#222d32]">{completedCredits}/{requiredCH} CH</span>
                            </div>
                        )}

                        {hasCHRule && requiredCH !== null && (
                            <div className="h-1 bg-[#dde3ec] rounded-full overflow-hidden">
                                <motion.div
                                    className={`h-full rounded-full transition-all duration-1000 ${completedCredits >= requiredCH ? "" : ""}`}
                                    style={{ background: completedCredits >= requiredCH ? '#0da55a' : '#dc4835' }}
                                    initial={{ width: 0 }}
                                    animate={{ width: `${Math.min(100, (completedCredits / requiredCH) * 100)}%` }}
                                />
                            </div>
                        )}

                        <div className="flex flex-wrap gap-1.5 pt-1">
                            {prereqCodes.map((code) => {
                                const name = courseMap[code];
                                const isMissing = missingPrereqs.includes(code);
                                return (
                                    <button
                                        key={code}
                                        type="button"
                                        title={`${name ?? code} - Click for details`}
                                        className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-lg border transition-all cursor-pointer ${isMobile ? "w-full" : ""}
                                            ${isMissing
                                                ? "bg-[#dc4835]/8 border-[#dc4835]/25 text-[#dc4835]/80 hover:bg-[#dc4835]/15 hover:border-[#dc4835]/40"
                                                : "bg-[#0da55a]/8 border-[#0da55a]/25 text-[#0da55a]/80 hover:bg-[#0da55a]/15 hover:border-[#0da55a]/40"
                                            }`}
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            const btn = e.currentTarget;
                                            btn.classList.add('ring-2', isMissing ? 'ring-[#dc4835]/30' : 'ring-[#0da55a]/30');
                                            setTimeout(() => {
                                                btn.classList.remove('ring-2', isMissing ? 'ring-[#dc4835]/30' : 'ring-[#0da55a]/30');
                                            }, 300);
                                        }}
                                    >
                                        {isMissing
                                            ? <AlertCircle className="w-2.5 h-2.5 opacity-50 shrink-0" />
                                            : <CheckCircle className="w-2.5 h-2.5 opacity-50 shrink-0" />}
                                        <span className="truncate">{name ?? code}</span>
                                    </button>
                                );
                            })}
                            {hasOtherText && (
                                <span className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-lg border bg-[#f39c14]/8 border-[#f39c14]/25 text-[#f39c14]/80 ${isMobile ? "w-full" : ""}`}>
                                    <AlertCircle className="w-2.5 h-2.5 opacity-50 shrink-0" />
                                    <span className="truncate">{fullPrereq}</span>
                                </span>
                            )}
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}

function LockInfoPopover({ lockReason, missingPrereqs, courseMap, onClose }: Readonly<{ lockReason?: string; missingPrereqs: string[]; courseMap: Record<string, string>; onClose: () => void }>) {
    return (
        <motion.div
            initial={{ opacity: 0, scale: 0.95, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: -8 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="absolute top-12 right-0 z-50 bg-white border border-[#dde3ec] rounded-xl p-4 shadow-[0_8px_30px_rgba(34,45,50,0.12)]"
            style={{ minWidth: '280px', maxWidth: '340px' }}
            onClick={(e) => e.stopPropagation()}
        >
            <div className="flex items-start justify-between mb-3">
                <div className="flex items-center gap-2">
                    <Lock className="w-4 h-4" style={{ color: '#dc4835' }} />
                    <h4 className="text-sm font-bold text-[#222d32]">Course Locked</h4>
                </div>
                <button
                    onClick={onClose}
                    className="shrink-0 w-5 h-5 rounded-md bg-[#edf1f6] hover:bg-[#dde3ec] flex items-center justify-center transition-colors"
                    aria-label="Close"
                >
                    <span className="text-sm text-[#5a6472]">✕</span>
                </button>
            </div>

            {lockReason && (
                <p className="text-xs text-[#5a6472] mb-3 leading-relaxed">
                    {lockReason}
                </p>
            )}

            {missingPrereqs.length > 0 && (
                <div className="space-y-2">
                    <p className="text-xs font-semibold text-[#222d32] uppercase tracking-wider">Missing Prerequisites:</p>
                    <div className="flex flex-wrap gap-2">
                        {missingPrereqs.map((code) => {
                            const name = courseMap[code];
                            return (
                                <span
                                    key={code}
                                    className="inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-lg"
                                    style={{ background: 'rgba(220,72,53,0.08)', border: '1px solid rgba(220,72,53,0.25)', color: '#dc4835' }}
                                    title={name}
                                >
                                    <AlertCircle className="w-3 h-3" />
                                    {name ?? code}
                                </span>
                            );
                        })}
                    </div>
                </div>
            )}

            <div className="mt-3 pt-3 border-t border-[#dde3ec]">
                <p className="text-[11px] text-[#5a6472] italic">
                    Complete the missing prerequisites to unlock this course.
                </p>
            </div>
        </motion.div>
    );
}

function CourseCard({
    course,
    isCompleted,
    isInProgress,
    isLocked,
    hasPrereqWarning,
    lockReason,
    missingPrereqs = [],
    courseMap = {},
    completedCredits = 0,
    onToggle,
    onOpenNotes,
    isSandboxSelected = false,
    isDimmed = false,
}: Readonly<CourseCardProps>) {
    const notesOn = useFeature("notes");
    const prereqCodes = course.prereq ? parsePrereqCodes(course.prereq, new Set(Object.keys(courseMap))) : [];
    const requiredCH = course.prereq ? extractRequiredCH(course.prereq) : null;
    const hasCHRule = requiredCH !== null;
    const hasOtherText = !!course.prereq && prereqCodes.length === 0 && !hasCHRule;

    const [isExpanded, setIsExpanded] = useState(false);
    const [showLockInfo, setShowLockInfo] = useState(false);
    const [isMobile, setIsMobile] = useState(false);
    const { toast } = useToast();
    const [copiedField, setCopiedField] = useState<"name" | "code" | null>(null);

    const handleCopy = async (text: string, field: "name" | "code") => {
        try {
            await navigator.clipboard.writeText(text);
            setCopiedField(field);
            toast(field === "code" ? "Course code copied" : "Course name copied", "success");
            setTimeout(() => setCopiedField(null), 1500);
        } catch {
            toast("Failed to copy", "error");
        }
    };

    useEffect(() => {
        const checkMobile = () => setIsMobile(window.innerWidth < 768);
        checkMobile();
        window.addEventListener('resize', checkMobile);
        return () => window.removeEventListener('resize', checkMobile);
    }, []);

    // Force expand on desktop to match the layout requirements
    const shouldShowPrereqs = !isMobile || isExpanded;

    const accent = fw[course.framework] ?? { badge: "text-[#5a6472] border-[#dde3ec] bg-[#edf1f6]", dot: "bg-[#5a6472]" };

    let cardBg = "bg-white";
    let cardBorder = "border-[#dde3ec] hover:border-[#bec7d4] hover:shadow-[0_4px_12px_rgba(34,45,50,0.08)]";
    let cardOpacity = "";
    let cardShadow = "";
    if (isSandboxSelected) {
        cardBorder = "border-[#f39c14]/60";
        cardBg = "bg-[#f39c14]/12";
        cardShadow = "shadow-[inset_0_0_0_1px_rgba(243,156,20,0.12),0_2px_8px_rgba(243,156,20,0.12)]";
    } else if (isCompleted) {
        cardBorder = "border-[#0da55a]/50";
        cardBg = "bg-[#0da55a]/15";
        cardShadow = "shadow-[inset_0_0_0_1px_rgba(13,165,90,0.1)]";
    } else if (isInProgress) {
        cardBorder = "border-[#f39c14]/50 hover:border-[#f39c14]/70";
        cardBg = "bg-[#f39c14]/15";
        cardShadow = "shadow-[inset_0_0_0_1px_rgba(243,156,20,0.1)]";
    } else if (isDimmed) {
        cardOpacity = "opacity-40";
        cardBorder = "border-[#dde3ec]";
    } else if (isLocked) {
        cardOpacity = "opacity-40";
        cardBorder = "border-[#dde3ec]";
    } else if (hasPrereqWarning) {
        cardBorder = "border-[#f39c14]/40 hover:border-[#f39c14]/60";
        cardBg = "bg-[#f39c14]/10";
        cardShadow = "shadow-[inset_0_0_0_1px_rgba(243,156,20,0.08)]";
    }

    return (
        <motion.div
            data-testid="course-card"
            whileHover={isLocked || isDimmed ? {} : { y: -4, scale: 1.015, transition: { duration: 0.3, ease: [0.16, 1, 0.3, 1] } }}
            whileTap={isLocked || isDimmed ? {} : { scale: 0.98 }}
            className={`
                relative p-3 sm:p-5 rounded-xl border-2 transition-all duration-300 select-none overflow-hidden group/card
                ${isLocked || isDimmed ? "cursor-not-allowed" : "cursor-pointer"}
                ${cardBorder} ${cardBg} ${cardOpacity} ${cardShadow}
            `}
            onClick={() => {
                if (isLocked || isDimmed) return;
                onToggle();
            }}
            title={lockReason}
        >
            {/* Bold top-edge accent bar — hidden on mobile */}
            <div className={`absolute top-0 left-0 right-0 h-1 transition-opacity duration-500 pointer-events-none rounded-t-xl hidden sm:block`}
                style={{ background: isSandboxSelected ? '#f39c14' : isCompleted ? '#0da55a' : isInProgress ? '#f39c14' : '#dc4835', opacity: (isSandboxSelected || isCompleted || isInProgress) ? 1 : 0 }}
            />

            {/* Top Row — compact on mobile */}
            <div className="flex justify-between items-center mb-2 sm:mb-4 relative z-10">
                <div className="relative">
                    <button
                        data-testid="status-icon"
                        onClick={(e) => {
                            e.stopPropagation();
                            if (isLocked || hasPrereqWarning) {
                                setShowLockInfo(!showLockInfo);
                            } else {
                                setIsExpanded(!isExpanded);
                            }
                        }}
                        title={isLocked ? "Course Requirements" : "Course Prerequisites & Status"}
                        className="relative flex items-center justify-center w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-[#edf1f6] border border-[#dde3ec] group-hover/card:bg-[#dde3ec] transition-colors cursor-help"
                    >
                        <StatusIcon isLocked={isLocked} hasPrereqWarning={hasPrereqWarning} isCompleted={isCompleted} isInProgress={isInProgress} isSandboxSelected={isSandboxSelected} />
                    </button>
                    <AnimatePresence>
                        {showLockInfo && (isLocked || hasPrereqWarning) && (
                            <LockInfoPopover
                                lockReason={lockReason}
                                missingPrereqs={missingPrereqs}
                                courseMap={courseMap}
                                onClose={() => setShowLockInfo(false)}
                            />
                        )}
                    </AnimatePresence>
                </div>
                {/* Framework badge — inline on mobile, pill on desktop */}
                <span className={`hidden sm:inline-flex items-center gap-2 text-[11px] font-black px-2.5 py-1 rounded-full border tracking-[0.15em] uppercase transition-colors ${accent.badge}`}>
                    <span className={`w-1 h-1 rounded-full animate-pulse ${accent.dot}`} />
                    {course.framework}
                </span>
            </div>

            {/* Course Name */}
            <div className="flex items-center gap-1.5 relative z-10 mb-1 sm:mb-2">
                <h3 data-testid="course-name" className={`font-bold text-sm sm:text-base leading-tight tracking-tight transition-colors text-[#222d32] group-hover/card:text-[#0d1117]`}>
                    {course.name}
                </h3>
                <button
                    type="button"
                    title="Copy course name"
                    aria-label="Copy course name"
                    onClick={(e) => { e.stopPropagation(); handleCopy(course.name, "name"); }}
                    className="inline-flex items-center justify-center w-6 h-6 shrink-0 rounded-md bg-[#edf1f6] border border-[#dde3ec] hover:border-[#dc4835] hover:bg-[#dc4835]/5 transition-all cursor-pointer"
                >
                    {copiedField === "name"
                        ? <Check className="w-3 h-3 text-[#0da55a]" />
                        : <Copy className="w-3 h-3 text-[#5a6472]" />}
                </button>
            </div>

            {/* Code + Framework (mobile inline) + Credits + Notes */}
            <div className="flex flex-wrap items-center justify-between gap-y-2 gap-x-2 mt-1.5 sm:mt-5 relative z-10">
                <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                    <div className="flex items-center gap-1.5">
                        <span data-testid="course-code" className="text-xs text-[#92604c] font-mono font-bold tracking-[0.2em] mt-0.5">{course.code}</span>
                        <button
                            type="button"
                            title="Copy course code"
                            aria-label="Copy course code"
                            onClick={(e) => { e.stopPropagation(); handleCopy(course.code, "code"); }}
                            className="inline-flex items-center justify-center w-6 h-6 mt-0.5 rounded-md bg-[#edf1f6] border border-[#dde3ec] hover:border-[#dc4835] hover:bg-[#dc4835]/5 transition-all cursor-pointer shrink-0"
                        >
                            {copiedField === "code"
                                ? <Check className="w-3 h-3 text-[#0da55a]" />
                                : <Copy className="w-3 h-3 text-[#5a6472]" />}
                        </button>
                    </div>
                    <span className={`sm:hidden inline-flex items-center gap-1 text-[10px] font-black px-1.5 py-0.5 rounded-full border tracking-wider uppercase ${accent.badge}`}>
                        {course.framework}
                    </span>
                    {notesOn && onOpenNotes && <button
                        onClick={(e) => { e.stopPropagation(); onOpenNotes?.(); }}
                        className="hidden sm:flex items-center gap-1.5 py-1 px-3 rounded-lg bg-[#edf1f6] border border-[#dde3ec] hover:border-[#dc4835] hover:bg-[#dc4835]/5 transition-all group/notes min-h-8"
                        title="Course Notes"
                    >
                        <Sparkles className="w-3.5 h-3.5 text-[#5a6472] group-hover/notes:text-[#dc4835] transition-colors" />
                        <span className="text-xs font-bold text-[#5a6472] group-hover/notes:text-[#dc4835] transition-colors">Notes</span>
                    </button>}
                </div>

                <span className={`text-xs font-black tracking-widest px-3 py-1.5 rounded-lg border-2 transition-all duration-300
                    ${isSandboxSelected
                        ? "bg-[#f39c14]/20 border-[#f39c14]/40 text-[#d97706]"
                        : isCompleted
                        ? "bg-[#0da55a]/20 border-[#0da55a]/40 text-[#0da55a]"
                        : isInProgress
                        ? "bg-[#f39c14]/15 border-[#f39c14]/35 text-[#d97706]"
                        : "bg-[#edf1f6] border-[#dde3ec] text-[#5a6472] group-hover/card:border-[#bec7d4]"
                    }`}>
                    {course.ch} CH
                </span>
            </div>

            <PrerequisiteSection
                isMobile={isMobile} isExpanded={isExpanded} setIsExpanded={setIsExpanded}
                shouldShowPrereqs={shouldShowPrereqs} prereqCodes={prereqCodes}
                hasCHRule={hasCHRule} hasOtherText={hasOtherText} completedCredits={completedCredits}
                requiredCH={requiredCH} courseMap={courseMap} missingPrereqs={missingPrereqs}
                fullPrereq={course.prereq}
            />

            {/* No prerequisites — hidden on mobile */}
            {!course.prereq && (
                <div className="hidden sm:block mt-3 pt-3 border-t border-[#dde3ec] relative z-10 transition-colors">
                    <span className="text-xs text-[#92604c] italic">No prerequisites</span>
                </div>
            )}
        </motion.div>
    );
}

// Memoize to prevent unnecessary re-renders when parent component updates
// This is critical for performance when marking many courses
const CourseCardMemoized = memo(CourseCard, (prevProps, nextProps) => {
    // Custom comparison: only re-render if these props change
    return (
        prevProps.course.code === nextProps.course.code &&
        prevProps.isCompleted === nextProps.isCompleted &&
        prevProps.isInProgress === nextProps.isInProgress &&
        prevProps.grade === nextProps.grade &&
        prevProps.isLocked === nextProps.isLocked &&
        prevProps.hasPrereqWarning === nextProps.hasPrereqWarning &&
        prevProps.lockReason === nextProps.lockReason &&
        JSON.stringify(prevProps.missingPrereqs) === JSON.stringify(nextProps.missingPrereqs) &&
        prevProps.completedCredits === nextProps.completedCredits &&
        prevProps.onToggle === nextProps.onToggle &&
        prevProps.isSandboxSelected === nextProps.isSandboxSelected &&
        prevProps.isDimmed === nextProps.isDimmed
    );
});

export default CourseCardMemoized;
