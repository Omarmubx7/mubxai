'use client';

/**
 * Date box for the admin editors. The browser's date box reports half-typed
 * years (0002, 0020, 0202 …) as real dates, so only a complete day between
 * 2000 and 2100 is saved; anything else stays in the box with a red note.
 * A bad date that is already saved (from before this check) is shown with a
 * one-click fix.
 */
import { useEffect, useRef, useState } from 'react';
import { TextInput } from '@/components/admin/ui';
import { isDayKey } from '@/lib/academic-calendar';

export default function DayInput({
    value,
    onChange,
    required = false,
    ...rest
}: Readonly<{
    value: string | undefined;
    /** Called with a valid day, or '' to clear (only when not required). */
    onChange: (day: string) => void;
    required?: boolean;
    'aria-label'?: string;
}>) {
    const saved = value ?? '';
    const [raw, setRaw] = useState(saved);
    const lastSaved = useRef(saved);

    // Follow outside changes (another tab's publish, undo, reload).
    useEffect(() => {
        if (saved !== lastSaved.current) {
            lastSaved.current = saved;
            setRaw(saved);
        }
    }, [saved]);

    const commit = (v: string) => {
        setRaw(v);
        if (v === '' ? !required : isDayKey(v)) {
            lastSaved.current = v;
            onChange(v);
        }
    };

    const typedBad = raw !== '' && !isDayKey(raw);
    const savedBad = saved !== '' && !isDayKey(saved);
    const emptyRequired = required && raw === '';

    return (
        <div>
            <TextInput type="date" min="2000-01-01" max="2100-12-31" value={raw}
                aria-invalid={typedBad || savedBad || emptyRequired}
                className={typedBad || savedBad || emptyRequired ? '!border-[#dc4835]' : ''}
                onChange={(e) => commit(e.target.value)} {...rest} />
            {(typedBad || savedBad) && (
                <p className="mt-1 text-[11px] font-semibold text-[#dc4835]">
                    Pick a date between 2000 and 2100.
                    {!required && savedBad && (
                        <button type="button" className="ml-1.5 underline" onClick={() => commit('')}>Clear it</button>
                    )}
                </p>
            )}
            {emptyRequired && !typedBad && (
                <p className="mt-1 text-[11px] font-semibold text-[#dc4835]">A date is needed here.</p>
            )}
        </div>
    );
}
