import type { Metadata } from "next";
import PlannerGamification from "@/components/PlannerGamification";
import FeatureOff from "@/components/FeatureOff";
import { pageFeatureOff } from "@/lib/features-server";

export const metadata: Metadata = {
    title: "Gamification",
    description: "Track XP, streaks and study achievements in your MUBXAI planner.",
    alternates: {
        canonical: "https://ai.mubx.dev/planner/gamification",
    },
    robots: { index: false, follow: true },
};

export default async function GamificationPage() {
    const off = await pageFeatureOff("gamification");
    if (off) return <FeatureOff {...off} />;
    return <PlannerGamification />;
}
