/**
 * Admin-editable site pages: shapes, the original text (bundled defaults) and
 * small helpers. Client-safe (no server imports).
 *
 * Text fields are plain text with a tiny, safe markup (no HTML):
 *   **bold**   `code`   [link text](https://… | /path | mailto:…)   {email}
 * {email} becomes the contact email from Settings.
 */

export const PAGE_ICONS = [
    { value: "", label: "No icon" },
    { value: "check", label: "Check" },
    { value: "alert", label: "Alert" },
    { value: "help", label: "Question" },
    { value: "shield-alert", label: "Shield (warning)" },
    { value: "shield", label: "Shield" },
    { value: "lock", label: "Lock" },
    { value: "eye-off", label: "Eye (hidden)" },
    { value: "file", label: "Document" },
    { value: "share", label: "Share" },
    { value: "user", label: "Person" },
    { value: "refresh", label: "Refresh" },
    { value: "info", label: "Info" },
    { value: "mail", label: "Mail" },
] as const;
export type PageIcon = Exclude<(typeof PAGE_ICONS)[number]["value"], "">;

export type PageBlock =
    | { kind: "text"; text: string }
    | { kind: "list"; items: string[] }
    | { kind: "box"; tone?: "plain" | "accent"; title?: string; text?: string; items?: string[] }
    | { kind: "cards"; cards: Array<{ title: string; body: string }> };

export interface PageSection {
    heading: string;
    icon?: PageIcon;
    /** Link name for #anchors, e.g. "analytics" → /privacy#analytics. */
    anchor?: string;
    blocks: PageBlock[];
}

export interface PageDoc {
    eyebrow?: string;
    title: string;
    lede?: string;
    /** "Last updated" date, YYYY-MM-DD. */
    updated?: string;
    sections: PageSection[];
    /** Closing line, e.g. "Questions? Contact us at {email}". */
    contact?: string;
}

export interface FaqItem {
    question: string;
    answer: string;
    /** Also shown on the home page (and given to search engines and AI tools). */
    home?: boolean;
}
export interface FaqDoc {
    title: string;
    lede: string;
    groups: Array<{ title: string; items: FaqItem[] }>;
}

export interface HomeDoc {
    badge: string;
    tagline: string;
    /** Small pill under the tagline; empty hides it. */
    poweredBy: string;
    features: Array<{ title: string; description: string }>;
    whatIs: { eyebrow: string; heading: string; paragraphs: string[] };
    steps: { eyebrow: string; heading: string; items: Array<{ title: string; body: string }> };
    majors: { eyebrow: string; heading: string };
    faq: { eyebrow: string; heading: string };
    about: { heading: string; text: string };
}

/** What the home page needs (passed from the server page to the client). */
export interface LandingContent {
    home: HomeDoc;
    faq: FaqItem[];
    email: string;
}

