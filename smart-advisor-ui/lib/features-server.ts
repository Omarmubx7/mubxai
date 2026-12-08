/**
 * Server checks for feature switches. A switched-off feature's API answers
 * 503 with a friendly message; nothing is deleted.
 */
import { NextResponse } from "next/server";
import { getContent } from "@/lib/content-server";
import { featureLabel, isOn, offMessage, type FeatureKey, type FeaturesDoc } from "@/lib/features";

export async function getFeatures(): Promise<FeaturesDoc> {
    return getContent<FeaturesDoc>("site.features");
}

export async function isFeatureOn(key: FeatureKey): Promise<boolean> {
    return isOn(await getFeatures(), key);
}

/**
 * Use at the top of an API handler:
 *   const off = await featureOff("planner"); if (off) return off;
 */
export async function featureOff(key: FeatureKey): Promise<NextResponse | null> {
    const doc = await getFeatures();
    if (isOn(doc, key)) return null;
    return NextResponse.json(
        { error: offMessage(doc, key), feature: key, featureOff: true },
        { status: 503, headers: { "Cache-Control": "no-store" } }
    );
}

/** For pages: the off-message if the feature is off, else null. */
export async function pageFeatureOff(key: FeatureKey): Promise<{ title: string; message: string } | null> {
    const doc = await getFeatures();
    if (isOn(doc, key)) return null;
    return { title: `${featureLabel(key)} is off`, message: offMessage(doc, key) };
}
