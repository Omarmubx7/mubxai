"use client";

import { createContext, useContext, type ReactNode } from "react";
import { MAJOR_LIST, visibleMajors, type Major } from "@/lib/majors";
import { PLAN_2008_MAJORS } from "@/lib/study-plan";
import { DEFAULT_FOOTER, type FooterDoc } from "@/lib/site-pages";
import { DEFAULT_CALENDAR, type Announcement, type CalendarDoc } from "@/lib/academic-calendar";
import { DEFAULT_FEATURES, isOn, offMessage, type FeatureKey, type FeaturesDoc } from "@/lib/features";

/**
 * Admin-editable site data that client components need right away (no extra
 * request): the majors list and which majors have an 08-and-later plan.
 * Loaded once per page by the root layout from the content store.
 */
interface SiteData {
    majors: Major[];
    plan2008Majors: readonly string[];
    footer: FooterDoc;
    calendar: CalendarDoc;
    /** Announcements live today (filtered on the server, Amman day). */
    announcements: Announcement[];
    features: FeaturesDoc;
}

const SiteDataContext = createContext<SiteData>({ majors: MAJOR_LIST, plan2008Majors: PLAN_2008_MAJORS, footer: DEFAULT_FOOTER, calendar: DEFAULT_CALENDAR, announcements: [], features: DEFAULT_FEATURES });

export function SiteDataProvider({ value, children }: Readonly<{ value: SiteData; children: ReactNode }>) {
    return <SiteDataContext.Provider value={value}>{children}</SiteDataContext.Provider>;
}

/** Every major, including hidden ones (for labels of existing students). */
export function useAllMajors(): Major[] {
    return useContext(SiteDataContext).majors;
}

/** Majors offered to students. */
export function useMajors(): Major[] {
    return visibleMajors(useContext(SiteDataContext).majors);
}

/** Majors with an 08-and-later study plan. */
export function usePlan2008Majors(): readonly string[] {
    return useContext(SiteDataContext).plan2008Majors;
}

/** Footer text. */
export function useFooter(): FooterDoc {
    return useContext(SiteDataContext).footer;
}

/** The academic calendar (semester dates and events). */
export function useCalendar(): CalendarDoc {
    return useContext(SiteDataContext).calendar;
}

/** Announcements to show today. */
export function useAnnouncements(): Announcement[] {
    return useContext(SiteDataContext).announcements;
}

/** Whether a feature is on (Admin → Features). */
export function useFeature(key: FeatureKey): boolean {
    return isOn(useContext(SiteDataContext).features, key);
}

/** The message to show when a feature is off. */
export function useFeatureOffMessage(key: FeatureKey): string {
    return offMessage(useContext(SiteDataContext).features, key);
}
