import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { Providers } from "@/components/Providers";
import AnalyticsTracker from "@/components/AnalyticsTracker";
import ClarityScript from "@/components/ClarityScript";
import ConsentBanner from "@/components/ConsentBanner";
import MobileNav from "@/components/MobileNav";
import MobileHeader from "@/components/MobileHeader";
import MaintenanceBanner from "@/components/MaintenanceBanner";
import ThemeProvider from "@/components/ThemeProvider";
import { SiteDataProvider } from "@/components/SiteDataProvider";
import { getContent, getMajors, getPlan2008Majors } from "@/lib/content-server";
import type { FooterDoc } from "@/lib/site-pages";
import { activeAnnouncements, type AnnouncementsDoc, type CalendarDoc } from "@/lib/academic-calendar";
import { ammanDayKey } from "@/lib/amman-day";
import { connection } from "next/server";
import AnnouncementBar from "@/components/AnnouncementBar";
import type { FeaturesDoc } from "@/lib/features";
import {
  SITE_URL,
  SITE_NAME,
  SITE_TITLE,
  SITE_DESCRIPTION,
  organizationSchema,
  softwareApplicationSchema,
  websiteSchema,
} from "@/lib/seo";

const inter = Inter({ subsets: ["latin"], variable: "--font-sans" });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: SITE_TITLE,
    template: `%s | ${SITE_NAME}`,
  },
  description: SITE_DESCRIPTION,
  keywords: [
    // Brand
    "MUBXAI", "MUBX AI", "MUBXAI academic tracker", "HTUAI", "HTU AI",
    "MUBX academic tracker", "MUBX GPA calculator",
    // University + high-intent queries
    "Al Hussein Technical University", "HTU", "HTU Jordan",
    "HTU GPA calculator", "Al Hussein Technical University GPA calculator",
    "HTU CGPA calculator", "HTU course tracker", "HTU academic advisor",
    "HTU curriculum", "HTU prerequisites", "HTU credit hours",
    "HTU computer science courses", "HTU engineering curriculum",
    "HTU semester planner", "HTU degree progress",
    // Arabic keywords
    "جامعة الحسين التقنية", "حاسبة المعدل التراكمي",
    "تتبع المواد الجامعية", "جدول الفصل الدراسي",
    "خطة دراسية", "الساعات المعتمدة", "المتطلبات السابقة",
    // Category
    "university course tracker Jordan", "college GPA calculator free",
    "academic progress tracker", "degree completion tracker",
    "prerequisite checker university", "academic planning app",
  ],
  authors: [{ name: "Omar Mubaidin", url: "https://me.mubx.dev" }],
  creator: "Omar Mubaidin",
  publisher: "MUBX",
  category: "education",
  openGraph: {
    title: SITE_TITLE,
    description:
      "Track courses, calculate GPA and CGPA on the HTU 4.0 scale, plan semesters and monitor degree progress. Free for all Al Hussein Technical University students.",
    url: SITE_URL,
    siteName: SITE_NAME,
    locale: "en_US",
    type: "website",
    images: [
      {
        url: "/mubxai-og-image.png",
        width: 1200,
        height: 630,
        alt: "MUBXAI — HTU GPA calculator and academic tracker for Al Hussein Technical University students",
        type: "image/png",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "MUBXAI (MUBX AI) — HTU GPA Calculator & Academic Tracker",
    description:
      "Free GPA calculator and course tracker for Al Hussein Technical University (HTU) students in Jordan.",
    images: ["/mubxai-og-image.png"],
    creator: "@omarmubx",
    site: "@omarmubx",
  },
  icons: {
    icon: [
      { url: "/mubxai-light-favicon.ico", media: "(prefers-color-scheme: light)" },
      { url: "/mubxai-dark-favicon.ico", media: "(prefers-color-scheme: dark)" },
    ],
    apple: "/mubxai-dark-logo.png",
  },
  manifest: "/manifest.json",
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  verification: {
    google: "AwC38xmOqbq4byFRJWpR_VackCRoayOpOIJe_cQV6GM",
  },
};

// Static markup: build it once at module load instead of stringifying the
// same graph on every render.
const JSON_LD = JSON.stringify({
  "@context": "https://schema.org",
  "@graph": [organizationSchema, websiteSchema, softwareApplicationSchema],
});

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Read admin-edited data on every request, so no page keeps a copy from
  // build time (otherwise edits would need a redeploy). Cached ~15 s per worker.
  await connection();
  const [majors, plan2008Majors, footer, calendar, announcementsDoc, features] = await Promise.all([
    getMajors(),
    getPlan2008Majors(),
    getContent<FooterDoc>("site.footer"),
    getContent<CalendarDoc>("academic.calendar"),
    getContent<AnnouncementsDoc>("site.announcements"),
    getContent<FeaturesDoc>("site.features"),
  ]);
  const announcements = activeAnnouncements(announcementsDoc, ammanDayKey(new Date()));
  return (
    <html lang="en" className="light overflow-x-hidden" suppressHydrationWarning>
      <head>
        {/* Machine-readable context for AI crawlers and answer engines */}
        <link rel="alternate" type="text/plain" href="/llms.txt" title="LLM context" />
        <link rel="alternate" type="text/plain" href="/llms-full.txt" title="LLM extended context" />
        <link rel="alternate" type="text/plain" href="/ai.txt" title="AI permissions" />
      </head>
      <body className={`${inter.variable} font-sans min-h-screen flex flex-col`} suppressHydrationWarning>
        <ThemeProvider>
          <Providers>
          <SiteDataProvider value={{ majors, plan2008Majors, footer, calendar, announcements, features }}>
            {/* JSON-LD: one graph for the MUBX organization, the MUBXAI product and the site */}
            <script
              type="application/ld+json"
              dangerouslySetInnerHTML={{ __html: JSON_LD }}
            />
            <AnalyticsTracker />
            <ClarityScript />
            <ConsentBanner />
            <MaintenanceBanner />
            <AnnouncementBar />
            <MobileHeader />
            <main className="flex-1 flex flex-col">
              {children}
            </main>
            <MobileNav />
          </SiteDataProvider>
          </Providers>
        </ThemeProvider>
      </body>
    </html>
  );
}
