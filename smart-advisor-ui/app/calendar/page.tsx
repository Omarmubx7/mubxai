import type { Metadata } from "next";
import Link from "next/link";
import ContentPage from "@/components/ContentPage";
import { getContent } from "@/lib/content-server";
import { ammanDayKey } from "@/lib/amman-day";
import {
    EVENT_KINDS,
    formatDay,
    formatRange,
    semesterName,
    sortedSemesters,
    upcomingEvents,
    type CalendarDoc,
    type CalendarEvent,
    type CalendarSemester,
} from "@/lib/academic-calendar";
import { SITE_URL } from "@/lib/seo";
import FeatureOff from "@/components/FeatureOff";
import { pageFeatureOff } from "@/lib/features-server";

export const metadata: Metadata = {
    title: "HTU Academic Calendar — Semester Dates, Exams & Holidays",
    description:
        "Semester start and end dates, exam periods, registration and holidays for Al Hussein Technical University (HTU) students, kept up to date by MUBXAI.",
    alternates: { canonical: `${SITE_URL}/calendar` },
};

// Dates are edited in the admin dashboard (Calendar).
export const dynamic = "force-dynamic";

const KIND_LABEL = Object.fromEntries(EVENT_KINDS.map((k) => [k.value, k.label])) as Record<string, string>;
const KIND_STYLE: Record<string, string> = {
    exams: "bg-[#dc4835]/10 text-[#dc4835]",
    holiday: "bg-[#0da55a]/10 text-[#0b6b3c]",
    registration: "bg-[#43aad7]/10 text-[#1d5f7c]",
    "add-drop": "bg-[#43aad7]/10 text-[#1d5f7c]",
    deadline: "bg-amber-400/15 text-amber-900",
};

function EventRow({ e, today }: Readonly<{ e: CalendarEvent; today: string }>) {
    const past = (e.end ?? e.date) < today;
    const now = e.date <= today && today <= (e.end ?? e.date);
    return (
        <li className={`flex flex-col gap-1 px-5 py-3 sm:flex-row sm:items-center sm:gap-4 ${past ? "opacity-50" : ""}`}>
            <span className="w-52 shrink-0 text-xs font-bold text-[#222d32]">{formatRange(e.date, e.end)}</span>
            <span className="min-w-0 flex-1 text-sm text-[#222d32]">
                {e.title}
                {e.note && <span className="block text-xs text-[#5a6472]">{e.note}</span>}
            </span>
            <span className="flex shrink-0 items-center gap-2">
                {now && <span className="rounded-full bg-[#dc4835] px-2 py-0.5 text-[10px] font-black uppercase tracking-wide text-white">Now</span>}
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${KIND_STYLE[e.kind] ?? "bg-[#edf1f6] text-[#5a6472]"}`}>
                    {KIND_LABEL[e.kind] ?? e.kind}
                </span>
            </span>
        </li>
    );
}

function SemesterBlock({ s, today }: Readonly<{ s: CalendarSemester; today: string }>) {
    const events = [...s.events].sort((a, b) => a.date.localeCompare(b.date));
    const running = s.start <= today && today <= s.end;
    return (
        <section aria-labelledby={`sem-${s.type}-${s.year}`} className="space-y-3">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <h2 id={`sem-${s.type}-${s.year}`} className="text-2xl font-black tracking-tight text-[#222d32]">{semesterName(s)}</h2>
                <span className="text-sm text-[#5a6472]">{formatRange(s.start, s.end)}</span>
                {running && <span className="rounded-full bg-[#0da55a]/10 px-2 py-0.5 text-[10px] font-black uppercase tracking-wide text-[#0b6b3c]">Current semester</span>}
            </div>
            {events.length ? (
                <ul className="divide-y divide-[#dde3ec] rounded-2xl border border-[#dde3ec] bg-white">
                    {events.map((e, i) => <EventRow key={i} e={e} today={today} />)}
                </ul>
            ) : (
                <p className="text-sm text-[#5a6472]">No key dates added yet.</p>
            )}
        </section>
    );
}

export default async function CalendarPage() {
    const off = await pageFeatureOff("calendar");
    if (off) return <FeatureOff {...off} />;
    const doc = await getContent<CalendarDoc>("academic.calendar");
    const today = ammanDayKey(new Date());
    const all = sortedSemesters(doc);
    const current = all.filter((s) => s.end >= today);
    const past = all.filter((s) => s.end < today).reverse();
    const next = upcomingEvents(doc, today, 5);

    return (
        <ContentPage
            eyebrow="Academic calendar"
            title="HTU academic calendar"
            lede="Semester dates, exams, registration and holidays. Always confirm with the official HTU announcements."
        >
            {all.length === 0 ? (
                <section className="rounded-2xl border border-[#dde3ec] bg-white p-6 text-sm text-[#5a6472]">
                    Dates for the coming semester haven&apos;t been published here yet. Check the official HTU channels, or{" "}
                    <Link href="/" className="font-semibold text-[#dc4835] hover:underline">open MUBXAI</Link> to plan your courses.
                </section>
            ) : (
                <>
                    {next.length > 0 && (
                        <section aria-labelledby="coming-up" className="space-y-3">
                            <h2 id="coming-up" className="text-2xl font-black tracking-tight text-[#222d32]">Coming up</h2>
                            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                                {next.map((e, i) => (
                                    <div key={i} className="rounded-2xl border border-[#dde3ec] bg-white p-4">
                                        <p className="text-[11px] font-black uppercase tracking-wide text-[#dc4835]">{formatDay(e.date, true)}</p>
                                        <p className="mt-1 text-sm font-bold text-[#222d32]">{e.title}</p>
                                        <p className="mt-1 text-xs text-[#5a6472]">{e.semester}{e.end && e.end !== e.date ? ` · until ${formatDay(e.end)}` : ""}</p>
                                    </div>
                                ))}
                            </div>
                        </section>
                    )}
                    {current.map((s) => <SemesterBlock key={`${s.type}-${s.year}`} s={s} today={today} />)}
                    {past.length > 0 && (
                        <details className="rounded-2xl border border-[#dde3ec] bg-white/60 p-5">
                            <summary className="cursor-pointer text-sm font-bold text-[#222d32]">Past semesters ({past.length})</summary>
                            <div className="mt-6 space-y-10">
                                {past.map((s) => <SemesterBlock key={`${s.type}-${s.year}`} s={s} today={today} />)}
                            </div>
                        </details>
                    )}
                </>
            )}
        </ContentPage>
    );
}
