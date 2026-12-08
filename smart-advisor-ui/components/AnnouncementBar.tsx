"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { X } from "lucide-react";
import RichText from "@/components/RichText";
import { useAnnouncements } from "@/components/SiteDataProvider";
import { dismissKey, type AnnouncementTone } from "@/lib/academic-calendar";
import { isSafeHref } from "@/lib/site-pages";
import { safeStorage } from "@/lib/safe-storage";

const STORAGE_KEY = "mubx_dismissed_announcements";

const TONES: Record<AnnouncementTone, string> = {
    info: "bg-[#43aad7]/10 text-[#1d5f7c] border-[#43aad7]/25",
    success: "bg-[#0da55a]/10 text-[#0b6b3c] border-[#0da55a]/25",
    warning: "bg-amber-400/15 text-amber-900 border-amber-400/40",
    urgent: "bg-[#dc4835] text-white border-[#dc4835]",
};

/**
 * Admin announcements (Admin → Announcements), shown at the top of every
 * public page while their dates are live. Closable ones are remembered on
 * this device; editing the text shows it again.
 */
export default function AnnouncementBar() {
    const items = useAnnouncements();
    const pathname = usePathname();
    const [dismissed, setDismissed] = useState<string[]>([]);

    useEffect(() => {
        try {
            const saved = JSON.parse(safeStorage.get(STORAGE_KEY) ?? "[]");
            if (Array.isArray(saved)) setDismissed(saved.filter((v) => typeof v === "string"));
        } catch {
            /* ignore */
        }
    }, []);

    const visible = pathname?.startsWith("/admin")
        ? []
        : items.filter((a) => !(a.dismissible && dismissed.includes(dismissKey(a))));
    const shown = visible.length > 0;
    const ref = useRef<HTMLDivElement>(null);

    // Headers fixed/sticky to the top sit below the bar: they use
    // top: var(--announce-h). Keep it equal to the bar's real height.
    useEffect(() => {
        const root = document.documentElement;
        const el = ref.current;
        if (!shown || !el) {
            root.style.setProperty("--announce-h", "0px");
            return;
        }
        const update = () => root.style.setProperty("--announce-h", `${el.offsetHeight}px`);
        update();
        const ro = new ResizeObserver(update);
        ro.observe(el);
        return () => {
            ro.disconnect();
            root.style.setProperty("--announce-h", "0px");
        };
    }, [shown]);

    if (!shown) return null;

    const dismiss = (key: string) => {
        // Keep the list short: only keys of announcements that still exist.
        const live = new Set(items.map(dismissKey));
        const next = [...dismissed.filter((k) => live.has(k)), key];
        setDismissed(next);
        safeStorage.set(STORAGE_KEY, JSON.stringify(next));
    };

    return (
        <div ref={ref} className="sticky top-0 z-[70]">
            {visible.map((a) => {
                const key = dismissKey(a);
                const urgent = a.tone === "urgent";
                return (
                    <div key={a.id} role="status" className={`flex items-center justify-center gap-3 border-b px-4 py-2 text-xs font-semibold sm:text-sm ${TONES[a.tone] ?? TONES.info}`}>
                        <p className="min-w-0 text-center leading-snug">
                            <RichText text={a.text} email="" strongClass="font-bold" />
                            {a.linkUrl && a.linkLabel && isSafeHref(a.linkUrl) && (
                                <a href={a.linkUrl} className={`ml-2 underline underline-offset-2 ${urgent ? "text-white" : ""}`}
                                    {...(/^https?:/i.test(a.linkUrl) ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
                                    {a.linkLabel}
                                </a>
                            )}
                        </p>
                        {a.dismissible && (
                            <button type="button" onClick={() => dismiss(key)} aria-label="Close announcement"
                                className={`shrink-0 rounded-md p-1 transition-colors ${urgent ? "hover:bg-white/20" : "hover:bg-black/5"}`}>
                                <X className="h-4 w-4" />
                            </button>
                        )}
                    </div>
                );
            })}
        </div>
    );
}