export interface FooterDoc {
    tagline: string;
    creditText: string;
    creditLabel: string;
    creditUrl: string;
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

/** Links allowed in page text: http(s), mailto, or a path on this site. */
export function isSafeHref(href: string): boolean {
    return /^(https?:\/\/[^\s]+|mailto:[^\s]+|\/(?!\/)[^\s]*|#[a-z0-9-]+)$/i.test(href);
}

export const INLINE_PATTERN = /\*\*(.+?)\*\*|`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)|\{email\}/g;

/** Text without markup (for search-engine data and the public API). */
export function plainText(text: string, email: string): string {
    return text.replace(INLINE_PATTERN, (_m, bold, code, label) => bold ?? code ?? label ?? email);
}

/** Every link target in a text (for checks). */
export function linksIn(text: string): string[] {
    return [...text.matchAll(/\[([^\]]+)\]\(([^)\s]+)\)/g)].map((m) => m[2]);
}

/** "2026-10-15" → "October 15, 2026" (null if not a real date). */
export function formatPageDate(value: string | undefined): string | null {
    if (!value || !/^(20\d{2}|2100)-\d{2}-\d{2}$/.test(value)) return null;
    const d = new Date(`${value}T00:00:00Z`);
    if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value) return null;
    return d.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
}

/** FAQ items marked for the home page. */
export function homeFaq(doc: FaqDoc | null | undefined): FaqItem[] {
    return (doc?.groups ?? []).flatMap((g) => g.items).filter((i) => i.home);
}

/* ------------------------------------------------------------------ */
/* Original text (what the site showed before it became editable)      */
/* ------------------------------------------------------------------ */

export const DEFAULT_FAQ: FaqDoc = {
    title: "Frequently asked questions",
    lede: "Everything students ask about MUBXAI — the free GPA calculator and academic tracker for Al Hussein Technical University.",
    groups: [
        {
            title: "About MUBXAI",
            items: [
                {
                    question: "What is MUBXAI?",
                    answer:
                        "MUBXAI (also written MUBX AI) is a free academic tracker and GPA calculator for students at Al Hussein Technical University (HTU) in Amman, Jordan. It tracks completed courses, calculates GPA and CGPA on the HTU 4.0 scale, checks prerequisites, plans semesters and monitors degree progress.",
                    home: true,
                },
                {
                    question: "Is MUBXAI the same as HTUAI?",
                    answer:
                        "Yes. The product was originally called HTUAI and was renamed MUBXAI. Both names refer to the same free academic tracker at ai.mubx.dev.",
                    home: true,
                },
                {
                    question: "Who builds MUBXAI?",
                    answer:
                        "MUBXAI is built and maintained by Omar Mubaidin and the MUBX studio. It started as a student project at Al Hussein Technical University and is now used by students across the university.",
                },
                {
                    question: "Is MUBXAI an official HTU tool?",
                    answer:
                        "No. MUBXAI is an independent student-built tool. It is not operated or endorsed by Al Hussein Technical University. Always cross-check official results with HTU academic records.",
                    home: true,
                },
                {
                    question: "Is MUBXAI free?",
                    answer: "Yes. MUBXAI is 100% free. There are no premium tiers, subscriptions, ads or hidden fees.",
                    home: true,
                },
            ],
        },
        {
            title: "GPA and grades",
            items: [
                {
                    question: "How does the HTU GPA calculator work?",
                    answer:
                        "MUBXAI uses the HTU 4-point scale: D = 4.0, M = 3.2, P = 2.4 and U = 0.0. GPA is the sum of grade points multiplied by credit hours, divided by completed credit hours. In-progress and planned courses are excluded until a grade is entered.",
                    home: true,
                },
                {
                    question: "What is the difference between GPA and CGPA?",
                    answer:
                        "GPA is the average for a single semester. CGPA is cumulative across every completed semester. MUBXAI shows both and updates them whenever you change a grade.",
                },
                {
                    question: "Can I predict my GPA before finals?",
                    answer:
                        "Yes. The semester planner lets you enter expected grades for in-progress courses and preview the resulting GPA and CGPA without saving them as final.",
                },
            ],
        },
        {
            title: "Courses and majors",
            items: [
                {
                    question: "Which majors does MUBXAI support?",
                    answer:
                        "MUBXAI supports the HTU curricula for Computer Science, Data Science and AI, Cybersecurity, Game Design, Electrical Engineering, Energy Engineering, Industrial Engineering and Mechanical Engineering.",
                    home: true,
                },
                {
                    question: "Does MUBXAI check prerequisites?",
                    answer:
                        "Yes. Each course in the curriculum includes its prerequisite codes. MUBXAI marks a course as available only when its prerequisites are completed, and shows the full prerequisite chain for planning.",
                },
                {
                    question: "What if my curriculum changes?",
                    answer:
                        "MUBXAI's curriculum data is updated when HTU publishes changes. If you notice a course that is missing or outdated, report it from the app and it will be reviewed.",
                },
            ],
        },
        {
            title: "Data, privacy and Google",
            items: [
                {
                    question: "Does MUBXAI sync with Google Calendar?",
                    answer:
                        "Yes. After you connect Google Calendar, MUBXAI can push exam dates and study sessions to your calendar. It only writes the events you choose and does not read unrelated calendar data.",
                    home: true,
                },
                {
                    question: "Does MUBXAI train AI models on my data?",
                    answer:
                        "No. Your academic data is never used to train AI models and is never sold. See the privacy policy and the AI transparency page for the full details.",
                },
                {
                    question: "Do I need an account to use the GPA calculator?",
                    answer:
                        "No. The public GPA calculator works without an account. An account is only needed to save courses, grades and semester plans across devices.",
                },
            ],
        },
    ],
};

export const DEFAULT_HOME: HomeDoc = {
    badge: "Student Success Reimagined",
    tagline:
        "The free GPA calculator and academic tracker for **Al Hussein Technical University (HTU)** students — plan every semester from enrollment to graduation.",
    poweredBy: "Powered by Google Gemini",
    features: [
        {
            title: "Course Tracker",
            description: "Monitor your degree progress with automated prerequisite checking and credit hour calculation.",
        },
        {
            title: "HTU Curricula",
            description: "Built-in support for every computing and engineering major at Al Hussein Technical University.",
        },
        {
            title: "Smart Progress",
            description: "Track your GPA, completed credits, and remaining requirements in real-time.",
        },
    ],
    whatIs: {
        eyebrow: "What is MUBXAI?",
        heading: "A free academic tracker built around the HTU curriculum",
        paragraphs: [
            "MUBXAI (also written **MUBX AI**) is an independent academic planning tool for students at **Al Hussein Technical University (HTU)** in Amman, Jordan. It replaces scattered notes and spreadsheets with one dashboard for completed courses, GPA, CGPA, prerequisites and degree progress.",
            "The platform uses HTU's 4-point grading scale — D = 4.0, M = 3.2, P = 2.4 and U = 0.0 — and excludes planned or in-progress courses from GPA until a grade is entered. It is free, has no premium tier, and is built by [MUBX](https://mubx.dev).",
        ],
    },
    steps: {
        eyebrow: "How it works",
        heading: "Three steps to a clearer degree plan",
        items: [
            {
                title: "Pick your HTU major",
                body: "Choose Computer Science, Data Science & AI, Cybersecurity, Game Design, or one of the engineering programs. MUBXAI loads that major's official curriculum.",
            },
            {
                title: "Mark what you have completed",
                body: "Tap a course to mark it complete and enter your grade. MUBXAI recalculates GPA, credit hours and remaining requirements instantly.",
            },
            {
                title: "Plan the rest of your degree",
                body: "Use the semester planner to test grade scenarios, predict CGPA, and see exactly which prerequisites unlock next.",
            },
        ],
    },
    majors: { eyebrow: "Supported majors", heading: "Every HTU computing and engineering program" },
    faq: { eyebrow: "FAQ", heading: "Frequently asked questions" },
    about: {
        heading: "Built by students, for HTU students",
        text: "MUBXAI is built and maintained by Omar Mubaidin and the team at MUBX. It is an independent project and is not operated or endorsed by Al Hussein Technical University. Always confirm official results with HTU academic records.",
    },
};

export const DEFAULT_ABOUT: PageDoc = {
    eyebrow: "About",
    title: "About MUBXAI",
    lede: "MUBXAI is a free academic tracker for Al Hussein Technical University students. It is independent, student-built and maintained by the MUBX studio.",
    sections: [
        {
            heading: "Why it exists",
            anchor: "story",
            blocks: [
                {
                    kind: "text",
                    text: "HTU students plan their degrees with PDFs, printed study plans and spreadsheets. The rules are strict — prerequisites chain across levels, the grading scale is D/M/P/U rather than letter grades, and a single missed prerequisite can delay a semester. MUBXAI started as a personal tool to answer one question: what can I take next, and what will it do to my GPA?",
                },
                {
                    kind: "text",
                    text: "It grew into a full tracker used by students across the university. The goal is simple: give every HTU student the same clarity that a good academic advisor provides, for free.",
                },
            ],
        },
        {
            heading: "Who builds it",
            anchor: "team",
            blocks: [
                {
                    kind: "box",
                    text: "MUBXAI is designed and developed by **Omar Mubaidin**, founder of [MUBX](https://mubx.dev), a web engineering studio in Amman, Jordan. MUBX builds websites, e-commerce stores, web systems and AI products — MUBXAI is its education product.",
                    items: [
                        "**Product:** [ai.mubx.dev](https://ai.mubx.dev)",
                        "**Studio:** [mubx.dev](https://mubx.dev)",
                        "**Founder:** [me.mubx.dev](https://me.mubx.dev)",
                    ],
                },
            ],
        },
        {
            heading: "Independence and accuracy",
            anchor: "independence",
            blocks: [
                {
                    kind: "text",
                    text: "MUBXAI is **not an official Al Hussein Technical University product**. It is not operated, endorsed or supervised by the university. Curriculum data is compiled from published study plans and corrected by students when it drifts.",
                },
                {
                    kind: "text",
                    text: "Because of that, MUBXAI is a planning aid, not an academic record. Always confirm your official GPA, completed credits and graduation status with HTU before making decisions.",
                },
            ],
        },
        {
            heading: "Principles",
            anchor: "principles",
            blocks: [
                {
                    kind: "cards",
                    cards: [
                        {
                            title: "Free, permanently",
                            body: "No premium tier, no ads, no paywall on GPA or degree progress. Students should never pay to understand their own transcript.",
                        },
                        {
                            title: "Private by default",
                            body: "Academic data is never sold and never used to train AI models. Google Calendar access is limited to the events you choose to sync.",
                        },
                        {
                            title: "Accurate over flashy",
                            body: "Curriculum and prerequisite data are the product. When HTU changes a plan, the tracker is updated.",
                        },
                        {
                            title: "Honest about limits",
                            body: "The tool is independent and can be wrong. It tells you to verify official results instead of pretending to replace them.",
                        },
                    ],
                },
            ],
        },
    ],
};

export const DEFAULT_TERMS: PageDoc = {
    eyebrow: "Legal",
    title: "Terms of Service",
    updated: "2026-10-15",
    sections: [
        {
            heading: "Acceptance of Terms",
            icon: "check",
            blocks: [
                {
                    kind: "text",
                    text: 'By using MUBXAI (the "Service"), you agree to be bound by these Terms of Service. This Service is provided for educational organization purposes for students.',
                },
            ],
        },
        {
            heading: "Use of Service",
            icon: "alert",
            blocks: [
                {
                    kind: "text",
                    text: "You agree to use the Service only for lawful purposes. You are responsible for maintaining the confidentiality of your academic data and any integration tokens you choose to generate.",
                },
                {
                    kind: "box",
                    title: "Disclaimer",
                    text: 'While we strive for 100% accuracy, the course data and graduation requirements are provided "as is." Users should always cross-reference their progress with official University records.',
                },
            ],
        },
        {
            heading: "External Integrations",
            icon: "help",
            blocks: [
                {
                    kind: "text",
                    text: "Our integrations with Google Calendar are optional features designed to sync your academic schedule and data. Your use of these features is governed by these Terms and Google's Terms of Service.",
                },
                {
                    kind: "list",
                    items: [
                        "You maintain full ownership of your Google data.",
                        "The Service only accesses the specific scopes you authorize during the OAuth consent process.",
                        "You can revoke access at any time through your Google Account security settings.",
                    ],
                },
            ],
        },
        {
            heading: "Resources & User Uploads",
            icon: "shield-alert",
            blocks: [
                {
                    kind: "text",
                    text: "Our Resources directory lets students share course material. When you upload, you confirm that the file is shared course material — lecture slides, assignment briefs, past papers, or templates — and not your own submitted, graded, or personal academic work.",
                },
                {
                    kind: "box",
                    title: "What not to upload",
                    items: [
                        "Your own assignments, essays, reports, or personal Word documents. Sharing your own work can cause plagiarism-detection services such as Turnitin to flag both you and anyone who downloads it.",
                        "Copyrighted textbooks, paid course material, or anything you do not have the right to distribute.",
                        "Another person's work without their permission.",
                        "Solutions to an exam or assessment that is currently active.",
                        "Files containing personal or sensitive data.",
                    ],
                },
                {
                    kind: "text",
                    text: 'You are solely responsible for the content you upload. By uploading, you grant us a non-exclusive licence to store, display and distribute the file within the Service, and you confirm you have the rights to do so. We may remove content at any time, including in response to a report or a takedown request. Content is provided "as is" and may be incomplete or inaccurate.',
                },
            ],
        },
    ],
    contact: "For any inquiries regarding these terms, please contact our support team at {email}",
};

export const DEFAULT_PRIVACY: PageDoc = {
    eyebrow: "Legal",
    title: "Privacy Policy",
    updated: "2026-02-27",
    sections: [
        {
            heading: "1. Data Collection",
            icon: "lock",
            blocks: [
                { kind: "text", text: "MUBXAI collects minimal information necessary to provide academic tracking services:" },
                {
                    kind: "list",
                    items: [
                        "**Account Data:** University ID and progress logs.",
                        "**Google User Data:** When you authorize integrations, we access your **Google Calendar** to push study session and exam events.",
                    ],
                },
            ],
        },
        {
            heading: "2. Data Usage & Processing",
            icon: "eye-off",
            blocks: [
                {
                    kind: "box",
                    text: "How we use, process, and handle the **Google user data** we access:",
                    items: [
                        "**Personalized Scheduling:** We process your course dates to create calendar events for midterm and final exams. We do not read or modify unrelated calendar events.",
                        "**Limited Scope:** We only request the minimum permissions (scopes) required to perform these specific actions.",
                    ],
                },
                {
                    kind: "box",
                    tone: "accent",
                    title: "Google Limited Use Disclosure:",
                    text: "MUBXAI's use and transfer to any other app of information received from Google APIs will adhere to [Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy#limited-use-requirements), including the Limited Use requirements.",
                },
            ],
        },
        {
            heading: "3. Data Sharing, Transfer & Disclosure",
            icon: "share",
            blocks: [
                {
                    kind: "box",
                    text: "MUBXAI is committed to protecting your data. We are transparent about how your **Google user data** is handled:",
                    items: [
                        "**No Selling or Renting:** We do not sell, rent, or trade your Google user data to any third parties, advertisers, or data brokers.",
                        "**No Third-Party Sharing:** We do not share your Google user data with third-party companies, organizations, or individuals, except as described below.",
                        "**No AI Training:** Your Google user data is never used to train artificial intelligence or machine learning models.",
                        "**Service Providers:** The only transfer of your Google data is back to Google itself, through the Google Calendar API, to create exam and study session events on your behalf. No other service providers receive your Google user data.",
                        "**No Advertising:** Your Google user data is never used for serving advertisements, including retargeting, personalized, or interest-based advertising.",
                        "**No Human Reading:** MUBXAI employees and contractors do not read your Google user data unless you have given explicit, affirmative consent for a specific purpose (e.g., debugging an issue you reported), it is necessary for security purposes, or it is required by law.",
                        "**Legal Requirements:** We may disclose your data if required to do so by law or in response to valid legal requests by public authorities (e.g., a court order or government agency).",
                    ],
                },
            ],
        },
        {
            heading: "Usage Analytics & Cookies",
            icon: "eye-off",
            anchor: "analytics",
            blocks: [
                {
                    kind: "text",
                    text: "To learn which features students actually use (so we can improve or remove them), MUBXAI keeps simple usage statistics:",
                },
                {
                    kind: "list",
                    items: [
                        "**Our own counting (first-party):** two cookies, `mubx_vid` (a random visitor number, 1 year) and `mubx_sid` (a visit, ends after 30 minutes of inactivity). With them we record which pages and features are used, time spent on a page, device type, browser, country and the site that sent you. We do **not** store your IP address in these statistics, and they are never shared or sold. When you are signed in, the statistics are linked to your account.",
                        "**Microsoft Clarity (only if you accept):** heatmaps and session recordings of clicks and scrolling, using Microsoft's cookies. Student IDs, grades, GPA and notes are masked, and Clarity never runs on sign-in or admin pages. You can accept or decline from the banner, and change your choice any time with \"Cookie settings\" in the footer.",
                        "**Older visit logs:** before these statistics existed, visits were logged with the IP address and device details. Those records are kept for security and are not used for profiling.",
                    ],
                },
            ],
        },
        {
            heading: "4. Data Storage & Security",
            icon: "file",
            blocks: [
                { kind: "text", text: "We prioritize the security of your academic data:" },
                {
                    kind: "list",
                    items: [
                        "**Local Encryption:** All authentication tokens for Google services are stored securely in our encrypted database.",
                        "**No Data Selling:** We do not sell, rent, or trade your academic or personal data to third parties or AI training models.",
                        "**Server Security:** Our infrastructure uses modern industry-standard security protocols to prevent unauthorized access.",
                    ],
                },
            ],
        },
        {
            heading: "5. Data Retention & Deletion",
            icon: "shield",
            blocks: [
                { kind: "text", text: "You maintain complete control over your information:" },
                {
                    kind: "list",
                    items: [
                        "**Retention Period:** We retain your personal data and tokens only for as long as your account is active or as needed to provide you with our services.",
                        '**Self-Service Deletion:** You can delete your account and all associated data instantly through the "Settings" menu in the dashboard.',
                        "**Deletion Requests:** You may email {email} to request complete data removal. We honor all requests within 30 days.",
                        "**Token Revocation:** Disconnecting an integration immediately deletes the associated OAuth tokens from our systems.",
                    ],
                },
            ],
        },
        {
            heading: "6. Your Rights & Controls",
            icon: "user",
            blocks: [
                { kind: "text", text: "You have the following rights regarding your data:" },
                {
                    kind: "list",
                    items: [
                        "**Access:** You can request a copy of the personal data we hold about you by emailing {email}.",
                        "**Correction:** You can request correction of any inaccurate personal data.",
                        "**Deletion:** You can delete your account and all data through Settings, or request deletion via email.",
                        "**Withdraw Consent:** You can revoke MUBXAI's access to your Google account at any time through your [Google Account Permissions](https://myaccount.google.com/permissions) page or by disconnecting the integration in your MUBXAI dashboard.",
                        "**Object to Processing:** You can object to specific data processing activities by contacting us.",
                    ],
                },
            ],
        },
        {
            heading: "7. Changes to This Policy",
            icon: "refresh",
            blocks: [
                {
                    kind: "text",
                    text: "We may update this privacy policy from time to time to reflect changes in our practices or for legal, operational, or regulatory reasons.",
                },
                {
                    kind: "list",
                    items: [
                        '**Notification:** We will notify you of any material changes by updating the "Last updated" date at the top of this page and, where feasible, by providing prominent in-app notification.',
                        "**Consent for New Data Use:** If we change how we use your Google user data, we will obtain your explicit consent before implementing such changes.",
                        "**Continued Use:** Your continued use of MUBXAI after a policy update constitutes acceptance of the updated terms.",
                    ],
                },
            ],
        },
    ],
    contact:
        "If you have any questions about this policy, or if you would like to request data deletion, please contact us at {email}",
};

export const DEFAULT_FOOTER: FooterDoc = {
    tagline: "Free academic planning for Al Hussein Technical University (HTU) students",
    creditText: "Made with ❤️ by",
    creditLabel: "mubx",
    creditUrl: "https://mubx.dev",
};
