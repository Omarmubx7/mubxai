import type { Node, Edge } from "@xyflow/react";
import { MarkerType } from "@xyflow/react";
import type { Course } from "@/types";
import type {
    CourseCategory,
    CourseGraph,
    CourseTreeNode,
    CourseVisualState,
    TreeFilters,
} from "./types";
import { CATEGORY_ORDER } from "./types";
import { getAncestors, getDescendants } from "./course-graph";

/** Plain status buckets the map colours, filters and announces. */
export type MapStatus = "done" | "in-progress" | "planned" | "available" | "locked";

/** Status filter chosen in the map toolbar. */
export type MapStatusFilter = "all" | "available" | "locked" | "done";

export interface CourseNodeData extends Record<string, unknown> {
    course: Course;
    code: string;
    level: number;
    category: CourseCategory;
    state: CourseVisualState;
    status: MapStatus;
    direction: "LR" | "TB";
    compact: boolean;
    isFocused: boolean;
    isPrereq: boolean;
    isUnlock: boolean;
    isDimmed: boolean;
    isMatch: boolean;
    /** Prerequisite codes that are not part of this plan's catalog. */
    externalCount: number;
    /** Non-course requirements such as a credit-hour minimum. */
    gateCount: number;
}

export interface YearHeaderData extends Record<string, unknown> {
    level: number;
    label: string;
    total: number;
    completed: number;
    totalCH: number;
    completedCH: number;
    width: number;
    compact: boolean;
}

export interface GateNodeData extends Record<string, unknown> {
    label: string;
    requiredCH: number;
    isDimmed: boolean;
    isPrereq: boolean;
}

export type CourseFlowNode = Node<CourseNodeData, "courseNode">;
export type ChainCardFlowNode = Node<CourseNodeData, "chainCard">;
export type YearFlowNode = Node<YearHeaderData, "yearHeader">;
export type GateFlowNode = Node<GateNodeData, "gateNode">;
export type MapFlowNode = CourseFlowNode | ChainCardFlowNode | YearFlowNode | GateFlowNode;

/** A credit-hour rule drawn as a box on the overview ("at least 90 credit hours"). */
export interface MapGate {
    id: string;
    label: string;
    requiredCH: number;
    targets: string[];
    x: number;
    y: number;
}

/** "columns": cards in study-year columns. "overview": poster-style chains of round nodes. */
export type MapVariant = "columns" | "overview";

const CATEGORY_RANK = new Map<CourseCategory, number>(
    CATEGORY_ORDER.map((category, index) => [category, index])
);

export function primaryCategory(node: CourseTreeNode): CourseCategory {
    let best: CourseCategory = node.categories[0] ?? "Department Requirements";
    let bestRank = CATEGORY_RANK.get(best) ?? CATEGORY_ORDER.length;
    for (const category of node.categories) {
        const rank = CATEGORY_RANK.get(category) ?? CATEGORY_ORDER.length;
        if (rank < bestRank) {
            best = category;
            bestRank = rank;
        }
    }
    return best;
}

function normalizeLevel(level: number | undefined): number {
    if (typeof level !== "number" || Number.isNaN(level)) return 1;
    return Math.min(5, Math.max(1, Math.round(level)));
}

export function matchesCourseQuery(node: CourseTreeNode, query: string): boolean {
    const needle = query.trim().toLowerCase();
    if (!needle) return true;
    return (
        node.course.name.toLowerCase().includes(needle) ||
        node.code.toLowerCase().includes(needle)
    );
}

export function mapStatus(state: CourseVisualState): MapStatus {
    if (state.isCompleted) return "done";
    if (state.isSandboxSelected) return "planned";
    if (state.isInProgress) return "in-progress";
    if (state.isLocked) return "locked";
    return "available";
}

export function matchesStatusFilter(status: MapStatus, filter: MapStatusFilter): boolean {
    if (filter === "all") return true;
    if (filter === "done") return status === "done";
    if (filter === "locked") return status === "locked";
    return status === "available" || status === "planned" || status === "in-progress";
}

/** Codes the map should draw for the given filters. */
export function visibleMapCodes(
    graph: CourseGraph,
    filters: TreeFilters,
    completedCodes: Set<string>
): Set<string> {
    const visible = new Set<string>();
    for (const code of graph.order) {
        const node = graph.nodes.get(code);
        if (!node) continue;
        if (!matchesCourseQuery(node, filters.query)) continue;
        if (!filters.showCompleted && completedCodes.has(code)) continue;
        visible.add(code);
    }
    return visible;
}

