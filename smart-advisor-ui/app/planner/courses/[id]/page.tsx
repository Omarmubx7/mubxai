import PlannerCourseDetail from "@/components/PlannerCourseDetail";
import FeatureOff from "@/components/FeatureOff";
import { pageFeatureOff } from "@/lib/features-server";

export default async function PlannerCoursePage({ params }: { params: Promise<{ id: string }> }) {
    const off = await pageFeatureOff("planner");
    if (off) return <FeatureOff {...off} />;
    const { id } = await params;
    return <PlannerCourseDetail courseId={id} />;
}
