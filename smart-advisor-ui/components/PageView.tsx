import {
    AlertCircle,
    CheckCircle2,
    EyeOff,
    FileText,
    HelpCircle,
    Info,
    Lock,
    Mail,
    RefreshCw,
    Share2,
    ShieldAlert,
    ShieldCheck,
    UserCheck,
    type LucideIcon,
} from "lucide-react";
import ContentPage from "@/components/ContentPage";
import RichText from "@/components/RichText";
import { formatPageDate, type PageBlock, type PageDoc, type PageIcon } from "@/lib/site-pages";

const ICONS: Record<PageIcon, LucideIcon> = {
    check: CheckCircle2,
    alert: AlertCircle,
    help: HelpCircle,
    "shield-alert": ShieldAlert,
    shield: ShieldCheck,
    lock: Lock,
    "eye-off": EyeOff,
    file: FileText,
    share: Share2,
    user: UserCheck,
    refresh: RefreshCw,
    info: Info,
    mail: Mail,
};

function List({ items, email }: Readonly<{ items: string[]; email: string }>) {
    return (
        <ul className="list-disc space-y-2 pl-6 text-sm text-[#5a6472]">
            {items.map((item, i) => (
                <li key={i}><RichText text={item} email={email} /></li>
            ))}
        </ul>
    );
}

function Block({ block, email }: Readonly<{ block: PageBlock; email: string }>) {
    switch (block.kind) {
        case "text":
            return <p className="text-sm leading-relaxed text-[#5a6472]"><RichText text={block.text} email={email} /></p>;
        case "list":
            return <List items={block.items} email={email} />;
        case "box":
            return block.tone === "accent" ? (
                <div className="space-y-2 rounded-xl border border-[#dc4835]/15 bg-[#dc4835]/5 p-4 text-xs leading-relaxed text-[#dc4835]">
                    {block.title && <p className="font-bold text-[#222d32]">{block.title}</p>}
                    {block.text && <p><RichText text={block.text} email={email} /></p>}
                    {block.items && <List items={block.items} email={email} />}
                </div>
            ) : (
                <div className="space-y-3 rounded-2xl border border-[#dde3ec] bg-white p-6">
                    {block.title && <h3 className="text-sm font-bold uppercase tracking-wider text-[#222d32]">{block.title}</h3>}
                    {block.text && <p className="text-sm leading-relaxed text-[#5a6472]"><RichText text={block.text} email={email} /></p>}
                    {block.items && <List items={block.items} email={email} />}
                </div>
            );
        case "cards":
            return (
                <div className="grid gap-4 sm:grid-cols-2">
                    {block.cards.map((card, i) => (
                        <div key={i} className="rounded-2xl border border-[#dde3ec] bg-white p-5">
                            <h3 className="text-base font-bold text-[#222d32]">{card.title}</h3>
                            <p className="mt-2 text-sm leading-relaxed text-[#5a6472]"><RichText text={card.body} email={email} /></p>
                        </div>
                    ))}
                </div>
            );
    }
}

/**
 * An admin-edited page (About, Terms, Privacy): header, sections, closing
 * contact line. `children` is rendered after the sections (links, JSON-LD).
 */
export default function PageView({ doc, email, children }: Readonly<{ doc: PageDoc; email: string; children?: React.ReactNode }>) {
    const updated = formatPageDate(doc.updated);
    return (
        <ContentPage eyebrow={doc.eyebrow} title={doc.title} lede={doc.lede} meta={updated ? `Last updated: ${updated}` : undefined}>
            {doc.sections.map((section, i) => {
                const Icon = section.icon ? ICONS[section.icon] : null;
                const id = section.anchor ?? `section-${i + 1}`;
                return (
                    <section key={i} id={id} aria-labelledby={`${id}-heading`} className="scroll-mt-24 space-y-4">
                        <h2 id={`${id}-heading`} className="flex items-center gap-2 text-2xl font-black tracking-tight text-[#222d32]">
                            {Icon && <Icon className="h-5 w-5 shrink-0 text-[#dc4835]" aria-hidden />}
                            {section.heading}
                        </h2>
                        {section.blocks.map((block, j) => <Block key={j} block={block} email={email} />)}
                    </section>
                );
            })}
            {doc.contact && (
                <footer id="contact-info" className="border-t border-[#dde3ec] pt-10 text-sm text-[#5a6472]">
                    <RichText text={doc.contact} email={email} />
                </footer>
            )}
            {children}
        </ContentPage>
    );
}
