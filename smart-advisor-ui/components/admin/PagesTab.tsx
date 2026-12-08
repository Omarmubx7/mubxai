'use client';

/**
 * Admin editor for the site's public text: home page, FAQ, About, Terms,
 * Privacy and footer. Each is a content item with draft / publish / history.
 * Text uses a small safe markup (no HTML): **bold**, `code`, [text](link), {email}.
 */
import DayInput from '@/components/admin/DayInput';
import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, ExternalLink, FileText, Plus, Trash2 } from 'lucide-react';
import { AdminButton, AdminCard, Field, Select, TextArea, TextInput } from '@/components/admin/ui';
import { ContentStatus, PublishPanel, SmallButton, useContentDoc } from '@/components/admin/content-editor';
import type { ContentKey } from '@/lib/content-keys';
import {
    PAGE_ICONS,
    type FaqDoc,
    type FooterDoc,
    type HomeDoc,
    type PageBlock,
    type PageDoc,
    type PageIcon,
} from '@/lib/site-pages';

type PageKey = 'home' | 'faq' | 'about' | 'terms' | 'privacy' | 'footer';
const PAGES: Array<{ key: PageKey; label: string; content: ContentKey; path: string }> = [
    { key: 'home', label: 'Home', content: 'pages.home', path: '/' },
    { key: 'faq', label: 'FAQ', content: 'pages.faq', path: '/faq' },
    { key: 'about', label: 'About', content: 'pages.about', path: '/about' },
    { key: 'terms', label: 'Terms', content: 'pages.terms', path: '/terms' },
    { key: 'privacy', label: 'Privacy', content: 'pages.privacy', path: '/privacy' },
    { key: 'footer', label: 'Footer', content: 'site.footer', path: '/faq' },
];

/* ---------------- small helpers ---------------- */

function move<T>(list: T[], i: number, dir: -1 | 1) {
    const j = i + dir;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
}

function RowTools({ i, count, onMove, onRemove, what }: Readonly<{ i: number; count: number; onMove: (dir: -1 | 1) => void; onRemove: () => void; what: string }>) {
    return (
        <div className="flex shrink-0 gap-1">
            <SmallButton label={`Move ${what} up`} onClick={() => onMove(-1)} disabled={i === 0}><ArrowUp className="h-3.5 w-3.5" /></SmallButton>
            <SmallButton label={`Move ${what} down`} onClick={() => onMove(1)} disabled={i === count - 1}><ArrowDown className="h-3.5 w-3.5" /></SmallButton>
            <SmallButton label={`Remove ${what}`} danger onClick={() => { if (window.confirm(`Remove this ${what}? (Not live until you publish.)`)) onRemove(); }}><Trash2 className="h-3.5 w-3.5" /></SmallButton>
        </div>
    );
}

