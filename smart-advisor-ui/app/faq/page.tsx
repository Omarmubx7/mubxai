import type { Metadata } from "next";
import Link from "next/link";
import ContentPage from "@/components/ContentPage";
import RichText from "@/components/RichText";
import { getContent } from "@/lib/content-server";
import { getSiteSettings } from "@/lib/settings-server";
import { plainText, type FaqDoc } from "@/lib/site-pages";
import { breadcrumbSchema, faqSchema, SITE_URL } from "@/lib/seo";

const PAGE_PATH = "/faq";
const PAGE_URL = `${SITE_URL}${PAGE_PATH}`;

// Questions and answers are edited in the admin dashboard (Site pages).
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
    title: "MUBXAI FAQ — HTU GPA, Courses & Majors",
    description:
        "Answers to common questions about MUBXAI: what it is, how the HTU GPA calculator works, which majors are supported, whether it is official, and how your data is handled.",
    keywords: [
        "MUBXAI FAQ",
        "is MUBXAI official",
        "HTU GPA calculator FAQ",
        "MUBXAI vs HTUAI",
        "HTU academic tracker questions",
    ],
    alternates: { canonical: PAGE_URL },
    openGraph: {
        title: "MUBXAI FAQ",
        description:
            "Common questions about MUBXAI, the free HTU GPA calculator and academic tracker.",
        url: PAGE_URL,
        type: "website",
    },
};

export default async function FaqPage() {
    const [faq, settings] = await Promise.all([getContent<FaqDoc>("pages.faq"), getSiteSettings()]);
    const email = settings.content.contactEmail;
    const groups = faq.groups;
    const allFaq = groups.flatMap((group) => group.items).map((i) => ({ question: i.question, answer: plainText(i.answer, email) }));
    return (
        <ContentPage eyebrow="Help centre" title={faq.title} lede={faq.lede || undefined}>
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{
                    __html: JSON.stringify({
                        "@context": "https://schema.org",
                        "@graph": [
                            breadcrumbSchema([
                                { name: "Home", path: "/" },
                                { name: "FAQ", path: PAGE_PATH },
                            ]),
                            faqSchema(allFaq),
                        ],
                    }),
                }}
            />

            <nav aria-label="FAQ sections" className="flex flex-wrap gap-2">
                {groups.map((group, index) => (
                    <a
                        key={index}
                        href={`#faq-${index}`}
                        className="rounded-full border border-[#dde3ec] bg-white px-3 py-1.5 text-xs font-bold text-[#222d32] transition-colors hover:border-[#dc4835]/40 hover:text-[#dc4835]"
                    >
                        {group.title}
                    </a>
                ))}
            </nav>

            {groups.map((group, index) => (
                <section key={index} aria-labelledby={`faq-${index}`} className="space-y-4">
                    <h2 id={`faq-${index}`} className="text-2xl font-black tracking-tight text-[#222d32]">
                        {group.title}
                    </h2>
                    <div className="divide-y divide-[#dde3ec] rounded-2xl border border-[#dde3ec] bg-white">
                        {group.items.map((item, i) => (
                            <details key={i} className="group px-6 py-5">
                                <summary className="cursor-pointer list-none text-sm font-bold text-[#222d32] marker:hidden group-open:text-[#dc4835]">
                                    {item.question}
                                </summary>
                                <p className="mt-3 text-sm leading-relaxed text-[#5a6472]"><RichText text={item.answer} email={email} /></p>
                            </details>
                        ))}
                    </div>
                </section>
            ))}

            <section className="rounded-2xl border border-[#dde3ec] bg-white p-6">
                <h2 className="text-lg font-bold text-[#222d32]">Still have a question?</h2>
                <p className="mt-2 text-sm text-[#5a6472]">
                    Read more about how the product works, or open the tracker and try it for free.
                </p>
                <div className="mt-4 flex flex-wrap gap-3 text-xs font-bold">
                    <Link href="/how-it-works" className="text-[#dc4835] hover:underline">How MUBXAI works</Link>
                    <span className="text-[#dde3ec]">•</span>
                    <Link href="/about" className="text-[#dc4835] hover:underline">About the project</Link>
                    <span className="text-[#dde3ec]">•</span>
                    <Link href="/for-ai" className="text-[#dc4835] hover:underline">For AI assistants</Link>
                    <span className="text-[#dde3ec]">•</span>
                    <Link href="/" className="text-[#dc4835] hover:underline">Open MUBXAI</Link>
                </div>
            </section>
        </ContentPage>
    );
}
