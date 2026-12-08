import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));
import { writeCohort } from "@/lib/study-plan-server";

/** In-memory stand-in for the transaction client: one profile row, no progress rows. */
function fakeTx(initial: string | null) {
    const row = { cohort: initial };
    const tx = {
        studentProfile: {
            update: vi.fn(async ({ data }: { data: { cohort: string | null } }) => { row.cohort = data.cohort; return row; }),
            updateMany: vi.fn(async ({ where, data }: { where: { cohort: null }; data: { cohort: string } }) => {
                if (row.cohort !== where.cohort) return { count: 0 };
                row.cohort = data.cohort;
                return { count: 1 };
            }),
            findUnique: vi.fn(async () => ({ cohort: row.cohort })),
        },
        studentProgress: {
            findFirst: vi.fn(async () => null),
            createMany: vi.fn(async () => ({ count: 1 })),
        },
    };
    return { tx: tx as never, row, mocks: tx };
}
const profile = (cohort: string | null) => ({ user_id: 1, student_id: "S1", major: "computer_science", cohort });

describe("study plan lock", () => {
    it("a student's first choice is saved", async () => {
        const { tx, row } = fakeTx(null);
        const r = await writeCohort(tx, profile(null), "legacy");
        expect(r.status).toBe("saved");
        expect(row.cohort).toBe("legacy");
    });
    it("choosing 2008 creates the 2008 progress record", async () => {
        const { tx, mocks } = fakeTx(null);
        const r = await writeCohort(tx, profile(null), "2008");
        expect(r.status).toBe("saved");
        expect(mocks.studentProgress.createMany).toHaveBeenCalledTimes(1);
    });
    it("a student can't change a saved choice", async () => {
        const { tx, row, mocks } = fakeTx("legacy");
        const r = await writeCohort(tx, profile("legacy"), "2008");
        expect(r).toEqual({ status: "locked", current: "legacy" });
        expect(row.cohort).toBe("legacy");
        expect(mocks.studentProgress.createMany).not.toHaveBeenCalled();
    });
    it("sending the same choice again is harmless", async () => {
        const { tx, mocks } = fakeTx("2008");
        const r = await writeCohort(tx, profile("2008"), "2008");
        expect(r.status).toBe("unchanged");
        expect(mocks.studentProfile.updateMany).not.toHaveBeenCalled();
    });
    it("of two racing first choices, the second is refused", async () => {
        const { tx, row } = fakeTx(null);
        // Both requests read the profile while it was still unset.
        await writeCohort(tx, profile(null), "legacy");
        const second = await writeCohort(tx, profile(null), "2008");
        expect(second).toEqual({ status: "locked", current: "legacy" });
        expect(row.cohort).toBe("legacy");
    });
    it("an admin can change it, or reset it so the student is asked again", async () => {
        const { tx, row } = fakeTx("legacy");
        expect((await writeCohort(tx, profile("legacy"), "2008", { byAdmin: true })).status).toBe("saved");
        expect(row.cohort).toBe("2008");
        expect((await writeCohort(tx, profile("2008"), null, { byAdmin: true })).status).toBe("saved");
        expect(row.cohort).toBeNull();
    });
});
