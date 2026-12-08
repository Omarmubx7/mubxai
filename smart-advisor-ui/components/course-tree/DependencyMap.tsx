"use client";

import {
    memo,
    useCallback,
    useEffect,
    useId,
    useMemo,
    useRef,
    useState,
    type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import {
    BaseEdge,
    Background,
    BackgroundVariant,
    MiniMap,
    ReactFlow,
    ReactFlowProvider,
    useReactFlow,
    useViewport,
    type Edge,
    type EdgeProps,
    type EdgeTypes,
    type Node,
    type NodeTypes,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
    Check,
    CheckCircle2,
    ChevronDown,
    Columns3,
    FileText,
    Lock,
    Maximize,
    Minimize2,
    Minus,
    Plus,
    Network,
    ScanSearch,
    Search,
    X,
} from "lucide-react";
import type { Course } from "@/types";
import type {
    CourseGraph,
    CourseVisualState,
    MapLayout,
    TreeFilters,
} from "@/lib/course-tree/types";
import {
    COMPACT_METRICS,
    DESKTOP_METRICS,
    computeHighlight,
    decorateMapEdges,
    decorateMapNodes,
    OVERVIEW_METRICS,
    OVERVIEW_PHONE_COLUMNS,
    layoutCourseMap,
    layoutOverviewMap,
    mapStatus,
    matchesCourseQuery,
    statusWord,
    visibleMapCodes,
    type CourseNodeData,
    type MapStatusFilter,
    type MapVariant,
} from "@/lib/course-tree/flow-layout";
import { safeStorage } from "@/lib/safe-storage";
import {
    ChainCardNode,
    FlowCourseNode,
    GateRuleNode,
    YEAR_COLORS,
    YEAR_SWATCH,
    YearHeaderNode,
} from "./FlowCourseNode";
import { FrameworkBadge } from "./visuals";
import { useFeature } from "@/components/SiteDataProvider";

const nodeTypes: NodeTypes = {
    courseNode: FlowCourseNode,
    chainCard: ChainCardNode,
    yearHeader: YearHeaderNode,
    gateNode: GateRuleNode,
};

/** Overview arrows: the path is routed by the layout (through gaps, never behind cards). */
function GutterEdge({ data, style, markerEnd }: EdgeProps<Edge<{ path: string }>>) {
    return <BaseEdge path={data?.path ?? ""} style={style} markerEnd={markerEnd} />;
}

const edgeTypes: EdgeTypes = { gutter: GutterEdge };

const VARIANT_KEY = "mubxai-map-variant";

/** Everyone starts on the whole-plan overview; Columns is remembered if chosen. */
function readVariant(): MapVariant {
    if (typeof window === "undefined") return "overview";
    const saved = safeStorage.get(VARIANT_KEY);
    return saved === "columns" ? "columns" : "overview";
}

const isCourseNode = (node: Node): boolean => node.type === "courseNode" || node.type === "chainCard";

export interface DependencyMapProps {
    graph: CourseGraph;
    /** @deprecated The map lays itself out; kept for older callers. */
    layout?: MapLayout;
    filters?: TreeFilters;
    focusCode: string | null;
    completedCodes: Set<string>;
    getCourseState: (course: Course) => CourseVisualState;
    onToggleCourse: (code: string) => void;
    onFocus: (code: string | null) => void;
    onOpenNotes: (course: Course) => void;
    isMobile: boolean;
    criticalCodes?: Set<string>;
    initialMapMode?: "all" | "focus";
    compactLabels?: boolean;
}

const STATUS_FILTERS: Array<{ value: MapStatusFilter; label: string }> = [
    { value: "all", label: "All" },
    { value: "available", label: "Available" },
    { value: "locked", label: "Locked" },
    { value: "done", label: "Done" },
];

const MINIMAP_COLORS: Record<string, string> = {
    done: "#0da55a",
    "in-progress": "#f39c14",
    planned: "#f39c14",
    available: "#2563eb",
    locked: "#b4becb",
};

function miniMapNodeColor(node: Node): string {
    if (!isCourseNode(node)) return "transparent";
    const data = node.data as CourseNodeData;
    if (data.isFocused) return "#dc4835";
    return MINIMAP_COLORS[data.status] ?? "#b4becb";
}

const ICON_BUTTON =
    "flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#dde3ec] bg-white text-[#5a6472] transition-colors hover:border-[#dc4835] hover:text-[#dc4835] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#dc4835] cursor-pointer";

const CHIP_BUTTON =
    "flex h-9 min-w-9 items-center justify-center rounded-lg px-2.5 text-xs font-black transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#dc4835] cursor-pointer";

function isTypingTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

function DependencyMapContent({
    graph,
    filters = { query: "", showCompleted: true },
    focusCode,
    completedCodes,
    getCourseState,
    onToggleCourse,
    onFocus,
    onOpenNotes,
    isMobile,
}: Readonly<DependencyMapProps>) {
    const notesOn = useFeature("notes");
    const { setCenter, setViewport, fitView, zoomIn, zoomOut, getViewport } = useReactFlow();
    const { zoom } = useViewport();
    const canvasRef = useRef<HTMLDivElement>(null);
    const searchId = useId();

    const [isFullscreen, setIsFullscreen] = useState(false);
    const [hoveredCode, setHoveredCode] = useState<string | null>(null);
    const [statusFilter, setStatusFilter] = useState<MapStatusFilter>("all");
    const [query, setQuery] = useState("");
    const [resultsOpen, setResultsOpen] = useState(false);
    const [activeResult, setActiveResult] = useState(0);
    // Closed at first so it never covers courses; one tap opens it.
    const [legendOpen, setLegendOpen] = useState(false);

    const [variant, setVariant] = useState<MapVariant>(() => readVariant());
    // Overview: full details open only on request, for the course they were opened for.
    const [expandedFor, setExpandedFor] = useState<string | null>(null);
    const detailsExpanded = focusCode !== null && expandedFor === focusCode;
    const chooseVariant = useCallback((next: MapVariant) => {
        setVariant(next);
        safeStorage.set(VARIANT_KEY, next);
    }, []);

    const compact = isMobile;
    const isOverview = variant === "overview";
    const metrics = isOverview ? OVERVIEW_METRICS : compact ? COMPACT_METRICS : DESKTOP_METRICS;
    const readableZoom = compact ? 0.85 : 0.9;

    // ── Layout: depends only on which courses are drawn, never on hover/selection.
    const visible = useMemo(
        () =>
            visibleMapCodes(
                graph,
                { query: "", showCompleted: filters.showCompleted },
                completedCodes
            ),
        [graph, filters.showCompleted, completedCodes]
    );
    const visibleKey = useMemo(() => [...visible].join("|"), [visible]);
    const layout = useMemo(
        () =>
            isOverview
                ? // Four cards across on phones; a landscape spread on wider screens.
                  layoutOverviewMap(graph, visible, 1.7, OVERVIEW_METRICS, compact ? OVERVIEW_PHONE_COLUMNS : undefined)
                : layoutCourseMap(graph, visible, metrics),
        // eslint-disable-next-line react-hooks/exhaustive-deps -- visibleKey stands in for `visible`
        [graph, visibleKey, metrics, isOverview, compact]
    );

    const highlight = useMemo(
        () => computeHighlight(graph, visible, focusCode ?? hoveredCode),
        [graph, visible, focusCode, hoveredCode]
    );

    const nodes = useMemo(
        () =>
            decorateMapNodes(graph, layout, {
                completedCodes,
                focusCode,
                highlight,
                query,
                statusFilter,
                direction: "LR",
                compact,
                getCourseState,
            }),
        [graph, layout, completedCodes, focusCode, highlight, query, statusFilter, compact, getCourseState]
    );

    const edges = useMemo(
        () =>
            decorateMapEdges(graph, visible, {
                completedCodes,
                highlight,
                variant: layout.variant,
                gates: layout.gates,
                layout,
            }),
        [graph, visible, completedCodes, highlight, layout]
    );

    const translateExtent = useMemo<[[number, number], [number, number]]>(
        () => [
            [-240, -240],
            [layout.width + 240, layout.height + 240],
        ],
        [layout.width, layout.height]
    );

    // ── Camera helpers
    const canvasSize = useCallback(() => {
        const rect = canvasRef.current?.getBoundingClientRect();
        return { width: rect?.width ?? 800, height: rect?.height ?? 600 };
    }, []);

    /** The year column nearest the middle of the canvas, for the Y1..Y5 chips. */
    const [currentYear, setCurrentYear] = useState<number | null>(null);
    const detailsOpenRef = useRef(false);
    useEffect(() => {
        detailsOpenRef.current = focusCode !== null;
    }, [focusCode]);
    const updateCurrentYear = useCallback(
        (view: { x: number; zoom: number }) => {
            if (layout.years.length === 0) return;
            const { width } = canvasSize();
            // The desktop details panel covers the right 352px; measure the visible part.
            const visibleWidth = detailsOpenRef.current && !compact ? width - 352 : width;
            const centerX = (visibleWidth / 2 - view.x) / view.zoom;
            let best = layout.years[0].level;
            let bestDistance = Number.POSITIVE_INFINITY;
            for (const year of layout.years) {
                let distance = 0;
                if (centerX < year.x) distance = year.x - centerX;
                else if (centerX > year.x + year.width) distance = centerX - year.x - year.width;
                if (distance < bestDistance) {
                    bestDistance = distance;
                    best = year.level;
                }
            }
            setCurrentYear((previous) => (previous === best ? previous : best));
        },
        [layout.years, canvasSize, compact]
    );

    const fitAll = useCallback(
        (duration = 300) => {
            fitView({ padding: 0.04, duration, minZoom: 0.15, maxZoom: 1 });
        },
        [fitView]
    );

    const showYear = useCallback(
        (level: number, duration = 350) => {
            const year = layout.years.find((entry) => entry.level === level);
            if (!year) return;
            const { width, height } = canvasSize();
            const rows = Math.max(...year.columns.map((column) => column.length), 1);
            const yearHeight =
                metrics.headerHeight + rows * metrics.nodeHeight + (rows - 1) * metrics.rowGap;
            const margin = 16;
            const fit = Math.min(
                1,
                (width - margin * 2) / year.width,
                (height - margin * 2) / yearHeight
            );
            // Phones: fit the year's height (a full column stack) at a readable
            // size and let people swipe sideways; desktop: fit the whole year.
            const heightFit = Math.min(1, (height - margin * 2) / yearHeight);
            const nextZoom = compact
                ? Math.min(1, Math.max(0.75, heightFit))
                : Math.max(0.55, fit);
            setViewport(
                {
                    x: margin - year.x * nextZoom,
                    y: margin - metrics.padding * nextZoom,
                    zoom: nextZoom,
                },
                { duration }
            );
        },
        [layout.years, canvasSize, metrics, compact, setViewport]
    );

    /** Center a course, leaving room for the details panel. */
    const centerOn = useCallback(
        (code: string, duration = 350) => {
            const position = layout.positions.get(code);
            if (!position) return;
            const { height } = canvasSize();
            const nextZoom = Math.max(getViewport().zoom, readableZoom);
            const offsetX = compact ? 0 : 170 / nextZoom;
            const offsetY = compact ? (height * 0.24) / nextZoom : 0;
            setCenter(
                position.x + metrics.nodeWidth / 2 + offsetX,
                position.y + metrics.nodeHeight / 2 + offsetY,
                { zoom: nextZoom, duration }
            );
        },
        [layout.positions, canvasSize, getViewport, readableZoom, compact, metrics, setCenter]
    );

    /** Pan only when the course is hidden by the edge of the canvas or the details panel. */
    const ensureVisible = useCallback(
        (code: string) => {
            const position = layout.positions.get(code);
            if (!position) return;
            const { width, height } = canvasSize();
            const view = getViewport();
            const left = position.x * view.zoom + view.x;
            const top = position.y * view.zoom + view.y;
            const right = left + metrics.nodeWidth * view.zoom;
            const bottom = top + metrics.nodeHeight * view.zoom;
            const safeRight = compact ? width : width - 352;
            const safeBottom = compact ? height * 0.5 : height;
            if (left < 0 || top < 0 || right > safeRight || bottom > safeBottom) {
                centerOn(code);
            }
        },
        [layout.positions, canvasSize, getViewport, metrics, compact, centerOn]
    );

    const focusNodeElement = useCallback((code: string) => {
        const element = canvasRef.current?.querySelector<HTMLElement>(
            `.react-flow__node[data-id="${CSS.escape(code)}"]`
        );
        element?.focus({ preventScroll: true });
    }, []);

    const selectCourse = useCallback(
        (code: string | null, options: { jump?: boolean } = {}) => {
            onFocus(code);
            if (!code) return;
            // A search jump means "show me this one": open its details straight away.
            if (options.jump) {
                setExpandedFor(code);
                centerOn(code);
            }
            // The overview keeps the whole plan in view: the path lights up in place.
            else if (layout.variant !== "overview") ensureVisible(code);
        },
        [onFocus, centerOn, ensureVisible, layout.variant]
    );

    // Starting view. Overview: the whole plan on screen. Columns: the whole map
    // when it stays readable, else Year 1 at a readable size. A course handed
    // over from the outline wins over both.
    const resetView = useCallback(
        (duration: number, preferFocus: boolean) => {
            if (preferFocus && focusCode && layout.positions.has(focusCode)) {
                centerOn(focusCode, duration);
                return;
            }
            if (layout.variant === "overview") {
                fitAll(duration);
                return;
            }
            const { width, height } = canvasSize();
            const fitScale = Math.min(width / layout.width, height / layout.height);
            if (!compact && fitScale >= 0.6) fitAll(duration);
            else if (layout.years[0]) showYear(layout.years[0].level, duration);
        },
        [focusCode, layout, canvasSize, centerOn, compact, fitAll, showYear]
    );

    const initialisedRef = useRef(false);
    const handleInit = useCallback(() => {
        if (initialisedRef.current) return;
        initialisedRef.current = true;
        requestAnimationFrame(() => resetView(0, true));
    }, [resetView]);

    // Switching Overview/Columns re-frames the new layout.
    const shownVariantRef = useRef(layout.variant);
    useEffect(() => {
        if (shownVariantRef.current === layout.variant) return;
        shownVariantRef.current = layout.variant;
        const frame = requestAnimationFrame(() => resetView(300, false));
        return () => cancelAnimationFrame(frame);
    }, [layout.variant, resetView]);

    // ── Fullscreen
    useEffect(() => {
        if (!isFullscreen) return;
        const root = document.documentElement;
        root.classList.add("overflow-hidden");
        const handleKey = (event: KeyboardEvent) => {
            if (event.key === "Escape" && !event.defaultPrevented) setIsFullscreen(false);
        };
        window.addEventListener("keydown", handleKey);
        return () => {
            root.classList.remove("overflow-hidden");
            window.removeEventListener("keydown", handleKey);
        };
    }, [isFullscreen]);

    // ── Search
    const results = useMemo(() => {
        if (!query.trim()) return [];
        const matches: Array<{ code: string; name: string; level: number }> = [];
        for (const code of graph.order) {
            const node = graph.nodes.get(code);
            if (!node || !visible.has(code) || !matchesCourseQuery(node, query)) continue;
            matches.push({ code, name: node.course.name, level: node.course.level ?? 1 });
        }
        return matches;
    }, [graph, visible, query]);

    const pickResult = useCallback(
        (code: string) => {
            setResultsOpen(false);
            setQuery("");
            selectCourse(code, { jump: true });
        },
        [selectCourse]
    );

    const handleSearchKey = (event: ReactKeyboardEvent<HTMLInputElement>) => {
        if (event.key === "ArrowDown") {
            event.preventDefault();
            setResultsOpen(true);
            setActiveResult((index) => Math.min(index + 1, Math.max(results.length - 1, 0)));
        } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setActiveResult((index) => Math.max(index - 1, 0));
        } else if (event.key === "Enter") {
            const result = results[activeResult] ?? results[0];
            if (result) {
                event.preventDefault();
                pickResult(result.code);
            }
        } else if (event.key === "Escape") {
            event.preventDefault();
            if (query) setQuery("");
            setResultsOpen(false);
        }
    };

    // ── Keyboard on the canvas
    /** Nearest course in the arrow's direction (works for both layouts). */
    const moveFrom = useCallback(
        (code: string, key: string): string | null => {
            const from = layout.positions.get(code);
            if (!from) return null;
            const dirX = key === "ArrowLeft" ? -1 : key === "ArrowRight" ? 1 : 0;
            const dirY = key === "ArrowUp" ? -1 : key === "ArrowDown" ? 1 : 0;
            let best: string | null = null;
            let bestScore = Number.POSITIVE_INFINITY;
            for (const [other, position] of layout.positions) {
                if (other === code) continue;
                const dx = position.x - from.x;
                const dy = position.y - from.y;
                const along = dx * dirX + dy * dirY;
                if (along <= 1) continue;
                const across = Math.abs(dirX !== 0 ? dy : dx);
                const score = along + across * 2;
                if (score < bestScore) {
                    bestScore = score;
                    best = other;
                }
            }
            return best;
        },
        [layout.positions]
    );

    const handleCanvasKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
        if (isTypingTarget(event.target)) return;
        const nodeElement = (event.target as HTMLElement).closest<HTMLElement>(".react-flow__node");
        const code = nodeElement?.dataset.id ?? null;

        if (code && layout.positions.has(code)) {
            if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key)) {
                event.preventDefault();
                const next = moveFrom(code, event.key);
                if (next) {
                    focusNodeElement(next);
                    ensureVisible(next);
                }
                return;
            }
            if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                selectCourse(focusCode === code ? null : code);
                return;
            }
        }
        if (event.key === "Escape" && focusCode) {
            event.preventDefault();
            const previous = focusCode;
            onFocus(null);
            focusNodeElement(previous);
            return;
        }
        if (event.key === "+" || event.key === "=") {
            event.preventDefault();
            zoomIn({ duration: 200 });
        } else if (event.key === "-") {
            event.preventDefault();
            zoomOut({ duration: 200 });
        } else if (event.key === "0") {
            event.preventDefault();
            fitAll();
        }
    };

    // ── Details panel data
    const focusNode = focusCode ? graph.nodes.get(focusCode) ?? null : null;
    const focusState = focusNode ? getCourseState(focusNode.course) : null;
    const focusStatus = focusState ? mapStatus(focusState) : null;


    if (layout.positions.size === 0) {
        return (
            <div className="rounded-xl border-2 border-dashed border-[#dde3ec] bg-white px-6 py-14 text-center">
                <p className="text-sm font-black text-[#222d32]">Nothing to map</p>
                <p className="mt-1 text-xs font-bold text-[#5a6472]">
                    Turn on &ldquo;Show completed&rdquo; to see every course.
                </p>
            </div>
        );
    }

    const rootClass = isFullscreen
        ? "fixed inset-0 z-[80] flex flex-col gap-2 bg-[#f8fafc] p-2 sm:p-3"
        : "relative flex flex-col gap-2";
    const isPoster = layout.variant === "overview";
    // The whole-plan overview gets nearly the whole phone screen.
    const canvasTone = "bg-[#f8fafc]";
    const canvasClass = isFullscreen
        ? `relative min-h-0 flex-1 overflow-hidden rounded-xl border-2 border-[#dde3ec] ${canvasTone}`
        : `relative ${isPoster ? "h-[80dvh]" : "h-[62dvh]"} min-h-[420px] overflow-hidden rounded-xl border-2 border-[#dde3ec] ${canvasTone} sm:h-[min(76dvh,860px)] sm:min-h-[520px]`;

    const showResults = resultsOpen && query.trim().length > 0;

    // Phones get these floating on the map (thumb reach, no extra toolbar row).
    const zoomButtons = (
        <>
            <button type="button" onClick={() => zoomOut({ duration: 200 })} aria-label="Zoom out" title="Zoom out (-)" className={`${ICON_BUTTON} ${compact ? "shadow-md" : ""}`}>
                <Minus className="h-4 w-4" />
            </button>
            <span
                data-testid="map-zoom-level"
                aria-live="polite"
                className={compact ? "sr-only" : "inline-block w-11 text-center font-mono text-xs font-black text-[#222d32]"}
            >
                {Math.round(zoom * 100)}%
            </span>
            <button type="button" onClick={() => zoomIn({ duration: 200 })} aria-label="Zoom in" title="Zoom in (+)" className={`${ICON_BUTTON} ${compact ? "shadow-md" : ""}`}>
                <Plus className="h-4 w-4" />
            </button>
        </>
    );

    return (
        <div data-testid="tree-map" className={rootClass} role="region" aria-label="Prerequisite map">
            {/* Toolbar */}
            <div className="flex flex-col gap-2 rounded-xl border-2 border-[#dde3ec] bg-white p-2 sm:flex-row sm:flex-wrap sm:items-center">
                <div className="relative min-w-0 sm:w-72">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5a6472]" />
                    <input
                        type="text"
                        enterKeyHint="search"
                        autoComplete="off"
                        role="combobox"
                        aria-expanded={showResults}
                        aria-controls={`${searchId}-results`}
                        aria-activedescendant={
                            showResults && results[activeResult]
                                ? `${searchId}-option-${results[activeResult].code}`
                                : undefined
                        }
                        aria-autocomplete="list"
                        aria-label="Find a course on the map"
                        data-testid="map-search"
                        value={query}
                        onChange={(event) => {
                            setQuery(event.target.value);
                            setActiveResult(0);
                            setResultsOpen(true);
                        }}
                        onFocus={() => setResultsOpen(true)}
                        onBlur={() => setTimeout(() => setResultsOpen(false), 150)}
                        onKeyDown={handleSearchKey}
                        placeholder="Find a course by name or code"
                        className="h-10 w-full rounded-lg border border-[#dde3ec] bg-white pl-9 pr-9 text-sm font-bold text-[#222d32] placeholder:font-semibold placeholder:text-[#8a94a3] focus-visible:border-[#dc4835] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#dc4835]/30"
                    />
                    {query && (
                        <button
                            type="button"
                            onClick={() => setQuery("")}
                            aria-label="Clear search"
                            className="absolute right-1 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-[#5a6472] hover:bg-[#edf1f6] hover:text-[#dc4835] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#dc4835]"
                        >
                            <X className="h-4 w-4" />
                        </button>
                    )}
                    {showResults && (
                        <ul
                            id={`${searchId}-results`}
                            role="listbox"
                            aria-label="Matching courses"
                            className="absolute left-0 right-0 top-full z-40 mt-1 max-h-72 overflow-y-auto rounded-xl border-2 border-[#dde3ec] bg-white p-1 shadow-xl"
                        >
                            {results.length === 0 && (
                                <li className="px-3 py-2.5 text-xs font-bold text-[#5a6472]">No course matches</li>
                            )}
                            {results.map((result, index) => (
                                <li
                                    key={result.code}
                                    id={`${searchId}-option-${result.code}`}
                                    role="option"
                                    aria-selected={index === activeResult}
                                    data-testid="map-search-result"
                                    onMouseDown={(event) => event.preventDefault()}
                                    onClick={() => pickResult(result.code)}
                                    onMouseEnter={() => setActiveResult(index)}
                                    className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-3 py-2 ${
                                        index === activeResult ? "bg-[#fdf0ee]" : "hover:bg-[#f4f6f9]"
                                    }`}
                                >
                                    <span className="min-w-0 flex-1">
                                        <span className="block truncate text-sm font-bold text-[#222d32]">{result.name}</span>
                                        <span className="font-mono text-[11px] font-bold text-[#92604c]">{result.code}</span>
                                    </span>
                                    <span className="shrink-0 rounded bg-[#edf1f6] px-1.5 py-0.5 text-[10px] font-black text-[#5a6472]">
                                        Year {result.level}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>

                <div
                    role="group"
                    aria-label="Highlight courses by status"
                    className="flex rounded-lg border border-[#dde3ec] bg-[#edf1f6] p-0.5"
                >
                    {STATUS_FILTERS.map((option) => (
                        <button
                            key={option.value}
                            type="button"
                            aria-pressed={statusFilter === option.value}
                            data-testid={`map-status-${option.value}`}
                            onClick={() => setStatusFilter(option.value)}
                            className={`${CHIP_BUTTON} flex-1 sm:flex-none ${
                                statusFilter === option.value
                                    ? "bg-[#dc4835] text-white shadow-sm"
                                    : "text-[#5a6472] hover:text-[#dc4835]"
                            }`}
                        >
                            {option.label}
                        </button>
                    ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 sm:ml-auto sm:flex-nowrap">
                    <div
                        role="group"
                        aria-label="Map style"
                        className="flex rounded-lg border border-[#dde3ec] bg-[#edf1f6] p-0.5"
                    >
                        {([
                            { value: "overview" as const, label: "Overview", icon: <Network className="h-3.5 w-3.5" /> },
                            { value: "columns" as const, label: "Columns", icon: <Columns3 className="h-3.5 w-3.5" /> },
                        ]).map((option) => (
                            <button
                                key={option.value}
                                type="button"
                                aria-pressed={variant === option.value}
                                data-testid={`map-variant-${option.value}`}
                                onClick={() => chooseVariant(option.value)}
                                className={`${CHIP_BUTTON} gap-1 ${
                                    variant === option.value
                                        ? "bg-white text-[#dc4835] shadow-sm"
                                        : "text-[#5a6472] hover:text-[#dc4835]"
                                }`}
                            >
                                {option.icon}
                                {option.label}
                            </button>
                        ))}
                    </div>
                    {layout.years.length > 0 && (
                    <div role="group" aria-label="Jump to year" className="order-last flex w-full gap-1 sm:order-none sm:w-auto">
                        {layout.years.map((year) => (
                            <button
                                key={year.level}
                                type="button"
                                onClick={() => showYear(year.level)}
                                aria-label={`Show Year ${year.level}`}
                                aria-current={currentYear === year.level ? "true" : undefined}
                                data-testid={`map-year-${year.level}`}
                                className={`${CHIP_BUTTON} flex-1 border sm:flex-none ${
                                    currentYear === year.level
                                        ? "border-[#dc4835] bg-[#fdf0ee] text-[#dc4835]"
                                        : "border-[#dde3ec] bg-white text-[#5a6472] hover:border-[#dc4835] hover:text-[#dc4835]"
                                }`}
                            >
                                Y{year.level}
                            </button>
                        ))}
                    </div>
                    )}
                    <div className="flex items-center gap-1">
                        {!compact && zoomButtons}
                        <button type="button" onClick={() => fitAll()} aria-label="Show the whole map" title="Show the whole map (0)" data-testid="map-fit" className={ICON_BUTTON}>
                            <ScanSearch className="h-4 w-4" />
                        </button>
                        <button
                            type="button"
                            onClick={() => setIsFullscreen((value) => !value)}
                            aria-label={isFullscreen ? "Exit full screen" : "Full screen"}
                            aria-pressed={isFullscreen}
                            title={isFullscreen ? "Exit full screen (Esc)" : "Full screen"}
                            data-testid="map-fullscreen"
                            className={`${ICON_BUTTON} ${isFullscreen ? "!border-[#dc4835] !bg-[#dc4835] !text-white" : ""}`}
                        >
                            {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
                        </button>
                    </div>
                </div>
            </div>

            {/* Canvas */}
            <div ref={canvasRef} className={canvasClass} onKeyDown={handleCanvasKey}>
                <ReactFlow
                    nodes={nodes}
                    edges={edges}
                    nodeTypes={nodeTypes}
                    edgeTypes={edgeTypes}
                    onInit={handleInit}
                    onMove={(_event, view) => updateCurrentYear(view)}
                    minZoom={0.15}
                    maxZoom={1.6}
                    translateExtent={translateExtent}
                    nodesDraggable={false}
                    nodesConnectable={false}
                    elementsSelectable={false}
                    edgesFocusable={false}
                    zoomOnScroll={isFullscreen}
                    preventScrolling={isFullscreen}
                    zoomOnDoubleClick={false}
                    zoomOnPinch
                    panOnDrag
                    onNodeClick={(_event, node) => {
                        if (!isCourseNode(node)) return;
                        selectCourse(focusCode === node.id ? null : node.id);
                    }}
                    onNodeMouseEnter={(_event, node) => {
                        if (!compact && isCourseNode(node)) setHoveredCode(node.id);
                    }}
                    onNodeMouseLeave={() => setHoveredCode(null)}
                    onPaneClick={() => {
                        onFocus(null);
                        setHoveredCode(null);
                    }}
                    proOptions={{ hideAttribution: true }}
                    className={canvasTone}
                >
                    <Background
                        variant={BackgroundVariant.Dots}
                        gap={24}
                        size={1.2}
                        color="#cbd5e1"
                    />
                    {/* The overview already shows everything, so it needs no minimap. */}
                    {!compact && !isOverview && (
                        <MiniMap
                            nodeColor={miniMapNodeColor}
                            nodeStrokeWidth={0}
                            nodeBorderRadius={6}
                            maskColor="rgba(34,45,50,0.08)"
                            pannable
                            zoomable
                            ariaLabel="Map overview"
                            position="bottom-left"
                            className="!m-3 !rounded-xl !border-2 !border-[#dde3ec] !bg-white/95 !shadow-md"
                            style={{ width: 180, height: 110 }}
                        />
                    )}
                </ReactFlow>

                {compact && (
                    <div className="absolute bottom-3 left-3 z-10 flex flex-col-reverse gap-2">{zoomButtons}</div>
                )}

                {/* Legend */}
                <div className={`pointer-events-none absolute right-3 z-10 flex justify-end ${focusNode ? "hidden" : "bottom-3"}`}>
                    <div className="pointer-events-auto max-w-[calc(100vw-3rem)] rounded-xl border border-[#dde3ec] bg-white/95 text-[11px] font-bold text-[#5a6472] shadow-sm backdrop-blur">
                        <button
                            type="button"
                            onClick={() => setLegendOpen((value) => !value)}
                            aria-expanded={legendOpen}
                            className="flex min-h-9 w-full items-center justify-between gap-2 rounded-xl px-3 py-1.5 text-[11px] font-black uppercase tracking-wider text-[#222d32] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#dc4835]"
                        >
                            <span className="flex items-center gap-1.5">
                                Legend
                                {isOverview && !legendOpen && (
                                    <span className="flex gap-0.5" aria-hidden>
                                        {[1, 2, 3, 4].map((level) => (
                                            <span key={level} className={`h-2.5 w-2.5 rounded-full ${YEAR_SWATCH[level]}`} />
                                        ))}
                                    </span>
                                )}
                            </span>
                            <ChevronDown className={`h-3.5 w-3.5 transition-transform ${legendOpen ? "rotate-180" : ""}`} />
                        </button>
                        {legendOpen && (
                            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 px-3 pb-2.5">
                                {isOverview ? (
                                    <>
                                        {[1, 2, 3, 4].map((level) => (
                                            <span key={level} className="flex items-center gap-1.5">
                                                <span className={`h-3 w-3 rounded-full ${YEAR_SWATCH[level]}`} />
                                                {YEAR_COLORS[level].label}
                                            </span>
                                        ))}
                                        <span className="flex items-center gap-1.5">
                                            <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#0da55a] text-white"><Check className="h-2.5 w-2.5" strokeWidth={3} /></span>Done
                                        </span>
                                        <span className="flex items-center gap-1.5">
                                            <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#8a94a3] text-white"><Lock className="h-2 w-2" strokeWidth={3} /></span>Locked
                                        </span>
                                    </>
                                ) : (
                                    <>
                                        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#2563eb]" />Available</span>
                                        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#b4becb]" />Locked</span>
                                        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#0da55a]" />Done</span>
                                        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#f39c14]" />In progress</span>
                                    </>
                                )}
                                <span className="flex items-center gap-1.5"><span className="h-0.5 w-5 bg-[#2563eb]" />Needs</span>
                                <span className="flex items-center gap-1.5"><span className="h-0.5 w-5 bg-[#059669]" />Unlocks</span>
                                <span className="col-span-2 flex items-center gap-1.5"><span className="w-5 border-t-2 border-dashed border-[#8a94a3]" />Either one of these</span>
                                <span className="col-span-2 pt-1 text-[10px] font-semibold text-[#8a94a3]">
                                    {compact
                                        ? "Pinch or + to zoom in on a path · tap a course for details"
                                        : "Drag to move · Ctrl + scroll to zoom · arrow keys move between courses"}
                                </span>
                            </div>
                        )}
                    </div>
                </div>

                {/* Overview: a slim bar names the course and leaves the whole map visible. */}
                {focusNode && focusStatus && isOverview && !detailsExpanded && (
                    <div
                        data-testid="map-focus-bar"
                        className={`absolute bottom-2 right-2 z-20 flex items-center gap-2 rounded-xl border-2 border-[#dde3ec] bg-white p-2 pl-3 shadow-xl ${
                            compact ? "left-16" : "left-1/2 w-[min(36rem,calc(100%-1rem))] -translate-x-1/2"
                        }`}
                    >
                        <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-black text-[#222d32]">{focusNode.course.name}</p>
                            <p className="truncate text-[11px] font-bold text-[#5a6472]">
                                <span className="text-[#1d4ed8]">Needs {focusNode.prereqCodes.length}</span>
                                {" · "}
                                <span className="text-[#047857]">Unlocks {focusNode.dependents.length}</span>
                                {" · "}
                                {statusWord(focusStatus)}
                            </p>
                        </div>
                        <button
                            type="button"
                            data-testid="map-open-details"
                            onClick={() => setExpandedFor(focusCode)}
                            className="h-10 shrink-0 cursor-pointer rounded-lg bg-[#dc4835] px-3 text-sm font-black text-white transition-colors hover:bg-[#c23d2c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#dc4835] focus-visible:ring-offset-2"
                        >
                            Details
                        </button>
                        <button
                            type="button"
                            onClick={() => onFocus(null)}
                            aria-label="Clear course focus"
                            className={ICON_BUTTON}
                        >
                            <X className="h-4 w-4" />
                        </button>
                    </div>
                )}

                {/* Details panel: side panel on desktop, bottom sheet on phones */}
                {focusNode && focusState && focusStatus && (!isOverview || detailsExpanded) && (
                    <section
                        aria-label={`${focusNode.course.name} details`}
                        data-testid="map-details"
                        className={`absolute z-20 overflow-y-auto border-2 border-[#dde3ec] bg-white shadow-2xl ${
                            compact
                                ? "inset-x-0 bottom-0 max-h-[55%] rounded-t-2xl px-4 pt-4"
                                : "right-3 top-3 max-h-[calc(100%-1.5rem)] w-80 rounded-xl px-4 pt-4"
                        }`}
                    >
                        {compact && <div className="mx-auto -mt-1 mb-3 h-1 w-10 rounded-full bg-[#dde3ec]" aria-hidden />}
                        <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                                <h3 className="text-base font-black leading-tight text-[#222d32]">{focusNode.course.name}</h3>
                                <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-[#5a6472]">
                                    <span className="font-mono text-[#92604c]">{focusNode.code}</span>
                                    <span>{focusNode.course.ch} CH</span>
                                    <span>Year {focusNode.course.level ?? 1}</span>
                                    <FrameworkBadge framework={focusNode.course.framework} />
                                    <span className="rounded-full bg-[#edf1f6] px-2 py-0.5 text-[10px] font-black uppercase tracking-wide text-[#222d32]">
                                        {statusWord(focusStatus)}
                                    </span>
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => onFocus(null)}
                                aria-label="Clear course focus"
                                className={ICON_BUTTON}
                            >
                                <X className="h-4 w-4" />
                            </button>
                        </div>

                        {focusState.isLocked && focusState.lockReason && (
                            <p className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs font-bold text-amber-900">
                                <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" aria-hidden />
                                {focusState.lockReason}
                            </p>
                        )}

                        <div className="mt-3">
                            <p className="text-[11px] font-black uppercase tracking-wider text-[#2563eb]">
                                Needs {focusNode.prereqCodes.length === 0 && focusNode.gates.length === 0 ? "nothing" : ""}
                            </p>
                            {focusNode.prereqCodes.length > 0 && (
                                <div className="mt-1.5 flex flex-wrap gap-1.5">
                                    {focusNode.prereqCodes.map((code) => {
                                        const node = graph.nodes.get(code);
                                        const done = completedCodes.has(code);
                                        if (!node) {
                                            return (
                                                <span
                                                    key={code}
                                                    title="This course is not part of your study plan's catalog"
                                                    className="flex min-h-9 items-center rounded-lg border border-dashed border-[#c9d3e0] bg-[#f8fafc] px-2.5 text-xs font-bold text-[#5a6472]"
                                                >
                                                    {code} · not in this plan
                                                </span>
                                            );
                                        }
                                        return (
                                            <button
                                                key={code}
                                                type="button"
                                                onClick={() => {
                                                    selectCourse(code, { jump: true });
                                                    focusNodeElement(code);
                                                }}
                                                className="flex min-h-9 items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-left text-xs font-bold text-blue-900 hover:border-blue-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] cursor-pointer"
                                            >
                                                {done && <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#0da55a]" aria-label="done" />}
                                                {node.course.name}
                                            </button>
                                        );
                                    })}
                                </div>
                            )}
                            {focusNode.gates.length > 0 && (
                                <ul className="mt-1.5 space-y-1">
                                    {focusNode.gates.map((gate) => (
                                        <li key={gate.label} className="text-xs font-bold text-[#92604c]">
                                            {gate.label}
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>

                        <div className="mt-3">
                            <p className="text-[11px] font-black uppercase tracking-wider text-[#059669]">
                                Unlocks {focusNode.dependents.length === 0 ? "nothing directly" : ""}
                            </p>
                            {focusNode.dependents.length > 0 && (
                                <div className="mt-1.5 flex flex-wrap gap-1.5">
                                    {focusNode.dependents.map((code) => (
                                        <button
                                            key={code}
                                            type="button"
                                            onClick={() => {
                                                selectCourse(code, { jump: true });
                                                focusNodeElement(code);
                                            }}
                                            className="flex min-h-9 items-center rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-left text-xs font-bold text-emerald-900 hover:border-emerald-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#059669] cursor-pointer"
                                        >
                                            {graph.nodes.get(code)?.course.name ?? code}
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>

                        <div className="sticky bottom-0 -mx-4 mt-4 flex items-center gap-2 border-t border-[#dde3ec] bg-white px-4 pb-4 pt-3">
                            <button
                                type="button"
                                onClick={() => onToggleCourse(focusNode.code)}
                                disabled={focusState.isLocked && !focusState.isCompleted}
                                data-testid="map-toggle-course"
                                className={`flex h-11 flex-1 items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-black transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#dc4835] disabled:cursor-not-allowed disabled:bg-[#edf1f6] disabled:text-[#8a94a3] cursor-pointer ${
                                    focusState.isCompleted
                                        ? "bg-emerald-100 text-emerald-900 hover:bg-emerald-200"
                                        : "bg-[#dc4835] text-white hover:bg-[#c43d2b]"
                                }`}
                            >
                                <CheckCircle2 className="h-4 w-4" />
                                {focusState.isCompleted ? "Mark not completed" : "Mark completed"}
                            </button>
                            {notesOn && <button
                                type="button"
                                onClick={() => onOpenNotes(focusNode.course)}
                                className="flex h-11 items-center gap-1.5 rounded-lg border border-[#dde3ec] px-3 text-sm font-bold text-[#5a6472] hover:border-[#dc4835] hover:text-[#dc4835] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#dc4835] cursor-pointer"
                            >
                                <FileText className="h-4 w-4" /> Notes
                            </button>}
                        </div>
                    </section>
                )}
            </div>
        </div>
    );
}

export default memo(function DependencyMap(props: Readonly<DependencyMapProps>) {
    return (
        <ReactFlowProvider>
            <DependencyMapContent {...props} />
        </ReactFlowProvider>
    );
});
