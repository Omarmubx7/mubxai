/**
 * Feature on/off switches (Admin → Features). Client-safe.
 *
 * Turning a feature off only hides it and refuses its API calls. It never
 * deletes anything: students' saved data comes back as it was when the
 * feature is turned on again.
 */

export const FEATURES = [
    {
        key: "planner",
        label: "Semester planner",
        description: "The planner home, semesters and planned courses (/planner). Account settings stay available.",
    },
    {
        key: "ai",
        label: "AI advisor",
        description: "“Suggest courses” and “Generate schedule” (Gemini). Daily limits are set in Settings.",
    },
    {
        key: "bot",
        label: "mubxbot link",
        description: "The mubxbot button in the tracker, planner and mobile menu (an external site).",
    },
    {
        key: "studyLog",
        label: "Study log",
        description: "Logging study sessions and the study log page.",
    },
    {
        key: "gamification",
        label: "XP, quests and badges",
        description: "The gamification page, quests and the leaderboard.",
    },
    {
        key: "notes",
        label: "Course and semester notes",
        description: "Notes on courses and semesters.",
    },
    {
        key: "googleCalendar",
        label: "Google Calendar sync",
        description: "Connecting Google Calendar and syncing exams and study sessions. Connected accounts stay connected.",
    },
    {
        key: "gpaCalculator",
        label: "GPA calculator",
        description: "The public /gpa-calculator page and the calculator in the tracker.",
    },
    {
        key: "calendar",
        label: "Academic calendar page",
        description: "The public /calendar page. Semester dates still pre-fill new semesters.",
    },
] as const;

export type FeatureKey = (typeof FEATURES)[number]["key"];

export interface FeatureSwitch {
    on: boolean;
    /** Shown to students instead of the feature (optional). */
    message?: string;
}

export interface FeaturesDoc {
    features: Partial<Record<FeatureKey, FeatureSwitch>>;
}

export const DEFAULT_FEATURES: FeaturesDoc = {
    features: Object.fromEntries(FEATURES.map((f) => [f.key, { on: true }])) as Record<FeatureKey, FeatureSwitch>,
};

export const FEATURE_KEYS = FEATURES.map((f) => f.key) as FeatureKey[];

export function featureLabel(key: FeatureKey): string {
    return FEATURES.find((f) => f.key === key)?.label ?? key;
}

/** On unless the admin turned it off (unknown or missing = on). */
export function isOn(doc: FeaturesDoc | null | undefined, key: FeatureKey): boolean {
    return doc?.features?.[key]?.on !== false;
}

export function offMessage(doc: FeaturesDoc | null | undefined, key: FeatureKey): string {
    return doc?.features?.[key]?.message?.trim() || `${featureLabel(key)} is turned off for now. Your saved data is safe and will be back when it returns.`;
}
