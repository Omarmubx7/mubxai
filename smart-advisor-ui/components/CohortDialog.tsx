"use client";

import { useState } from "react";
import { AlertTriangle, GraduationCap } from "lucide-react";
import { COHORT_LABELS, has2008Plan, type Cohort } from "@/lib/study-plan";
import { usePlan2008Majors } from "@/components/SiteDataProvider";

interface CohortDialogProps {
    major: string | null;
    saving: boolean;
    error: string | null;
    onChoose: (cohort: Cohort) => void;
}

const OPTIONS: Array<{ value: Cohort; hint: string }> = [
    { value: "2008", hint: "Students who joined from the 08 generation onward" },
    { value: "legacy", hint: "Students from the 07, 06 generations and before" },
];

const BTN_FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#dc4835]";

/**
 * Asked once, the first time a student opens the tracker. It can't be
 * dismissed, and the choice is confirmed in a second step because it is
 * locked afterwards: only an admin can change it.
 */
export default function CohortDialog({ major, saving, error, onChoose }: Readonly<CohortDialogProps>) {
    const [selected, setSelected] = useState<Cohort | null>(null);
    const [confirming, setConfirming] = useState(false);
    const plan2008Majors = usePlan2008Majors();
    const no2008Plan = selected === "2008" && !has2008Plan(major, plan2008Majors);

    return (
        <div className="fixed inset-0 z-100 flex items-center justify-center bg-[#222d32]/50 backdrop-blur-sm p-4" role="dialog" aria-modal="true" aria-labelledby="cohort-title">
            <div className="w-full max-w-md rounded-2xl bg-white border border-[#dde3ec] shadow-[0_8px_30px_rgba(34,45,50,0.18)] p-6">
                {confirming && selected ? (
                    <>
                        <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-lg bg-[#dc4835]/10 flex items-center justify-center">
                                <AlertTriangle className="w-5 h-5 text-[#dc4835]" />
                            </div>
                            <h2 id="cohort-title" className="text-base font-black text-[#222d32]">Are you sure?</h2>
                        </div>
                        <p className="mt-4 text-sm text-[#222d32]">
                            You chose <span className="font-bold">{COHORT_LABELS[selected]}</span>.
                        </p>
                        <p className="mt-2 text-sm text-[#5a6472]">
                            You can&apos;t change this later. Only an admin can change it, so make sure it matches your study plan.
                        </p>
                        {error && <p className="mt-3 text-xs font-semibold text-[#dc4835]">{error}</p>}
                        <div className="mt-5 flex gap-2">
                            <button type="button" onClick={() => setConfirming(false)} disabled={saving}
                                className={`flex-1 rounded-lg border border-[#dde3ec] hover:bg-[#edf1f6] disabled:opacity-50 text-[#222d32] text-sm font-bold py-3 transition-colors ${BTN_FOCUS}`}>
                                Go back
                            </button>
                            <button type="button" onClick={() => onChoose(selected)} disabled={saving}
                                className={`flex-1 rounded-lg bg-[#dc4835] hover:bg-[#fe1f11] disabled:opacity-50 text-white text-sm font-bold py-3 transition-colors ${BTN_FOCUS}`}>
                                {saving ? "Saving..." : "Yes, lock it"}
                            </button>
                        </div>
                    </>
                ) : (
                    <>
                        <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-lg bg-[#dc4835]/10 flex items-center justify-center">
                                <GraduationCap className="w-5 h-5 text-[#dc4835]" />
                            </div>
                            <div>
                                <h2 id="cohort-title" className="text-base font-black text-[#222d32]">Which generation are you?</h2>
                                <p className="text-xs text-[#5a6472] mt-0.5">This decides which study plan you see. You choose it once.</p>
                            </div>
                        </div>

                        <div className="mt-5 space-y-2.5">
                            {OPTIONS.map((opt) => {
                                const active = selected === opt.value;
                                return (
                                    <button
                                        key={opt.value}
                                        type="button"
                                        onClick={() => setSelected(opt.value)}
                                        aria-pressed={active}
                                        className={`w-full text-left rounded-xl border px-4 py-3 transition-colors ${BTN_FOCUS} ${active ? "border-[#dc4835] bg-[#dc4835]/5" : "border-[#dde3ec] hover:border-[#5a6472]/40"}`}
                                    >
                                        <span className="block text-sm font-bold text-[#222d32]">{COHORT_LABELS[opt.value]}</span>
                                        <span className="block text-xs text-[#5a6472] mt-0.5">{opt.hint}</span>
                                    </button>
                                );
                            })}
                        </div>

                        {no2008Plan && (
                            <p className="mt-3 text-xs text-[#5a6472]">
                                Your major does not have a 2008 study plan in MUBXAI yet, so you will keep seeing the current plan until it is added.
                            </p>
                        )}

                        <button
                            type="button"
                            onClick={() => setConfirming(true)}
                            disabled={!selected}
                            className={`mt-5 w-full rounded-lg bg-[#dc4835] hover:bg-[#fe1f11] disabled:opacity-50 disabled:hover:bg-[#dc4835] text-white text-sm font-bold py-3 transition-colors ${BTN_FOCUS}`}
                        >
                            Continue
                        </button>
                    </>
                )}
            </div>
        </div>
    );
}

interface NotCarriedDialogProps {
    courses: Array<{ code: string; name: string }>;
    onClose: () => void;
}

/** Shown once after moving to a 2008 plan, listing courses that had no equivalent. */
export function NotCarriedDialog({ courses, onClose }: Readonly<NotCarriedDialogProps>) {
    return (
        <div className="fixed inset-0 z-100 flex items-center justify-center bg-[#222d32]/50 backdrop-blur-sm p-4" role="dialog" aria-modal="true" aria-labelledby="not-carried-title">
            <div className="w-full max-w-md rounded-2xl bg-white border border-[#dde3ec] shadow-[0_8px_30px_rgba(34,45,50,0.18)] p-6">
                <h2 id="not-carried-title" className="text-base font-black text-[#222d32]">Some courses were not carried over</h2>
                <p className="text-xs text-[#5a6472] mt-1.5">
                    These completed courses from your old plan have no matching course in the 2008 plan. If one of them counts
                    as a 2008 course, tick that course yourself. Your old plan is kept, so nothing was deleted.
                </p>
                <ul className="mt-4 max-h-64 overflow-y-auto divide-y divide-[#dde3ec] rounded-lg border border-[#dde3ec]">
                    {courses.map((c) => (
                        <li key={c.code} className="px-3 py-2 text-sm text-[#222d32]">
                            <span className="font-mono text-xs text-[#5a6472] mr-2">{c.code}</span>
                            {c.name || "Unknown course"}
                        </li>
                    ))}
                </ul>
                <button type="button" onClick={onClose} className="mt-5 w-full rounded-lg bg-[#dc4835] hover:bg-[#fe1f11] text-white text-sm font-bold py-3 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#dc4835]">
                    Got it
                </button>
            </div>
        </div>
    );
}
