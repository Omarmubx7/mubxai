"use client";

import { memo } from "react";
import { Handle, Position, useStore, type NodeProps } from "@xyflow/react";
import { Check, CircleAlert, Lock } from "lucide-react";
import type {
    ChainCardFlowNode,
    CourseFlowNode,
    GateFlowNode,
    MapStatus,
    YearFlowNode,
} from "@/lib/course-tree/flow-layout";
import {
    COMPACT_METRICS,
    DESKTOP_METRICS,
    GATE_BOX,
    OVERVIEW_METRICS,
    statusWord,
} from "@/lib/course-tree/flow-layout";
import { FrameworkBadge, NodeStatusIcon } from "./visuals";

// Category accent on the card's left edge.
const CATEGORY_ACCENT: Record<string, string> = {
    "University Requirements": "border-l-[#7c3aed]",
    "University Elective": "border-l-[#059669]",
    "College Requirements": "border-l-[#2563eb]",
    "Apprenticeship": "border-l-[#0d9488]",
    "Department Requirements": "border-l-[#d97706]",
    "Department Elective": "border-l-[#db2777]",
};

const STATUS_PILL: Record<MapStatus, string> = {
    done: "bg-[#0da55a]/12 text-[#0b7f46]",
    "in-progress": "bg-[#f39c14]/15 text-[#a3620a]",
    planned: "bg-[#f39c14]/15 text-[#a3620a]",
    available: "bg-[#2563eb]/10 text-[#1d4ed8]",
    locked: "bg-[#e2e8f0] text-[#5a6472]",
};

const STATUS_CARD: Record<MapStatus, string> = {
    done: "bg-[#f0faf4] border-[#0da55a]/35",
    "in-progress": "bg-[#fff8ec] border-[#f39c14]/40",
    planned: "bg-[#fff8ec] border-[#f39c14]/55",
    available: "bg-white border-[#c9d3e0]",
    locked: "bg-[#f4f6f9] border-[#dde3ec]",
};

// Invisible connection points: edges need them, people don't.
const HANDLE_CLASS = "!h-1 !w-1 !min-h-0 !min-w-0 !border-0 !bg-transparent";