// ── Geometry ──────────────────────────────────────────────────────────────

export interface MapMetrics {
    nodeWidth: number;
    nodeHeight: number;
    rowGap: number;
    columnGap: number;
    yearGap: number;
    headerHeight: number;
    padding: number;
    maxRows: number;
}

export const DESKTOP_METRICS: MapMetrics = {
    nodeWidth: 212,
    nodeHeight: 92,
    rowGap: 14,
    columnGap: 48,
    yearGap: 96,
    headerHeight: 76,
    padding: 24,
    maxRows: 7,
};

export const COMPACT_METRICS: MapMetrics = {
    nodeWidth: 164,
    nodeHeight: 84,
    rowGap: 10,
    columnGap: 32,
    yearGap: 64,
    headerHeight: 66,
    padding: 16,
    maxRows: 5,
};

export interface MapYearColumn {
    level: number;
    x: number;
    width: number;
    /** Course columns inside the year, left to right, each listed top to bottom. */
    columns: string[][];
    codes: string[];
}

export interface CourseMapLayout {
    variant: MapVariant;
    positions: Map<string, { x: number; y: number }>;
    years: MapYearColumn[];
    /** Every course column on the canvas, left to right (for keyboard moves). */
    columns: string[][];
    columnByCode: Map<string, number>;
    metrics: MapMetrics;
    /** Credit-hour rule boxes (overview only). */
    gates: MapGate[];
    width: number;
    height: number;
}

/**
 * Deterministic year-column layout.
 *
 * Each study year is one group of columns, left to right. Inside a year,
 * courses step right by how many same-year prerequisites precede them, and
 * tall columns wrap so no column holds more than `maxRows` cards. Rows are
 * ordered by the position of each course's prerequisites and unlocks
 * (barycenter sweeps) to cut line crossings. Courses with no links at all sit
 * at the bottom of their column so the chains stay together at the top.
 */
