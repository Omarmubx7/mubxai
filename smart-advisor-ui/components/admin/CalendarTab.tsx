'use client';

/**
 * Admin editor for the academic calendar: semester dates and key events.
 * Used by the public /calendar page and to pre-fill students' new semesters.
 */
import DayInput from '@/components/admin/DayInput';
import { useState } from 'react';
import { ArrowDownUp, CalendarDays, ExternalLink, Plus, Trash2 } from 'lucide-react';
import { AdminButton, AdminCard, Field, Select, TextInput } from '@/components/admin/ui';
import { ContentStatus, PublishPanel, SmallButton, useContentDoc } from '@/components/admin/content-editor';
import {
    EVENT_KINDS,
    SEMESTER_TYPES,
    formatRange,
    guessSemesterDates,
    semesterName,
    type CalendarDoc,
    type EventKind,
    type SemesterType,
} from '@/lib/academic-calendar';
import { ammanDayKey } from '@/lib/amman-day';

const thisYear = () => Number(ammanDayKey(new Date()).slice(0, 4));
const yearOptions = (current: number) => {
    const y = thisYear();
    const list = Array.from({ length: 7 }, (_, i) => y - 2 + i);
    if (!list.includes(current)) list.push(current);
    return list.sort((a, b) => a - b).map((v) => ({ value: String(v), label: String(v) }));
};

