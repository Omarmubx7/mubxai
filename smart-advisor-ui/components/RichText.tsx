import { Fragment, type ReactNode } from "react";
import { INLINE_PATTERN, isSafeHref } from "@/lib/site-pages";

const LINK = "font-semibold text-[#dc4835] underline-offset-2 hover:underline";

/**
 * Renders admin-edited text with the small safe markup from lib/site-pages:
 * **bold**, `code`, [label](url), {email}. Never renders HTML. Links that
 * aren't http(s)/mailto/site paths are shown as plain text.
 */
export default function RichText({ text, email, strongClass = "font-bold text-[#222d32]" }: Readonly<{ text: string; email: string; strongClass?: string }>) {
    const out: ReactNode[] = [];
    let last = 0;
    let n = 0;
    for (const m of text.matchAll(INLINE_PATTERN)) {
        const at = m.index ?? 0;
        if (at > last) out.push(text.slice(last, at));
        const [whole, bold, code, label, href] = m;
        const key = n++;
        if (bold !== undefined) {
            out.push(<strong key={key} className={strongClass}>{bold}</strong>);
        } else if (code !== undefined) {
            out.push(<code key={key} className="rounded bg-[#edf1f6] px-1 py-0.5 text-[0.9em]">{code}</code>);
        } else if (label !== undefined) {
            if (isSafeHref(href)) {
                const external = /^https?:/i.test(href);
                out.push(
                    <a key={key} href={href} className={LINK} {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
                        {label}
                    </a>
                );
            } else {
                out.push(label);
            }
        } else if (whole === "{email}") {
            out.push(<a key={key} href={`mailto:${email}`} className={LINK}>{email}</a>);
        }
        last = at + whole.length;
    }
    if (last < text.length) out.push(text.slice(last));
    return <>{out.map((part, i) => (typeof part === "string" ? <Fragment key={`t${i}`}>{part}</Fragment> : part))}</>;
}