export function layoutCourseMap(
    graph: CourseGraph,
    visible: Set<string>,
    metrics: MapMetrics = DESKTOP_METRICS
): CourseMapLayout {
    const byLevel = new Map<number, CourseTreeNode[]>();
    for (const code of graph.order) {
        if (!visible.has(code)) continue;
        const node = graph.nodes.get(code);
        if (!node) continue;
        const level = normalizeLevel(node.course.level);
        const list = byLevel.get(level) ?? [];
        list.push(node);
        byLevel.set(level, list);
    }
    const levels = [...byLevel.keys()].sort((a, b) => a - b);

    const levelOf = (code: string): number =>
        normalizeLevel(graph.nodes.get(code)?.course.level);
    const visiblePrereqs = (code: string): string[] =>
        (graph.nodes.get(code)?.prereqCodes ?? []).filter((p) => visible.has(p) && p !== code);
    const visibleDependents = (code: string): string[] =>
        (graph.nodes.get(code)?.dependents ?? []).filter((d) => visible.has(d) && d !== code);

    // Depth among prerequisites in the same year (0 = needs nothing from this year).
    const localDepth = new Map<string, number>();
    const depthOf = (code: string, trail: Set<string>): number => {
        const known = localDepth.get(code);
        if (known !== undefined) return known;
        if (trail.has(code)) return 0;
        trail.add(code);
        const level = levelOf(code);
        let depth = 0;
        for (const parent of visiblePrereqs(code)) {
            if (levelOf(parent) !== level) continue;
            depth = Math.max(depth, depthOf(parent, trail) + 1);
        }
        trail.delete(code);
        localDepth.set(code, depth);
        return depth;
    };

    const isLinked = (code: string): boolean =>
        visiblePrereqs(code).length > 0 || visibleDependents(code).length > 0;

    // Unwrapped columns: one per (year, local depth), in reading order.
    interface RawColumn { level: number; codes: string[] }
    const rawColumns: RawColumn[] = [];
    for (const level of levels) {
        const nodes = byLevel.get(level) ?? [];
        const groups = new Map<number, CourseTreeNode[]>();
        for (const node of nodes) {
            const depth = depthOf(node.code, new Set());
            const list = groups.get(depth) ?? [];
            list.push(node);
            groups.set(depth, list);
        }
        for (const depth of [...groups.keys()].sort((a, b) => a - b)) {
            const list = groups.get(depth) ?? [];
            list.sort((a, b) => {
                const catA = CATEGORY_RANK.get(primaryCategory(a)) ?? 99;
                const catB = CATEGORY_RANK.get(primaryCategory(b)) ?? 99;
                if (catA !== catB) return catA - catB;
                return a.order - b.order;
            });
            rawColumns.push({ level, codes: list.map((node) => node.code) });
        }
    }

    // Barycenter sweeps on normalised row positions (0..1) to reduce crossings.
    const rank = new Map<string, number>();
    const columnIndex = new Map<string, number>();
    const writeRanks = (column: RawColumn) => {
        const span = Math.max(1, column.codes.length - 1);
        column.codes.forEach((code, index) => rank.set(code, index / span));
    };
    rawColumns.forEach((column, index) => {
        column.codes.forEach((code) => columnIndex.set(code, index));
        writeRanks(column);
    });

    const reorder = (column: RawColumn, neighbours: (code: string) => string[]) => {
        const keyed = column.codes.map((code, index) => {
            const linked = isLinked(code);
            const others = neighbours(code).filter((other) => rank.has(other));
            const key = !linked
                ? Number.POSITIVE_INFINITY
                : others.length > 0
                    ? others.reduce((sum, other) => sum + (rank.get(other) ?? 0), 0) / others.length
                    : rank.get(code) ?? 0;
            return { code, key, index };
        });
        keyed.sort((a, b) => (a.key === b.key ? a.index - b.index : a.key - b.key));
        column.codes = keyed.map((entry) => entry.code);
        writeRanks(column);
    };

    for (let pass = 0; pass < 3; pass += 1) {
        for (let index = 1; index < rawColumns.length; index += 1) {
            reorder(rawColumns[index], (code) =>
                visiblePrereqs(code).filter((p) => (columnIndex.get(p) ?? index) < index)
            );
        }
        for (let index = rawColumns.length - 2; index >= 0; index -= 1) {
            reorder(rawColumns[index], (code) =>
                visibleDependents(code).filter((d) => (columnIndex.get(d) ?? index) > index)
            );
        }
    }
    // The first column also gets a forward-looking pass so roots line up with what they unlock.
    if (rawColumns.length > 0) {
        reorder(rawColumns[0], (code) => visibleDependents(code));
    }

    // Wrap tall columns and place everything.
    const { nodeWidth, nodeHeight, rowGap, columnGap, yearGap, headerHeight, padding, maxRows } = metrics;
    const positions = new Map<string, { x: number; y: number }>();
    const years: MapYearColumn[] = [];
    const columns: string[][] = [];
    const columnByCode = new Map<string, number>();
    let cursorX = padding;
    let tallest = 0;

    for (const level of levels) {
        const yearStart = cursorX;
        const yearColumns: string[][] = [];
        for (const raw of rawColumns.filter((column) => column.level === level)) {
            const chunks = Math.max(1, Math.ceil(raw.codes.length / maxRows));
            const perChunk = Math.ceil(raw.codes.length / chunks);
            for (let chunk = 0; chunk < chunks; chunk += 1) {
                const slice = raw.codes.slice(chunk * perChunk, (chunk + 1) * perChunk);
                if (slice.length === 0) continue;
                yearColumns.push(slice);
            }
        }

        yearColumns.forEach((codes, columnOffset) => {
            const x = yearStart + columnOffset * (nodeWidth + columnGap);
            const globalIndex = columns.length;
            columns.push(codes);
            codes.forEach((code, row) => {
                positions.set(code, {
                    x,
                    y: padding + headerHeight + row * (nodeHeight + rowGap),
                });
                columnByCode.set(code, globalIndex);
            });
            tallest = Math.max(tallest, codes.length);
        });

        const width = yearColumns.length * nodeWidth + Math.max(0, yearColumns.length - 1) * columnGap;
        years.push({
            level,
            x: yearStart,
            width,
            columns: yearColumns,
            codes: yearColumns.flat(),
        });
        cursorX = yearStart + width + yearGap;
    }

    const width = levels.length > 0 ? cursorX - yearGap + padding : padding * 2;
    const height = padding * 2 + headerHeight + tallest * nodeHeight + Math.max(0, tallest - 1) * rowGap;

    return { variant: "columns", positions, years, columns, columnByCode, metrics, gates: [], width, height };
}

/**
 * Overview cards. Sized so that, fitted to a phone (4 cards across) or a
 * desktop screen, the name lands at a readable ~11px or more without zooming.
 */
