import type { Metadata } from "next";
import PageView from "@/components/PageView";
import { getContent } from "@/lib/content-server";
import { getSiteSettings } from "@/lib/settings-server";
import type { PageDoc } from "@/lib/site-pages";

export const metadata: Metadata = {
    title: "Terms of Service",
    description: "MUBXAI Terms of Service — rules for using the free academic tracking platform for Al Hussein Technical University (HTU) students. Covers data ownership, Google integrations, and disclaimers.",
    alternates: {
        canonical: "https://ai.mubx.dev/terms",
    },
};

// Text and "last updated" date are edited in the admin dashboard (Site pages).
export const dynamic = "force-dynamic";

export default async function TermsPage() {
    const [doc, settings] = await Promise.all([getContent<PageDoc>("pages.terms"), getSiteSettings()]);
    return <PageView doc={doc} email={settings.content.contactEmail} />;
}
