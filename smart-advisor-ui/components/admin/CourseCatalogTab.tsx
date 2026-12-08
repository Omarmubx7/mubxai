'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
    BookOpen, History, Loader2, Plus, Trash2, Upload, Save, RotateCcw, Download,
    AlertTriangle, CheckCircle2, Replace, ChevronDown, ChevronRight,
} from 'lucide-react';
import { AdminCard, AdminButton, Field, TextInput, TextArea, Select } from '@/components/admin/ui';
import { CONTENT_LABELS, type ContentKey } from '@/lib/content-keys';
import { MAJOR_LIST } from '@/lib/majors';
import { useAllMajors } from '@/components/SiteDataProvider';
import { checkContent, type ContentCheck } from '@/lib/content-schemas';

type Json = Record<string, unknown>;
type Course = { code: string; name: string; ch: number; [k: string]: unknown };
type Revision = { version: number; action: string; note: string | null; created_by: string | null; created_at: string };

type Plan = 'legacy' | '2008';
type View = 'courses' | 'rules';

const PLANS: Array<{ value: Plan; label: string }> = [
    { value: 'legacy', label: '07 and earlier' },
    { value: '2008', label: '08 and later' },
];
const VIEWS: Array<{ value: View; label: string }> = [
    { value: 'courses', label: 'Courses' },
    { value: 'rules', label: 'Degree rules' },
];

/** Which stored item each plan/view edits. 08 rules live on each major of the 2008 plan. */
function keyFor(plan: Plan, view: View): ContentKey {
    if (plan === '2008') return 'curriculum.2008';
    return view === 'rules' ? 'curriculum.rules' : 'curriculum.legacy';
}

/** Fixed choices, taken from the official study plans. */
const FRAMEWORKS = [
    { value: 'HTU', label: 'HTU' },
    { value: 'HND', label: 'HND' },
    { value: 'HNC', label: 'HNC' },
];
const TIERS = ['Generic', 'Technician', 'Technical', 'Technician/ Technical', "Bachelor's"];
const LEVELS = ['1', '2', '3', '4', '5'].map((v) => ({ value: v, label: `Level ${v}` }));
const CREDIT_HOURS = Array.from({ length: 13 }, (_, i) => ({ value: String(i), label: `${i} CH` }));
/** Major names for labels; refreshed from the live list on each render of the tab. */
const MAJOR_LABELS: Record<string, string> = Object.fromEntries(MAJOR_LIST.map((m) => [m.key, m.label]));

/** Course fields edited in the table or with their own control; anything else is under "More". */
const OWN_FIELDS = ['code', 'name', 'ch', 'level', 'framework', 'prereq', 'tier', 'theory', 'practical', 'description', 'major_keys'];
const LIST_LABELS: Record<string, string> = {
    university_requirements: 'University requirements',
    university_electives: 'University electives',
    university_elective_options: 'University elective options',
    college_requirements: 'College requirements',
    department_requirements: 'Department requirements',
    electives: 'Department electives',
    work_market_requirements: 'Work market requirements',
    apprenticeship_requirements: 'Apprenticeship',
    remedial: 'Remedial',
    notes: 'Notes',
};
const SHARED = '__shared__';

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const label = (s: string) => MAJOR_LABELS[s] ?? LIST_LABELS[s] ?? s.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
const str = (v: unknown) => (v === undefined || v === null ? '' : String(v));

/** Every course list in a plan: [where, listName, list]. */
function* allLists(doc: Json): Generator<[string, string, Course[]]> {
    const shared = (doc.shared ?? {}) as Record<string, unknown>;
    for (const [list, items] of Object.entries(shared)) if (Array.isArray(items)) yield [SHARED, list, items as Course[]];
    const majors = (doc.majors ?? {}) as Record<string, Json>;
    for (const [major, fields] of Object.entries(majors)) {
        for (const [list, items] of Object.entries(fields)) {
            if (Array.isArray(items) && list !== 'major_keys') yield [major, list, items as Course[]];
        }
    }
}

/** What changed between the live version and the edited one (by course code). */
function summarize(live: Json, edited: Json) {
    const index = (doc: Json) => {
        const m = new Map<string, string>();
        for (const [, , list] of allLists(doc)) for (const c of list) if (c?.code && !m.has(c.code)) m.set(c.code, JSON.stringify(c));
        return m;
    };
    const a = index(live), b = index(edited);
    let added = 0, removed = 0, changed = 0;
    for (const [code, v] of b) { if (!a.has(code)) added++; else if (a.get(code) !== v) changed++; }
    for (const code of a.keys()) if (!b.has(code)) removed++;
    const otherChanges = JSON.stringify(live) !== JSON.stringify(edited) && added + removed + changed === 0;
    return { added, removed, changed, otherChanges };
}