export const OVERVIEW_METRICS: MapMetrics = {
    nodeWidth: 164,
    nodeHeight: 58,
    rowGap: 24,
    columnGap: 20,
    yearGap: 0,
    headerHeight: 0,
    padding: 8,
    maxRows: 0,
};

/** Cards across on a phone-width overview. */
export const OVERVIEW_PHONE_COLUMNS = 4;

/** Credit-hour rule boxes take exactly one card cell. */
export const GATE_BOX = { width: OVERVIEW_METRICS.nodeWidth, height: OVERVIEW_METRICS.nodeHeight };

/**
 * Whole-plan overview, read like a page: every course sits below the courses
 * it needs (rank = longest prerequisite chain above it), each rank wraps into
 * lines of as many cards as fit across the screen (fixed `columns` on phones,
 * else from `aspect` = width / height), and barycenter sweeps keep each course
 * under its prerequisites. Courses with no links close their line. Sized so
 * the fitted plan is readable without zooming; zooming adds detail.
 */
export function layoutOverviewMap(
    graph: CourseGraph,
    visible: Set<string>,
    aspect = 0.65,
    metrics: MapMetrics = OVERVIEW_METRICS,
    /** Fixed number of cards across (phones); otherwise picked from `aspect`. */
    columns?: number
): CourseMapLayout {
    const { nodeWidth, nodeHeight, rowGap, columnGap, padding } = metrics;
    const cellX = nodeWidth + columnGap;
    const cellY = nodeHeight + rowGap;
    // Credit-hour rules become boxes that point at the courses they gate.
    const gateTargets = new Map<string, { requiredCH: number; targets: string[] }>();
    const gatesOf = new Map<string, string[]>();
    for (const code of graph.order) {
        if (!visible.has(code)) continue;
        for (const gate of graph.nodes.get(code)?.gates ?? []) {
            if (gate.gate !== "ch" || !gate.requiredCH) continue;
            const id = `gate-ch-${gate.requiredCH}`;
            const entry = gateTargets.get(id) ?? { requiredCH: gate.requiredCH, targets: [] };
            if (!entry.targets.includes(code)) entry.targets.push(code);
            gateTargets.set(id, entry);
            gatesOf.set(code, [...(gatesOf.get(code) ?? []), id]);
        }
    }

    const prereqs = (code: string): string[] => {
        if (gateTargets.has(code)) return [];
        return [
            ...(graph.nodes.get(code)?.prereqCodes ?? []).filter((p) => visible.has(p) && p !== code),
            ...(gatesOf.get(code) ?? []),
        ];
    };
    const dependents = (code: string): string[] =>
        gateTargets.get(code)?.targets ??
        (graph.nodes.get(code)?.dependents ?? []).filter((d) => visible.has(d) && d !== code);
    const yearOf = (code: string): number => {
        const gate = gateTargets.get(code);
        if (gate) return Math.min(...gate.targets.map(yearOf));
        return normalizeLevel(graph.nodes.get(code)?.course.level);
    };
    const sortKey = (code: string) => {
        const node = graph.nodes.get(code);
        return [yearOf(code), CATEGORY_RANK.get(node ? primaryCategory(node) : "Department Requirements") ?? 99, node?.order ?? -1];
    };
    const byReading = (a: string, b: string) => {
        const ka = sortKey(a);
        const kb = sortKey(b);
        for (let i = 0; i < ka.length; i += 1) if (ka[i] !== kb[i]) return ka[i] - kb[i];
        return a.localeCompare(b);
    };

    const ordered = [...graph.order.filter((code) => visible.has(code)), ...gateTargets.keys()];
    // How many cards fit across: fixed on phones, else from the screen's shape.
    const maxPerRow = Math.max(
        3,
        columns ?? Math.round(Math.sqrt(ordered.length * 1.15 * cellX * cellY * aspect) / cellX)
    );

    // Rank = longest prerequisite chain above the course (rule boxes count).
    const rank = new Map<string, number>();
    const rankOf = (code: string, trail: Set<string>): number => {
        const known = rank.get(code);
        if (known !== undefined) return known;
        if (trail.has(code)) return 0;
        trail.add(code);
        let value = 0;
        for (const parent of prereqs(code)) value = Math.max(value, rankOf(parent, trail) + 1);
        trail.delete(code);
        rank.set(code, value);
        return value;
    };
    ordered.forEach((code) => rankOf(code, new Set()));
    // A rule box sits just above the first course it gates (short arrows).
    for (const [id, gate] of gateTargets) {
        const nearest = Math.min(...gate.targets.map((target) => rank.get(target) ?? 1));
        rank.set(id, Math.max(0, nearest - 1));
    }

    // Courses with no links at all go last in the top band, out of the chains' way.
    const isLoner = (code: string) => prereqs(code).length === 0 && dependents(code).length === 0;
    const depth = Math.max(0, ...ordered.map((code) => rank.get(code) ?? 0));
    const ranks: string[][] = Array.from({ length: depth + 1 }, () => []);
    for (const code of [...ordered].sort(byReading)) ranks[rank.get(code) ?? 0].push(code);

    // Barycenter sweeps so each course sits under its prerequisites.
    const slot = new Map<string, number>();
    const writeSlots = (row: string[]) =>
        row.forEach((code, index) => slot.set(code, index - (row.length - 1) / 2));
    ranks.forEach(writeSlots);
    const sortRow = (row: string[], neighbours: (code: string) => string[]) => {
        const keyed = row.map((code, index) => {
            const linked = neighbours(code).filter((other) => slot.has(other));
            const key = linked.length > 0
                ? linked.reduce((sum, other) => sum + (slot.get(other) ?? 0), 0) / linked.length
                : slot.get(code) ?? 0;
            return { code, key, index, loner: isLoner(code) };
        });
        keyed.sort((a, b) => Number(a.loner) - Number(b.loner) || (a.key === b.key ? a.index - b.index : a.key - b.key));
        row.splice(0, row.length, ...keyed.map((entry) => entry.code));
        writeSlots(row);
    };
    for (let pass = 0; pass < 4; pass += 1) {
        for (let r = 1; r < ranks.length; r += 1) sortRow(ranks[r], prereqs);
        for (let r = ranks.length - 2; r >= 0; r -= 1) sortRow(ranks[r], dependents);
    }

    // Each rank wraps into lines of maxPerRow cards, so the plan fills the screen
    // like a page of text: dense, and still read top to bottom.
    const lines: string[][] = [];
    for (const row of ranks) {
        for (let start = 0; start < row.length; start += maxPerRow) {
            lines.push(row.slice(start, start + maxPerRow));
        }
    }
    const widest = Math.max(1, ...lines.map((line) => line.length));
    const contentWidth = widest * cellX - columnGap;
    const positions = new Map<string, { x: number; y: number }>();
    lines.forEach((line, index) => {
        // Left-aligned on one grid, so the gaps between columns line up as lanes for arrows.
        line.forEach((code, column) => {
            positions.set(code, { x: padding + column * cellX, y: padding + index * cellY });
        });
    });
    const maxRight = padding + contentWidth;
    const y = padding + (lines.length - 1) * cellY;
    const shelfHeight = nodeHeight;

    const gates: MapGate[] = [];
    for (const [id, entry] of gateTargets) {
        const position = positions.get(id);
        positions.delete(id);
        if (!position) continue;
        gates.push({
            id,
            label: `At least ${entry.requiredCH} credit hours completed`,
            requiredCH: entry.requiredCH,
            targets: entry.targets,
            x: position.x,
            y: position.y,
        });
    }

    return {
        variant: "overview",
        positions,
        years: [],
        columns: [],
        columnByCode: new Map(),
        metrics,
        gates,
        width: maxRight + padding,
        height: y + shelfHeight + padding,
    };
}

