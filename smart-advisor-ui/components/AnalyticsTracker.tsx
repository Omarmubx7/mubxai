"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { trackRoute } from "@/lib/analytics";

/**
 * Reports a page view on every route change (first-party analytics, see
 * lib/analytics.ts). Replaces VisitorBeacon, which wrote throttled rows with
 * no page, visitor or session.
 */
export default function AnalyticsTracker() {
    const pathname = usePathname();

    useEffect(() => {
        if (pathname) trackRoute(pathname);
    }, [pathname]);

    return null;
}
