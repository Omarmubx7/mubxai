"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { readConsent, CONSENT_EVENT } from "@/components/ConsentBanner";

declare global {
    interface Window {
        clarity?: ((...args: unknown[]) => void) & { q?: unknown[] };
    }
}

const CLARITY_ID = process.env.NEXT_PUBLIC_CLARITY_ID?.trim();
/** Pages Clarity must never record. */
const BLOCKED = [/^\/admin/, /^\/login/];

/**
 * Microsoft Clarity (heatmaps + session recordings). Loaded only when a
 * project ID is configured AND the visitor accepted analytics cookies; it is
 * paused on admin and sign-in pages. No name, email or student ID is sent.
 *
 * The tag is added from this (trusted, nonce-loaded) bundle, so the CSP's
 * 'strict-dynamic' allows it without an inline script.
 */
export default function ClarityScript() {
    const pathname = usePathname() ?? "/";
    const [consent, setConsent] = useState<string | null>(null);

    useEffect(() => {
        setConsent(readConsent());
        const onChange = () => setConsent(readConsent());
        window.addEventListener(CONSENT_EVENT, onChange);
        return () => window.removeEventListener(CONSENT_EVENT, onChange);
    }, []);

    const blocked = BLOCKED.some((re) => re.test(pathname));

    useEffect(() => {
        if (!CLARITY_ID || !/^[a-z0-9]{6,20}$/i.test(CLARITY_ID)) return;
        const loaded = typeof window.clarity === "function";

        if (consent !== "accepted") {
            // Consent withdrawn after loading: stop recording for the rest of this visit.
            if (loaded) window.clarity?.("stop");
            return;
        }
        if (blocked) {
            if (loaded) window.clarity?.("stop");
            return;
        }
        if (loaded) {
            window.clarity?.("start");
            return;
        }

        const queue = function (...args: unknown[]) {
            (queue.q = queue.q || []).push(args);
        } as ((...args: unknown[]) => void) & { q?: unknown[] };
        window.clarity = queue;
        const tag = document.createElement("script");
        tag.async = true;
        tag.src = `https://www.clarity.ms/tag/${encodeURIComponent(CLARITY_ID)}`;
        document.head.appendChild(tag);
        window.clarity("consent");
    }, [consent, blocked]);

    return null;
}