// ── Highlighting ──────────────────────────────────────────────────────────

export interface MapHighlightOptions {
    activeCode: string | null;
    query?: string;
    statusFilter?: MapStatusFilter;
}

export interface MapHighlight {
    activeCode: string | null;
    ancestors: Set<string>;
    descendants: Set<string>;
}

export function computeHighlight(
    graph: CourseGraph,
    visible: Set<string>,
    activeCode: string | null
): MapHighlight {
    const code = activeCode && visible.has(activeCode) ? activeCode : null;
    return {
        activeCode: code,
        ancestors: code ? getAncestors(graph, code) : new Set<string>(),
        descendants: code ? getDescendants(graph, code) : new Set<string>(),
    };
}

const EDGE_IDLE = "#aab4c3";
const EDGE_POSTER = "#5f6b7a";
const EDGE_DONE = "#0da55a";
const EDGE_NEEDS = "#2563eb";
const EDGE_UNLOCKS = "#059669";

export interface DecorateOptions {
    completedCodes: Set<string>;
    focusCode: string | null;
    highlight: MapHighlight;
    query: string;
    statusFilter: MapStatusFilter;
    direction: "LR" | "TB";
    compact: boolean;
    getCourseState: (course: Course) => CourseVisualState;
}

/** Turn a layout into React Flow course nodes and year headers. Cheap: no layout work. */
export function decorateMapNodes(
    graph: CourseGraph,
    layout: CourseMapLayout,
    options: DecorateOptions
): MapFlowNode[] {
    const { highlight, query, statusFilter, direction, compact } = options;
    const hasActive = highlight.activeCode !== null;
    const hasQuery = query.trim().length > 0;
    const isTB = direction === "TB";
    const nodes: MapFlowNode[] = [];

    for (const year of layout.years) {
        let completed = 0;
        let totalCH = 0;
        let completedCH = 0;
        for (const code of year.codes) {
            const ch = graph.nodes.get(code)?.course.ch ?? 0;
            totalCH += ch;
            if (options.completedCodes.has(code)) {
                completed += 1;
                completedCH += ch;
            }
        }
        const position = { x: year.x, y: layout.metrics.padding };
        nodes.push({
            id: `year-${year.level}`,
            type: "yearHeader",
            position: isTB ? { x: position.y, y: position.x } : position,
            // Explicit sizes: the map is controlled without onNodesChange, so
            // React Flow never writes measured sizes back (minimap/fitView need them).
            width: year.width,
            height: layout.metrics.headerHeight - 20,
            selectable: false,
            focusable: false,
            draggable: false,
            data: {
                level: year.level,
                label: `Year ${year.level}`,
                total: year.codes.length,
                completed,
                totalCH,
                completedCH,
                width: year.width,
                compact,
            },
        });
    }

    for (const gate of layout.gates) {
        const linked = gate.targets.some(
            (target) =>
                target === highlight.activeCode ||
                highlight.ancestors.has(target) ||
                highlight.descendants.has(target)
        );
        nodes.push({
            id: gate.id,
            type: "gateNode",
            position: { x: gate.x, y: gate.y },
            width: GATE_BOX.width,
            height: GATE_BOX.height,
            selectable: false,
            focusable: false,
            draggable: false,
            data: {
                label: gate.label,
                requiredCH: gate.requiredCH,
                isDimmed: hasActive && !linked,
                isPrereq:
                    hasActive &&
                    gate.targets.some(
                        (target) => target === highlight.activeCode || highlight.ancestors.has(target)
                    ),
            },
        });
    }

    for (const [code, position] of layout.positions) {
        const node = graph.nodes.get(code);
        if (!node) continue;
        const state = options.getCourseState(node.course);
        const status = mapStatus(state);
        const isActive = highlight.activeCode === code;
        const isPrereq = highlight.ancestors.has(code);
        const isUnlock = highlight.descendants.has(code);
        const isMatch = hasQuery && matchesCourseQuery(node, query);

        let isDimmed = false;
        if (hasActive) isDimmed = !isActive && !isPrereq && !isUnlock;
        else if (hasQuery) isDimmed = !isMatch;
        else isDimmed = !matchesStatusFilter(status, statusFilter);

        const isOverview = layout.variant === "overview";
        nodes.push({
            id: code,
            type: isOverview ? "chainCard" : "courseNode",
            position: isTB && !isOverview ? { x: position.y, y: position.x } : position,
            width: layout.metrics.nodeWidth,
            height: layout.metrics.nodeHeight,
            ariaRole: "button",
            ariaLabel: `${node.course.name}, ${code}, year ${normalizeLevel(node.course.level)}, ${statusWord(status)}${
                state.lockReason ? `. ${state.lockReason}` : ""
            }. Press Enter for details.`,
            className: `rounded-xl outline-none focus-visible:ring-4 focus-visible:ring-[#dc4835]/45`,
            draggable: false,
            selectable: true,
            data: {
                course: node.course,
                code,
                level: normalizeLevel(node.course.level),
                category: primaryCategory(node),
                state,
                status,
                direction: isOverview ? "TB" : direction,
                compact,
                isFocused: options.focusCode === code,
                isPrereq,
                isUnlock,
                isDimmed,
                isMatch,
                externalCount: node.externalPrereqCodes.length,
                gateCount: node.gates.length,
            },
        });
    }

    return nodes;
}

