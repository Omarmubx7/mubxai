'use client';

/**
 * Admin editor for site announcements: a bar at the top of every public page,
 * with optional start/end days (Amman time).
 */
import DayInput from '@/components/admin/DayInput';
import { ArrowDown, ArrowUp, Megaphone, Plus, Trash2 } from 'lucide-react';
import { AdminButton, AdminCard, Field, Select, TextArea, TextInput, Toggle } from '@/components/admin/ui';
import { ContentStatus, PublishPanel, SmallButton, useContentDoc } from '@/components/admin/content-editor';
import {
    ANNOUNCEMENT_TONES,
    newAnnouncementId,
    type Announcement,
    type AnnouncementTone,
    type AnnouncementsDoc,
} from '@/lib/academic-calendar';
import { ammanDayKey } from '@/lib/amman-day';
import RichText from '@/components/RichText';

const PREVIEW: Record<AnnouncementTone, string> = {
    info: 'bg-[#43aad7]/10 text-[#1d5f7c] border-[#43aad7]/25',
    success: 'bg-[#0da55a]/10 text-[#0b6b3c] border-[#0da55a]/25',
    warning: 'bg-amber-400/15 text-amber-900 border-amber-400/40',
    urgent: 'bg-[#dc4835] text-white border-[#dc4835]',
};

function status(a: Announcement, today: string): { label: string; className: string } {
    if (a.off) return { label: 'Off', className: 'bg-[#edf1f6] text-[#5a6472]' };
    if (a.start && a.start > today) return { label: `Starts ${a.start}`, className: 'bg-[#43aad7]/10 text-[#1d5f7c]' };
    if (a.end && a.end < today) return { label: 'Ended', className: 'bg-[#edf1f6] text-[#5a6472]' };
    return { label: 'Showing now', className: 'bg-emerald-500/10 text-emerald-700' };
}

export default function AnnouncementsTab({ adminSecret }: Readonly<{ adminSecret: string }>) {
    const state = useContentDoc<AnnouncementsDoc>('site.announcements', adminSecret);
    const { doc, mutate } = state;
    const today = ammanDayKey(new Date());
    const set = (i: number, patch: Partial<Announcement>) => mutate((d) => {
        const a = d.items[i];
        Object.assign(a, patch);
        for (const k of ['linkLabel', 'linkUrl', 'start', 'end'] as const) if (!a[k]) delete a[k];
        if (!a.off) delete a.off;
    });

    return (
        <div className="space-y-6">
            <AdminCard
                title="Announcements"
                description="A bar at the top of every public page (not the admin). Use dates to show it only for a period. The maintenance banner stays in the Content tab."
                icon={<Megaphone className="h-4 w-4" />}
            >
                <ContentStatus state={state} />
            </AdminCard>

            {doc?.items.length === 0 && (
                <AdminCard title="No announcements"><p className="text-xs text-[#5a6472]">Nothing is shown. Add one below.</p></AdminCard>
            )}

            {doc?.items.map((a, i) => {
                const st = status(a, today);
                return (
                    <AdminCard key={a.id} title={`Announcement ${i + 1}`}>
                        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                            <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${st.className}`}>{st.label}</span>
                            <div className="flex gap-1">
                                <SmallButton label="Move up" onClick={() => mutate((d) => { [d.items[i - 1], d.items[i]] = [d.items[i], d.items[i - 1]]; })} disabled={i === 0}><ArrowUp className="h-3.5 w-3.5" /></SmallButton>
                                <SmallButton label="Move down" onClick={() => mutate((d) => { [d.items[i + 1], d.items[i]] = [d.items[i], d.items[i + 1]]; })} disabled={i === doc.items.length - 1}><ArrowDown className="h-3.5 w-3.5" /></SmallButton>
                                <SmallButton label="Delete announcement" danger onClick={() => { if (window.confirm('Delete this announcement? (Not live until you publish; History keeps it.)')) mutate((d) => { d.items.splice(i, 1); }); }}><Trash2 className="h-3.5 w-3.5" /></SmallButton>
                            </div>
                        </div>

                        <div className={`mb-4 rounded-lg border px-4 py-2 text-center text-xs font-semibold ${PREVIEW[a.tone]}`}>
                            {a.text ? <RichText text={a.text} email="" strongClass="font-bold" /> : 'Preview'}{a.linkLabel && <span className="ml-2 underline">{a.linkLabel}</span>}
                        </div>

                        <div className="grid gap-4">
                            <Field label="Text" hint="Supports **bold** and [links](https://…)">
                                <TextArea rows={2} value={a.text} maxLength={500} onChange={(e) => set(i, { text: e.target.value })} />
                            </Field>
                            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                                <Field label="Style"><Select value={a.tone} options={ANNOUNCEMENT_TONES} onValueChange={(v) => set(i, { tone: v as AnnouncementTone })} /></Field>
                                <Field label="First day (optional)"><DayInput value={a.start} onChange={(v) => set(i, { start: v })} /></Field>
                                <Field label="Last day (optional)"><DayInput value={a.end} onChange={(v) => set(i, { end: v })} /></Field>
                                <div />
                                <Field label="Button text (optional)"><TextInput value={a.linkLabel ?? ''} maxLength={60} placeholder="e.g. Read more" onChange={(e) => set(i, { linkLabel: e.target.value })} /></Field>
                                <div className="lg:col-span-3"><Field label="Button link (optional)" hint="https://…, or a page like /calendar"><TextInput value={a.linkUrl ?? ''} maxLength={500} onChange={(e) => set(i, { linkUrl: e.target.value.trim() })} /></Field></div>
                            </div>
                            <div className="grid gap-2 sm:grid-cols-2">
                                <Toggle checked={a.dismissible} onChange={(v) => set(i, { dismissible: v })} label="Visitors can close it" description="Remembered on their device until you change the text" />
                                <Toggle checked={!a.off} onChange={(v) => set(i, { off: !v })} label="On" description="Turn off without deleting" />
                            </div>
                        </div>
                    </AdminCard>
                );
            })}

            {doc && (
                <AdminButton variant="ghost" disabled={doc.items.length >= 20}
                    onClick={() => mutate((d) => { d.items.push({ id: newAnnouncementId(), text: '', tone: 'info', dismissible: true }); })}>
                    <Plus className="h-4 w-4" /> Add announcement
                </AdminButton>
            )}

            <PublishPanel state={state} />
        </div>
    );
}