export default function CalendarTab({ adminSecret }: Readonly<{ adminSecret: string }>) {
    const state = useContentDoc<CalendarDoc>('academic.calendar', adminSecret);
    const { doc, mutate } = state;
    const [newType, setNewType] = useState<SemesterType>('Fall');
    const [newYear, setNewYear] = useState(thisYear());

    const addSemester = () => mutate((d) => {
        const { start, end } = guessSemesterDates(newType, newYear);
        d.semesters.push({ type: newType, year: newYear, start, end, events: [] });
        d.semesters.sort((a, b) => a.start.localeCompare(b.start));
    });
    const exists = !!doc?.semesters.some((s) => s.type === newType && s.year === newYear);

    return (
        <div className="space-y-6">
            <AdminCard
                title="Academic calendar"
                description="Semester dates and key days (exams, registration, holidays). Shown on the public calendar page; when a student creates a new semester, its dates are filled in from here."
                icon={<CalendarDays className="h-4 w-4" />}
            >
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <ContentStatus state={state} />
                    <a href="/calendar" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-xs font-bold text-[#dc4835] hover:underline">
                        View live page <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                </div>
            </AdminCard>

            {doc?.semesters.map((s, si) => (
                <AdminCard key={`${si}`} title={semesterName(s)} description={formatRange(s.start, s.end)}>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1.3fr_1.3fr_auto] lg:items-end">
                        <Field label="Semester">
                            <Select value={s.type} options={[...SEMESTER_TYPES]} onValueChange={(v) => mutate((d) => { d.semesters[si].type = v as SemesterType; })} />
                        </Field>
                        <Field label="Year">
                            <Select value={String(s.year)} options={yearOptions(s.year)} onValueChange={(v) => mutate((d) => { d.semesters[si].year = Number(v); })} />
                        </Field>
                        <Field label="First day">
                            <DayInput required value={s.start} onChange={(v) => mutate((d) => { d.semesters[si].start = v; })} />
                        </Field>
                        <Field label="Last day">
                            <DayInput required value={s.end} onChange={(v) => mutate((d) => { d.semesters[si].end = v; })} />
                        </Field>
                        <div className="pb-1.5">
                            <SmallButton label="Remove this semester" danger
                                onClick={() => { if (window.confirm(`Remove ${semesterName(s)} and its ${s.events.length} dates? (Not live until you publish; History keeps the old version.)`)) mutate((d) => { d.semesters.splice(si, 1); }); }}>
                                <Trash2 className="h-3.5 w-3.5" />
                            </SmallButton>
                        </div>
                    </div>

                    <div className="mt-5 overflow-x-auto">
                        <table className="w-full min-w-[820px] text-left text-xs">
                            <thead>
                                <tr className="border-b border-[#dde3ec] text-[11px] font-bold uppercase tracking-wide text-[#5a6472]">
                                    <th className="py-2 pr-2">Key date</th>
                                    <th className="w-44 py-2 pr-2">Type</th>
                                    <th className="w-36 py-2 pr-2">First day</th>
                                    <th className="w-36 py-2 pr-2">Last day (optional)</th>
                                    <th className="py-2 pr-2">Note (optional)</th>
                                    <th className="w-8 py-2" />
                                </tr>
                            </thead>
                            <tbody>
                                {s.events.map((e, ei) => (
                                    <tr key={ei} className="border-b border-[#edf1f6] align-middle">
                                        <td className="py-1.5 pr-2"><TextInput value={e.title} maxLength={160} placeholder="e.g. Midterm exams" aria-label="Key date name" onChange={(ev) => mutate((d) => { d.semesters[si].events[ei].title = ev.target.value; })} /></td>
                                        <td className="py-1.5 pr-2"><Select value={e.kind} options={EVENT_KINDS} aria-label="Type" onValueChange={(v) => mutate((d) => { d.semesters[si].events[ei].kind = v as EventKind; })} /></td>
                                        <td className="py-1.5 pr-2"><DayInput required value={e.date} aria-label="First day" onChange={(v) => mutate((d) => { d.semesters[si].events[ei].date = v; })} /></td>
                                        <td className="py-1.5 pr-2"><DayInput value={e.end} aria-label="Last day" onChange={(v) => mutate((d) => { if (v) d.semesters[si].events[ei].end = v; else delete d.semesters[si].events[ei].end; })} /></td>
                                        <td className="py-1.5 pr-2"><TextInput value={e.note ?? ''} maxLength={300} aria-label="Note" onChange={(ev) => mutate((d) => { const v = ev.target.value; if (v) d.semesters[si].events[ei].note = v; else delete d.semesters[si].events[ei].note; })} /></td>
                                        <td className="py-1.5 text-right">
                                            <SmallButton label="Remove this date" danger onClick={() => mutate((d) => { d.semesters[si].events.splice(ei, 1); })}><Trash2 className="h-3.5 w-3.5" /></SmallButton>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                        <AdminButton variant="ghost" onClick={() => mutate((d) => { d.semesters[si].events.push({ title: '', date: s.start, kind: 'other' }); })}><Plus className="h-4 w-4" /> Add key date</AdminButton>
                        {s.events.length > 1 && (
                            <AdminButton variant="ghost" onClick={() => mutate((d) => { d.semesters[si].events.sort((a, b) => a.date.localeCompare(b.date)); })}><ArrowDownUp className="h-4 w-4" /> Sort by date</AdminButton>
                        )}
                    </div>
                </AdminCard>
            ))}

            {doc && (
                <AdminCard title="Add a semester" description="Dates start as an estimate; change them to the official ones.">
                    <div className="flex flex-wrap items-end gap-3">
                        <div className="w-40"><Field label="Semester"><Select value={newType} options={[...SEMESTER_TYPES]} onValueChange={(v) => setNewType(v as SemesterType)} /></Field></div>
                        <div className="w-32"><Field label="Year"><Select value={String(newYear)} options={yearOptions(newYear)} onValueChange={(v) => setNewYear(Number(v))} /></Field></div>
                        <AdminButton variant="ghost" onClick={addSemester} disabled={exists}><Plus className="h-4 w-4" /> Add {newType} {newYear}</AdminButton>
                        {exists && <span className="pb-2 text-[11px] text-[#5a6472]">Already in the calendar.</span>}
                    </div>
                </AdminCard>
            )}

            <PublishPanel state={state} />
        </div>
    );
}