export function statusWord(status: MapStatus): string {
    switch (status) {
        case "done":
            return "Done";
        case "in-progress":
            return "In progress";
        case "planned":
            return "Planned";
        case "locked":
            return "Locked";
        default:
            return "Available";
    }
}

/** Prerequisite edges, faint by default; the selected course's chain stands out. */
export function decorateMapEdges(
    graph: CourseGraph,
    visible: Set<string>,
    options: Pick<DecorateOptions, "completedCodes" | "highlight"> & {
        variant?: MapVariant;
        gates?: MapGate[];
        /** Overview only: lets each source bend in its own lane above the target row. */
        layout?: CourseMapLayout;
    }
): Edge[] {
    const { highlight } = options;
    // The overview is read zoomed out, so its lines are drawn heavier.
    const heavy = options.variant === "overview";
    const active = highlight.activeCode;
    const edges: Edge[] = [];
    const route = overviewRouter(graph, visible, options.layout, options.gates ?? []);
    const routed = (from: string, to: string) => {
        const path = route(from, to);
        return path ? { type: "gutter", data: { path } } : { type: heavy ? "smoothstep" : "default" };
    };

    for (const edge of graph.edges) {
        if (!visible.has(edge.from) || !visible.has(edge.to)) continue;

        let stroke = heavy ? EDGE_POSTER : options.completedCodes.has(edge.from) ? EDGE_DONE : EDGE_IDLE;
        let strokeWidth = heavy ? 2.5 : 1.5;
        // Overview arrows stay quiet until a course is picked; then its path stands out.
        let opacity = heavy ? 0.3 : options.completedCodes.has(edge.from) ? 0.8 : 0.55;
        let zIndex = 0;

        if (active) {
            const needs =
                (edge.to === active || highlight.ancestors.has(edge.to)) &&
                highlight.ancestors.has(edge.from);
            const unlocks =
                (edge.from === active || highlight.descendants.has(edge.from)) &&
                highlight.descendants.has(edge.to);
            if (needs) {
                stroke = EDGE_NEEDS;
                strokeWidth = heavy ? 4.5 : 2.75;
                opacity = 1;
                zIndex = 1;
            } else if (unlocks) {
                stroke = EDGE_UNLOCKS;
                strokeWidth = heavy ? 4.5 : 2.75;
                opacity = 1;
                zIndex = 1;
            } else {
                opacity = 0.08;
                strokeWidth = heavy ? 2 : 1;
            }
        }
        const isOr = edge.or;

        edges.push({
            id: `${edge.from}->${edge.to}`,
            source: edge.from,
            target: edge.to,
            ...routed(edge.from, edge.to),
            focusable: false,
            selectable: false,
            zIndex,
            style: {
                stroke,
                strokeWidth,
                opacity,
                strokeDasharray: isOr ? "7 6" : undefined,
            },
            markerEnd: {
                type: MarkerType.ArrowClosed,
                color: stroke,
                width: heavy ? 16 : 14,
                height: heavy ? 16 : 14,
                ...(heavy ? { markerUnits: "userSpaceOnUse" } : {}),
            },
        });
    }

    for (const gate of options.gates ?? []) {
        for (const target of gate.targets) {
            if (!visible.has(target)) continue;
            const lit = active !== null && (target === active || highlight.ancestors.has(target));
            const stroke = lit ? EDGE_NEEDS : EDGE_POSTER;
            edges.push({
                id: `${gate.id}->${target}`,
                source: gate.id,
                target,
                ...routed(gate.id, target),
                focusable: false,
                selectable: false,
                zIndex: lit ? 1 : 0,
                style: {
                    stroke,
                    strokeWidth: lit ? 4.5 : 2.5,
                    opacity: active && !lit ? 0.08 : 0.3,
                },
                markerEnd: { type: MarkerType.ArrowClosed, color: stroke, width: 16, height: 16, markerUnits: "userSpaceOnUse" },
            });
        }
    }

    return edges;
}