export default function CourseCatalogTab({ adminSecret }: Readonly<{ adminSecret: string }>) {
    const allMajors = useAllMajors();
    // Keep major names current for the label() helper (the tab re-renders once its data loads).
    useEffect(() => {
        for (const m of allMajors) MAJOR_LABELS[m.key] = m.label;
    }, [allMajors]);
    const [plan, setPlan] = useState<Plan>('legacy');
    const [view, setView] = useState<View>('courses');
    const key = keyFor(plan, view);
    const [live, setLive] = useState<Json | null>(null);
    const [version, setVersion] = useState(0);
    const [doc, setDoc] = useState<Json | null>(null);
    const [renames, setRenames] = useState<Array<{ from: string; to: string }>>([]);
    const [revisions, setRevisions] = useState<Revision[]>([]);
    const [hasDraft, setHasDraft] = useState(false);
    const [section, setSection] = useState<string>(SHARED);
    const [list, setList] = useState<string>('');
    const [syncSameCode, setSyncSameCode] = useState(true);
    const [note, setNote] = useState('');
    const [busy, setBusy] = useState<string | null>(null);
    const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
    const [serverCheck, setServerCheck] = useState<ContentCheck | null>(null);
    const [showHistory, setShowHistory] = useState(false);
    const [expanded, setExpanded] = useState<number | null>(null);

    const headers = useMemo(() => ({ 'x-admin-secret': adminSecret, 'Content-Type': 'application/json' }), [adminSecret]);
    const isRules = view === 'rules';

    const load = useCallback(async (k: ContentKey, preferDraft = true) => {
        setBusy('load');
        setMessage(null);
        setServerCheck(null);
        try {
            const res = await fetch(`/api/admin/content/${k}`, { headers, cache: 'no-store' });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Failed to load');
            setLive(data.value);
            setVersion(data.version);
            setRevisions(data.revisions ?? []);
            setHasDraft(!!data.draft);
            const useDraft = preferDraft && data.draft && data.draft.baseVersion === data.version;
            setDoc(clone(useDraft ? data.draft.value.doc ?? data.draft.value : data.value));
            setRenames(useDraft ? data.draft.value.renames ?? [] : []);
            if (data.draft && data.draft.baseVersion !== data.version) {
                setMessage({ kind: 'error', text: `A saved draft was based on v${data.draft.baseVersion}, but v${data.version} is live now. Showing the live version; the old draft was not applied.` });
            } else if (useDraft) {
                setMessage({ kind: 'ok', text: `Loaded your unpublished draft (saved ${new Date(data.draft.updatedAt).toLocaleString()}).` });
            }
        } catch (e) {
            setMessage({ kind: 'error', text: e instanceof Error ? e.message : 'Failed to load' });
        } finally {
            setBusy(null);
        }
    }, [headers]);

    useEffect(() => {
        if (adminSecret) void load(key);
    }, [adminSecret, key, load]);

    const sections = useMemo(() => {
        if (!doc || isRules) return [];
        return [SHARED, ...Object.keys((doc.majors ?? {}) as Json)];
    }, [doc, isRules]);

    const listsOfSection = useMemo(() => {
        if (!doc || isRules) return [];
        const src = section === SHARED ? (doc.shared ?? {}) as Json : ((doc.majors as Record<string, Json>)?.[section] ?? {});
        return Object.entries(src).filter(([k, v]) => Array.isArray(v) && k !== 'major_keys').map(([k]) => k);
    }, [doc, section, isRules]);

    useEffect(() => {
        if (listsOfSection.length && !listsOfSection.includes(list)) setList(listsOfSection[0]);
    }, [listsOfSection, list]);

    const rows: Course[] = useMemo(() => {
        if (!doc || isRules || !list) return [];
        const src = section === SHARED ? (doc.shared ?? {}) as Json : ((doc.majors as Record<string, Json>)?.[section] ?? {});
        return (src[list] as Course[]) ?? [];
    }, [doc, section, list, isRules]);

    const dirty = useMemo(() => !!doc && !!live && JSON.stringify(doc) !== JSON.stringify(live), [doc, live]);
    const localCheck = useMemo(() => (doc ? checkContent(key, doc) : null), [doc, key]);
    const summary = useMemo(() => (doc && live && !isRules ? summarize(live, doc) : null), [doc, live, isRules]);

    /** Apply a change to the edited document. */
    const mutate = (fn: (d: Json) => void) => {
        setDoc((prev) => {
            if (!prev) return prev;
            const next = clone(prev);
            fn(next);
            return next;
        });
        setMessage(null);
    };

    const currentList = (d: Json): Course[] => {
        const src = section === SHARED ? ((d.shared ??= {}) as Json) : ((d.majors as Record<string, Json>)[section]);
        return src[list] as Course[];
    };

    const setField = (i: number, field: string, raw: string) => {
        const target = rows[i];
        const numeric = ['ch', 'level', 'theory', 'practical'].includes(field) || typeof target?.[field] === 'number';
        setValue(i, field, numeric ? (raw.trim() === '' ? undefined : Number(raw)) : raw);
    };

    const setValue = (i: number, field: string, value: unknown) => {
        mutate((d) => {
            const target = currentList(d)[i];
            const apply = (c: Course) => {
                if (value === undefined || value === '' || (Array.isArray(value) && value.length === 0)) delete c[field];
                else c[field] = Array.isArray(value) ? [...value] : value;
            };
            if (syncSameCode && field !== 'code' && target.code) {
                for (const [, , l] of allLists(d)) for (const c of l) if (c.code === target.code) apply(c);
            } else {
                apply(target);
            }
        });
    };

    const addCourse = () => {
        mutate((d) => {
            currentList(d).push({ code: '', name: '', ch: 3 });
        });
        setExpanded(null);
    };

    const removeCourse = (i: number) => {
        const c = rows[i];
        if (!window.confirm(`Remove ${c.code || 'this course'} ${c.name ? `(${c.name})` : ''} from ${label(list)}?\n\nStudents who ticked it keep that tick saved; it just won't show in this list. You can undo by restoring a previous version.`)) return;
        mutate((d) => { currentList(d).splice(i, 1); });
    };

    const move = (i: number, dir: -1 | 1) => {
        mutate((d) => {
            const l = currentList(d);
            const j = i + dir;
            if (j < 0 || j >= l.length) return;
            [l[i], l[j]] = [l[j], l[i]];
        });
    };

    const renameCode = (i: number) => {
        const from = rows[i]?.code;
        if (!from) return;
        const to = window.prompt(`New code for ${from} (${rows[i].name}).\n\nIt changes everywhere in this plan, including prerequisites. Students' saved progress follows the new code automatically.`, from)?.trim();
        if (!to || to === from) return;
        if (!/^\d{3,10}$/.test(to)) { setMessage({ kind: 'error', text: 'A course code must be 3–10 digits.' }); return; }
        let exists = false;
        if (doc) for (const [, , l] of allLists(doc)) if (l.some((c) => c.code === to)) exists = true;
        if (exists && !window.confirm(`Code ${to} is already used by another course in this plan. Rename anyway?`)) return;
        mutate((d) => {
            const re = new RegExp(`\\b${from}\\b`, 'g');
            for (const [, , l] of allLists(d)) for (const c of l) {
                if (c.code === from) c.code = to;
                if (typeof c.prereq === 'string') c.prereq = c.prereq.replace(re, to);
            }
            const conv = (d.majors ? Object.values(d.majors as Record<string, Json>) : []);
            for (const m of conv) {
                const lc = m.legacy_conversion as Record<string, string[]> | undefined;
                if (!lc) continue;
                for (const k of Object.keys(lc)) lc[k] = lc[k].map((x) => (x === from ? to : x));
            }
        });
        setRenames((r) => [...r, { from, to }]);
    };

    const post = async (body: Json) => {
        const res = await fetch(`/api/admin/content/${key}`, { method: 'POST', headers, body: JSON.stringify(body) });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            if (data.check) setServerCheck(data.check);
            throw new Error(data.error || `Failed (${res.status})`);
        }
        return data;
    };

    const saveDraft = async () => {
        if (!doc) return;
        setBusy('draft');
        try {
            await post({ action: 'draft', value: { doc, renames }, baseVersion: version });
            setHasDraft(true);
            setMessage({ kind: 'ok', text: 'Draft saved. It is not live until you publish.' });
        } catch (e) {
            setMessage({ kind: 'error', text: e instanceof Error ? e.message : 'Failed' });
        } finally {
            setBusy(null);
        }
    };

    const discard = async () => {
        if (!window.confirm('Throw away your unpublished changes and go back to the live version?')) return;
        setBusy('discard');
        try {
            if (hasDraft) await post({ action: 'discard-draft' });
            await load(key, false);
        } catch (e) {
            setMessage({ kind: 'error', text: e instanceof Error ? e.message : 'Failed' });
            setBusy(null);
        }
    };

    const publish = async () => {
        if (!doc || !localCheck || localCheck.errors.length) return;
        const s = summary;
        const lines = s
            ? [`${s.added} added, ${s.changed} changed, ${s.removed} removed course(s)${s.otherChanges ? ', other edits' : ''}.`]
            : ['Rules changed.'];
        if (renames.length) lines.push(`Renamed codes: ${renames.map((r) => `${r.from} → ${r.to}`).join(', ')}`);
        if (!window.confirm(`Publish to the live site as v${version + 1}?\n\n${lines.join('\n')}\n\nStudents see it within about 15 seconds. The current version stays in History and can be restored.`)) return;
        setBusy('publish');
        setServerCheck(null);
        try {
            const data = await post({ action: 'publish', value: doc, baseVersion: version, note: note.trim() || undefined, renames });
            setNote('');
            await load(key, false);
            setMessage({ kind: 'ok', text: `Published v${data.version}. It is live now.` });
        } catch (e) {
            setMessage({ kind: 'error', text: e instanceof Error ? e.message : 'Failed' });
        } finally {
            setBusy(null);
        }
    };

    const restore = async (v: number) => {
        if (dirty && !window.confirm('You have unpublished changes; restoring will replace what you see. Continue?')) return;
        if (!window.confirm(`Make version ${v} live again? It is published as a new version (v${version + 1}); nothing in History is deleted.`)) return;
        setBusy('restore');
        try {
            const data = await post({ action: 'restore', version: v, baseVersion: version });
            await load(key, false);
            setMessage({ kind: 'ok', text: `Restored v${v} as v${data.version}.` });
        } catch (e) {
            setMessage({ kind: 'error', text: e instanceof Error ? e.message : 'Failed' });
        } finally {
            setBusy(null);
        }
    };

    const download = async (v?: number) => {
        let value: unknown = doc;
        if (v !== undefined) {
            const res = await fetch(`/api/admin/content/${key}?version=${v}`, { headers, cache: 'no-store' });
            value = (await res.json()).value;
        }
        const blob = new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `${key}${v !== undefined ? `-v${v}` : '-edited'}.json`;
        a.click();
        URL.revokeObjectURL(a.href);
    };

    const switchTo = (nextPlan: Plan, nextView: View) => {
        if (nextPlan === plan && nextView === view) return;
        const nextKey = keyFor(nextPlan, nextView);
        if (nextKey !== key && dirty && !window.confirm('You have unpublished changes. Save a draft first, or they will be lost. Switch anyway?')) return;
        if (nextPlan !== plan) { setSection(SHARED); setList(''); }
        setPlan(nextPlan);
        setView(nextView);
    };

    // Majors of the 07 plan (for assigning degree types); fetched because the rules item doesn't list them.
    const [legacyMajorKeys, setLegacyMajorKeys] = useState<string[]>(MAJOR_LIST.map((m) => m.key));
    useEffect(() => {
        if (!isRules || plan !== 'legacy') return;
        fetch('/api/content/curriculum.legacy').then((r) => r.json())
            .then((d) => setLegacyMajorKeys(Object.keys(d?.majors ?? {})))
            .catch(() => undefined);
    }, [isRules, plan]);

    /** Majors (from the Majors tab) that this plan has no courses for yet. */
    const missingMajors = useMemo(() => {
        if (!doc || isRules) return [];
        const inPlan = new Set(Object.keys((doc.majors ?? {}) as Json));
        return allMajors.filter((m) => !inPlan.has(m.key));
    }, [doc, isRules, allMajors]);

    const addMajorToPlan = (majorKey: string) => {
        if (!majorKey || !doc) return;
        const name = label(majorKey);
        const warn = plan === '2008'
            ? `\n\nOnce published, 08-and-later students of ${name} see this plan, so add its courses and Degree rules before publishing.`
            : `\n\nAlso put ${name} in a degree type under Degree rules (07), so its total credit hours are known.`;
        if (!window.confirm(`Add ${name} to the ${plan === '2008' ? '08 and later' : '07 and earlier'} plan with empty course lists?${warn}`)) return;
        mutate((d) => {
            const majorsDoc = ((d.majors ??= {}) as Record<string, Json>);
            if (majorsDoc[majorKey]) return;
            if (plan === '2008') {
                // Start from another 2008 major's university/college lists (same for every major), the rest empty.
                const template = Object.values(majorsDoc)[0] ?? {};
                const copy = (k: string) => clone((template[k] as unknown[]) ?? []);
                majorsDoc[majorKey] = {
                    title: `${name} Study Plan`,
                    total_credits: 0,
                    max_uni_electives: (template.max_uni_electives as number) ?? 3,
                    max_dept_electives: (template.max_dept_electives as number) ?? 3,
                    summary: {
                        University: { mandatory: 0, elective: 0, total: 0 },
                        College: { mandatory: 0, elective: 0, total: 0 },
                        Apprenticeship: { mandatory: 0, elective: 0, total: 0 },
                        Program: { mandatory: 0, elective: 0, total: 0 },
                        Total: { mandatory: 0, elective: 0, total: 0 },
                    },
                    university_requirements: copy('university_requirements'),
                    university_electives: copy('university_electives'),
                    university_elective_options: copy('university_elective_options'),
                    college_requirements: copy('college_requirements'),
                    apprenticeship_requirements: [],
                    department_requirements: [],
                    electives: [],
                    remedial: copy('remedial'),
                    notes: [],
                    legacy_conversion: {},
                };
            } else {
                majorsDoc[majorKey] = { total_credits: 135, shared_credits: 45, core_credits: 90, department_requirements: [], electives: [] };
            }
        });
        setSection(majorKey);
        setList('department_requirements');
        setExpanded(null);
    };

    // 07 plan: numbers shown on the public major page. (08 numbers are under Degree rules.)
    const majorNumbers = useMemo(() => {
        if (!doc || isRules || plan === '2008' || section === SHARED) return [];
        const m = (doc.majors as Record<string, Json>)?.[section] ?? {};
        return Object.entries(m).filter(([, v]) => typeof v === 'number').map(([k, v]) => [k, v as number] as const);
    }, [doc, section, isRules, plan]);

    const check = serverCheck ?? localCheck;
    const latest = revisions[0];

    return (
        <div className="space-y-6">
            <AdminCard
                title="Courses & study plans"
                description="Edit what students see in the tracker, planner, majors and courses pages. Changes go live only when you publish, and every published version is kept, so you can always go back."
                icon={<BookOpen className="h-4 w-4" />}
            >
                <div className="flex flex-wrap items-end gap-3">
                    <Segmented label="Study plan" value={plan} options={PLANS} onChange={(v) => switchTo(v, view)} />
                    <Segmented label="Edit" value={view} options={VIEWS} onChange={(v) => switchTo(plan, v)} />
                    <span className="ml-auto pb-1.5 text-[11px] text-[#5a6472]">
                        {busy === 'load' ? 'Loading…' : version === 0
                            ? 'Live: original version from the code (v0)'
                            : `Live: v${version}${latest ? ` · ${latest.created_by ?? 'admin'} · ${new Date(latest.created_at).toLocaleString()}` : ''}`}
                    </span>
                </div>

                {message && (
                    <p className={`mt-4 rounded-xl px-3 py-2 text-xs font-medium ${message.kind === 'ok' ? 'border border-emerald-500/25 bg-emerald-500/5 text-emerald-700' : 'border border-[#dc4835]/25 bg-[#dc4835]/5 text-[#dc4835]'}`}>
                        {message.text}
                    </p>
                )}
            </AdminCard>

            {doc && !isRules && (
                <AdminCard title={CONTENT_LABELS[key]} description="Pick a major (or Shared for courses every major has) and a list.">
                    <div className="flex flex-col gap-3 sm:flex-row">
                        <div className="sm:w-64">
                            <Field label="Major">
                                <Select value={section} onValueChange={(v) => { setSection(v); setList(''); setExpanded(null); }}
                                    options={sections.map((s) => ({ value: s, label: s === SHARED ? 'Shared (all majors)' : label(s) }))} />
                            </Field>
                        </div>
                        <div className="sm:w-64">
                            <Field label="List">
                                <Select value={list} onValueChange={(v) => { setList(v); setExpanded(null); }}
                                    options={listsOfSection.map((l) => ({ value: l, label: label(l) }))} />
                            </Field>
                        </div>
                        {missingMajors.length > 0 && (
                            <div className="sm:ml-auto sm:w-64">
                                <Field label="Add a major to this plan">
                                    <Select value="" placeholder="Choose a major…" onValueChange={addMajorToPlan}
                                        options={missingMajors.map((m) => ({ value: m.key, label: m.label }))} />
                                </Field>
                            </div>
                        )}
                    </div>

                    {majorNumbers.length > 0 && (
                        <p className="mt-4 text-[11px] font-bold uppercase tracking-wide text-[#5a6472]">Numbers shown on the public major page</p>
                    )}
                    {majorNumbers.length > 0 && (
                        <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
                            {majorNumbers.map(([k, v]) => (
                                <Field key={k} label={label(k)}>
                                    <TextInput type="number" value={String(v)} onChange={(e) => mutate((d) => {
                                        const n = Number(e.target.value);
                                        if (Number.isFinite(n)) (d.majors as Record<string, Json>)[section][k] = n;
                                    })} />
                                </Field>
                            ))}
                        </div>
                    )}

                    <label className="mt-4 flex items-center gap-2 text-xs text-[#5a6472]">
                        <input type="checkbox" checked={syncSameCode} onChange={(e) => setSyncSameCode(e.target.checked)} />
                        When I edit a course, update the same course (same code) in every major and list of this plan
                    </label>

                    <div className="mt-3 overflow-x-auto">
                        <table className="w-full min-w-[980px] text-left text-xs">
                            <thead>
                                <tr className="border-b border-[#dde3ec] text-[11px] font-bold uppercase tracking-wide text-[#5a6472]">
                                    <th className="py-2 pr-2 w-6" />
                                    <th className="py-2 pr-2">Code</th>
                                    <th className="py-2 pr-2">Name</th>
                                    <th className="py-2 pr-2">CH</th>
                                    <th className="py-2 pr-2">Level</th>
                                    <th className="py-2 pr-2">Framework</th>
                                    <th className="py-2 pr-2">Prerequisite</th>
                                    <th className="py-2 pr-2 text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {rows.map((c, i) => {
                                    const extra = Object.keys(c).filter((k) => !OWN_FIELDS.includes(k));
                                    const isNew = !(live && [...allLists(live)].some(([, , l]) => l.some((x) => x.code && x.code === c.code)));
                                    return (
                                        <FragmentRow key={`${list}-${i}`}>
                                            <tr className="border-b border-[#edf1f6] align-middle">
                                                <td className="py-1.5 pr-2">
                                                    <button type="button" aria-label="More fields" onClick={() => setExpanded(expanded === i ? null : i)} className="p-1 text-[#5a6472]">
                                                        {expanded === i ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                                                    </button>
                                                </td>
                                                <td className="py-1.5 pr-2 w-28">
                                                    {isNew || !c.code ? (
                                                        <TextInput aria-label="Code" value={c.code ?? ''} placeholder="e.g. 40201201" onChange={(e) => setField(i, 'code', e.target.value.trim())} />
                                                    ) : (
                                                        <span className="font-mono">{c.code}</span>
                                                    )}
                                                </td>
                                                <td className="py-1.5 pr-2 min-w-[220px]">
                                                    <TextInput aria-label="Name" value={c.name ?? ''} onChange={(e) => setField(i, 'name', e.target.value)} />
                                                </td>
                                                <td className="py-1.5 pr-2 w-[104px]">
                                                    <Select aria-label="Credit hours" value={str(c.ch)} options={CREDIT_HOURS} onValueChange={(v) => setField(i, 'ch', v)} />
                                                </td>
                                                <td className="py-1.5 pr-2 w-[116px]">
                                                    <Select aria-label="Level" value={str(c.level)} options={LEVELS} placeholder="—" onValueChange={(v) => setField(i, 'level', v)} />
                                                </td>
                                                <td className="py-1.5 pr-2 w-[100px]">
                                                    <Select aria-label="Framework" value={str(c.framework)} options={FRAMEWORKS} placeholder="—" onValueChange={(v) => setField(i, 'framework', v)} />
                                                </td>
                                                <td className="py-1.5 pr-2 min-w-[180px]">
                                                    <TextInput aria-label="Prerequisite" value={(c.prereq as string | undefined) ?? ''} placeholder="e.g. 40201341 & 10203180" onChange={(e) => setField(i, 'prereq', e.target.value)} />
                                                </td>
                                                <td className="py-1.5 pr-2">
                                                    <div className="flex justify-end gap-1">
                                                        <IconBtn label="Move up" onClick={() => move(i, -1)}>↑</IconBtn>
                                                        <IconBtn label="Move down" onClick={() => move(i, 1)}>↓</IconBtn>
                                                        {!isNew && c.code && (
                                                            <IconBtn label="Change course code" onClick={() => renameCode(i)}><Replace className="h-3.5 w-3.5" /></IconBtn>
                                                        )}
                                                        <IconBtn label="Remove course" onClick={() => removeCourse(i)} danger><Trash2 className="h-3.5 w-3.5" /></IconBtn>
                                                    </div>
                                                </td>
                                            </tr>
                                            {expanded === i && (
                                                <tr className="border-b border-[#edf1f6] bg-[#edf1f6]/40">
                                                    <td />
                                                    <td colSpan={7} className="py-3 pr-2">
                                                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                                                            <Field label="Tier">
                                                                <Select value={str(c.tier)} options={TIERS} placeholder="—" onValueChange={(v) => setField(i, 'tier', v)} />
                                                            </Field>
                                                            <Field label="Theory hours">
                                                                <TextInput type="number" min={0} max={30} step={0.5} value={str(c.theory)} onChange={(e) => setField(i, 'theory', e.target.value)} />
                                                            </Field>
                                                            <Field label="Practical hours">
                                                                <TextInput type="number" min={0} max={50} step={0.5} value={str(c.practical)} onChange={(e) => setField(i, 'practical', e.target.value)} />
                                                            </Field>
                                                            {extra.map((k) => (
                                                                <Field key={k} label={label(k)}>
                                                                    <TextInput value={str(c[k])} onChange={(e) => setField(i, k, e.target.value)} disabled={typeof c[k] === 'object' && c[k] !== null} />
                                                                </Field>
                                                            ))}
                                                            {section === SHARED && (
                                                                <div className="sm:col-span-3">
                                                                    <MajorPicker value={(c.major_keys as string[] | undefined) ?? []} majors={sections.filter((x) => x !== SHARED)}
                                                                        onChange={(v) => setValue(i, 'major_keys', v)} />
                                                                </div>
                                                            )}
                                                            <div className="sm:col-span-3">
                                                                <Field label="Description">
                                                                    <TextArea rows={2} value={(c.description as string | undefined) ?? ''} onChange={(e) => setField(i, 'description', e.target.value)} />
                                                                </Field>
                                                            </div>
                                                        </div>
                                                    </td>
                                                </tr>
                                            )}
                                        </FragmentRow>
                                    );
                                })}
                            </tbody>
                        </table>
                        {rows.length === 0 && <p className="py-6 text-center text-xs text-[#5a6472]">No courses in this list.</p>}
                    </div>
                    <div className="mt-3">
                        <AdminButton variant="ghost" onClick={addCourse}><Plus className="h-4 w-4" /> Add course</AdminButton>
                    </div>
                </AdminCard>
            )}

            {doc && isRules && plan === 'legacy' && <RulesEditor doc={doc} mutate={mutate} majorKeys={legacyMajorKeys} />}
            {doc && isRules && plan === '2008' && <Rules2008Editor doc={doc} mutate={mutate} />}

            {doc && (
                <AdminCard title="Publish" description="Check, save a draft, or publish to the live site.">
                    {check && (check.errors.length > 0 || check.warnings.length > 0) ? (
                        <div className="mb-4 space-y-1">
                            {check.errors.map((e, i) => (
                                <p key={`e${i}`} className="flex items-start gap-2 text-xs text-[#dc4835]"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />{e}</p>
                            ))}
                            {check.warnings.map((w, i) => (
                                <p key={`w${i}`} className="flex items-start gap-2 text-xs text-amber-700"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />{w}</p>
                            ))}
                        </div>
                    ) : (
                        <p className="mb-4 flex items-center gap-2 text-xs text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" /> All checks pass.</p>
                    )}

                    {summary && dirty && (
                        <p className="mb-3 text-xs text-[#222d32]">
                            Unpublished: {summary.added} added, {summary.changed} changed, {summary.removed} removed{summary.otherChanges ? ', other edits' : ''}
                            {renames.length > 0 && ` · renamed ${renames.map((r) => `${r.from}→${r.to}`).join(', ')}`}
                        </p>
                    )}

                    <Field label="What changed (optional, shown in History)">
                        <TextInput value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Added Cloud Computing elective" />
                    </Field>

                    <div className="mt-4 flex flex-wrap gap-2">
                        <AdminButton onClick={() => void publish()} disabled={!dirty || !!busy || !!localCheck?.errors.length}>
                            {busy === 'publish' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} Publish
                        </AdminButton>
                        <AdminButton variant="ghost" onClick={() => void saveDraft()} disabled={!dirty || !!busy}>
                            <Save className="h-4 w-4" /> Save draft
                        </AdminButton>
                        <AdminButton variant="ghost" onClick={() => void discard()} disabled={(!dirty && !hasDraft) || !!busy}>
                            <RotateCcw className="h-4 w-4" /> Discard changes
                        </AdminButton>
                        <AdminButton variant="ghost" onClick={() => void download()}>
                            <Download className="h-4 w-4" /> Download JSON
                        </AdminButton>
                        <AdminButton variant="ghost" onClick={() => setShowHistory((s) => !s)}>
                            <History className="h-4 w-4" /> History ({revisions.length})
                        </AdminButton>
                    </div>

                    {showHistory && (
                        <div className="mt-4 overflow-x-auto">
                            {revisions.length === 0 ? (
                                <p className="text-xs text-[#5a6472]">Nothing published yet. The live version is the original from the code.</p>
                            ) : (
                                <table className="w-full text-left text-xs">
                                    <thead>
                                        <tr className="border-b border-[#dde3ec] text-[11px] font-bold uppercase tracking-wide text-[#5a6472]">
                                            <th className="py-2 pr-3">Version</th><th className="py-2 pr-3">When</th><th className="py-2 pr-3">By</th><th className="py-2 pr-3">Note</th><th className="py-2 text-right">Actions</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {revisions.map((r) => (
                                            <tr key={r.version} className="border-b border-[#edf1f6]">
                                                <td className="py-2 pr-3 font-semibold">v{r.version}{r.version === version && <span className="ml-1 rounded bg-emerald-500/10 px-1.5 text-[10px] text-emerald-700">live</span>}</td>
                                                <td className="py-2 pr-3 text-[#5a6472]">{new Date(r.created_at).toLocaleString()}</td>
                                                <td className="py-2 pr-3 text-[#5a6472]">{r.created_by ?? '—'}</td>
                                                <td className="py-2 pr-3">{r.action === 'original' ? 'Original from the code' : r.note ?? (r.action === 'restore' ? 'Restore' : '—')}</td>
                                                <td className="py-2 text-right">
                                                    <div className="flex justify-end gap-1">
                                                        <IconBtn label={`Download v${r.version}`} onClick={() => void download(r.version)}><Download className="h-3.5 w-3.5" /></IconBtn>
                                                        {r.version !== version && (
                                                            <IconBtn label={`Restore v${r.version}`} onClick={() => void restore(r.version)}><RotateCcw className="h-3.5 w-3.5" /></IconBtn>
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            )}
                        </div>
                    )}
                </AdminCard>
            )}
        </div>
    );
}

function FragmentRow({ children }: Readonly<{ children: React.ReactNode }>) {
    return <>{children}</>;
}

function IconBtn({ children, label, onClick, danger }: Readonly<{ children: React.ReactNode; label: string; onClick: () => void; danger?: boolean }>) {
    return (
        <button type="button" title={label} aria-label={label} onClick={onClick}
            className={`inline-flex h-7 min-w-7 items-center justify-center rounded-lg px-1.5 text-[11px] font-bold ${danger ? 'bg-[#dc4835]/10 text-[#dc4835] hover:bg-[#dc4835]/20' : 'bg-[#edf1f6] text-[#222d32] hover:bg-[#dde3ec]'}`}>
            {children}
        </button>
    );
}

function Segmented<T extends string>({ label: title, value, options, onChange }: Readonly<{
    label: string; value: T; options: Array<{ value: T; label: string }>; onChange: (v: T) => void;
}>) {
    return (
        <div>
            <span className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[#5a6472]">{title}</span>
            <div role="radiogroup" aria-label={title} className="inline-flex rounded-xl bg-[#edf1f6] p-1">
                {options.map((o) => (
                    <button key={o.value} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-bold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#dc4835] ${value === o.value ? 'bg-white text-[#dc4835] shadow-sm' : 'text-[#5a6472] hover:text-[#222d32]'}`}>
                        {o.label}
                    </button>
                ))}
            </div>
        </div>
    );
}

/** Which majors a shared course applies to (none ticked = every major). */
function MajorPicker({ value, majors, onChange }: Readonly<{ value: string[]; majors: string[]; onChange: (v: string[]) => void }>) {
    return (
        <fieldset>
            <legend className="mb-1.5 text-xs font-bold uppercase tracking-wide text-[#5a6472]">Only for these majors</legend>
            <div className="flex flex-wrap gap-2">
                {majors.map((m) => {
                    const on = value.includes(m);
                    return (
                        <label key={m} className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${on ? 'border-[#dc4835] bg-[#dc4835]/5 text-[#dc4835]' : 'border-[#dde3ec] text-[#222d32]'}`}>
                            <input type="checkbox" className="accent-[#dc4835]" checked={on}
                                onChange={(e) => onChange(e.target.checked ? [...value, m] : value.filter((x) => x !== m))} />
                            {label(m)}
                        </label>
                    );
                })}
            </div>
            <p className="mt-1 text-[11px] text-[#5a6472]">{value.length === 0 ? 'None ticked: the course applies to every major.' : `Only ${value.length} major(s) get this course.`}</p>
        </fieldset>
    );
}

const SUMMARY_ROWS = ['University', 'College', 'Apprenticeship', 'Program'] as const;
type SummaryRow = { mandatory: number; elective: number; total: number };

/** 08-and-later rules live on each major: credits, elective limits and the credit summary. */
function Rules2008Editor({ doc, mutate }: Readonly<{ doc: Json; mutate: (fn: (d: Json) => void) => void }>) {
    const majors = (doc.majors ?? {}) as Record<string, Json>;
    const numberFields = [
        ['total_credits', 'Total credit hours'],
        ['max_uni_electives', 'Max university electives'],
        ['max_dept_electives', 'Max department electives'],
    ] as const;

    const setNumber = (major: string, field: string, raw: string) => mutate((d) => {
        const n = Number(raw);
        if (raw.trim() !== '' && Number.isFinite(n)) (d.majors as Record<string, Json>)[major][field] = n;
    });

    const setSummary = (major: string, row: string, part: 'mandatory' | 'elective', raw: string) => mutate((d) => {
        const n = Number(raw);
        if (raw.trim() === '' || !Number.isFinite(n)) return;
        const m = (d.majors as Record<string, Json>)[major];
        const summary = (m.summary ??= {}) as Record<string, SummaryRow>;
        const r = (summary[row] ??= { mandatory: 0, elective: 0, total: 0 });
        r[part] = n;
        r.total = r.mandatory + r.elective;
        // The Total row is always the sum of the others.
        const total = { mandatory: 0, elective: 0, total: 0 };
        for (const k of SUMMARY_ROWS) {
            const x = summary[k];
            if (!x) continue;
            total.mandatory += x.mandatory; total.elective += x.elective; total.total += x.total;
        }
        summary.Total = total;
    });

    return (
        <AdminCard title="Degree rules (08 and later plan)" description="Each major has its own total credit hours, elective limits and credit summary. The summary's Total row is added up for you.">
            <div className="space-y-6">
                {Object.entries(majors).map(([major, m]) => {
                    const summary = (m.summary ?? {}) as Record<string, SummaryRow>;
                    const total = summary.Total?.total;
                    const mismatch = typeof total === 'number' && typeof m.total_credits === 'number' && total !== m.total_credits;
                    return (
                        <section key={major} className="rounded-xl border border-[#edf1f6] p-4">
                            <h3 className="text-sm font-bold text-[#222d32]">{label(major)}</h3>
                            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                                {numberFields.map(([f, title]) => (
                                    <Field key={f} label={title}>
                                        <TextInput type="number" min={0} max={400} value={str(m[f])} onChange={(e) => setNumber(major, f, e.target.value)} />
                                    </Field>
                                ))}
                            </div>
                            <div className="mt-4 overflow-x-auto">
                                <table className="w-full text-left text-xs">
                                    <thead>
                                        <tr className="border-b border-[#dde3ec] text-[11px] font-bold uppercase tracking-wide text-[#5a6472]">
                                            <th className="py-2 pr-3">Requirement</th><th className="py-2 pr-3">Mandatory CH</th><th className="py-2 pr-3">Elective CH</th><th className="py-2 pr-3">Total CH</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {SUMMARY_ROWS.map((row) => (
                                            <tr key={row} className="border-b border-[#edf1f6]">
                                                <td className="py-2 pr-3 font-semibold">{row}</td>
                                                {(['mandatory', 'elective'] as const).map((part) => (
                                                    <td key={part} className="py-2 pr-3 w-32">
                                                        <TextInput type="number" min={0} max={200} value={str(summary[row]?.[part])} onChange={(e) => setSummary(major, row, part, e.target.value)} />
                                                    </td>
                                                ))}
                                                <td className="py-2 pr-3 tabular-nums">{str(summary[row]?.total)}</td>
                                            </tr>
                                        ))}
                                        <tr className="font-bold">
                                            <td className="py-2 pr-3">Total</td>
                                            <td className="py-2 pr-3 tabular-nums">{str(summary.Total?.mandatory)}</td>
                                            <td className="py-2 pr-3 tabular-nums">{str(summary.Total?.elective)}</td>
                                            <td className="py-2 pr-3 tabular-nums">{str(total)}</td>
                                        </tr>
                                    </tbody>
                                </table>
                            </div>
                            {mismatch && (
                                <p className="mt-2 flex items-center gap-2 text-xs text-amber-700">
                                    <AlertTriangle className="h-3.5 w-3.5" /> The summary adds up to {total} CH but Total credit hours is {String(m.total_credits)}.
                                </p>
                            )}
                        </section>
                    );
                })}
            </div>
        </AdminCard>
    );
}

function RulesEditor({ doc, mutate, majorKeys }: Readonly<{ doc: Json; mutate: (fn: (d: Json) => void) => void; majorKeys: string[] }>) {
    const types = (doc.degree_types ?? {}) as Record<string, Json>;
    const assigned = new Set(Object.values(types).flatMap((t) => (t.major_keys as string[]) ?? []));
    const unassigned = majorKeys.filter((k) => !assigned.has(k));
    /** A major belongs to exactly one degree type. */
    const toggleMajor = (typeName: string, key: string, on: boolean) => mutate((d) => {
        const all = d.degree_types as Record<string, Json>;
        for (const [n, t] of Object.entries(all)) {
            const keys = ((t.major_keys as string[]) ?? []).filter((k) => k !== key);
            t.major_keys = n === typeName && on ? [...keys, key] : keys;
        }
    });
    const fields = ['total_credits', 'max_dept_electives', 'max_uni_electives', 'level_count'] as const;
    return (
        <AdminCard title="Degree rules (07 and earlier plan)" description="Total credit hours and elective limits for each degree type. Each type covers the majors listed on the right.">
            <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                    <thead>
                        <tr className="border-b border-[#dde3ec] text-[11px] font-bold uppercase tracking-wide text-[#5a6472]">
                            <th className="py-2 pr-3">Degree type</th>
                            {fields.map((f) => <th key={f} className="py-2 pr-3">{label(f)}</th>)}
                            <th className="py-2 pr-3">Majors</th>
                        </tr>
                    </thead>
                    <tbody>
                        {Object.entries(types).map(([name, t]) => (
                            <tr key={name} className="border-b border-[#edf1f6]">
                                <td className="py-2 pr-3 font-semibold">{label(name)}</td>
                                {fields.map((f) => (
                                    <td key={f} className="py-2 pr-3 w-28">
                                        <TextInput type="number" value={String(t[f] ?? '')} onChange={(e) => mutate((d) => {
                                            const n = Number(e.target.value);
                                            if (Number.isFinite(n)) ((d.degree_types as Record<string, Json>)[name])[f] = n;
                                        })} />
                                    </td>
                                ))}
                                <td className="py-2 pr-3">
                                    <div className="flex flex-wrap gap-1.5">
                                        {majorKeys.map((k) => {
                                            const on = ((t.major_keys as string[]) ?? []).includes(k);
                                            return (
                                                <label key={k} className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-semibold ${on ? 'border-[#dc4835] bg-[#dc4835]/5 text-[#dc4835]' : 'border-[#dde3ec] text-[#5a6472]'}`}>
                                                    <input type="checkbox" className="accent-[#dc4835]" checked={on} onChange={(e) => toggleMajor(name, k, e.target.checked)} />
                                                    {label(k)}
                                                </label>
                                            );
                                        })}
                                    </div>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            {unassigned.length > 0 && (
                <p className="mt-3 flex items-center gap-2 text-xs text-amber-700">
                    <AlertTriangle className="h-3.5 w-3.5" /> Not in any degree type yet: {unassigned.map(label).join(', ')}. Tick it under the right type.
                </p>
            )}
        </AdminCard>
    );
}
