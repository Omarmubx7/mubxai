import { Metadata } from "next";
import PlannerHomeClient from "@/components/PlannerHomeClient";
import FeatureOff from "@/components/FeatureOff";
import { pageFeatureOff } from "@/lib/features-server";

export const metadata: Metadata = {
    title: "Semester Planner",
    description: "Plan your semesters, track grades, predict your CGPA, and earn gamification XP with MUBXAI's free semester planner for Al Hussein Technical University students.",
    alternates: {
        canonical: "https://ai.mubx.dev/planner",
    },
    // Interactive, auth-gated planner — no unique crawlable content.
    robots: { index: false, follow: true },
};

export default async function PlannerPage() {
    const off = await pageFeatureOff("planner");
    if (off) return <FeatureOff {...off} />;
    return <PlannerHomeClient />;
}