/**
 * Arrows for the overview grid. An arrow to the next line turns in the gap
 * between the two lines. A longer arrow drops into the gap below its course,
 * runs down the gutter between two columns (never behind a card) and turns in
 * the gap just above its target. Sources feeding the same line use separate
 * lanes so their bars don't merge. Returns an SVG path, or null to fall back.
 */
function overviewRouter(
    graph: CourseGraph,
    visible: Set<string>,
    layout: CourseMapLayout | undefined,
    gates: MapGate[]
): (from: string, to: string) => string | null {
    if (!layout || layout.variant !== "overview") return () => null;
    const { nodeWidth, nodeHeight, rowGap, columnGap } = layout.metrics;
    const at = new Map<string, { x: number; y: number }>(layout.positions);
    for (const gate of gates) at.set(gate.id, { x: gate.x, y: gate.y });

    // Lanes: sources feeding each target line (and leaving each source line), left to right.
    const laneByKey = new Map<string, number>();
    const groups = new Map<string, Set<string>>();
    const note = (key: string, id: string) => {
        const set = groups.get(key) ?? new Set<string>();
        set.add(id);
        groups.set(key, set);
    };
    const links: Array<[string, string]> = [];
    for (const edge of graph.edges) {
        if (visible.has(edge.from) && visible.has(edge.to)) links.push([edge.from, edge.to]);
    }
    for (const gate of gates) gate.targets.forEach((target) => links.push([gate.id, target]));
    for (const [from, to] of links) {
        const a = at.get(from);
        const b = at.get(to);
        if (!a || !b) continue;
        note(`in@${b.y}`, from);
        note(`out@${a.y}`, to);
    }
    for (const [key, ids] of groups) {
        [...ids]
            .sort((p, q) => (at.get(p)?.x ?? 0) - (at.get(q)?.x ?? 0))
            .forEach((id, index) => laneByKey.set(`${key}#${id}`, index % 3));
    }

    return (from, to) => {
        const a = at.get(from);
        const b = at.get(to);
        if (!a || !b || b.y <= a.y) return null;
        const sx = a.x + nodeWidth / 2;
        const sy = a.y + nodeHeight;
        const tx = b.x + nodeWidth / 2;
        const ty = b.y;
        const inLane = laneByKey.get(`in@${b.y}#${from}`) ?? 0;
        // Leave room for the arrowhead under the last turn.
        const turnIn = ty - rowGap * (0.4 + 0.18 * inLane);
        if (ty - sy <= rowGap + 1) return `M${sx},${sy} V${turnIn} H${tx} V${ty}`;

        const outLane = laneByKey.get(`out@${a.y}#${to}`) ?? 0;
        const turnOut = sy + rowGap * (0.25 + 0.18 * outLane);
        const goRight = tx >= sx;
        const gutter = (goRight ? a.x + nodeWidth + columnGap / 2 : a.x - columnGap / 2) + (inLane - 1) * 3;
        return `M${sx},${sy} V${turnOut} H${gutter} V${turnIn} H${tx} V${ty}`;
    };
}

