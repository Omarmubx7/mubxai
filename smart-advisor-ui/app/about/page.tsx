import type { Metadata } from "next";
import Link from "next/link";
import PageView from "@/components/PageView";
import { getContent } from "@/lib/content-server";
import { getSiteSettings } from "@/lib/settings-server";
import { breadcrumbSchema, SITE_URL } from "@/lib/seo";
import type { PageDoc } from "@/lib/site-pages";

const PAGE_PATH = "/about";
const PAGE_URL = `${SITE_URL}${PAGE_PATH}`;

// Text is edited in the admin dashboard (Site pages).
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
    title: "About MUBXAI — Who Builds the HTU Academic Tracker",
    description:
        "MUBXAI is an independent academic tracker for Al Hussein Technical University students, built by Omar Mubaidin and the MUBX studio in Amman, Jordan. Learn the story, the mission and the limits of the tool.",
    keywords: [
        "about MUBXAI",
        "who made MUBXAI",
        "MUBXAI Omar Mubaidin",
        "MUBX studio",
        "HTU student project",
    ],
    alternates: { canonical: PAGE_URL },
    openGraph: {
        title: "About MUBXAI",
        description:
            "An independent academic tracker for HTU students, built by Omar Mubaidin and MUBX.",
        url: PAGE_URL,
        type: "website",
    },
};

export default async function AboutPage() {
    const [doc, settings] = await Promise.all([getContent<PageDoc>("pages.about"), getSiteSettings()]);
    return (
        <PageView doc={doc} email={settings.content.contactEmail}>
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{
                    __html: JSON.stringify({
                        "@context": "https://schema.org",
                        ...breadcrumbSchema([
                            { name: "Home", path: "/" },
                            { name: "About", path: PAGE_PATH },
                        ]),
                    }),
                }}
            />

            <section className="rounded-2xl border border-[#dde3ec] bg-white p-6">
                <h2 className="text-lg font-bold text-[#222d32]">Explore MUBXAI</h2>
                <div className="mt-3 flex flex-wrap gap-3 text-xs font-bold">
                    <Link href="/how-it-works" className="text-[#dc4835] hover:underline">How it works</Link>
                    <span className="text-[#dde3ec]">•</span>
                    <Link href="/gpa-calculator" className="text-[#dc4835] hover:underline">GPA calculator</Link>
                    <span className="text-[#dde3ec]">•</span>
                    <Link href="/courses" className="text-[#dc4835] hover:underline">Course catalog</Link>
                    <span className="text-[#dde3ec]">•</span>
                    <Link href="/majors" className="text-[#dc4835] hover:underline">Majors</Link>
                    <span className="text-[#dde3ec]">•</span>
                    <Link href="/faq" className="text-[#dc4835] hover:underline">FAQ</Link>
                </div>
            </section>
        </PageView>
    );
}
