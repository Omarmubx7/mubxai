"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { safeStorage } from "@/lib/safe-storage";
import { CONSENT_KEY } from "@/lib/analytics-shared";

export const CONSENT_EVENT = "mubx-consent-change";
export const CONSENT_OPEN_EVENT = "mubx-consent-open";

/** "accepted", "declined" or null (not asked yet). */
export function readConsent(): string | null {
    const v = safeStorage.get(CONSENT_KEY);
    return v === "accepted" || v === "declined" ? v : null;
}

/** Re-opens the banner (footer "Cookie settings"). */
export function openConsentSettings() {
    window.dispatchEvent(new Event(CONSENT_OPEN_EVENT));
}

const ENABLED = Boolean(process.env.NEXT_PUBLIC_CLARITY_ID?.trim());

/**
 * Asks once whether Microsoft Clarity (heatmaps / recordings, third-party
 * cookies) may run. Until the visitor accepts, it doesn't. Shown only when
 * Clarity is configured. The app's own anonymous usage counting is
 * first-party and described on the privacy page.
 */
export default function ConsentBanner() {
    const [open, setOpen] = useState(false);

    useEffect(() => {
        if (!ENABLED) return;
        if (readConsent() === null) setOpen(true);
        const reopen = () => setOpen(true);
        window.addEventListener(CONSENT_OPEN_EVENT, reopen);
        return () => window.removeEventListener(CONSENT_OPEN_EVENT, reopen);
    }, []);

    if (!ENABLED || !open) return null;

    const choose = (value: "accepted" | "declined") => {
        safeStorage.set(CONSENT_KEY, value);
        window.dispatchEvent(new Event(CONSENT_EVENT));
        setOpen(false);
    };

    return (
        <div role="dialog" aria-live="polite" aria-label="Cookie choice"
            className="fixed bottom-4 inset-x-4 sm:left-auto sm:right-4 sm:max-w-sm z-100 rounded-2xl border border-[#dde3ec] bg-white p-4 shadow-xl">
            <p className="text-sm font-bold text-[#222d32]">Help us improve MUBXAI</p>
            <p className="mt-1 text-xs leading-relaxed text-[#5a6472]">
                With your OK we use Microsoft Clarity cookies to see how pages are used (clicks, scrolling).
                Grades, IDs and notes are hidden from it. You can change this any time.{" "}
                <Link href="/privacy#analytics" className="underline">Details</Link>
            </p>
            <div className="mt-3 flex gap-2">
                <button type="button" onClick={() => choose("accepted")}
                    className="flex-1 rounded-xl bg-[#dc4835] px-3 py-2 text-xs font-bold text-white hover:bg-[#c43a2a]">
                    Accept
                </button>
                <button type="button" onClick={() => choose("declined")}
                    className="flex-1 rounded-xl border border-[#dde3ec] px-3 py-2 text-xs font-bold text-[#222d32] hover:bg-[#edf1f6]">
                    Decline
                </button>
            </div>
        </div>
    );
}
