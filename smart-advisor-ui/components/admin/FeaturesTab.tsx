'use client';

/**
 * Admin feature switches. Turning a feature off hides it and refuses its API
 * calls; it never deletes students' data.
 */
import Link from 'next/link';
import { Power, ShieldCheck } from 'lucide-react';
import { AdminCard, Field, TextInput, Toggle } from '@/components/admin/ui';
import { ContentStatus, PublishPanel, useContentDoc } from '@/components/admin/content-editor';
import { FEATURES, isOn, offMessage, type FeatureKey, type FeaturesDoc } from '@/lib/features';

export default function FeaturesTab({ adminSecret }: Readonly<{ adminSecret: string }>) {
    const state = useContentDoc<FeaturesDoc>('site.features', adminSecret);
    const { doc, live, mutate } = state;

    const set = (key: FeatureKey, patch: { on?: boolean; message?: string }) => mutate((d) => {
        d.features ??= {};
        const cur = d.features[key] ?? { on: true };
        const next = { ...cur, ...patch };
        if (!next.message?.trim()) delete next.message;
        d.features[key] = next;
    });

    const describe = () => {
        const changes = FEATURES.filter((f) => isOn(doc, f.key) !== isOn(live, f.key))
            .map((f) => `${f.label}: ${isOn(doc, f.key) ? 'ON' : 'OFF'}`);
        return changes.length ? `${changes.join('\n')}\n\nStudents' saved data is never deleted.` : 'Only messages changed.';
    };

    return (
        <div className="space-y-6">
            <AdminCard
                title="Features"
                description="Turn parts of the site on or off. Off hides the buttons and pages and blocks the feature's requests. Nothing is deleted: students get everything back as it was when you turn it on again."
                icon={<Power className="h-4 w-4" />}
            >
                <ContentStatus state={state} />
                <p className="mt-3 flex items-start gap-2 rounded-xl bg-emerald-500/5 px-3 py-2 text-[11px] text-emerald-800">
                    <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    The course tracker, saving progress, sign-in and account settings are always on. The Resources directory has its own switches in{' '}
                    <Link href="/admin/settings" className="font-bold underline">Settings</Link>.
                </p>
            </AdminCard>

            {doc && (
                <AdminCard title="Switches">
                    <div className="divide-y divide-[#edf1f6]">
                        {FEATURES.map((f) => {
                            const on = isOn(doc, f.key);
                            const changed = on !== isOn(live, f.key);
                            return (
                                <div key={f.key} className="py-3">
                                    <div className="flex items-center gap-3">
                                        <div className="min-w-0 flex-1">
                                            <Toggle checked={on} onChange={(v) => set(f.key, { on: v })} label={f.label} description={f.description} />
                                        </div>
                                        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-black uppercase tracking-wide ${on ? 'bg-emerald-500/10 text-emerald-700' : 'bg-[#dc4835]/10 text-[#dc4835]'}`}>
                                            {on ? 'On' : 'Off'}{changed ? ' · not published' : ''}
                                        </span>
                                    </div>
                                    {!on && (
                                        <div className="mt-2 pl-0 sm:pl-4">
                                            <Field label="Message students see (optional)" hint={`Default: “${offMessage(null, f.key)}”`}>
                                                <TextInput value={doc.features?.[f.key]?.message ?? ''} maxLength={300}
                                                    placeholder="e.g. Back after the exam period."
                                                    onChange={(e) => set(f.key, { message: e.target.value })} />
                                            </Field>
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </AdminCard>
            )}

            <PublishPanel state={state} describeChanges={describe} />
        </div>
    );
}
