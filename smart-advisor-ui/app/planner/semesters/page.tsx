import type { Metadata } from "next";
import PlannerSemesterList from "@/components/PlannerSemesterList";
import FeatureOff from "@/components/FeatureOff";
import { pageFeatureOff } from "@/lib/features-server";

export const metadata: Metadata = {
    title: "Semesters",
    description: "Manage the semesters in your MUBXAI degree plan.",
    alternates: {
        canonical: "https://ai.mubx.dev/planner/semesters",
    },
    robots: { index: false, follow: true },
};

export default async function PlannerSemestersPage() {
    const off = await pageFeatureOff("planner");
    if (off) return <FeatureOff {...off} />;
    return <PlannerSemesterList />;
}
