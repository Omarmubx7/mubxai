'use client';

/**
 * Shared editing machinery for admin content items (majors, pages, ...):
 * load the live version and any draft, edit locally, save a draft, publish,
 * see history, restore. The server keeps every published version.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, History, Loader2, RotateCcw, Save, Upload } from 'lucide-react';
import { AdminButton, AdminCard, Field, TextInput } from '@/components/admin/ui';
import type { ContentKey } from '@/lib/content-keys';
import { checkContent, type ContentCheck } from '@/lib/content-schemas';

type Revision = { version: number; action: string; note: string | null; created_by: string | null; created_at: string };
type Msg = { kind: 'ok' | 'error'; text: string } | null;

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

export function useContentDoc<T>(key: ContentKey, adminSecret: string) {
    const [live, setLive] = useState<T | null>(null);
    const [doc, setDoc] = useState<T | null>(null);
    const [version, setVersion] = useState(0);
    const [revisions, setRevisions] = useState<Revision[]>([]);
    const [hasDraft, setHasDraft] = useState(false);
    const [busy, setBusy] = useState<string | null>(null);
    const [message, setMessage] = useState<Msg>(null);
    const [serverCheck, setServerCheck] = useState<ContentCheck | null>(null);
    const headers = useMemo(() => ({ 'x-admin-secret': adminSecret, 'Content-Type': 'application/json' }), [adminSecret]);

    const load = useCallback(async (preferDraft = true) => {
        setBusy('load');
        setServerCheck(null);
        try {
            const res = await fetch(`/api/admin/content/${key}`, { headers, cache: 'no-store' });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Failed to load');
            setLive(data.value);
            setVersion(data.version);
            setRevisions(data.revisions ?? []);
            setHasDraft(!!data.draft);
            const useDraft = preferDraft && data.draft && data.draft.baseVersion === data.version;
            setDoc(clone(useDraft ? data.draft.value : data.value));
            if (data.draft && data.draft.baseVersion !== data.version) {
                setMessage({ kind: 'error', text: `A saved draft was based on v${data.draft.baseVersion}, but v${data.version} is live now. Showing the live version.` });
            } else if (useDraft) {
                setMessage({ kind: 'ok', text: `Loaded your unpublished draft (saved ${new Date(data.draft.updatedAt).toLocaleString()}).` });
            } else {
                setMessage(null);
            }
        } catch (e) {
            setMessage({ kind: 'error', text: e instanceof Error ? e.message : 'Failed to load' });
        } finally {
            setBusy(null);
        }
    }, [headers, key]);

    useEffect(() => {
        if (adminSecret) void load();
    }, [adminSecret, load]);

    const mutate = useCallback((fn: (d: T) => void) => {
        setDoc((prev) => {
            if (!prev) return prev;
            const next = clone(prev);
            fn(next);
            return next;
        });
    }, []);

    const post = useCallback(async (body: Record<string, unknown>) => {
        const res = await fetch(`/api/admin/content/${key}`, { method: 'POST', headers, body: JSON.stringify(body) });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            if (data.check) setServerCheck(data.check);
            throw new Error(data.error || `Failed (${res.status})`);
        }
        return data;
    }, [headers, key]);

    const dirty = !!doc && !!live && JSON.stringify(doc) !== JSON.stringify(live);
    const check = useMemo(() => (doc ? checkContent(key, doc) : null), [doc, key]);

    return { key, live, doc, setDoc, mutate, version, revisions, hasDraft, setHasDraft, busy, setBusy, message, setMessage, serverCheck, setServerCheck, load, post, dirty, check, headers };
}

export type ContentDocState<T> = ReturnType<typeof useContentDoc<T>>;

/** Checks, draft/publish/discard buttons and version history for one content item. */
export function PublishPanel<T>({ state, describeChanges }: Readonly<{ state: ContentDocState<T>; describeChanges?: () => string }>) {
    const { key, doc, version, revisions, hasDraft, busy, setBusy, setMessage, serverCheck, setServerCheck, load, post, dirty, check, headers, setHasDraft } = state;
    const [note, setNote] = useState('');
    const [showHistory, setShowHistory] = useState(false);
    const shown = serverCheck ?? check;

    const run = async (name: string, fn: () => Promise<void>) => {
        setBusy(name);
        try {
            await fn();
        } catch (e) {
            setMessage({ kind: 'error', text: e instanceof Error ? e.message : 'Failed' });
        } finally {
            setBusy(null);
        }
    };

    const publish = () => run('publish', async () => {
        if (!doc || check?.errors.length) return;
        const summary = describeChanges?.() ?? '';
        if (!window.confirm(`Publish to the live site as v${version + 1}?${summary ? `\n\n${summary}` : ''}\n\nVisitors see it within about 15 seconds. The current version stays in History and can be restored.`)) return;
        setServerCheck(null);
        const data = await post({ action: 'publish', value: doc, baseVersion: version, note: note.trim() || undefined });
        setNote('');
        await load(false);
        setMessage({ kind: 'ok', text: `Published v${data.version}. It is live now.` });
    });

    const saveDraft = () => run('draft', async () => {
        await post({ action: 'draft', value: doc, baseVersion: version });
        setHasDraft(true);
        setMessage({ kind: 'ok', text: 'Draft saved. It is not live until you publish.' });
    });

    const discard = () => run('discard', async () => {
        if (!window.confirm('Throw away your unpublished changes and go back to the live version?')) return;
        if (hasDraft) await post({ action: 'discard-draft' });
        await load(false);
    });

    const restore = (v: number) => run('restore', async () => {
        if (!window.confirm(`Make version ${v} live again? It is published as a new version (v${version + 1}); nothing in History is deleted.`)) return;
        const data = await post({ action: 'restore', version: v, baseVersion: version });
        await load(false);
        setMessage({ kind: 'ok', text: `Restored v${v} as v${data.version}.` });
    });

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

    if (!doc) return null;
    return (
        <AdminCard title="Publish" description="Check, save a draft, or publish to the live site.">
            {shown && (shown.errors.length > 0 || shown.warnings.length > 0) ? (
                <div className="mb-4 space-y-1">
                    {shown.errors.map((e, i) => (
                        <p key={`e${i}`} className="flex items-start gap-2 text-xs text-[#dc4835]"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />{e}</p>
                    ))}
                    {shown.warnings.map((w, i) => (
                        <p key={`w${i}`} className="flex items-start gap-2 text-xs text-amber-700"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />{w}</p>
                    ))}
                </div>
            ) : (
                <p className="mb-4 flex items-center gap-2 text-xs text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" /> All checks pass.</p>
            )}
            {dirty && <p className="mb-3 text-xs font-semibold text-[#222d32]">You have unpublished changes.</p>}

            <Field label="What changed (optional, shown in History)">
                <TextInput value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Updated the Cybersecurity description" />
            </Field>

            <div className="mt-4 flex flex-wrap gap-2">
                <AdminButton onClick={() => void publish()} disabled={!dirty || !!busy || !!check?.errors.length}>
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
                                                <SmallButton label={`Download v${r.version}`} onClick={() => void download(r.version)}><Download className="h-3.5 w-3.5" /></SmallButton>
                                                {r.version !== version && (
                                                    <SmallButton label={`Restore v${r.version}`} onClick={() => void restore(r.version)}><RotateCcw className="h-3.5 w-3.5" /></SmallButton>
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
    );
}

export function SmallButton({ children, label, onClick, danger, disabled }: Readonly<{ children: React.ReactNode; label: string; onClick: () => void; danger?: boolean; disabled?: boolean }>) {
    return (
        <button type="button" title={label} aria-label={label} onClick={onClick} disabled={disabled}
            className={`inline-flex h-7 min-w-7 items-center justify-center rounded-lg px-1.5 text-[11px] font-bold disabled:cursor-not-allowed disabled:opacity-40 ${danger ? 'bg-[#dc4835]/10 text-[#dc4835] hover:bg-[#dc4835]/20' : 'bg-[#edf1f6] text-[#222d32] hover:bg-[#dde3ec]'}`}>
            {children}
        </button>
    );
}

/** Live-version banner + status message, shown at the top of an editor. */
export function ContentStatus<T>({ state }: Readonly<{ state: ContentDocState<T> }>) {
    const { version, revisions, busy, message } = state;
    const latest = revisions[0];
    return (
        <>
            <p className="text-[11px] text-[#5a6472]">
                {busy === 'load' ? 'Loading…' : version === 0
                    ? 'Live: original version from the code (v0)'
                    : `Live: v${version}${latest ? ` · ${latest.created_by ?? 'admin'} · ${new Date(latest.created_at).toLocaleString()}` : ''}`}
            </p>
            {message && (
                <p className={`mt-3 rounded-xl px-3 py-2 text-xs font-medium ${message.kind === 'ok' ? 'border border-emerald-500/25 bg-emerald-500/5 text-emerald-700' : 'border border-[#dc4835]/25 bg-[#dc4835]/5 text-[#dc4835]'}`}>
                    {message.text}
                </p>
            )}
        </>
    );
}
