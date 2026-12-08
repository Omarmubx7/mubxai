'use client';

import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, GraduationCap, Plus, Trash2 } from 'lucide-react';
import { AdminButton, AdminCard, Field, Select, TextArea, TextInput, Toggle } from '@/components/admin/ui';
import { ContentStatus, PublishPanel, SmallButton, useContentDoc } from '@/components/admin/content-editor';
import { MAJOR_COLORS, MAJOR_KEY_PATTERN, SCHOOLS, type Major } from '@/lib/majors';

type MajorsDoc = { majors: Major[] };

/** "Software Engineering" -> "software_engineering" */
function keyFromName(name: string): string {
    return name.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').replace(/^(\d)/, 'm_$1').slice(0, 40);
}

export default function MajorsTab({ adminSecret }: Readonly<{ adminSecret: string }>) {
    const state = useContentDoc<MajorsDoc>('majors', adminSecret);
    const { doc, live, mutate } = state;
    const [plans, setPlans] = useState<{ legacy: string[]; p2008: string[] } | null>(null);

    // Which study plans have courses for each major (read-only info).
    useEffect(() => {
        let alive = true;
        Promise.all([
            fetch('/api/content/curriculum.legacy').then((r) => r.json()),
            fetch('/api/content/curriculum.2008').then((r) => r.json()),
        ]).then(([l, n]) => {
            if (alive) setPlans({ legacy: Object.keys(l?.majors ?? {}), p2008: Object.keys(n?.majors ?? {}) });
        }).catch(() => undefined);
        return () => { alive = false; };
    }, []);

    const publishedKeys = new Set((live?.majors ?? []).map((m) => m.key));
    const majors = doc?.majors ?? [];

    const update = (i: number, patch: Partial<Major>) => mutate((d) => {
        const m = d.majors[i];
        Object.assign(m, patch);
        if (patch.hidden === false) delete m.hidden;
    });

    const add = () => mutate((d) => {
        d.majors.push({ key: '', label: '', description: '', icon: '🎓', color: MAJOR_COLORS[0].value, school: SCHOOLS[0] });
    });

    const move = (i: number, dir: -1 | 1) => mutate((d) => {
        const j = i + dir;
        if (j < 0 || j >= d.majors.length) return;
        [d.majors[i], d.majors[j]] = [d.majors[j], d.majors[i]];
    });

    const removeNew = (i: number) => mutate((d) => { d.majors.splice(i, 1); });

    const describe = () => {
        const before = new Map((live?.majors ?? []).map((m) => [m.key, JSON.stringify(m)]));
        const added = majors.filter((m) => !before.has(m.key)).length;
        const changed = majors.filter((m) => before.has(m.key) && before.get(m.key) !== JSON.stringify(m)).length;
        return `${added} new major(s), ${changed} changed.`;
    };

    return (
        <div className="space-y-6">
            <AdminCard
                title="Majors"
                description="The majors students can pick, and how they look on the site. A major's key never changes once published, because students' saved progress is filed under it. To retire a major, hide it: existing students keep working, new students can't pick it."
                icon={<GraduationCap className="h-4 w-4" />}
            >
                <ContentStatus state={state} />
            </AdminCard>

            {doc && (
                <AdminCard title={`${majors.length} majors`} description="Order here is the order on the site.">
                    <div className="space-y-4">
                        {majors.map((m, i) => {
                            const isNew = !publishedKeys.has(m.key) || m.key === '';
                            const inLegacy = plans?.legacy.includes(m.key);
                            const in2008 = plans?.p2008.includes(m.key);
                            return (
                                <section key={i} className={`rounded-xl border p-4 ${m.hidden ? 'border-dashed border-[#c9d2de] bg-[#edf1f6]/40' : 'border-[#edf1f6]'}`}>
                                    <div className="flex flex-wrap items-start gap-4">
                                        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#dc4835]/10 text-2xl" aria-hidden>
                                            {m.icon}
                                        </div>
                                        <div className="grid min-w-0 flex-1 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                                            <div className="sm:col-span-2"><Field label="Name">
                                                <TextInput value={m.label} maxLength={80} placeholder="e.g. Software Engineering"
                                                    onChange={(e) => update(i, isNew ? { label: e.target.value, key: keyFromName(e.target.value) } : { label: e.target.value })} />
                                            </Field></div>
                                            <Field label="Key" hint={isNew ? 'Set once; used in links and saved progress' : 'Fixed'}>
                                                <TextInput value={m.key} disabled={!isNew} maxLength={41}
                                                    onChange={(e) => update(i, { key: e.target.value.toLowerCase() })}
                                                    aria-invalid={!!m.key && !MAJOR_KEY_PATTERN.test(m.key)} />
                                            </Field>
                                            <Field label="School">
                                                <Select value={m.school} options={[...SCHOOLS]} onValueChange={(v) => update(i, { school: v })} />
                                            </Field>
                                            <Field label="Icon (emoji)">
                                                <TextInput value={m.icon} maxLength={16} onChange={(e) => update(i, { icon: e.target.value })} />
                                            </Field>
                                            <div className="sm:col-span-2 lg:col-span-3">
                                                <Field label="Short description">
                                                    <TextArea rows={2} value={m.description} maxLength={300} onChange={(e) => update(i, { description: e.target.value })} />
                                                </Field>
                                            </div>
                                        </div>
                                        <div className="flex flex-col gap-1">
                                            <SmallButton label="Move up" onClick={() => move(i, -1)} disabled={i === 0}><ArrowUp className="h-3.5 w-3.5" /></SmallButton>
                                            <SmallButton label="Move down" onClick={() => move(i, 1)} disabled={i === majors.length - 1}><ArrowDown className="h-3.5 w-3.5" /></SmallButton>
                                            {isNew && (
                                                <SmallButton label="Remove this new major" danger onClick={() => removeNew(i)}><Trash2 className="h-3.5 w-3.5" /></SmallButton>
                                            )}
                                        </div>
                                    </div>
                                    <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-[#edf1f6] pt-3">
                                        <p className="text-[11px] text-[#5a6472]">
                                            Study plans:{' '}
                                            <span className={inLegacy ? 'font-semibold text-emerald-700' : ''}>07 and earlier {inLegacy ? '✓' : '—'}</span>
                                            {' · '}
                                            <span className={in2008 ? 'font-semibold text-emerald-700' : ''}>08 and later {in2008 ? '✓' : '—'}</span>
                                            {plans && !inLegacy && !in2008 && m.key && (
                                                <span className="ml-2 text-amber-700">No courses yet: add this major to a plan in Courses.</span>
                                            )}
                                        </p>
                                        <div className="w-full sm:w-72">
                                            <Toggle checked={!!m.hidden} onChange={(v) => update(i, { hidden: v })}
                                                label="Hidden" description="Not offered to new students" />
                                        </div>
                                    </div>
                                </section>
                            );
                        })}
                    </div>
                    <div className="mt-4">
                        <AdminButton variant="ghost" onClick={add}><Plus className="h-4 w-4" /> Add major</AdminButton>
                    </div>
                </AdminCard>
            )}

            <PublishPanel state={state} describeChanges={describe} />
        </div>
    );
}
