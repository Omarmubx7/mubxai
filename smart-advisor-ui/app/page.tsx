import type { Metadata } from "next";
import HomeClient from "@/components/HomeClient";
import { getContent } from "@/lib/content-server";
import { getSiteSettings } from "@/lib/settings-server";
import { faqSchema } from "@/lib/seo";
import { homeFaq, plainText, type FaqDoc, type HomeDoc } from "@/lib/site-pages";

export const metadata: Metadata = {
  alternates: {
    canonical: "/",
  },
};

// Home page text and FAQ are edited in the admin dashboard (Site pages).
export const dynamic = "force-dynamic";

export default async function Home() {
  const [home, faqDoc, settings] = await Promise.all([
    getContent<HomeDoc>("pages.home"),
    getContent<FaqDoc>("pages.faq"),
    getSiteSettings(),
  ]);
  const email = settings.content.contactEmail;
  const faq = homeFaq(faqDoc);
  return (
    <>
      {/* FAQPage is only emitted on the homepage because the FAQ is visible there. */}
      {faq.length > 0 && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              ...faqSchema(faq.map((i) => ({ question: i.question, answer: plainText(i.answer, email) }))),
            }),
          }}
        />
      )}
      <HomeClient landing={{ home, faq, email }} />
    </>
  );
}
