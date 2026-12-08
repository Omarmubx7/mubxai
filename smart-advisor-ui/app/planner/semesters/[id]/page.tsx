import PlannerSemesterDetail from "@/components/PlannerSemesterDetail";
import FeatureOff from "@/components/FeatureOff";
import { pageFeatureOff } from "@/lib/features-server";

export default async function PlannerSemesterPage({ params }: { params: Promise<{ id: string }> }) {
    const off = await pageFeatureOff("planner");
    if (off) return <FeatureOff {...off} />;
    const { id } = await params;
    return <PlannerSemesterDetail semesterId={id} />;
}
