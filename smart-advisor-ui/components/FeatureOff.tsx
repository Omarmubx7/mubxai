import Link from "next/link";
import { PauseCircle } from "lucide-react";

/** Shown instead of a page whose feature the admin turned off. */
export default function FeatureOff({ title, message }: Readonly<{ title: string; message: string }>) {
    return (
        <div className="flex min-h-[70vh] flex-1 items-center justify-center bg-[#edf1f6] px-6 py-16">
            <div className="w-full max-w-md rounded-2xl border border-[#dde3ec] bg-white p-8 text-center shadow-sm">
                <span className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#dc4835]/10 text-[#dc4835]">
                    <PauseCircle className="h-6 w-6" aria-hidden />
                </span>
                <h1 className="text-xl font-black tracking-tight text-[#222d32]">{title}</h1>
                <p className="mt-2 text-sm leading-relaxed text-[#5a6472]">{message}</p>
                <Link href="/" className="mt-6 inline-flex items-center rounded-xl bg-[#dc4835] px-4 py-2 text-sm font-bold text-white hover:bg-[#c43a2a]">
                    Back to the tracker
                </Link>
            </div>
        </div>
    );
}
