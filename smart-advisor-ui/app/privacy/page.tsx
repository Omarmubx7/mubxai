import type { Metadata } from "next";
import PageView from "@/components/PageView";
import { getContent } from "@/lib/content-server";
import { getSiteSettings } from "@/lib/settings-server";
import type { PageDoc } from "@/lib/site-pages";

export const metadata: Metadata = {
    title: "Privacy Policy",
    description: "MUBXAI Privacy Policy — how we collect, use, store, and protect your academic data and Google user data. Compliant with Google API Services User Data Policy.",
    alternates: {
        canonical: "https://ai.mubx.dev/privacy",
    },
    openGraph: {
        title: "Privacy Policy | MUBXAI",
        description: "Learn how MUBXAI protects your academic data and Google integrations. No selling, no training, no third-party sharing.",
    },
};

// Text and "last updated" date are edited in the admin dashboard (Site pages).
export const dynamic = "force-dynamic";

export default async function PrivacyPage() {
    const [doc, settings] = await Promise.all([getContent<PageDoc>("pages.privacy"), getSiteSettings()]);
    return <PageView doc={doc} email={settings.content.contactEmail} />;
}