/** One item per line. Keeps blank lines while typing; saves only filled lines. */
function LinesInput({ value, onChange, rows = 4, placeholder }: Readonly<{ value: string[]; onChange: (v: string[]) => void; rows?: number; placeholder?: string }>) {
    const [text, setText] = useState(value.join('\n'));
    const clean = (t: string) => t.split('\n').map((l) => l.trim()).filter(Boolean);
    useEffect(() => {
        // Changed from outside (discard, restore): show the new value.
        if (JSON.stringify(clean(text)) !== JSON.stringify(value)) setText(value.join('\n'));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [value]);
    return (
        <TextArea rows={rows} value={text} placeholder={placeholder}
            onChange={(e) => { setText(e.target.value); onChange(clean(e.target.value)); }} />
    );
}

function useEditor<T>(content: ContentKey, adminSecret: string) {
    return useContentDoc<T>(content, adminSecret);
}

/* ---------------- Home ---------------- */

function HomeEditor({ adminSecret }: Readonly<{ adminSecret: string }>) {
    const state = useEditor<HomeDoc>('pages.home', adminSecret);
    const { doc, mutate } = state;
    return (
        <>
            <AdminCard title="Home page" description="The landing page visitors see before signing in."><ContentStatus state={state} /></AdminCard>
            {doc && (
                <>
                    <AdminCard title="Top of the page">
                        <div className="grid gap-4 sm:grid-cols-2">
                            <Field label="Badge (small pill above the logo)"><TextInput value={doc.badge} maxLength={60} onChange={(e) => mutate((d) => { d.badge = e.target.value; })} /></Field>
                            <Field label="Pill under the tagline" hint="Leave empty to hide it"><TextInput value={doc.poweredBy} maxLength={60} onChange={(e) => mutate((d) => { d.poweredBy = e.target.value; })} /></Field>
                        </div>
                        <div className="mt-4"><Field label="Tagline"><TextArea rows={2} value={doc.tagline} maxLength={400} onChange={(e) => mutate((d) => { d.tagline = e.target.value; })} /></Field></div>
                        <p className="mt-4 mb-2 text-xs font-bold uppercase tracking-wide text-[#5a6472]">Feature cards (icons stay the same)</p>
                        <div className="grid gap-4 md:grid-cols-3">
                            {doc.features.map((f, i) => (
                                <div key={i} className="space-y-2 rounded-xl border border-[#edf1f6] p-3">
                                    <TextInput value={f.title} maxLength={60} aria-label={`Card ${i + 1} title`} onChange={(e) => mutate((d) => { d.features[i].title = e.target.value; })} />
                                    <TextArea rows={3} value={f.description} maxLength={300} aria-label={`Card ${i + 1} text`} onChange={(e) => mutate((d) => { d.features[i].description = e.target.value; })} />
                                </div>
                            ))}
                        </div>
                    </AdminCard>

                    <AdminCard title="What is MUBXAI?">
                        <div className="grid gap-4 sm:grid-cols-3">
                            <Field label="Small label"><TextInput value={doc.whatIs.eyebrow} maxLength={60} onChange={(e) => mutate((d) => { d.whatIs.eyebrow = e.target.value; })} /></Field>
                            <div className="sm:col-span-2"><Field label="Heading"><TextInput value={doc.whatIs.heading} maxLength={160} onChange={(e) => mutate((d) => { d.whatIs.heading = e.target.value; })} /></Field></div>
                        </div>
                        <div className="mt-4 space-y-3">
                            {doc.whatIs.paragraphs.map((p, i) => (
                                <div key={i} className="flex items-start gap-2">
                                    <TextArea rows={4} value={p} maxLength={2000} aria-label={`Paragraph ${i + 1}`} onChange={(e) => mutate((d) => { d.whatIs.paragraphs[i] = e.target.value; })} />
                                    <RowTools i={i} count={doc.whatIs.paragraphs.length} what="paragraph"
                                        onMove={(dir) => mutate((d) => move(d.whatIs.paragraphs, i, dir))}
                                        onRemove={() => mutate((d) => { d.whatIs.paragraphs.splice(i, 1); })} />
                                </div>
                            ))}
                            {doc.whatIs.paragraphs.length < 4 && (
                                <AdminButton variant="ghost" onClick={() => mutate((d) => { d.whatIs.paragraphs.push(''); })}><Plus className="h-4 w-4" /> Add paragraph</AdminButton>
                            )}
                        </div>
                    </AdminCard>

                    <AdminCard title="How it works (steps)">
                        <div className="grid gap-4 sm:grid-cols-3">
                            <Field label="Small label"><TextInput value={doc.steps.eyebrow} maxLength={60} onChange={(e) => mutate((d) => { d.steps.eyebrow = e.target.value; })} /></Field>
                            <div className="sm:col-span-2"><Field label="Heading"><TextInput value={doc.steps.heading} maxLength={160} onChange={(e) => mutate((d) => { d.steps.heading = e.target.value; })} /></Field></div>
                        </div>
                        <div className="mt-4 space-y-3">
                            {doc.steps.items.map((s, i) => (
                                <div key={i} className="flex items-start gap-2 rounded-xl border border-[#edf1f6] p-3">
                                    <span className="mt-2 w-5 shrink-0 text-center text-xs font-black text-[#dc4835]">{i + 1}</span>
                                    <div className="grid min-w-0 flex-1 gap-2">
                                        <TextInput value={s.title} maxLength={80} aria-label={`Step ${i + 1} title`} onChange={(e) => mutate((d) => { d.steps.items[i].title = e.target.value; })} />
                                        <TextArea rows={2} value={s.body} maxLength={600} aria-label={`Step ${i + 1} text`} onChange={(e) => mutate((d) => { d.steps.items[i].body = e.target.value; })} />
                                    </div>
                                    <RowTools i={i} count={doc.steps.items.length} what="step"
                                        onMove={(dir) => mutate((d) => move(d.steps.items, i, dir))}
                                        onRemove={() => mutate((d) => { d.steps.items.splice(i, 1); })} />
                                </div>
                            ))}
                            {doc.steps.items.length < 6 && (
                                <AdminButton variant="ghost" onClick={() => mutate((d) => { d.steps.items.push({ title: '', body: '' }); })}><Plus className="h-4 w-4" /> Add step</AdminButton>
                            )}
                        </div>
                    </AdminCard>

                    <AdminCard title="Other headings">
                        <div className="grid gap-4 sm:grid-cols-2">
                            <Field label="Majors: small label"><TextInput value={doc.majors.eyebrow} maxLength={60} onChange={(e) => mutate((d) => { d.majors.eyebrow = e.target.value; })} /></Field>
                            <Field label="Majors: heading" hint="The list itself comes from the Majors tab"><TextInput value={doc.majors.heading} maxLength={160} onChange={(e) => mutate((d) => { d.majors.heading = e.target.value; })} /></Field>
                            <Field label="FAQ: small label"><TextInput value={doc.faq.eyebrow} maxLength={60} onChange={(e) => mutate((d) => { d.faq.eyebrow = e.target.value; })} /></Field>
                            <Field label="FAQ: heading" hint="Questions marked “Home page” in the FAQ editor"><TextInput value={doc.faq.heading} maxLength={160} onChange={(e) => mutate((d) => { d.faq.heading = e.target.value; })} /></Field>
                        </div>
                        <div className="mt-4 grid gap-4">
                            <Field label="Closing box: heading"><TextInput value={doc.about.heading} maxLength={160} onChange={(e) => mutate((d) => { d.about.heading = e.target.value; })} /></Field>
                            <Field label="Closing box: text"><TextArea rows={3} value={doc.about.text} maxLength={2000} onChange={(e) => mutate((d) => { d.about.text = e.target.value; })} /></Field>
                        </div>
                    </AdminCard>
                </>
            )}
            <PublishPanel state={state} />
        </>
    );
}

/* ---------------- FAQ ---------------- */

function FaqEditor({ adminSecret }: Readonly<{ adminSecret: string }>) {
    const state = useEditor<FaqDoc>('pages.faq', adminSecret);
    const { doc, mutate } = state;
    const total = doc?.groups.reduce((n, g) => n + g.items.length, 0) ?? 0;
    const onHome = doc?.groups.reduce((n, g) => n + g.items.filter((i) => i.home).length, 0) ?? 0;
    return (
        <>
            <AdminCard title="FAQ" description={`${total} questions in ${doc?.groups.length ?? 0} groups · ${onHome} also on the home page.`}><ContentStatus state={state} /></AdminCard>
            {doc && (
                <>
                    <AdminCard title="Page header">
                        <div className="grid gap-4">
                            <Field label="Title"><TextInput value={doc.title} maxLength={120} onChange={(e) => mutate((d) => { d.title = e.target.value; })} /></Field>
                            <Field label="Intro"><TextArea rows={2} value={doc.lede} maxLength={600} onChange={(e) => mutate((d) => { d.lede = e.target.value; })} /></Field>
                        </div>
                    </AdminCard>
                    {doc.groups.map((g, gi) => (
                        <AdminCard key={gi} title={g.title || `Group ${gi + 1}`}>
                            <div className="flex items-end gap-2">
                                <div className="flex-1"><Field label="Group title"><TextInput value={g.title} maxLength={120} onChange={(e) => mutate((d) => { d.groups[gi].title = e.target.value; })} /></Field></div>
                                <RowTools i={gi} count={doc.groups.length} what="group"
                                    onMove={(dir) => mutate((d) => move(d.groups, gi, dir))}
                                    onRemove={() => mutate((d) => { d.groups.splice(gi, 1); })} />
                            </div>
                            <div className="mt-4 space-y-3">
                                {g.items.map((item, ii) => (
                                    <div key={ii} className="rounded-xl border border-[#edf1f6] p-3">
                                        <div className="flex items-start gap-2">
                                            <div className="grid min-w-0 flex-1 gap-2">
                                                <TextInput value={item.question} maxLength={300} placeholder="Question" aria-label="Question" onChange={(e) => mutate((d) => { d.groups[gi].items[ii].question = e.target.value; })} />
                                                <TextArea rows={3} value={item.answer} maxLength={3000} placeholder="Answer" aria-label="Answer" onChange={(e) => mutate((d) => { d.groups[gi].items[ii].answer = e.target.value; })} />
                                            </div>
                                            <RowTools i={ii} count={g.items.length} what="question"
                                                onMove={(dir) => mutate((d) => move(d.groups[gi].items, ii, dir))}
                                                onRemove={() => mutate((d) => { d.groups[gi].items.splice(ii, 1); })} />
                                        </div>
                                        <label className="mt-2 inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#222d32]">
                                            <input type="checkbox" className="h-4 w-4 accent-[#dc4835]" checked={!!item.home}
                                                onChange={(e) => mutate((d) => { if (e.target.checked) d.groups[gi].items[ii].home = true; else delete d.groups[gi].items[ii].home; })} />
                                            Also show on the home page
                                        </label>
                                    </div>
                                ))}
                                <AdminButton variant="ghost" onClick={() => mutate((d) => { d.groups[gi].items.push({ question: '', answer: '' }); })}><Plus className="h-4 w-4" /> Add question</AdminButton>
                            </div>
                        </AdminCard>
                    ))}
                    <AdminButton variant="ghost" onClick={() => mutate((d) => { d.groups.push({ title: '', items: [{ question: '', answer: '' }] }); })}><Plus className="h-4 w-4" /> Add group</AdminButton>
                </>
            )}
            <PublishPanel state={state} />
        </>
    );
}

/* ---------------- About / Terms / Privacy ---------------- */

const BLOCK_TYPES: Array<{ value: PageBlock['kind'] | 'accent'; label: string }> = [
    { value: 'text', label: 'Paragraph' },
    { value: 'list', label: 'Bullet list' },
    { value: 'box', label: 'Box (white card)' },
    { value: 'accent', label: 'Highlighted note' },
    { value: 'cards', label: 'Cards (2 per row)' },
];

function newBlock(type: string): PageBlock {
    switch (type) {
        case 'list': return { kind: 'list', items: [] };
        case 'box': return { kind: 'box', text: '' };
        case 'accent': return { kind: 'box', tone: 'accent', title: '', text: '' };
        case 'cards': return { kind: 'cards', cards: [{ title: '', body: '' }] };
        default: return { kind: 'text', text: '' };
    }
}

function blockLabel(b: PageBlock) {
    if (b.kind === 'box') return b.tone === 'accent' ? 'Highlighted note' : 'Box';
    return BLOCK_TYPES.find((t) => t.value === b.kind)?.label ?? b.kind;
}

function BlockEditor({ block, update }: Readonly<{ block: PageBlock; update: (fn: (b: PageBlock) => void) => void }>) {
    switch (block.kind) {
        case 'text':
            return <TextArea rows={4} value={block.text} maxLength={5000} aria-label="Paragraph" onChange={(e) => update((b) => { if (b.kind === 'text') b.text = e.target.value; })} />;
        case 'list':
            return <Field label="Items" hint="One item per line"><LinesInput value={block.items} rows={Math.min(10, Math.max(3, block.items.length + 1))} onChange={(v) => update((b) => { if (b.kind === 'list') b.items = v; })} /></Field>;
        case 'box':
            return (
                <div className="grid gap-2">
                    <Field label="Box title (optional)"><TextInput value={block.title ?? ''} maxLength={200} onChange={(e) => update((b) => { if (b.kind === 'box') { if (e.target.value) b.title = e.target.value; else delete b.title; } })} /></Field>
                    <Field label="Text (optional)"><TextArea rows={3} value={block.text ?? ''} maxLength={5000} onChange={(e) => update((b) => { if (b.kind === 'box') { if (e.target.value) b.text = e.target.value; else delete b.text; } })} /></Field>
                    <Field label="Bullet list (optional)" hint="One item per line"><LinesInput value={block.items ?? []} onChange={(v) => update((b) => { if (b.kind === 'box') { if (v.length) b.items = v; else delete b.items; } })} /></Field>
                </div>
            );
        case 'cards':
            return (
                <div className="grid gap-2 sm:grid-cols-2">
                    {block.cards.map((c, i) => (
                        <div key={i} className="space-y-2 rounded-xl border border-[#edf1f6] p-3">
                            <div className="flex items-center gap-2">
                                <TextInput value={c.title} maxLength={120} placeholder="Card title" aria-label="Card title" onChange={(e) => update((b) => { if (b.kind === 'cards') b.cards[i].title = e.target.value; })} />
                                <SmallButton label="Remove card" danger onClick={() => update((b) => { if (b.kind === 'cards') b.cards.splice(i, 1); })} disabled={block.cards.length === 1}><Trash2 className="h-3.5 w-3.5" /></SmallButton>
                            </div>
                            <TextArea rows={3} value={c.body} maxLength={1000} placeholder="Card text" aria-label="Card text" onChange={(e) => update((b) => { if (b.kind === 'cards') b.cards[i].body = e.target.value; })} />
                        </div>
                    ))}
                    {block.cards.length < 12 && (
                        <div><AdminButton variant="ghost" onClick={() => update((b) => { if (b.kind === 'cards') b.cards.push({ title: '', body: '' }); })}><Plus className="h-4 w-4" /> Add card</AdminButton></div>
                    )}
                </div>
            );
    }
}

function PageEditor({ adminSecret, content, label }: Readonly<{ adminSecret: string; content: ContentKey; label: string }>) {
    const state = useEditor<PageDoc>(content, adminSecret);
    const { doc, mutate } = state;
    const [addType, setAddType] = useState<Record<number, string>>({});
    return (
        <>
            <AdminCard title={label} description="Sections appear in this order. Each section has a heading and one or more paragraphs, lists or boxes."><ContentStatus state={state} /></AdminCard>
            {doc && (
                <>
                    <AdminCard title="Page header">
                        <div className="grid gap-4 sm:grid-cols-3">
                            <Field label="Small label above the title"><TextInput value={doc.eyebrow ?? ''} maxLength={60} onChange={(e) => mutate((d) => { if (e.target.value) d.eyebrow = e.target.value; else delete d.eyebrow; })} /></Field>
                            <Field label="Title"><TextInput value={doc.title} maxLength={120} onChange={(e) => mutate((d) => { d.title = e.target.value; })} /></Field>
                            <Field label="Last updated" hint="Shown under the title; leave empty to hide">
                                <DayInput value={doc.updated} onChange={(v) => mutate((d) => { if (v) d.updated = v; else delete d.updated; })} />
                            </Field>
                        </div>
                        <div className="mt-4 grid gap-4">
                            <Field label="Intro (optional)"><TextArea rows={2} value={doc.lede ?? ''} maxLength={600} onChange={(e) => mutate((d) => { if (e.target.value) d.lede = e.target.value; else delete d.lede; })} /></Field>
                            <Field label="Closing line (optional)" hint="e.g. Questions? Contact us at {email}">
                                <TextArea rows={2} value={doc.contact ?? ''} maxLength={1000} onChange={(e) => mutate((d) => { if (e.target.value) d.contact = e.target.value; else delete d.contact; })} />
                            </Field>
                        </div>
                    </AdminCard>

                    {doc.sections.map((s, si) => (
                        <AdminCard key={si} title={s.heading || `Section ${si + 1}`}>
                            <div className="flex flex-wrap items-end gap-3">
                                <div className="min-w-[220px] flex-[2]"><Field label="Heading"><TextInput value={s.heading} maxLength={160} onChange={(e) => mutate((d) => { d.sections[si].heading = e.target.value; })} /></Field></div>
                                <div className="min-w-[150px] flex-1"><Field label="Icon">
                                    <Select value={s.icon ?? ''} options={[...PAGE_ICONS]} onValueChange={(v) => mutate((d) => { if (v) d.sections[si].icon = v as PageIcon; else delete d.sections[si].icon; })} />
                                </Field></div>
                                <div className="min-w-[150px] flex-1"><Field label="Link name (optional)" hint={s.anchor ? `${PAGES.find((p) => p.content === content)?.path}#${s.anchor}` : 'For links to this section'}>
                                    <TextInput value={s.anchor ?? ''} maxLength={41} onChange={(e) => mutate((d) => { const v = e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'); if (v) d.sections[si].anchor = v; else delete d.sections[si].anchor; })} />
                                </Field></div>
                                <div className="pb-1.5">
                                    <RowTools i={si} count={doc.sections.length} what="section"
                                        onMove={(dir) => mutate((d) => move(d.sections, si, dir))}
                                        onRemove={() => mutate((d) => { d.sections.splice(si, 1); })} />
                                </div>
                            </div>
                            <div className="mt-4 space-y-3">
                                {s.blocks.map((b, bi) => (
                                    <div key={bi} className={`rounded-xl border p-3 ${b.kind === 'box' && b.tone === 'accent' ? 'border-[#dc4835]/20 bg-[#dc4835]/[0.03]' : 'border-[#edf1f6]'}`}>
                                        <div className="mb-2 flex items-center justify-between gap-2">
                                            <span className="text-[11px] font-bold uppercase tracking-wide text-[#5a6472]">{blockLabel(b)}</span>
                                            <RowTools i={bi} count={s.blocks.length} what="block"
                                                onMove={(dir) => mutate((d) => move(d.sections[si].blocks, bi, dir))}
                                                onRemove={() => mutate((d) => { d.sections[si].blocks.splice(bi, 1); })} />
                                        </div>
                                        <BlockEditor block={b} update={(fn) => mutate((d) => fn(d.sections[si].blocks[bi]))} />
                                    </div>
                                ))}
                                <div className="flex flex-wrap items-center gap-2">
                                    <Select className="w-52" value={addType[si] ?? 'text'} options={BLOCK_TYPES} onValueChange={(v) => setAddType((a) => ({ ...a, [si]: v }))} aria-label="Type of block to add" />
                                    <AdminButton variant="ghost" onClick={() => mutate((d) => { d.sections[si].blocks.push(newBlock(addType[si] ?? 'text')); })}><Plus className="h-4 w-4" /> Add to this section</AdminButton>
                                </div>
                            </div>
                        </AdminCard>
                    ))}
                    <AdminButton variant="ghost" onClick={() => mutate((d) => { d.sections.push({ heading: '', blocks: [{ kind: 'text', text: '' }] }); })}><Plus className="h-4 w-4" /> Add section</AdminButton>
                </>
            )}
            <PublishPanel state={state} />
        </>
    );
}

/* ---------------- Footer ---------------- */

function FooterEditor({ adminSecret }: Readonly<{ adminSecret: string }>) {
    const state = useEditor<FooterDoc>('site.footer', adminSecret);
    const { doc, mutate } = state;
    return (
        <>
            <AdminCard title="Footer" description="Shown at the bottom of every public page. The links stay fixed."><ContentStatus state={state} /></AdminCard>
            {doc && (
                <AdminCard title="Footer text">
                    <div className="grid gap-4 sm:grid-cols-3">
                        <div className="sm:col-span-3"><Field label="Line under the logo" hint="Leave empty to hide"><TextInput value={doc.tagline} maxLength={200} onChange={(e) => mutate((d) => { d.tagline = e.target.value; })} /></Field></div>
                        <Field label="Credit text"><TextInput value={doc.creditText} maxLength={60} onChange={(e) => mutate((d) => { d.creditText = e.target.value; })} /></Field>
                        <Field label="Credit link text"><TextInput value={doc.creditLabel} maxLength={60} onChange={(e) => mutate((d) => { d.creditLabel = e.target.value; })} /></Field>
                        <Field label="Credit link" hint="https://…"><TextInput type="url" value={doc.creditUrl} maxLength={300} onChange={(e) => mutate((d) => { d.creditUrl = e.target.value; })} /></Field>
                    </div>
                </AdminCard>
            )}
            <PublishPanel state={state} />
        </>
    );
}

/* ---------------- Tab ---------------- */

export default function PagesTab({ adminSecret }: Readonly<{ adminSecret: string }>) {
    const [page, setPage] = useState<PageKey>('home');
    const current = PAGES.find((p) => p.key === page)!;
    return (
        <div className="space-y-6">
            <AdminCard
                title="Site pages"
                description="Edit the public text of the site. Changes go live when you publish; every published version is kept in History."
                icon={<FileText className="h-4 w-4" />}
            >
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div role="tablist" aria-label="Page" className="inline-flex flex-wrap rounded-xl bg-[#edf1f6] p-1">
                        {PAGES.map((p) => (
                            <button key={p.key} type="button" role="tab" aria-selected={page === p.key} onClick={() => setPage(p.key)}
                                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${page === p.key ? 'bg-white text-[#222d32] shadow-sm' : 'text-[#5a6472] hover:text-[#222d32]'}`}>
                                {p.label}
                            </button>
                        ))}
                    </div>
                    <a href={current.path} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-xs font-bold text-[#dc4835] hover:underline">
                        View live page <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                </div>
                <p className="mt-4 rounded-xl bg-[#edf1f6]/70 px-3 py-2 text-[11px] leading-relaxed text-[#5a6472]">
                    Formatting: <code>**bold**</code> · <code>`code`</code> · <code>[link text](https://…)</code> or <code>[FAQ](/faq)</code> · <code>{'{email}'}</code> becomes the contact email (set in the Content tab). No HTML.
                </p>
            </AdminCard>
            {page === 'home' && <HomeEditor key="home" adminSecret={adminSecret} />}
            {page === 'faq' && <FaqEditor key="faq" adminSecret={adminSecret} />}
            {page === 'about' && <PageEditor key="about" adminSecret={adminSecret} content="pages.about" label="About page" />}
            {page === 'terms' && <PageEditor key="terms" adminSecret={adminSecret} content="pages.terms" label="Terms of Service" />}
            {page === 'privacy' && <PageEditor key="privacy" adminSecret={adminSecret} content="pages.privacy" label="Privacy Policy" />}
            {page === 'footer' && <FooterEditor key="footer" adminSecret={adminSecret} />}
        </div>
    );
}