export const FlowCourseNode = memo(function FlowCourseNode({
    data,
}: Readonly<NodeProps<CourseFlowNode>>) {
    const {
        course,
        code,
        category,
        state,
        status,
        direction,
        compact,
        isFocused,
        isPrereq,
        isUnlock,
        isDimmed,
        isMatch,
        externalCount,
        gateCount,
    } = data;

    const isTB = direction === "TB";
    const metrics = compact ? COMPACT_METRICS : DESKTOP_METRICS;
    let ring = "";
    if (isFocused) ring = "ring-[3px] ring-[#dc4835] shadow-lg";
    else if (isPrereq) ring = "ring-2 ring-[#2563eb] shadow-md";
    else if (isUnlock) ring = "ring-2 ring-[#059669] shadow-md";
    else if (isMatch) ring = "ring-2 ring-[#f39c14] shadow-md";

    const extraRequirements = externalCount + gateCount;

    return (
        <div
            data-testid="map-node"
            data-code={code}
            data-status={status}
            title={state.lockReason ?? `${course.name} (${code})`}
            className={`relative flex flex-col justify-between rounded-xl border border-l-4 px-2.5 py-2 transition-[opacity,box-shadow] duration-150 cursor-pointer hover:shadow-md ${
                CATEGORY_ACCENT[category] ?? "border-l-[#5a6472]"
            } ${STATUS_CARD[status]} ${ring} ${isDimmed ? "opacity-25" : ""}`}
            style={{ width: metrics.nodeWidth, height: metrics.nodeHeight }}
        >
            <Handle
                type="target"
                position={isTB ? Position.Top : Position.Left}
                isConnectable={false}
                className={HANDLE_CLASS}
            />

            <div className="flex items-center justify-between gap-1.5">
                <span className="flex min-w-0 items-center gap-1">
                    <NodeStatusIcon state={state} className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate font-mono text-[10px] font-black tracking-wide text-[#92604c]">
                        {code}
                    </span>
                </span>
                <span
                    className={`shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wide ${STATUS_PILL[status]}`}
                >
                    {statusWord(status)}
                </span>
            </div>

            <p
                data-testid="map-node-name"
                className={`line-clamp-2 font-bold leading-tight ${
                    status === "locked" ? "text-[#4a5563]" : "text-[#222d32]"
                } ${compact ? "text-[11.5px]" : "text-[12.5px]"}`}
            >
                {course.name}
            </p>

            <div className="flex items-center gap-1.5 text-[10px] font-bold text-[#5a6472]">
                <span>{course.ch} CH</span>
                {!compact && <FrameworkBadge framework={course.framework} />}
                {extraRequirements > 0 && (
                    <span
                        className="ml-auto flex items-center gap-0.5 text-[#a3620a]"
                        title="Has requirements outside this map (see details)"
                    >
                        <CircleAlert className="h-3 w-3" aria-hidden />
                        +{extraRequirements}
                    </span>
                )}
            </div>

            <Handle
                type="source"
                position={isTB ? Position.Bottom : Position.Right}
                isConnectable={false}
                className={HANDLE_CLASS}
            />
        </div>
    );
});

export const YearHeaderNode = memo(function YearHeaderNode({
    data,
}: Readonly<NodeProps<YearFlowNode>>) {
    const percent = data.totalCH > 0 ? Math.round((data.completedCH / data.totalCH) * 100) : 0;
    return (
        <div
            data-testid="map-year-header"
            className="pointer-events-none flex flex-col justify-center gap-1.5 rounded-xl border border-[#dde3ec] bg-white/90 px-3 py-2 shadow-sm"
            style={{ width: data.width, height: data.compact ? 46 : 56 }}
        >
            <div className="flex items-baseline justify-between gap-2">
                <span className="shrink-0 text-sm font-black text-[#222d32]">{data.label}</span>
                <span className="truncate text-[10px] font-bold text-[#5a6472]">
                    {data.completed}/{data.total} courses · {data.completedCH}/{data.totalCH} CH
                </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-[#edf1f6]">
                <div className="h-full rounded-full bg-[#0da55a]" style={{ width: `${percent}%` }} />
            </div>
        </div>
    );
});

/** Year colours used by the overview (as on HTU's printed prerequisite maps). */
export const YEAR_COLORS: Record<number, { ring: string; text: string; label: string }> = {
    1: { ring: "border-[#2f9fe8]", text: "text-[#1d6fb8]", label: "Year 1" },
    2: { ring: "border-[#35c64a]", text: "text-[#178a43]", label: "Year 2" },
    3: { ring: "border-[#c24ddb]", text: "text-[#8d32ab]", label: "Year 3" },
    4: { ring: "border-[#f2762a]", text: "text-[#c2571a]", label: "Year 4" },
    5: { ring: "border-[#64748b]", text: "text-[#475569]", label: "Year 5" },
};

export const YEAR_SWATCH: Record<number, string> = {
    1: "bg-[#2f9fe8]",
    2: "bg-[#35c64a]",
    3: "bg-[#c24ddb]",
    4: "bg-[#f2762a]",
    5: "bg-[#64748b]",
};

/** Year accent on the left edge of an overview card. */
const YEAR_EDGE: Record<number, string> = {
    1: "border-l-[#2f9fe8]",
    2: "border-l-[#35c64a]",
    3: "border-l-[#c24ddb]",
    4: "border-l-[#f2762a]",
    5: "border-l-[#64748b]",
};

/** Bracketed asides ("(AI)", "(RPA)") are dropped so the name itself fits. */
export function cardCourseName(name: string): string {
    return name.replace(/\s*\([^)]*\)/g, "").replace(/\s{2,}/g, " ").trim() || name;
}

const zoomedInSelector = (state: { transform: [number, number, number] }) => state.transform[2] >= 0.9;

/**
 * Overview card: the app's own card look, sized so the whole plan reads
 * without zooming. Zooming in adds the course code and credit hours.
 */
export const ChainCardNode = memo(function ChainCardNode({
    data,
}: Readonly<NodeProps<ChainCardFlowNode>>) {
    const zoomedIn = useStore(zoomedInSelector);
    const { course, code, level, status, isFocused, isPrereq, isUnlock, isDimmed, isMatch } = data;
    const { nodeWidth, nodeHeight } = OVERVIEW_METRICS;

    let ring = "";
    if (isFocused) ring = "ring-[5px] ring-[#dc4835] shadow-lg";
    else if (isPrereq) ring = "ring-4 ring-[#2563eb] shadow-md";
    else if (isUnlock) ring = "ring-4 ring-[#059669] shadow-md";
    else if (isMatch) ring = "ring-4 ring-[#f39c14] shadow-md";

    return (
        <div
            data-testid="map-node"
            data-code={code}
            data-status={status}
            title={`${course.name} (${code}) · ${statusWord(status)}`}
            className={`relative flex cursor-pointer flex-col justify-center rounded-xl border-2 border-l-[10px] px-2.5 transition-[opacity,box-shadow] duration-150 hover:shadow-md ${
                YEAR_EDGE[level] ?? YEAR_EDGE[5]
            } ${STATUS_CARD[status]} ${ring} ${isDimmed ? "opacity-20" : ""}`}
            style={{ width: nodeWidth, height: nodeHeight }}
        >
            <Handle type="target" position={Position.Top} isConnectable={false} className={HANDLE_CLASS} />

            <p
                data-testid="map-node-name"
                className={`${zoomedIn ? "line-clamp-2" : "line-clamp-2"} pr-5 text-[21px] font-extrabold leading-[1.08] ${
                    status === "locked" ? "text-[#4a5563]" : "text-[#222d32]"
                }`}
            >
                {cardCourseName(course.name)}
            </p>
            {zoomedIn && (
                <span className="mt-1 truncate font-mono text-[12px] font-black text-[#92604c]">
                    {code} · {course.ch} CH
                </span>
            )}

            {status !== "available" && (
                <span
                    aria-hidden
                    className={`absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full ${
                        status === "done"
                            ? "bg-[#0da55a] text-white"
                            : status === "locked"
                                ? "bg-[#c5cdd8] text-[#3c4654]"
                                : "bg-[#f39c14] text-white"
                    }`}
                >
                    {status === "done" ? (
                        <Check className="h-4 w-4" strokeWidth={3} />
                    ) : status === "locked" ? (
                        <Lock className="h-3.5 w-3.5" strokeWidth={2.5} />
                    ) : (
                        <span className="h-2 w-2 rounded-full bg-white" />
                    )}
                </span>
            )}

            <Handle type="source" position={Position.Bottom} isConnectable={false} className={HANDLE_CLASS} />
        </div>
    );
});

/** A credit-hour rule ("at least 90 credit hours") pointing at the courses it gates. */
export const GateRuleNode = memo(function GateRuleNode({ data }: Readonly<NodeProps<GateFlowNode>>) {
    return (
        <div
            data-testid="map-gate"
            className={`pointer-events-none flex flex-col justify-center rounded-xl border-2 border-dashed border-[#5a6472] bg-[#eef1f5] px-2.5 transition-opacity duration-150 ${
                data.isPrereq ? "ring-4 ring-[#2563eb]" : ""
            } ${data.isDimmed ? "opacity-20" : ""}`}
            style={{ width: GATE_BOX.width, height: GATE_BOX.height }}
        >
            <Handle type="target" position={Position.Top} isConnectable={false} className={HANDLE_CLASS} />
            <span className="text-[15px] font-black uppercase tracking-wide text-[#5a6472]">Rule</span>
            <span className="text-[20px] font-extrabold leading-[1.08] text-[#222d32]">
                {data.requiredCH}+ credit hours
            </span>
            <Handle type="source" position={Position.Bottom} isConnectable={false} className={HANDLE_CLASS} />
        </div>
    );
});