// ── Backwards-compatible one-shot builder ─────────────────────────────────

export interface FlowLayoutOptions {
    completedCodes: Set<string>;
    filters: TreeFilters;
    focusCode: string | null;
    hoveredCode?: string | null;
    direction?: "LR" | "TB";
    isMobile?: boolean;
    getCourseState: (course: Course) => CourseVisualState;
    onToggleCourse?: (code: string) => void;
    onFocusCourse?: (code: string) => void;
    onOpenNotes?: (course: Course) => void;
}

export interface FlowLayoutResult {
    nodes: CourseFlowNode[];
    edges: Edge[];
    width: number;
    height: number;
    direction: "LR" | "TB";
}

/** Lay out and decorate in one call (course nodes only, no year headers). */
export function buildFlowGraph(
    graph: CourseGraph,
    options: FlowLayoutOptions
): FlowLayoutResult {
    const isMobile = options.isMobile ?? false;
    const direction = options.direction ?? "LR";
    const visible = visibleMapCodes(graph, options.filters, options.completedCodes);
    const layout = layoutCourseMap(graph, visible, isMobile ? COMPACT_METRICS : DESKTOP_METRICS);
    const highlight = computeHighlight(
        graph,
        visible,
        options.focusCode ?? options.hoveredCode ?? null
    );
    const nodes = decorateMapNodes(graph, layout, {
        completedCodes: options.completedCodes,
        focusCode: options.focusCode,
        highlight,
        query: "",
        statusFilter: "all",
        direction,
        compact: isMobile,
        getCourseState: options.getCourseState,
    }).filter((node): node is CourseFlowNode => node.type === "courseNode");
    const edges = decorateMapEdges(graph, visible, {
        completedCodes: options.completedCodes,
        highlight,
    });
    const isTB = direction === "TB";
    return {
        nodes,
        edges,
        width: isTB ? layout.height : layout.width,
        height: isTB ? layout.width : layout.height,
        direction,
    };
}
