"use client";

/**
 * First-party usage analytics (client side). Fire-and-forget: nothing here
 * ever throws, waits, or changes what the page does.
 *
 * - Page views: one per route, plus the screens of the single-page tracker
 *   at "/" (landing, login, major-select, tracker).
 * - Engaged time: visible time on a page, sent when the tab is hidden or the
 *   page changes. Summed per session on the server.
 * - Features: trackFeature("ai_suggest_click"), at most once per page view
 *   per feature (so ten clicks in a row count as one use).
 */
import { useEffect } from "react";
import type { FeatureName, HomeScreen } from "./analytics-shared";

const ENDPOINT = "/api/analytics/collect";

type Payload =
    | { type: "page_view"; path: string; screen?: string; referrer?: string; utm_source?: string }
    | { type: "feature"; name: FeatureName; path: string; screen?: string }
    | { type: "page_leave"; path: string; screen?: string; engaged_ms: number };

let currentPath: string | null = null;
let currentScreen: HomeScreen | null = null;
let visibleSince: number | null = null;
let engagedMs = 0;
let sentFeatures = new Set<string>();
let firstView = true;
let listenersReady = false;

function send(payload: Payload) {
    if (typeof window === "undefined") return;
    try {
        const body = JSON.stringify(payload);
        if (typeof navigator.sendBeacon === "function" && navigator.sendBeacon(ENDPOINT, new Blob([body], { type: "application/json" }))) {
            return;
        }
        void fetch(ENDPOINT, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body,
            keepalive: true,
            credentials: "same-origin",
        }).catch(() => {});
    } catch {
        /* analytics must never affect the page */
    }
}

function screenFor(path: string): HomeScreen | undefined {
    return path === "/" && currentScreen ? currentScreen : undefined;
}

/** Sends the visible time collected so far for the current page, then restarts the count. */
function flushEngaged() {
    if (!currentPath) return;
    if (visibleSince !== null) {
        engagedMs += Date.now() - visibleSince;
        visibleSince = document.visibilityState === "visible" ? Date.now() : null;
    }
    const ms = Math.round(engagedMs);
    engagedMs = 0;
    if (ms >= 1000) send({ type: "page_leave", path: currentPath, screen: screenFor(currentPath), engaged_ms: ms });
}

function ensureListeners() {
    if (listenersReady || typeof window === "undefined") return;
    listenersReady = true;
    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "hidden") flushEngaged();
        else visibleSince = Date.now();
    });
    window.addEventListener("pagehide", flushEngaged);
}

function startPage(path: string) {
    ensureListeners();
    flushEngaged();
    currentPath = path;
    sentFeatures = new Set();
    engagedMs = 0;
    visibleSince = document.visibilityState === "visible" ? Date.now() : null;

    const payload: Payload = { type: "page_view", path, screen: screenFor(path) };
    if (firstView) {
        // Where the visit came from: only on the first page of the visit.
        firstView = false;
        if (document.referrer) payload.referrer = document.referrer;
        try {
            const utm = new URLSearchParams(window.location.search).get("utm_source");
            if (utm) payload.utm_source = utm;
        } catch { /* ignore */ }
    }
    send(payload);
}

/** Route change (called by AnalyticsTracker). "/" is reported by its screens instead. */
export function trackRoute(path: string) {
    if (path.startsWith("/admin")) {
        // Admin pages are never recorded; also stop counting the last public page.
        flushEngaged();
        currentPath = null;
        currentScreen = null;
        return;
    }
    if (path === "/") {
        currentScreen = null;
        return;
    }
    currentScreen = null;
    startPage(path);
}

/** A screen of the single-page tracker at "/" became visible. */
export function trackHomeScreen(screen: HomeScreen) {
    if (typeof window === "undefined" || window.location.pathname !== "/") return;
    if (currentPath === "/" && currentScreen === screen) return;
    currentScreen = screen;
    startPage("/");
}

/** A feature was used. Counted once per page view per feature. */
export function trackFeature(name: FeatureName) {
    if (typeof window === "undefined" || window.location.pathname.startsWith("/admin")) return;
    if (sentFeatures.has(name)) return;
    sentFeatures.add(name);
    const path = currentPath ?? window.location.pathname;
    send({ type: "feature", name, path, screen: screenFor(path) });
}

/** Reports `name` whenever `when` becomes true (a dialog opens, a view shows). */
export function useTrackWhen(name: FeatureName, when: boolean) {
    useEffect(() => {
        if (when) trackFeature(name);
    }, [name, when]);
}
