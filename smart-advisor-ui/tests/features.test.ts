import { describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => ({ doc: null as null | { value: unknown; version: number } }));
vi.mock("@/lib/prisma", () => ({
    prisma: { contentDoc: { findUnique: async () => store.doc } },
}));

import { checkContent } from "@/lib/content-schemas";
import { clearContentCache } from "@/lib/content-server";
import { featureOff, pageFeatureOff } from "@/lib/features-server";
import { DEFAULT_FEATURES, FEATURE_KEYS, isOn, offMessage } from "@/lib/features";

describe("feature switches", () => {
    it("everything is on by default, and missing or unknown entries count as on", () => {
        for (const k of FEATURE_KEYS) expect(isOn(DEFAULT_FEATURES, k)).toBe(true);
        expect(isOn({ features: {} }, "planner")).toBe(true);
        expect(isOn(null, "ai")).toBe(true);
        expect(isOn({ features: { ai: { on: false } } }, "ai")).toBe(false);
    });
    it("checks: defaults pass, unknown features are refused, off ones are listed", () => {
        expect(checkContent("site.features", DEFAULT_FEATURES).errors).toEqual([]);
        expect(checkContent("site.features", { features: { teleport: { on: false } } }).errors.length).toBeGreaterThan(0);
        const r = checkContent("site.features", { features: { planner: { on: false, message: "Back soon" } } });
        expect(r.errors).toEqual([]);
        expect(r.warnings.join(" ")).toMatch(/planner/);
    });
    it("off message: custom text, else a default that says data is safe", () => {
        expect(offMessage({ features: { ai: { on: false, message: "Back soon" } } }, "ai")).toBe("Back soon");
        expect(offMessage(null, "ai")).toMatch(/saved data is safe/);
    });
    it("API gate: nothing when on, 503 with the message when off", async () => {
        store.doc = null;
        clearContentCache();
        expect(await featureOff("planner")).toBeNull();

        store.doc = { value: { features: { planner: { on: false, message: "Paused for exams" } } }, version: 3 };
        clearContentCache();
        const res = await featureOff("planner");
        expect(res?.status).toBe(503);
        expect(await res?.json()).toMatchObject({ featureOff: true, feature: "planner", error: "Paused for exams" });
        expect(await featureOff("ai")).toBeNull();
        expect(await pageFeatureOff("planner")).toMatchObject({ message: "Paused for exams" });
        store.doc = null;
        clearContentCache();
    });
});
