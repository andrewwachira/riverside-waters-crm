"use client";
import { useState } from "react";

// An on/off switch. onChange(next) may be async; returning false flips the switch back
// (e.g. the server refused the change).
export default function Toggle({ label, initial = false, disabled = false, onChange }) {
    const [on, setOn] = useState(!!initial);
    const [busy, setBusy] = useState(false);

    const flip = async () => {
        if (disabled || busy) return;
        const next = !on;
        setOn(next);
        setBusy(true);
        try {
            const ok = await onChange?.(next);
            if (ok === false) setOn(!next);
        } finally {
            setBusy(false);
        }
    };

    return (
        <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={flip} disabled={disabled}
            className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${on ? "bg-primary" : "bg-stroke dark:bg-strokedark"}`}>
            <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform duration-200 ${on ? "translate-x-6" : "translate-x-1"}`} />
        </button>
    );
}
